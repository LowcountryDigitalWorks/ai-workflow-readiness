// SPDX-License-Identifier: Apache-2.0

import { answersMatch, applyPathSteps, evaluate, pathForward } from '../engine';
import { completionCounts, nextUnansweredIndex } from '../plan/progress';
import { explorerCatalog, EXPLORER_FOCUSES, EXPLORER_TABS, type ExplorerFocus, type ExplorerTab } from '../plan/explorer';
import {
  PORTFOLIO_LIMIT,
  portfolioAdmission,
  portfolioDocument,
  portfolioJson,
  portfolioMarkdown,
  type PortfolioSource,
} from '../plan/portfolio';
import { portfolioCsv } from '../plan/csv';
import { summaryDocument, summaryJson, summaryMarkdown, type SummaryDocument } from '../plan/summary';
import type { Rubric, RubricCriterion } from '../rubric/types';
import {
  comparePresetById,
  parseWorkTypeFilter,
  scenarioById,
  STARTER_SET_IDS,
  workTypeSlug,
  type Scenario,
  type WorkTypeFilter,
} from '../scenarios/scenarios';
import { decodeSelections, encodeSelections } from '../share/hash';
import { IMPORT_NOTICES, importSelections, MAX_IMPORT_BYTES } from '../share/import';
import { importPortfolio, PORTFOLIO_IMPORT_NOTICES, type PortfolioImportRead } from '../share/portfolio-import';
import { copyText } from './copy-text';
import { downloadText } from './download';
import { el } from './dom';
import { renderExplorer } from './explorer';
import { focusSelector, viewHeadingId } from './focus';
import { renderPortfolio } from './portfolio';
import { renderCompare, renderQuestions, renderResults, renderStart, renderWhatIf, selectionHeading, snapshotFromScenario } from './render';
import {
  copyAnswers,
  hasSelection,
  sameAnswer,
  syncMulti,
  type AnswerMap,
  type AppState,
  type CompareSideSnapshot,
  type CompareState,
  type QueueState,
  type WorkflowSource,
} from './state';

type FocusTarget = 'step' | 'results' | 'question' | null;

interface QueuedWorkflow extends PortfolioSource {
  source?: WorkflowSource;
}

export function mount(root: HTMLElement, rubric: Rubric, scenarios: readonly Scenario[]): void {
  let state: AppState = { screen: 'start' };
  let pendingSelector: string | null = null;
  let banner: string | null = null;
  let note: string | null = null;
  let portfolio: QueuedWorkflow[] = [];
  let portfolioSeq = 0;
  const catalog = explorerCatalog(rubric);
  let explorerOpen = false;
  let explorerTab: ExplorerTab = 'bands';
  let explorerFocus: ExplorerFocus = 'all';
  let explorerQuestion = rubric.criteria[0]?.id ?? '';
  let workFilter: WorkTypeFilter = 'all';
  let loadToken = 0;
  let presetFromPointer = false;
  let pendingPortfolio: PortfolioImportRead | null = null;
  let portfolioCompareLeft = '';
  let portfolioCompareRight = '';

  const initial = decodeSelections(rubric, window.location.hash);
  if (initial.status === 'applied') {
    state = { screen: 'results', scenarioId: null, source: 'shared', answers: initial.answers };
    banner = initial.notice;
  } else if (initial.status === 'rejected') {
    banner = initial.notice;
  }

  const render = (focusTarget: FocusTarget, holdFocus = false): void => {
    const compact = state.screen === 'questions';
    const header = el('header', { className: compact ? 'site-header is-compact' : 'site-header' }, el('div', { className: 'wrap' },
      el('a', { className: 'skip', text: 'Skip to content', attrs: { href: '#content' } }),
      el('p', { className: 'eyebrow', text: 'Educational demo' }),
      el('h1', { text: 'AI Workflow Readiness' }),
      el('p', {
        className: 'lede',
        text: 'Three separate scores for each workflow: opportunity, readiness, and risk. They are never blended into one number.',
      }),
      el('p', {
        className: 'purpose',
        text: 'See whether a repeated small-business task is a good candidate for AI or automation help, and what to put in place first.',
      }),
      el('div', { className: 'header-actions no-print' },
        el('button', {
          className: 'secondary',
          text: explorerOpen ? 'Hide how scoring works' : 'How scoring works',
          attrs: {
            type: 'button',
            id: 'explorer-toggle',
            'data-action': 'explorer-toggle',
            'aria-expanded': explorerOpen ? 'true' : 'false',
            'aria-controls': 'scoring-explorer',
          },
        }),
        el('button', {
          className: 'secondary',
          text: `Portfolio (${portfolio.length} of ${PORTFOLIO_LIMIT})`,
          attrs: { type: 'button', id: 'open-portfolio', 'data-action': 'open-portfolio' },
        }),
      ),
    ));
    const main = el('main', {
      className: compact ? 'wrap has-sticky-nav' : 'wrap',
      attrs: { id: 'content', tabindex: '-1' },
    });
    if (banner) {
      main.append(el('p', {
        className: 'notice',
        attrs: { id: 'share-notice', role: 'status' },
        text: banner,
      }));
    }
    if (note) {
      if (pendingPortfolio && state.screen === 'portfolio') {
        main.append(el('div', {
          className: 'notice',
          attrs: { id: 'action-note', role: 'status', tabindex: '-1' },
        },
        el('p', { text: note }),
        el('div', { className: 'nav' },
          el('button', {
            text: 'Replace the portfolio',
            attrs: { type: 'button', id: 'portfolio-replace', 'data-action': 'portfolio-replace' },
          }),
          el('button', {
            className: 'secondary',
            text: 'Keep the current portfolio',
            attrs: { type: 'button', id: 'portfolio-keep', 'data-action': 'portfolio-keep' },
          }),
        )));
      } else {
        main.append(el('p', {
          className: 'notice',
          attrs: { id: 'action-note', role: 'status', tabindex: '-1' },
          text: note,
        }));
      }
    }
    if (explorerOpen) {
      renderExplorer(main, catalog, {
        tab: explorerTab,
        focus: explorerFocus,
        criterionId: explorerQuestion,
      });
    }
    if (state.screen === 'start') renderStart(main, rubric, scenarios, workFilter);
    if (state.screen === 'questions') renderQuestions(main, rubric, state, queueFor(state.answers));
    if (state.screen === 'results') renderResults(main, rubric, state, queueFor(state.answers));
    if (state.screen === 'what-if') renderWhatIf(main, rubric, state, queueFor(state.draft));
    if (state.screen === 'compare') {
      renderCompare(main, rubric, scenarios, state, portfolio.map((item) => ({
        id: item.id,
        label: item.label,
      })));
    }
    if (state.screen === 'portfolio') {
      const matrix = portfolioDocument(rubric, portfolio);
      renderPortfolio(main, rubric, matrix, scenarios.map((scenario) => ({
        scenario,
        admission: portfolioAdmission(
          portfolio.length,
          portfolio.some((item) => answersMatch(rubric, item.answers, scenario.answers)),
        ),
      })), {
        leftId: portfolioCompareLeft,
        rightId: portfolioCompareRight,
      });
    }
    const footer = el('footer', { className: 'site-footer' }, el('div', { className: 'wrap' },
      el('p', {
        text: 'Fictional scenarios. Educational output, not professional, legal, or compliance advice. A copied link encodes selections in the URL and in browser history. Nothing is written to web storage or sent over the network.',
      }),
    ));
    root.replaceChildren(header, main, footer);
    document.title = titleFor(state, rubric);
    if (focusTarget === 'step') document.getElementById('step-title')?.focus();
    else if (focusTarget === 'results') document.getElementById('rec-title')?.focus();
    else if (focusTarget === 'question') document.getElementById('question')?.focus();
    else if (pendingSelector) focusSelector(pendingSelector, holdFocus);
    pendingSelector = null;
  };

  const go = (next: AppState, focusTarget: FocusTarget, selector?: string, holdFocus = false): void => {
    loadToken += 1;
    note = null;
    pendingPortfolio = null;
    state = next;
    pendingSelector = selector ?? null;
    render(focusTarget, holdFocus);
  };

  const show = (
    next: AppState,
    focusTarget: FocusTarget,
    selector: string | null,
    message: string | null,
    keepPending = false,
  ): void => {
    loadToken += 1;
    note = message;
    if (!keepPending) pendingPortfolio = null;
    state = next;
    pendingSelector = selector;
    render(focusTarget);
  };

  root.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button');
    presetFromPointer = button instanceof HTMLButtonElement && button.dataset.action === 'compare-preset';
  });

  root.addEventListener('click', (event) => {
    const fromPointer = presetFromPointer;
    presetFromPointer = false;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const marker = target.closest('[data-action="portfolio-focus"]');
    if (marker instanceof SVGElement && !(target.closest('button'))) {
      focusPortfolioCard(marker.getAttribute('data-item-id') ?? '');
      return;
    }
    const button = target.closest('button');
    if (!(button instanceof HTMLButtonElement)) return;
    const action = button.dataset.action;
    if (!action) return;
    if (action === 'scenario') {
      const scenario = scenarioById(button.dataset.scenarioId ?? '');
      if (!scenario) return;
      banner = null;
      clearSelectionHash();
      go({
        screen: 'questions',
        scenarioId: scenario.id,
        answers: copyAnswers(scenario.answers),
        step: 0,
      }, 'step');
      return;
    }
    if (action === 'blank') {
      banner = null;
      clearSelectionHash();
      go({ screen: 'questions', scenarioId: null, answers: {}, step: 0 }, 'step');
      return;
    }
    if (action === 'focus-samples') {
      const target = document.querySelector('#scenario-list button, #scenario-empty');
      if (target instanceof HTMLElement) target.focus();
      return;
    }
    if (action === 'filter-work') {
      const next = parseWorkTypeFilter(button.dataset.workType ?? '');
      if (!next) return;
      workFilter = next;
      show(state, null, `#work-filter-${workTypeSlug(next)}`, note);
      return;
    }
    if (action === 'compare') {
      const scenarioId = state.screen === 'results' ? state.scenarioId : null;
      go(compareFrom(scenarios, scenarioId), null, `#${viewHeadingId('compare')}`);
      return;
    }
    if (action === 'compare-queued') {
      const leftSelect = document.getElementById('portfolio-compare-left');
      const rightSelect = document.getElementById('portfolio-compare-right');
      if (leftSelect instanceof HTMLSelectElement) portfolioCompareLeft = leftSelect.value;
      if (rightSelect instanceof HTMLSelectElement) portfolioCompareRight = rightSelect.value;
      const left = portfolio.find((item) => item.id === portfolioCompareLeft);
      const right = portfolio.find((item) => item.id === portfolioCompareRight);
      if (!left || !right || left.id === right.id) return;
      go({
        screen: 'compare',
        leftId: left.id,
        rightId: right.id,
        fromPortfolio: true,
        pair: { left: snapshotFromQueued(left), right: snapshotFromQueued(right) },
      }, null, `#${viewHeadingId('compare')}`);
      return;
    }
    if (action === 'compare-preset') {
      const preset = comparePresetById(button.dataset.presetId ?? '');
      const left = scenarioById(preset?.leftId ?? '');
      const right = scenarioById(preset?.rightId ?? '');
      if (!preset || !left || !right) return;
      const keyboard = event.detail === 0 || !fromPointer;
      go({
        screen: 'compare',
        leftId: preset.leftId,
        rightId: preset.rightId,
        pair: { left: snapshotFromScenario(left), right: snapshotFromScenario(right) },
      }, null, '#compare-lesson', keyboard);
      return;
    }
    if (action === 'back' && state.screen === 'questions' && state.step > 0) {
      go({ ...state, step: state.step - 1 }, 'step');
      return;
    }
    if (action === 'next' && state.screen === 'questions') {
      const criterion = rubric.criteria[state.step];
      if (!criterion) return;
      if (!hasSelection(state.answers, criterion)) {
        const hint = document.getElementById('q-hint');
        if (hint) {
          hint.textContent = criterion.input === 'multi'
            ? 'Choose at least one option to continue.'
            : 'Choose one option to continue.';
        }
        document.getElementById('question')?.focus();
        return;
      }
      if (state.step + 1 >= rubric.criteria.length) {
        go({
          screen: 'results',
          scenarioId: state.scenarioId,
          source: state.source,
          answers: state.answers,
        }, 'results');
        return;
      }
      go({ ...state, step: state.step + 1 }, 'step');
      return;
    }
    if (action === 'review' && state.screen === 'results') {
      go({
        screen: 'questions',
        scenarioId: state.scenarioId,
        source: state.source === 'shared' ? 'shared-edited' : state.source,
        answers: state.answers,
        step: 0,
      }, 'step');
      return;
    }
    if (action === 'what-if' && state.screen === 'results') {
      const first = rubric.criteria[0];
      if (!first) return;
      go({
        screen: 'what-if',
        scenarioId: state.scenarioId,
        source: state.source,
        baseline: copyAnswers(state.answers),
        draft: copyAnswers(state.answers),
        criterionId: first.id,
      }, 'step');
      return;
    }
    if (action === 'use-draft' && state.screen === 'what-if') {
      go({
        screen: 'results',
        scenarioId: state.scenarioId,
        source: state.source,
        answers: copyAnswers(state.draft),
      }, 'results');
      return;
    }
    if (action === 'back-baseline' && state.screen === 'what-if') {
      go({
        screen: 'results',
        scenarioId: state.scenarioId,
        source: state.source,
        answers: copyAnswers(state.baseline),
      }, 'results');
      return;
    }
    if (action === 'restore-all' && state.screen === 'what-if') {
      go({ ...state, draft: copyAnswers(state.baseline) }, 'question');
      return;
    }
    if (action === 'restore-question' && state.screen === 'what-if') {
      go({ ...state, draft: restoreOne(state.draft, state.baseline, state.criterionId) }, 'question');
      return;
    }
    if (action === 'open-question') {
      const criterionId = button.dataset.criterionId ?? '';
      if (!rubric.criteria.some((item) => item.id === criterionId)) return;
      if (state.screen === 'what-if') {
        go({ ...state, criterionId }, 'question');
        return;
      }
      if (state.screen === 'compare') {
        const side = compareSideForButton(state, button);
        if (!side) return;
        go({
          screen: 'what-if',
          scenarioId: side.scenarioId,
          source: side.source,
          baseline: copyAnswers(side.answers),
          draft: copyAnswers(side.answers),
          criterionId,
        }, 'question');
        return;
      }
      if (state.screen === 'results') {
        go({
          screen: 'what-if',
          scenarioId: state.scenarioId,
          source: state.source,
          baseline: copyAnswers(state.answers),
          draft: copyAnswers(state.answers),
          criterionId,
        }, 'question');
      }
      return;
    }
    if (action === 'preview-step' && state.screen === 'results') {
      const criterionId = button.dataset.criterionId ?? '';
      const criterion = rubric.criteria.find((item) => item.id === criterionId);
      const raw = button.dataset.to ?? '';
      if (!criterion || raw.length === 0) return;
      const optionIds = raw.split('+');
      if (criterion.input === 'single' && optionIds.length !== 1) return;
      if (optionIds.some((id, index) => optionIds.indexOf(id) !== index)) return;
      const picked = optionIds.map((id) => criterion.options.find((option) => option.id === id));
      if (picked.some((option) => !option)) return;
      if (picked.some((option) => option?.unknown) && picked.length > 1) return;
      const ordered = criterion.options.map((option) => option.id).filter((id) => optionIds.includes(id));
      const first = ordered[0];
      if (!first) return;
      const draft = copyAnswers(state.answers);
      draft[criterion.id] = criterion.input === 'single' ? first : ordered;
      go({
        screen: 'what-if',
        scenarioId: state.scenarioId,
        source: state.source,
        baseline: copyAnswers(state.answers),
        draft,
        criterionId: criterion.id,
      }, 'question');
      return;
    }
    if (action === 'preview-all-steps' && state.screen === 'results') {
      const path = pathForward(rubric, state.answers);
      if (path.mode !== 'steps' || path.steps.length < 2 || !path.target) return;
      const criterionId = path.steps[0]?.criterionId;
      if (!criterionId) return;
      go({
        screen: 'what-if',
        scenarioId: state.scenarioId,
        source: state.source,
        baseline: copyAnswers(state.answers),
        draft: copyAnswers(applyPathSteps(rubric, state.answers, path.steps)),
        criterionId,
      }, 'question');
      return;
    }
    if (action === 'next-unanswered' && state.screen === 'questions') {
      const index = nextUnansweredIndex(rubric, state.answers, state.step);
      if (index === null) return;
      go({ ...state, step: index }, 'step');
      return;
    }
    if (action === 'next-unanswered' && state.screen === 'results') {
      const index = nextUnansweredIndex(rubric, state.answers, -1);
      if (index === null) return;
      go({
        screen: 'questions',
        scenarioId: state.scenarioId,
        source: state.source,
        answers: state.answers,
        step: index,
      }, 'step');
      return;
    }
    if (action === 'copy-link') {
      const answers = workingAnswers(state);
      if (!answers) return;
      copySelectionLink(rubric, answers);
      return;
    }
    if (action === 'load-json') {
      const input = document.getElementById('load-json-file');
      if (input instanceof HTMLInputElement) input.click();
      return;
    }
    if (action === 'load-portfolio-json') {
      const input = document.getElementById('load-portfolio-json-file');
      if (input instanceof HTMLInputElement) input.click();
      return;
    }
    if (action === 'portfolio-replace') {
      if (!pendingPortfolio || pendingPortfolio.status !== 'applied') return;
      applyPortfolioImport(pendingPortfolio);
      return;
    }
    if (action === 'portfolio-keep') {
      pendingPortfolio = null;
      show({ screen: 'portfolio' }, null, '#action-note', 'Kept the current portfolio.');
      return;
    }
    if (action === 'restart') {
      banner = null;
      clearSelectionHash();
      go({ screen: 'start' }, null, `#${viewHeadingId('start')}`);
      return;
    }
    if (action === 'print') {
      window.print();
      return;
    }
    if (action === 'copy-md') {
      if (state.screen === 'portfolio') {
        if (portfolio.length === 0) return;
        copyMarkdown(portfolioMarkdown(portfolioDocument(rubric, portfolio)));
        return;
      }
      const summary = summaryFor(rubric, state);
      if (!summary) return;
      copyMarkdown(summaryMarkdown(summary));
      return;
    }
    if (action === 'download-md' || action === 'download-json') {
      const document = summaryFor(rubric, state);
      if (!document) return;
      const markdown = action === 'download-md';
      downloadText(
        markdown ? 'ai-workflow-readiness-summary.md' : 'ai-workflow-readiness-summary.json',
        markdown ? 'text/markdown' : 'application/json',
        markdown ? summaryMarkdown(document) : summaryJson(document),
      );
      return;
    }
    if (action === 'explorer-toggle') {
      explorerOpen = !explorerOpen;
      show(state, null, explorerOpen ? `#${viewHeadingId('explorer')}` : '#explorer-toggle', note);
      return;
    }
    if (action === 'explorer-bands') {
      explorerOpen = true;
      explorerTab = 'bands';
      show(state, null, `#${viewHeadingId('explorer')}`, note);
      return;
    }
    if (action === 'explorer-tab') {
      const tab = button.dataset.tab;
      if (!isExplorerTab(tab)) return;
      explorerOpen = true;
      explorerTab = tab;
      show(state, null, `#explorer-tab-${tab}`, note);
      return;
    }
    if (action === 'explorer-focus') {
      const focus = button.dataset.focus;
      if (!isExplorerFocus(focus)) return;
      explorerOpen = true;
      explorerTab = 'questions';
      explorerFocus = focus;
      show(state, null, `#explorer-focus-${focus}`, note);
      return;
    }
    if (action === 'explorer-question') {
      const criterionId = button.dataset.criterionId ?? '';
      if (!rubric.criteria.some((item) => item.id === criterionId)) return;
      explorerOpen = true;
      explorerTab = 'questions';
      explorerQuestion = criterionId;
      show(state, null, `#explorer-q-${criterionId}`, note);
      return;
    }
    if (action === 'open-portfolio') {
      syncComparePicks();
      go({ screen: 'portfolio' }, null, `#${viewHeadingId('portfolio')}`);
      return;
    }
    if (action === 'portfolio-starter') {
      if (portfolio.length !== 0) return;
      const sources = STARTER_SET_IDS.map((id) => scenarioById(id));
      if (sources.some((scenario) => scenario === undefined)) return;
      portfolio = sources.flatMap((scenario) => {
        if (!scenario) return [];
        portfolioSeq += 1;
        return [{
          id: `pf-${portfolioSeq}`,
          label: scenario.business,
          scenarioId: scenario.id,
          answers: copyAnswers(scenario.answers),
        }];
      });
      syncComparePicks();
      show({ screen: 'portfolio' }, null, `#${viewHeadingId('portfolio')}`, 'Starter set loaded. Four fictional workflows are queued.');
      return;
    }
    if (action === 'add-portfolio') {
      const current = currentQueue(state);
      if (!current) return;
      addQueued(current, 'button');
      return;
    }
    if (action === 'portfolio-add-scenario') {
      const scenario = scenarioById(button.dataset.scenarioId ?? '');
      if (!scenario) return;
      addQueued({
        label: scenario.business,
        scenarioId: scenario.id,
        answers: copyAnswers(scenario.answers),
      }, 'card');
      return;
    }
    if (action === 'portfolio-remove') {
      const id = button.dataset.itemId ?? '';
      if (!portfolio.some((item) => item.id === id)) return;
      portfolio = portfolio.filter((item) => item.id !== id);
      syncComparePicks();
      show({ screen: 'portfolio' }, null, `#${viewHeadingId('portfolio')}`, 'Removed from the portfolio.');
      return;
    }
    if (action === 'portfolio-reload') {
      const item = portfolio.find((entry) => entry.id === (button.dataset.itemId ?? ''));
      if (!item) return;
      go({
        screen: 'questions',
        scenarioId: item.scenarioId,
        source: item.source,
        answers: copyAnswers(item.answers),
        step: 0,
      }, 'step');
      return;
    }
    if (action === 'download-portfolio-md' || action === 'download-portfolio-json') {
      if (portfolio.length === 0) return;
      const matrix = portfolioDocument(rubric, portfolio);
      const markdown = action === 'download-portfolio-md';
      downloadText(
        markdown ? 'ai-workflow-readiness-portfolio.md' : 'ai-workflow-readiness-portfolio.json',
        markdown ? 'text/markdown' : 'application/json',
        markdown ? portfolioMarkdown(matrix) : portfolioJson(matrix),
      );
      return;
    }
    if (action === 'download-portfolio-csv') {
      if (portfolio.length === 0) return;
      downloadText('ai-workflow-readiness-portfolio.csv', 'text/csv;charset=utf-8', portfolioCsv(portfolioDocument(rubric, portfolio)));
      return;
    }
    if (action === 'trace') {
      const bodyId = button.getAttribute('aria-controls');
      const body = bodyId ? document.getElementById(bodyId) : null;
      if (!body) return;
      const open = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', open ? 'false' : 'true');
      const closedLabel = button.dataset.closedLabel ?? 'Show the rule trace';
      const openLabel = button.dataset.openLabel ?? 'Hide the rule trace';
      button.textContent = open ? closedLabel : openLabel;
      body.classList.toggle('is-open', !open);
    }
  });

  root.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.type === 'file') {
      const file = target.files?.[0] ?? null;
      target.value = '';
      if (!file) return;
      if (target.id === 'load-portfolio-json-file') void loadPortfolioFile(file);
      else void loadSavedFile(file);
      return;
    }
    if (target instanceof HTMLSelectElement) {
      const action = target.dataset.action;
      if (action === 'compare-left' && state.screen === 'compare') {
        const left = resolvePickerSide(target.value);
        const right = state.pair?.right ?? resolvePickerSide(state.rightId);
        if (!left || !right) return;
        go({
          ...state,
          leftId: left.id,
          pair: { left, right },
        }, null, '#compare-left');
        return;
      }
      if (action === 'compare-right' && state.screen === 'compare') {
        const right = resolvePickerSide(target.value);
        const left = state.pair?.left ?? resolvePickerSide(state.leftId);
        if (!left || !right) return;
        go({
          ...state,
          rightId: right.id,
          pair: { left, right },
        }, null, '#compare-right');
        return;
      }
      if (action === 'portfolio-compare-left' && state.screen === 'portfolio') {
        portfolioCompareLeft = target.value;
        syncQueuedCompareButton();
        return;
      }
      if (action === 'portfolio-compare-right' && state.screen === 'portfolio') {
        portfolioCompareRight = target.value;
        syncQueuedCompareButton();
        return;
      }
      if (action === 'what-if-question' && state.screen === 'what-if') {
        if (!rubric.criteria.some((item) => item.id === target.value)) return;
        go({ ...state, criterionId: target.value }, 'question');
      }
      return;
    }
    if (!(target instanceof HTMLInputElement)) return;
    if (state.screen === 'questions') {
      const criterion = rubric.criteria[state.step];
      if (!criterion || target.name !== criterion.id) return;
      applyInput(criterion, target, state.answers);
      if (state.source === 'shared') state.source = 'shared-edited';
      clearSelectionHash();
      const hint = document.getElementById('q-hint');
      if (hint && hasSelection(state.answers, criterion)) hint.textContent = '';
      refreshCompletion(rubric, state.answers, state.step);
      return;
    }
    if (state.screen === 'what-if') {
      const criterion = rubric.criteria.find((item) => item.id === target.name);
      if (!criterion) return;
      const draft = copyAnswers(state.draft);
      applyInput(criterion, target, draft);
      const selector = `input[name="${CSS.escape(target.name)}"][value="${CSS.escape(target.value)}"]`;
      clearSelectionHash();
      go({
        ...state,
        source: state.source === 'shared' ? 'shared-edited' : state.source,
        draft,
      }, null, selector);
    }
  });

  window.addEventListener('beforeprint', () => {
    const date = document.getElementById('print-date');
    if (date) date.textContent = localDateStamp();
    const compareDate = document.getElementById('print-compare-date');
    if (compareDate) compareDate.textContent = localDateStamp();
  });

  root.addEventListener('keydown', (event) => {
    const current = event.target;
    if (!(current instanceof Element)) return;
    const marker = current.closest('[data-action="portfolio-focus"]');
    if (!(marker instanceof SVGElement)) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    focusPortfolioCard(marker.getAttribute('data-item-id') ?? '');
  });

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !explorerOpen) return;
    explorerOpen = false;
    show(state, null, '#explorer-toggle', note);
  });

  window.addEventListener('hashchange', () => {
    loadToken += 1;
    const parsed = decodeSelections(rubric, window.location.hash);
    if (parsed.status === 'empty' || parsed.status === 'ignored') return;
    if (parsed.status !== 'applied') {
      banner = parsed.notice;
      render(null);
      return;
    }
    banner = parsed.notice;
    const current = workingAnswers(state);
    if (current && sameMap(rubric, current, parsed.answers)) {
      render(null);
      return;
    }
    state = { screen: 'results', scenarioId: null, source: 'shared', answers: parsed.answers };
    render('results');
  });

  render(null);

  function queueFor(answers: AnswerMap): QueueState {
    return {
      count: portfolio.length,
      limit: PORTFOLIO_LIMIT,
      queued: portfolio.some((item) => answersMatch(rubric, item.answers, answers)),
    };
  }

  async function loadSavedFile(file: File): Promise<void> {
    const token = ++loadToken;
    const fail = (): void => {
      if (token !== loadToken) return;
      show(state, null, '#action-note', IMPORT_NOTICES.rejected);
    };
    if (file.size > MAX_IMPORT_BYTES) {
      fail();
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      fail();
      return;
    }
    if (token !== loadToken) return;
    const parsed = importSelections(rubric, text);
    if (parsed.status !== 'applied') {
      fail();
      return;
    }
    banner = null;
    clearSelectionHash();
    show({
      screen: 'results',
      scenarioId: null,
      source: 'loaded',
      answers: parsed.answers,
    }, 'results', '#action-note', parsed.notice ?? 'Selections loaded.');
  }

  async function loadPortfolioFile(file: File): Promise<void> {
    const token = ++loadToken;
    const fail = (message: string): void => {
      if (token !== loadToken) return;
      pendingPortfolio = null;
      show({ screen: 'portfolio' }, null, '#action-note', message);
    };
    if (file.size > MAX_IMPORT_BYTES) {
      fail(PORTFOLIO_IMPORT_NOTICES.rejected);
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      fail(PORTFOLIO_IMPORT_NOTICES.rejected);
      return;
    }
    if (token !== loadToken) return;
    const parsed = importPortfolio(rubric, text);
    if (parsed.status !== 'applied') {
      fail(parsed.notice ?? PORTFOLIO_IMPORT_NOTICES.rejected);
      return;
    }
    if (portfolio.length > 0) {
      pendingPortfolio = parsed;
      const noun = portfolio.length === 1 ? 'workflow' : 'workflows';
      show(
        { screen: 'portfolio' },
        null,
        '#action-note',
        `Loading this file will replace the ${portfolio.length} ${noun} now in the portfolio.`,
        true,
      );
      return;
    }
    applyPortfolioImport(parsed);
  }

  function applyPortfolioImport(parsed: PortfolioImportRead): void {
    pendingPortfolio = null;
    portfolio = parsed.items.map((item) => {
      portfolioSeq += 1;
      return {
        id: `pf-${portfolioSeq}`,
        label: item.label,
        scenarioId: item.scenarioId,
        source: item.source,
        answers: copyAnswers(item.answers),
      };
    });
    portfolioCompareLeft = portfolio[0]?.id ?? '';
    portfolioCompareRight = portfolio[1]?.id ?? portfolio[0]?.id ?? '';
    const loaded = parsed.items.length === 1
      ? 'Portfolio loaded. 1 workflow is queued.'
      : `Portfolio loaded. ${parsed.items.length} workflows are queued.`;
    show({ screen: 'portfolio' }, null, `#${viewHeadingId('portfolio')}`, parsed.notice ?? loaded);
  }

  function snapshotFromQueued(item: QueuedWorkflow): CompareSideSnapshot {
    const scenario = item.scenarioId ? scenarioById(item.scenarioId) : undefined;
    return {
      id: item.id,
      business: item.label,
      title: scenario?.title ?? 'Queued workflow',
      scenarioId: item.scenarioId,
      source: item.source,
      answers: copyAnswers(item.answers),
    };
  }

  function resolvePickerSide(id: string): CompareSideSnapshot | null {
    const scenario = scenarioById(id);
    if (scenario) return snapshotFromScenario(scenario);
    const item = portfolio.find((entry) => entry.id === id);
    return item ? snapshotFromQueued(item) : null;
  }

  function compareSideForButton(current: CompareState, button: HTMLButtonElement): CompareSideSnapshot | null {
    const side = button.dataset.compareSide;
    if (side === 'baseline' && current.pair) return current.pair.left;
    if (side === 'comparison' && current.pair) return current.pair.right;
    const scenario = scenarioById(button.dataset.scenarioId ?? current.rightId);
    return scenario ? snapshotFromScenario(scenario) : current.pair?.right ?? null;
  }

  function syncQueuedCompareButton(): void {
    const button = document.getElementById('compare-queued');
    if (!(button instanceof HTMLButtonElement)) return;
    button.disabled = portfolio.length < 2
      || portfolioCompareLeft.length === 0
      || portfolioCompareLeft === portfolioCompareRight;
  }

  function syncComparePicks(): void {
    const ids = portfolio.map((item) => item.id);
    if (!ids.includes(portfolioCompareLeft)) portfolioCompareLeft = ids[0] ?? '';
    if (!ids.includes(portfolioCompareRight) || portfolioCompareRight === portfolioCompareLeft) {
      portfolioCompareRight = ids.find((id) => id !== portfolioCompareLeft) ?? ids[0] ?? '';
    }
  }

  function currentQueue(current: AppState): {
    label: string;
    scenarioId: string | null;
    source?: WorkflowSource;
    answers: AnswerMap;
  } | null {
    if (current.screen === 'questions' || current.screen === 'results') {
      return {
        label: queueLabel(current.scenarioId, current.source, current.answers),
        scenarioId: current.scenarioId,
        source: current.source,
        answers: current.answers,
      };
    }
    if (current.screen === 'what-if') {
      return {
        label: queueLabel(current.scenarioId, current.source, current.draft),
        scenarioId: current.scenarioId,
        source: current.source,
        answers: current.draft,
      };
    }
    return null;
  }

  function queueLabel(scenarioId: string | null, source: WorkflowSource | undefined, answers: AnswerMap): string {
    const heading = selectionHeading(scenarioId, source);
    const scenario = scenarioId ? scenarioById(scenarioId) : undefined;
    if (!scenario || answersMatch(rubric, answers, scenario.answers)) return heading;
    return `${heading} (customized)`;
  }

  function addQueued(
    current: { label: string; scenarioId: string | null; source?: WorkflowSource; answers: AnswerMap },
    focus: 'button' | 'card',
  ): void {
    const duplicate = portfolio.some((item) => answersMatch(rubric, item.answers, current.answers));
    const admission = portfolioAdmission(portfolio.length, duplicate);
    if (admission === 'duplicate') {
      show(state, null, '#action-note', 'That workflow is already in the portfolio.');
      return;
    }
    if (admission === 'full') {
      show(state, null, '#action-note', `The portfolio holds ${PORTFOLIO_LIMIT} workflows. Remove one to add another.`);
      return;
    }
    portfolioSeq += 1;
    const id = `pf-${portfolioSeq}`;
    portfolio.push({
      id,
      label: current.label,
      scenarioId: current.scenarioId,
      source: current.source,
      answers: copyAnswers(current.answers),
    });
    syncComparePicks();
    const selector = focus === 'card' ? `#portfolio-item-${id}` : '#add-portfolio';
    show(state, null, selector, `${current.label} added to the portfolio.`);
  }
}

function titleFor(state: AppState, rubric: Rubric): string {
  if (state.screen === 'questions') {
    return `Question ${state.step + 1} of ${rubric.criteria.length} — AI Workflow Readiness`;
  }
  if (state.screen === 'results') return 'Scores — AI Workflow Readiness';
  if (state.screen === 'what-if') return 'What-if — AI Workflow Readiness';
  if (state.screen === 'compare') return 'Compare — AI Workflow Readiness';
  if (state.screen === 'portfolio') return 'Portfolio — AI Workflow Readiness';
  return 'AI Workflow Readiness';
}

function isExplorerTab(value: string | undefined): value is ExplorerTab {
  return value !== undefined && (EXPLORER_TABS as readonly string[]).includes(value);
}

function isExplorerFocus(value: string | undefined): value is ExplorerFocus {
  return value !== undefined && (EXPLORER_FOCUSES as readonly string[]).includes(value);
}

function compareFrom(scenarios: readonly Scenario[], scenarioId: string | null): CompareState {
  const left = scenarioId && scenarioById(scenarioId) ? scenarioId : scenarios[0]?.id ?? '';
  const right = scenarios.find((item) => item.id !== left)?.id ?? left;
  const leftScenario = scenarioById(left);
  const rightScenario = scenarioById(right);
  return {
    screen: 'compare',
    leftId: left,
    rightId: right,
    pair: leftScenario && rightScenario
      ? { left: snapshotFromScenario(leftScenario), right: snapshotFromScenario(rightScenario) }
      : undefined,
  };
}

function scenarioSide(id: string): CompareSideSnapshot | null {
  const scenario = scenarioById(id);
  return scenario ? snapshotFromScenario(scenario) : null;
}

function restoreOne(draft: AnswerMap, baseline: AnswerMap, criterionId: string): AnswerMap {
  const next = copyAnswers(draft);
  const value = baseline[criterionId];
  if (value === undefined) delete next[criterionId];
  else next[criterionId] = typeof value === 'string' ? value : [...value];
  return next;
}

function applyInput(criterion: RubricCriterion, input: HTMLInputElement, answers: AnswerMap): void {
  if (criterion.input === 'single') {
    if (input.checked) answers[criterion.id] = input.value;
    return;
  }
  syncMulti(criterion, input, answers);
}

function summaryFor(rubric: Rubric, state: AppState): SummaryDocument | null {
  if (state.screen === 'results') {
    return summaryDocument(
      rubric,
      selectionHeading(state.scenarioId, state.source),
      state.answers,
      evaluate(rubric, state.answers),
    );
  }
  if (state.screen === 'what-if') {
    return summaryDocument(
      rubric,
      selectionHeading(state.scenarioId, state.source),
      state.draft,
      evaluate(rubric, state.draft),
      {
        baselineWorkflow: 'Baseline selections',
        baselineAnswers: state.baseline,
        baseline: evaluate(rubric, state.baseline),
      },
    );
  }
  if (state.screen === 'compare') {
    const left = state.pair?.left ?? scenarioSide(state.leftId);
    const right = state.pair?.right ?? scenarioSide(state.rightId);
    if (!left || !right) return null;
    return summaryDocument(rubric, right.business, right.answers, evaluate(rubric, right.answers), {
      baselineWorkflow: left.business,
      baselineAnswers: left.answers,
      baseline: evaluate(rubric, left.answers),
    });
  }
  return null;
}

function workingAnswers(state: AppState): AnswerMap | null {
  if (state.screen === 'questions' || state.screen === 'results') return state.answers;
  if (state.screen === 'what-if') return state.draft;
  return null;
}

function sameMap(rubric: Rubric, left: AnswerMap, right: AnswerMap): boolean {
  return rubric.criteria.every((criterion) => sameAnswer(left[criterion.id], right[criterion.id]));
}

function refreshCompletion(rubric: Rubric, answers: AnswerMap, afterIndex: number): void {
  const counts = completionCounts(rubric, answers);
  const label = document.getElementById('completion-count');
  if (label) {
    label.textContent = `${counts.answered} answered, ${counts.blank} blank, ${counts.unknown} not sure`;
  }
  const jump = document.getElementById('next-unanswered');
  if (jump instanceof HTMLButtonElement) {
    jump.disabled = nextUnansweredIndex(rubric, answers, afterIndex) === null;
  }
}

function clearSelectionHash(): void {
  if (window.location.hash.length === 0) return;
  history.replaceState(null, '', window.location.pathname + window.location.search);
}

function focusPortfolioCard(id: string): void {
  const card = document.getElementById(`portfolio-item-${id}`);
  if (!(card instanceof HTMLElement)) return;
  for (const node of document.querySelectorAll('.portfolio-card.is-highlighted, .quadrant-marker.is-active')) {
    node.classList.remove('is-highlighted', 'is-active');
  }
  card.classList.add('is-highlighted');
  const marker = document.querySelector(`[data-action="portfolio-focus"][data-item-id="${CSS.escape(id)}"]`);
  if (marker) marker.classList.add('is-active');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  card.focus({ preventScroll: true });
  card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
}

function copyMarkdown(text: string): void {
  const report = (message: string): void => {
    const node = document.getElementById('copy-status');
    if (node) node.textContent = message;
  };
  const clip = navigator.clipboard;
  const write = clip && typeof clip.writeText === 'function' ? clip.writeText.bind(clip) : undefined;
  copyText(text, write, report);
}

function copySelectionLink(rubric: Rubric, answers: AnswerMap): void {
  const hash = encodeSelections(rubric, answers);
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = hash;
  history.replaceState(null, '', `#${hash}`);
  const href = url.toString();
  const writeStatus = (text: string): void => {
    const node = document.getElementById('share-status');
    if (node) node.textContent = text;
  };
  const clip = navigator.clipboard;
  if (!clip || typeof clip.writeText !== 'function') {
    writeStatus('The selections link is in the address bar.');
    return;
  }
  void clip.writeText(href).then(() => {
    writeStatus('Selections link copied.');
  }, () => {
    writeStatus('The selections link is in the address bar.');
  });
}

function localDateStamp(): string {
  return new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}
