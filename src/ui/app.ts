// SPDX-License-Identifier: Apache-2.0

import { evaluate, type Evaluation, type TraceEntry } from '../engine';
import type { Answers, Rubric, RubricCriterion, ScoreName } from '../rubric/types';
import { SCORE_NAMES } from '../rubric/types';
import { scenarioById, type Scenario } from '../scenarios/scenarios';
import { el } from './dom';

type AnswerMap = Record<string, string | string[]>;

interface StartState {
  screen: 'start';
}

interface QuestionState {
  screen: 'questions';
  scenarioId: string | null;
  answers: AnswerMap;
  step: number;
}

interface ResultState {
  screen: 'results';
  scenarioId: string | null;
  answers: AnswerMap;
}

type AppState = StartState | QuestionState | ResultState;

const TRACE_LABEL: Record<TraceEntry['kind'], string> = {
  baseline: 'Starting point',
  selection: 'Answer',
  unknown: 'Not sure',
  unanswered: 'Unanswered',
  unrecognized: 'Unrecognized',
  'hold-flag': 'High-impact flag',
  clamp: 'Limit',
  decision: 'Recommendation rule',
};

export function mount(root: HTMLElement, rubric: Rubric, scenarios: readonly Scenario[]): void {
  let state: AppState = { screen: 'start' };

  const render = (focusTarget: 'step' | 'results' | null): void => {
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
    const footer = el('footer', { className: 'site-footer' }, el('div', { className: 'wrap' },
      el('p', {
        text: 'Fictional scenarios. Educational output, not professional, legal, or compliance advice. Selections stay in this tab and are not saved.',
      }),
    ));
    root.replaceChildren(header, main, footer);
    document.title = titleFor(state, rubric);
    if (focusTarget === 'step') {
      document.getElementById('step-title')?.focus();
    } else if (focusTarget === 'results') {
      document.getElementById('rec-title')?.focus();
    }
  };

  const go = (next: AppState, focusTarget: 'step' | 'results' | null): void => {
    state = next;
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
    if (action === 'restart') {
      go({ screen: 'start' }, null);
      return;
    }
    if (action === 'print') {
      window.print();
      return;
    }
    if (action === 'trace') {
      const body = document.getElementById('trace-body');
      if (!body) return;
      const open = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', open ? 'false' : 'true');
      button.textContent = open ? button.dataset.closedLabel ?? 'Show the rule trace' : 'Hide the rule trace';
      body.classList.toggle('is-open', !open);
    }
  });

  root.addEventListener('change', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || state.screen !== 'questions') return;
    const criterion = rubric.criteria[state.step];
    if (!criterion || input.name !== criterion.id) return;
    if (criterion.input === 'single') {
      if (input.checked) state.answers[criterion.id] = input.value;
    } else {
      syncMulti(criterion, input, state.answers);
    }
    const hint = document.getElementById('q-hint');
    if (hint && hasSelection(state.answers, criterion)) hint.textContent = '';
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
  return 'AI Workflow Readiness';
}

function copyAnswers(answers: Answers): AnswerMap {
  const next: AnswerMap = {};
  for (const [key, value] of Object.entries(answers)) {
    next[key] = typeof value === 'string' ? value : [...value];
  }
  return next;
}

function hasSelection(answers: AnswerMap, criterion: RubricCriterion): boolean {
  const value = answers[criterion.id];
  if (criterion.input === 'single') return typeof value === 'string' && value.length > 0;
  return Array.isArray(value) && value.length > 0;
}

function syncMulti(criterion: RubricCriterion, input: HTMLInputElement, answers: AnswerMap): void {
  const fieldset = input.closest('fieldset');
  if (!fieldset) return;
  const option = criterion.options.find((item) => item.id === input.value);
  if (input.checked && option?.unknown) {
    fieldset.querySelectorAll('input[type="checkbox"]').forEach((node) => {
      if (node instanceof HTMLInputElement && node !== input) node.checked = false;
    });
  } else if (input.checked) {
    fieldset.querySelectorAll('input[type="checkbox"]').forEach((node) => {
      if (!(node instanceof HTMLInputElement) || node === input || !node.checked) return;
      const match = criterion.options.find((item) => item.id === node.value);
      if (match?.unknown) node.checked = false;
    });
  }
  const selected: string[] = [];
  fieldset.querySelectorAll('input[type="checkbox"]').forEach((node) => {
    if (node instanceof HTMLInputElement && node.checked) selected.push(node.value);
  });
  if (selected.length === 0) delete answers[criterion.id];
  else answers[criterion.id] = selected;
}

function renderStart(main: HTMLElement, rubric: Rubric, scenarios: readonly Scenario[]): void {
  main.append(
    el('h2', { text: 'Choose a fictional workflow' }),
    el('p', {
      text: 'Pick a made-up example, or start blank and answer each question yourself. This page does not review a real business, store answers, or call a model.',
    }),
    el('p', {
      text: 'Use Tab to move, the arrow keys or Space to select, and Enter to continue.',
    }),
    el('ol', { className: 'scenario-list' }, ...scenarios.map((scenario) => {
      const button = el('button', {
        className: 'scenario',
        attrs: { type: 'button', 'data-action': 'scenario', 'data-scenario-id': scenario.id },
      },
      el('span', { className: 'scenario-business', text: scenario.business }),
      el('span', { className: 'scenario-family', text: scenario.family }),
      el('span', { className: 'scenario-title', text: scenario.title }));
      return el('li', {}, button);
    })),
    el('button', {
      className: 'text-button',
      text: 'Start with a blank workflow',
      attrs: { type: 'button', 'data-action': 'blank' },
    }),
    el('p', {
      className: 'fine',
      text: `Rubric ${rubric.version}. ${rubric.criteria.length} questions. Scores stay separate.`,
    }),
  );
}

function renderQuestions(main: HTMLElement, rubric: Rubric, state: QuestionState): void {
  const criterion = rubric.criteria[state.step];
  if (!criterion) return;
  const scenario = state.scenarioId ? scenarioById(state.scenarioId) : undefined;
  const heading = scenario ? scenario.business : 'Blank workflow';
  const intro: Node[] = [
    el('p', {
      className: 'eyebrow',
      text: scenario ? `Fictional example · ${scenario.family}` : 'Your selections',
    }),
    el('h2', { text: heading, attrs: { id: 'step-title', tabindex: '-1' } }),
  ];
  if (scenario) intro.push(el('p', { text: scenario.summary }));
  const last = state.step + 1 === rubric.criteria.length;
  const progressLabel = `Question ${state.step + 1} of ${rubric.criteria.length}`;
  const choices = criterion.options.map((option) => {
    const input = el('input', {
      attrs: {
        type: criterion.input === 'multi' ? 'checkbox' : 'radio',
        name: criterion.id,
        value: option.id,
      },
    });
    const current = state.answers[criterion.id];
    if (typeof current === 'string') input.checked = current === option.id;
    if (Array.isArray(current)) input.checked = current.includes(option.id);
    return el('label', { className: 'choice' }, input, el('span', { text: option.label }));
  });
  const nav = el('div', { className: 'nav' });
  if (state.step > 0) {
    nav.append(el('button', {
      className: 'secondary',
      text: 'Back',
      attrs: { type: 'button', 'data-action': 'back' },
    }));
  }
  nav.append(el('button', {
    text: last ? 'See scores' : 'Next',
    attrs: { type: 'button', 'data-action': 'next' },
  }));
  main.append(
    ...intro,
    el('p', { className: 'progress-label', attrs: { id: 'progress-label' }, text: progressLabel }),
    el('progress', {
      attrs: {
        id: 'step-progress',
        max: String(rubric.criteria.length),
        value: String(state.step + 1),
        'aria-labelledby': 'progress-label',
      },
    }),
    el('fieldset', { attrs: { id: 'question', tabindex: '-1', 'aria-describedby': 'q-help q-hint' } },
      el('legend', { text: criterion.prompt }),
      el('p', { className: 'help', attrs: { id: 'q-help' }, text: criterion.help }),
      el('div', { className: 'choice-list' }, ...choices),
      el('p', { className: 'hint', attrs: { id: 'q-hint', role: 'status' } }),
    ),
    nav,
    el('button', {
      className: 'text-button',
      text: 'Choose another workflow',
      attrs: { type: 'button', 'data-action': 'restart' },
    }),
  );
}

function renderResults(main: HTMLElement, rubric: Rubric, state: ResultState): void {
  const scenario = state.scenarioId ? scenarioById(state.scenarioId) : undefined;
  const result = evaluate(rubric, state.answers);
  const copy = rubric.recommendationCopy[result.recommendation];
  const traceLabel = `Show the rule trace (${result.trace.length} lines)`;
  const screen = el('div', { className: 'screen-results' },
    scenario
      ? el('p', { className: 'eyebrow', text: `Fictional example · ${scenario.family}` })
      : el('p', { className: 'eyebrow', text: 'Your selections' }),
    el('p', { className: 'result-name', text: scenario ? scenario.business : 'Blank workflow' }),
    el('section', { attrs: { 'aria-labelledby': 'rec-title' } },
      el('h2', { text: 'Recommendation', attrs: { id: 'rec-title', tabindex: '-1' } }),
      el('p', {
        className: `rec rec-${result.recommendation.toLowerCase()}`,
        text: copy.title,
        attrs: { 'data-recommendation': result.recommendation },
      }),
      el('p', { text: result.decision.why }),
      el('p', { text: copy.summary }),
      el('p', { text: copy.nextAction, attrs: { id: 'next-action' } }),
    ),
    el('section', { attrs: { 'aria-labelledby': 'scores-title' } },
      el('h2', { text: 'Three separate scores', attrs: { id: 'scores-title' } }),
      el('p', { text: 'Opportunity, readiness, and risk are not added together and not averaged.' }),
      el('div', { className: 'scores' }, ...SCORE_NAMES.map((score) => scoreCard(rubric, result, score))),
    ),
    el('section', { className: 'trace', attrs: { 'aria-labelledby': 'why-title' } },
      el('h2', { text: 'Why these results', attrs: { id: 'why-title' } }),
      el('button', {
        className: 'secondary no-print',
        text: traceLabel,
        attrs: {
          type: 'button',
          'data-action': 'trace',
          'data-closed-label': traceLabel,
          'aria-expanded': 'false',
          'aria-controls': 'trace-body',
        },
      }),
      el('div', { className: 'trace-body', attrs: { id: 'trace-body' } },
        el('ol', {}, ...result.trace.map((entry) => traceItem(rubric, entry))),
      ),
    ),
    el('div', { className: 'nav no-print' },
      el('button', {
        className: 'secondary',
        text: 'Print summary',
        attrs: { type: 'button', 'data-action': 'print' },
      }),
      el('button', {
        className: 'secondary',
        text: 'Review answers',
        attrs: { type: 'button', 'data-action': 'review' },
      }),
      el('button', {
        text: 'Choose another workflow',
        attrs: { type: 'button', 'data-action': 'restart' },
      }),
    ),
  );
  main.append(renderPrintSheet(rubric, scenario, result), screen);
}

function localDateStamp(): string {
  return new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function briefWhy(text: string): string {
  const match = /^[\s\S]*?[.!?](?:\s|$)/.exec(text);
  return (match ? match[0] : text).trim();
}

function summaryLines(rubric: Rubric, result: Evaluation): string[] {
  const lines: string[] = [];
  for (const entry of result.trace) {
    if (entry.kind === 'hold-flag') lines.push(briefWhy(entry.why));
  }
  const ranked = result.trace
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.kind === 'selection' || entry.kind === 'unknown' || entry.kind === 'unanswered')
    .filter(({ entry }) => entry.contribution !== 0)
    .sort((a, b) => Math.abs(b.entry.contribution) - Math.abs(a.entry.contribution) || a.index - b.index)
    .slice(0, 3)
    .sort((a, b) => a.index - b.index);
  for (const { entry } of ranked) {
    const scoreTitle = entry.score ? rubric.scoreCopy[entry.score].title : '';
    const amount = entry.score
      ? `${scoreTitle} ${entry.contribution > 0 ? `+${entry.contribution}` : entry.contribution}. `
      : '';
    lines.push(`${amount}${briefWhy(entry.why)}`);
  }
  return lines;
}

function renderPrintSheet(
  rubric: Rubric,
  scenario: Scenario | undefined,
  result: Evaluation,
): HTMLElement {
  const copy = rubric.recommendationCopy[result.recommendation];
  const sheet = el('article', {
    className: 'print-sheet',
    attrs: { id: 'print-summary', 'aria-labelledby': 'print-title' },
  },
  el('p', { className: 'print-kicker', text: 'Educational demo' }),
  el('h1', { text: 'AI Workflow Readiness', attrs: { id: 'print-title' } }),
  el('h2', { text: scenario ? scenario.business : 'Blank workflow', attrs: { id: 'print-scenario' } }),
  el('p', { text: localDateStamp(), attrs: { id: 'print-date' } }),
  el('h2', { text: 'Recommendation' }),
  el('p', {
    className: `rec rec-${result.recommendation.toLowerCase()}`,
    text: copy.title,
  }),
  el('p', { text: result.decision.why }),
  el('p', { text: copy.nextAction, attrs: { id: 'print-next-action' } }),
  el('h2', { text: 'Three separate scores' }),
  el('ul', { className: 'print-scores' }, ...SCORE_NAMES.map((score) => {
    const block = result[score];
    return el('li', { className: 'print-score' },
      el('span', { className: 'print-score-name', text: rubric.scoreCopy[score].title }),
      el('strong', { text: String(block.score) }),
      el('span', { text: `Band: ${block.band}` }),
    );
  })),
  el('h2', { text: 'Main reasons' }),
  el('ol', { attrs: { id: 'print-reasons' } }, ...summaryLines(rubric, result).map((line) => el('li', { text: line }))),
  );
  if (result.recommendation === 'HOLD') {
    sheet.append(
      el('h2', { text: 'Why this is HOLD', attrs: { id: 'print-hold-title' } }),
      el('p', { text: result.decision.why, attrs: { id: 'print-hold' } }),
    );
  }
  sheet.append(el('p', {
    attrs: { id: 'print-disclaimer' },
    text: 'This is an educational demo and not professional, legal, or compliance advice.',
  }));
  return sheet;
}

function scoreCard(rubric: Rubric, result: Evaluation, score: ScoreName): HTMLElement {
  const block = result[score];
  const copy = rubric.scoreCopy[score];
  const meter = el('meter', {
    text: `${block.score} out of 100`,
    attrs: {
      min: '0',
      max: '100',
      value: String(block.score),
      'aria-label': `${copy.title} score ${block.score} out of 100`,
    },
  });
  return el('article', {
    className: 'score-card',
    attrs: { id: `score-${score}`, 'data-score': String(block.score), 'aria-labelledby': `label-${score}` },
  },
  el('h3', { text: copy.title, attrs: { id: `label-${score}` } }),
  el('p', { className: 'score-value' },
    el('span', { className: 'num', text: String(block.score) }),
    el('span', { className: 'outof', text: ' / 100' }),
  ),
  el('p', { className: 'band', text: `Band: ${block.band}` }),
  meter,
  el('p', { text: copy.summary }));
}

function traceItem(rubric: Rubric, entry: TraceEntry): HTMLElement {
  const scoreTitle = entry.score ? rubric.scoreCopy[entry.score].title : '';
  const amount = entry.score
    ? `${scoreTitle} ${entry.contribution > 0 ? `+${entry.contribution}` : entry.contribution}. `
    : '';
  return el('li', {},
    el('span', { className: 'tag', text: TRACE_LABEL[entry.kind] }),
    el('span', { text: `${amount}${entry.why}` }),
  );
}
