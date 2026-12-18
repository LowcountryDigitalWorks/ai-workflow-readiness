// SPDX-License-Identifier: Apache-2.0

import { evaluate } from '../engine';
import { summaryDocument, summaryJson, summaryMarkdown, type SummaryDocument } from '../plan/summary';
import type { Rubric, RubricCriterion } from '../rubric/types';
import { scenarioById, type Scenario } from '../scenarios/scenarios';
import { downloadText } from './download';
import { el } from './dom';
import { renderCompare, renderQuestions, renderResults, renderStart, renderWhatIf, workflowName } from './render';
import {
  copyAnswers,
  hasSelection,
  syncMulti,
  type AnswerMap,
  type AppState,
  type CompareState,
} from './state';

type FocusTarget = 'step' | 'results' | 'question' | null;

export function mount(root: HTMLElement, rubric: Rubric, scenarios: readonly Scenario[]): void {
  let state: AppState = { screen: 'start' };
  let pendingSelector: string | null = null;

  const render = (focusTarget: FocusTarget): void => {
    const header = el('header', { className: 'site-header' }, el('div', { className: 'wrap' },
      el('a', { className: 'skip', text: 'Skip to content', attrs: { href: '#content' } }),
      el('p', { className: 'eyebrow', text: 'Educational demo' }),
      el('h1', { text: 'AI Workflow Readiness' }),
      el('p', {
        className: 'lede',
        text: 'Three separate scores for one workflow: opportunity, readiness, and risk. They are never blended into one number.',
      }),
    ));
    const main = el('main', { className: 'wrap', attrs: { id: 'content', tabindex: '-1' } });
    if (state.screen === 'start') renderStart(main, rubric, scenarios);
    if (state.screen === 'questions') renderQuestions(main, rubric, state);
    if (state.screen === 'results') renderResults(main, rubric, state);
    if (state.screen === 'what-if') renderWhatIf(main, rubric, state);
    if (state.screen === 'compare') renderCompare(main, rubric, scenarios, state);
    const footer = el('footer', { className: 'site-footer' }, el('div', { className: 'wrap' },
      el('p', {
        text: 'Fictional scenarios. Educational output, not professional, legal, or compliance advice. Selections stay in this tab and are not saved.',
      }),
    ));
    root.replaceChildren(header, main, footer);
    document.title = titleFor(state, rubric);
    if (focusTarget === 'step') document.getElementById('step-title')?.focus();
    else if (focusTarget === 'results') document.getElementById('rec-title')?.focus();
    else if (focusTarget === 'question') document.getElementById('question')?.focus();
    else if (pendingSelector) {
      const node = document.querySelector(pendingSelector);
      if (node instanceof HTMLElement) node.focus();
    }
    pendingSelector = null;
  };

  const go = (next: AppState, focusTarget: FocusTarget, selector?: string): void => {
    state = next;
    pendingSelector = selector ?? null;
    render(focusTarget);
  };

  root.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button');
    if (!(button instanceof HTMLButtonElement)) return;
    const action = button.dataset.action;
    if (!action) return;
    if (action === 'scenario') {
      const scenario = scenarioById(button.dataset.scenarioId ?? '');
      if (!scenario) return;
      go({
        screen: 'questions',
        scenarioId: scenario.id,
        answers: copyAnswers(scenario.answers),
        step: 0,
      }, 'step');
      return;
    }
    if (action === 'blank') {
      go({ screen: 'questions', scenarioId: null, answers: {}, step: 0 }, 'step');
      return;
    }
    if (action === 'compare') {
      const scenarioId = state.screen === 'results' ? state.scenarioId : null;
      go(compareFrom(scenarios, scenarioId), null, '#compare-title');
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
        go({ screen: 'results', scenarioId: state.scenarioId, answers: state.answers }, 'results');
        return;
      }
      go({ ...state, step: state.step + 1 }, 'step');
      return;
    }
    if (action === 'review' && state.screen === 'results') {
      go({
        screen: 'questions',
        scenarioId: state.scenarioId,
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
        baseline: copyAnswers(state.answers),
        draft: copyAnswers(state.answers),
        criterionId: first.id,
      }, 'step');
      return;
    }
    if (action === 'use-draft' && state.screen === 'what-if') {
      go({ screen: 'results', scenarioId: state.scenarioId, answers: copyAnswers(state.draft) }, 'results');
      return;
    }
    if (action === 'back-baseline' && state.screen === 'what-if') {
      go({ screen: 'results', scenarioId: state.scenarioId, answers: copyAnswers(state.baseline) }, 'results');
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
        const scenario = scenarioById(button.dataset.scenarioId ?? state.rightId);
        if (!scenario) return;
        go({
          screen: 'what-if',
          scenarioId: scenario.id,
          baseline: copyAnswers(scenario.answers),
          draft: copyAnswers(scenario.answers),
          criterionId,
        }, 'question');
        return;
      }
      if (state.screen === 'results') {
        go({
          screen: 'what-if',
          scenarioId: state.scenarioId,
          baseline: copyAnswers(state.answers),
          draft: copyAnswers(state.answers),
          criterionId,
        }, 'question');
      }
      return;
    }
    if (action === 'restart') {
      go({ screen: 'start' }, null);
      return;
    }
    if (action === 'print') {
      window.print();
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
    if (target instanceof HTMLSelectElement) {
      const action = target.dataset.action;
      if (action === 'compare-left' && state.screen === 'compare') {
        go({ ...state, leftId: target.value }, null, '#compare-left');
        return;
      }
      if (action === 'compare-right' && state.screen === 'compare') {
        go({ ...state, rightId: target.value }, null, '#compare-right');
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
      const hint = document.getElementById('q-hint');
      if (hint && hasSelection(state.answers, criterion)) hint.textContent = '';
      return;
    }
    if (state.screen === 'what-if') {
      const criterion = rubric.criteria.find((item) => item.id === target.name);
      if (!criterion) return;
      const draft = copyAnswers(state.draft);
      applyInput(criterion, target, draft);
      const selector = `input[name="${CSS.escape(target.name)}"][value="${CSS.escape(target.value)}"]`;
      go({ ...state, draft }, null, selector);
    }
  });

  window.addEventListener('beforeprint', () => {
    const date = document.getElementById('print-date');
    if (date) date.textContent = localDateStamp();
  });

  render(null);
}

function titleFor(state: AppState, rubric: Rubric): string {
  if (state.screen === 'questions') {
    return `Question ${state.step + 1} of ${rubric.criteria.length} — AI Workflow Readiness`;
  }
  if (state.screen === 'results') return 'Scores — AI Workflow Readiness';
  if (state.screen === 'what-if') return 'What-if — AI Workflow Readiness';
  if (state.screen === 'compare') return 'Compare — AI Workflow Readiness';
  return 'AI Workflow Readiness';
}

function compareFrom(scenarios: readonly Scenario[], scenarioId: string | null): CompareState {
  const left = scenarioId && scenarioById(scenarioId) ? scenarioId : scenarios[0]?.id ?? '';
  const right = scenarios.find((item) => item.id !== left)?.id ?? left;
  return { screen: 'compare', leftId: left, rightId: right };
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
      workflowName(state.scenarioId),
      state.answers,
      evaluate(rubric, state.answers),
    );
  }
  if (state.screen === 'what-if') {
    return summaryDocument(
      rubric,
      workflowName(state.scenarioId),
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
    const left = scenarioById(state.leftId);
    const right = scenarioById(state.rightId);
    if (!left || !right) return null;
    return summaryDocument(rubric, right.business, right.answers, evaluate(rubric, right.answers), {
      baselineWorkflow: left.business,
      baselineAnswers: left.answers,
      baseline: evaluate(rubric, left.answers),
    });
  }
  return null;
}

function localDateStamp(): string {
  return new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}
