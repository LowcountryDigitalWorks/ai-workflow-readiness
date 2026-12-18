// SPDX-License-Identifier: Apache-2.0

import { compareEvaluations, evaluate, formatChange, holdQuestionIds } from '../engine';
import type { Evaluation, EvaluationComparison, TraceChange, TraceEntry } from '../engine';
import { checklistFor, type PrePilotChecklist } from '../plan/checklist';
import { summaryLines, traceAmount } from '../plan/summary';
import type { Rubric, RubricCriterion, ScoreName } from '../rubric/types';
import { SCORE_NAMES } from '../rubric/types';
import { scenarioById, type Scenario } from '../scenarios/scenarios';
import { el } from './dom';
import { changedCriterionIds, type AnswerMap, type CompareState, type QuestionState, type ResultState, type WhatIfState } from './state';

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

const DIFF_LABEL: Record<TraceChange['status'], string> = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
};

export function workflowName(scenarioId: string | null): string {
  return scenarioById(scenarioId ?? '')?.business ?? 'Blank workflow';
}

function localDateStamp(): string {
  return new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function recommendationShift(comparison: EvaluationComparison): string {
  if (comparison.baselineRecommendation === comparison.currentRecommendation) {
    return `Recommendation: ${comparison.currentRecommendation}, unchanged`;
  }
  return `Recommendation: ${comparison.baselineRecommendation} to ${comparison.currentRecommendation}`;
}

function deltaSentence(rubric: Rubric, comparison: EvaluationComparison): string {
  const parts = comparison.scores.map((score) => {
    const title = rubric.scoreCopy[score.score].title;
    return `${title} ${score.baseline} to ${score.current} (${formatChange(score.delta)})`;
  });
  return `What changed from the baseline: ${parts.join('. ')}. ${recommendationShift(comparison)}.`;
}

function choiceControls(criterion: RubricCriterion, answers: AnswerMap): HTMLElement[] {
  return criterion.options.map((option) => {
    const input = el('input', {
      attrs: {
        type: criterion.input === 'multi' ? 'checkbox' : 'radio',
        name: criterion.id,
        value: option.id,
      },
    });
    const current = answers[criterion.id];
    if (typeof current === 'string') input.checked = current === option.id;
    if (Array.isArray(current)) input.checked = current.includes(option.id);
    return el('label', { className: 'choice' }, input, el('span', { text: option.label }));
  });
}

function holdJumps(rubric: Rubric, evaluation: Evaluation, scenarioId: string | null): HTMLElement | null {
  if (evaluation.recommendation !== 'HOLD') return null;
  const ids = holdQuestionIds(evaluation);
  if (ids.length === 0) return null;
  const buttons = ids.map((id) => {
    const prompt = rubric.criteria.find((item) => item.id === id)?.prompt ?? id;
    const attrs: Record<string, string> = {
      type: 'button',
      'data-action': 'open-question',
      'data-criterion-id': id,
      'aria-label': `Open the question that forced HOLD: ${prompt}`,
    };
    if (scenarioId) attrs['data-scenario-id'] = scenarioId;
    return el('button', { className: 'secondary', text: prompt, attrs });
  });
  return el('div', { className: 'hold-jumps' },
    el('p', { text: 'Open the question that forced this HOLD.' }),
    ...buttons,
  );
}

function openQuestionButton(rubric: Rubric, entry: TraceEntry, scenarioId: string | null): HTMLButtonElement | null {
  if (!entry.criterionId) return null;
  const criterion = rubric.criteria.find((item) => item.id === entry.criterionId);
  const prompt = criterion?.prompt ?? entry.criterionId;
  const score = entry.score ? rubric.scoreCopy[entry.score].title : 'note';
  const option = criterion?.options.find((item) => item.id === entry.optionId);
  const which = option?.label ?? TRACE_LABEL[entry.kind];
  const attrs: Record<string, string> = {
    type: 'button',
    'data-action': 'open-question',
    'data-criterion-id': entry.criterionId,
    'aria-label': `Open this question: ${prompt}. ${which}. ${score} ${entry.contribution}`,
  };
  if (scenarioId) attrs['data-scenario-id'] = scenarioId;
  return el('button', {
    className: 'text-button',
    text: 'Open this question',
    attrs,
  });
}

function traceItem(rubric: Rubric, entry: TraceEntry, scenarioId: string | null, evaluation: Evaluation): HTMLElement {
  const button = openQuestionButton(rubric, entry, scenarioId);
  const item = el('li', {},
    el('span', { className: 'tag', text: TRACE_LABEL[entry.kind] }),
    el('span', { text: `${traceAmount(rubric, entry)}${entry.why}` }),
  );
  if (button) item.append(button);
  if (entry.kind === 'decision') {
    for (const id of holdQuestionIds(evaluation)) {
      const prompt = rubric.criteria.find((criterion) => criterion.id === id)?.prompt ?? id;
      const attrs: Record<string, string> = {
        type: 'button',
        'data-action': 'open-question',
        'data-criterion-id': id,
        'aria-label': `Open this question: ${prompt}`,
      };
      if (scenarioId) attrs['data-scenario-id'] = scenarioId;
      item.append(el('button', { className: 'text-button', text: 'Open this question', attrs }));
    }
  }
  return item;
}

function decisionJumps(rubric: Rubric, evaluation: Evaluation, scenarioId: string | null): HTMLElement[] {
  if (evaluation.recommendation !== 'HOLD') return [];
  const block = holdJumps(rubric, evaluation, scenarioId);
  return block ? [block] : [];
}

export function renderStart(main: HTMLElement, rubric: Rubric, scenarios: readonly Scenario[]): void {
  main.append(
    el('h2', { text: 'Choose a fictional workflow' }),
    el('p', {
      text: 'Pick a made-up example, or start blank and answer each question yourself. You can also compare two examples. This page does not review a real business, store answers, or call a model.',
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
      className: 'secondary',
      text: 'Compare two scenarios',
      attrs: { type: 'button', 'data-action': 'compare' },
    }),
    el('button', {
      className: 'text-button',
      text: 'Start with a blank workflow',
      attrs: { type: 'button', 'data-action': 'blank' },
    }),
    el('p', {
      className: 'fine',
      text: `Rubric ${rubric.version}. ${rubric.criteria.length} questions. ${scenarios.length} fictional workflows. Scores stay separate.`,
    }),
  );
}

export function renderQuestions(main: HTMLElement, rubric: Rubric, state: QuestionState): void {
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
      el('div', { className: 'choice-list' }, ...choiceControls(criterion, state.answers)),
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

function checklistList(
  checklist: PrePilotChecklist,
  ids: { list: string; oversight: string; approval: string; fallback: string },
): HTMLElement {
  return el('ul', { className: 'checklist', attrs: { id: ids.list } },
    el('li', { text: checklist.oversight, attrs: { id: ids.oversight } }),
    el('li', { text: checklist.approvalOwner, attrs: { id: ids.approval } }),
    el('li', { text: checklist.fallback, attrs: { id: ids.fallback } }),
  );
}

const PRINT_CHECKLIST_IDS = {
  list: 'print-checklist',
  oversight: 'print-oversight',
  approval: 'print-approval',
  fallback: 'print-fallback',
};

const SCREEN_CHECKLIST_IDS = {
  list: 'checklist',
  oversight: 'checklist-oversight',
  approval: 'checklist-approval',
  fallback: 'checklist-fallback',
};

function renderPrintSheet(
  rubric: Rubric,
  scenario: Scenario | undefined,
  result: Evaluation,
  answers: AnswerMap,
  deltaNote: string | null,
): HTMLElement {
  const copy = rubric.recommendationCopy[result.recommendation];
  const checklist = checklistFor(rubric, answers, result);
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
  el('h2', { text: 'Pre-pilot checklist' }),
  checklistList(checklist, PRINT_CHECKLIST_IDS),
  );
  if (result.recommendation === 'HOLD') {
    sheet.append(
      el('h2', { text: 'Why this is HOLD', attrs: { id: 'print-hold-title' } }),
      el('p', { text: result.decision.why, attrs: { id: 'print-hold' } }),
    );
  }
  if (deltaNote) sheet.append(el('p', { text: deltaNote, attrs: { id: 'print-delta' } }));
  sheet.append(el('p', {
    attrs: { id: 'print-disclaimer' },
    text: 'This is an educational demo and not professional, legal, or compliance advice.',
  }));
  return sheet;
}

function actionButton(text: string, action: string, secondary = true): HTMLButtonElement {
  return el('button', {
    className: secondary ? 'secondary' : undefined,
    text,
    attrs: { type: 'button', 'data-action': action },
  });
}

function traceToggle(count: number): HTMLButtonElement {
  const traceLabel = `Show the rule trace (${count} lines)`;
  return el('button', {
    className: 'secondary no-print',
    text: traceLabel,
    attrs: {
      type: 'button',
      'data-action': 'trace',
      'data-closed-label': traceLabel,
      'data-open-label': 'Hide the rule trace',
      'aria-expanded': 'false',
      'aria-controls': 'trace-body',
    },
  });
}

export function renderResults(main: HTMLElement, rubric: Rubric, state: ResultState): void {
  const scenario = state.scenarioId ? scenarioById(state.scenarioId) : undefined;
  const result = evaluate(rubric, state.answers);
  const copy = rubric.recommendationCopy[result.recommendation];
  const checklist = checklistFor(rubric, state.answers, result);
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
      ...decisionJumps(rubric, result, null),
      el('p', { text: copy.summary }),
      el('p', { text: copy.nextAction, attrs: { id: 'next-action' } }),
    ),
    el('section', { attrs: { 'aria-labelledby': 'scores-title' } },
      el('h2', { text: 'Three separate scores', attrs: { id: 'scores-title' } }),
      el('p', { text: 'Opportunity, readiness, and risk are not added together and not averaged.' }),
      el('div', { className: 'scores' }, ...SCORE_NAMES.map((score) => scoreCard(rubric, result, score))),
    ),
    el('section', { attrs: { 'aria-labelledby': 'checklist-title' } },
      el('h2', { text: 'Pre-pilot checklist', attrs: { id: 'checklist-title' } }),
      el('p', { text: 'These three lines come from the selections. They are a classroom checklist, not a sign-off.' }),
      checklistList(checklist, SCREEN_CHECKLIST_IDS),
    ),
    el('section', { className: 'trace', attrs: { 'aria-labelledby': 'why-title' } },
      el('h2', { text: 'Why these results', attrs: { id: 'why-title' } }),
      traceToggle(result.trace.length),
      el('div', { className: 'trace-body', attrs: { id: 'trace-body' } },
        el('ol', {}, ...result.trace.map((entry) => traceItem(rubric, entry, null, result))),
      ),
    ),
    el('div', { className: 'nav no-print' },
      actionButton('Print summary', 'print'),
      actionButton('Download Markdown', 'download-md'),
      actionButton('Download JSON', 'download-json'),
      actionButton('Try a what-if', 'what-if'),
      actionButton('Compare two scenarios', 'compare'),
      actionButton('Review answers', 'review'),
      actionButton('Choose another workflow', 'restart', false),
    ),
  );
  main.append(renderPrintSheet(rubric, scenario, result, state.answers, null), screen);
}

function renderDelta(rubric: Rubric, comparison: EvaluationComparison): HTMLElement {
  const cards = comparison.scores.map((score) => {
    const title = rubric.scoreCopy[score.score].title;
    const band = score.baselineBand === score.currentBand
      ? `Band: ${score.currentBand}`
      : `Band: ${score.baselineBand} to ${score.currentBand}`;
    return el('article', {
      className: 'score-card',
      attrs: {
        'data-delta': score.score,
        'data-baseline': String(score.baseline),
        'data-current': String(score.current),
        'data-change': String(score.delta),
      },
    },
    el('h3', { text: title }),
    el('p', { className: 'score-value', text: `${score.baseline} to ${score.current}` }),
    el('p', { className: 'band', text: formatChange(score.delta) }),
    el('p', { text: band }));
  });
  return el('section', { attrs: { 'aria-labelledby': 'delta-title' } },
    el('h2', { text: 'What changed', attrs: { id: 'delta-title' } }),
    el('div', { attrs: { id: 'delta-live', role: 'status' } },
      el('p', { text: 'Each score is compared on its own. The three scores are not added together and not averaged.' }),
      el('div', { className: 'scores' }, ...cards),
      el('p', { attrs: { id: 'delta-recommendation' }, text: recommendationShift(comparison) }),
    ),
  );
}

function renderDiff(
  rubric: Rubric,
  changes: TraceChange[],
  scenarioFor: (change: TraceChange) => string | null,
  hold: { ids: readonly string[]; scenarioId: string | null },
): HTMLElement {
  const section = el('section', { className: 'trace', attrs: { 'aria-labelledby': 'diff-title' } },
    el('h2', { text: 'Rule differences', attrs: { id: 'diff-title' } }),
  );
  if (changes.length === 0) {
    section.append(el('p', { attrs: { id: 'diff-body' }, text: 'No rule differences.' }));
    return section;
  }
  const label = `Show rule differences (${changes.length})`;
  section.append(
    el('button', {
      className: 'secondary no-print',
      text: label,
      attrs: {
        type: 'button',
        'data-action': 'trace',
        'data-closed-label': label,
        'data-open-label': 'Hide rule differences',
        'aria-expanded': 'false',
        'aria-controls': 'diff-body',
      },
    }),
    el('div', { className: 'trace-body', attrs: { id: 'diff-body' } },
      el('ol', {}, ...changes.map((change) => {
        const entry = change.current ?? change.baseline;
        const item = el('li', {},
          el('span', { className: 'tag', text: DIFF_LABEL[change.status] }),
          el('span', { text: entry ? `${traceAmount(rubric, entry)}${entry.why}` : change.ruleId }),
        );
        if (entry) {
          const button = openQuestionButton(rubric, entry, scenarioFor(change));
          if (button) item.append(button);
          if (entry.kind === 'decision' && change.status !== 'removed') {
            for (const id of hold.ids) {
              const prompt = rubric.criteria.find((criterion) => criterion.id === id)?.prompt ?? id;
              const attrs: Record<string, string> = {
                type: 'button',
                'data-action': 'open-question',
                'data-criterion-id': id,
                'aria-label': `Open this question: ${prompt}`,
              };
              if (hold.scenarioId) attrs['data-scenario-id'] = hold.scenarioId;
              item.append(el('button', { className: 'text-button', text: 'Open this question', attrs }));
            }
          }
        }
        return item;
      })),
    ),
  );
  return section;
}

export function renderWhatIf(main: HTMLElement, rubric: Rubric, state: WhatIfState): void {
  const scenario = state.scenarioId ? scenarioById(state.scenarioId) : undefined;
  const criterion = rubric.criteria.find((item) => item.id === state.criterionId) ?? rubric.criteria[0];
  if (!criterion) return;
  const baseline = evaluate(rubric, state.baseline);
  const current = evaluate(rubric, state.draft);
  const comparison = compareEvaluations(baseline, current);
  const changed = changedCriterionIds(rubric, state.baseline, state.draft);
  const differs = changed.includes(criterion.id)
    ? 'This answer differs from the baseline.'
    : 'This answer matches the baseline.';
  const select = el('select', {
    attrs: { id: 'what-if-question', 'data-action': 'what-if-question' },
  }, ...rubric.criteria.map((item) => el('option', {
    text: item.prompt,
    attrs: { value: item.id },
  })));
  select.value = criterion.id;
  const nav = el('div', { className: 'nav no-print' });
  if (changed.includes(criterion.id)) nav.append(actionButton('Restore this question', 'restore-question'));
  nav.append(
    actionButton('Restore all answers', 'restore-all'),
    actionButton('Use these selections', 'use-draft', false),
    actionButton('Back to baseline scores', 'back-baseline'),
    actionButton('Print summary', 'print'),
    actionButton('Download Markdown', 'download-md'),
    actionButton('Download JSON', 'download-json'),
    actionButton('Choose another workflow', 'restart'),
  );
  const changedBlock = changed.length === 0
    ? el('p', { attrs: { id: 'changed-questions' }, text: 'No selections differ from the baseline yet.' })
    : el('ul', { attrs: { id: 'changed-questions' } }, ...changed.map((id) => {
      const prompt = rubric.criteria.find((item) => item.id === id)?.prompt ?? id;
      return el('li', {}, el('button', {
        className: 'text-button',
        text: prompt,
        attrs: {
          type: 'button',
          'data-action': 'open-question',
          'data-criterion-id': id,
          'aria-label': `Show the changed question: ${prompt}`,
        },
      }));
    }));
  const screen = el('div', { className: 'screen-results' },
    el('p', { className: 'eyebrow', text: 'What-if' }),
    el('h2', {
      text: scenario ? scenario.business : 'Blank workflow',
      attrs: { id: 'step-title', tabindex: '-1' },
    }),
    el('p', {
      text: 'The baseline stays fixed. Change a selection to see how the three scores, the recommendation, and the rules move.',
    }),
    renderDelta(rubric, comparison),
    el('label', { className: 'select-field' },
      el('span', { text: 'Question to change' }),
      select,
    ),
    el('fieldset', { attrs: { id: 'question', tabindex: '-1', 'aria-describedby': 'change-note q-help' } },
      el('legend', { text: criterion.prompt }),
      el('p', { className: 'help', attrs: { id: 'q-help' }, text: criterion.help }),
      el('div', { className: 'choice-list' }, ...choiceControls(criterion, state.draft)),
      el('p', { attrs: { id: 'change-note' }, text: differs }),
    ),
    el('h2', { text: 'Selections that differ' }),
    changedBlock,
    renderDiff(rubric, comparison.traceChanges, () => null, {
      ids: holdQuestionIds(current),
      scenarioId: null,
    }),
    nav,
  );
  const note = comparison.traceChanges.length === 0 && comparison.scores.every((score) => score.delta === 0)
    ? null
    : deltaSentence(rubric, comparison);
  main.append(
    renderPrintSheet(rubric, scenario, current, state.draft, note),
    screen,
  );
}

function scenarioSelect(id: string, action: string, selected: string, scenarios: readonly Scenario[]): HTMLSelectElement {
  const select = el('select', {
    attrs: { id, 'data-action': action },
  }, ...scenarios.map((scenario) => el('option', {
    text: `${scenario.business} — ${scenario.title}`,
    attrs: { value: scenario.id },
  })));
  select.value = selected;
  return select;
}

function sideScoreList(rubric: Rubric, result: Evaluation): HTMLElement {
  return el('ul', { className: 'side-scores' }, ...SCORE_NAMES.map((score) => {
    const block = result[score];
    return el('li', {
      text: `${rubric.scoreCopy[score].title} ${block.score}, band ${block.band}`,
      attrs: { 'data-side-score': score, 'data-value': String(block.score) },
    });
  }));
}

export function renderCompare(main: HTMLElement, rubric: Rubric, scenarios: readonly Scenario[], state: CompareState): void {
  const left = scenarioById(state.leftId);
  const right = scenarioById(state.rightId);
  const picker = el('div', { className: 'compare-pickers' },
    el('label', { className: 'select-field' },
      el('span', { text: 'Baseline scenario' }),
      scenarioSelect('compare-left', 'compare-left', state.leftId, scenarios),
    ),
    el('label', { className: 'select-field' },
      el('span', { text: 'Comparison scenario' }),
      scenarioSelect('compare-right', 'compare-right', state.rightId, scenarios),
    ),
  );
  const screen = el('div', { className: 'screen-compare' },
    el('h2', { text: 'Compare two scenarios', attrs: { id: 'compare-title', tabindex: '-1' } }),
    el('p', {
      text: 'Two fictional examples, side by side. Change is the comparison minus the baseline. Opportunity, readiness, and risk stay on their own rows and are not added together.',
    }),
    picker,
  );
  if (!left || !right) {
    screen.append(el('p', { text: 'Choose a fictional scenario on each side.' }));
  } else {
    const baseline = evaluate(rubric, left.answers);
    const current = evaluate(rubric, right.answers);
    const comparison = compareEvaluations(baseline, current);
    const leftCopy = rubric.recommendationCopy[baseline.recommendation];
    const rightCopy = rubric.recommendationCopy[current.recommendation];
    screen.append(
      el('div', { className: 'compare-grid' },
        el('section', { className: 'side', attrs: { 'data-side': 'baseline', 'aria-labelledby': 'side-baseline-title' } },
          el('p', { className: 'eyebrow', text: 'Baseline' }),
          el('h3', { text: left.business, attrs: { id: 'side-baseline-title' } }),
          el('p', { text: left.title }),
          el('p', {
            className: `rec rec-${baseline.recommendation.toLowerCase()}`,
            text: leftCopy.title,
            attrs: { 'data-recommendation': baseline.recommendation },
          }),
          sideScoreList(rubric, baseline),
          el('p', { text: baseline.decision.why }),
          ...decisionJumps(rubric, baseline, left.id),
        ),
        el('section', { className: 'side', attrs: { 'data-side': 'comparison', 'aria-labelledby': 'side-comparison-title' } },
          el('p', { className: 'eyebrow', text: 'Comparison' }),
          el('h3', { text: right.business, attrs: { id: 'side-comparison-title' } }),
          el('p', { text: right.title }),
          el('p', {
            className: `rec rec-${current.recommendation.toLowerCase()}`,
            text: rightCopy.title,
            attrs: { 'data-recommendation': current.recommendation },
          }),
          sideScoreList(rubric, current),
          el('p', { text: current.decision.why }),
          ...decisionJumps(rubric, current, right.id),
        ),
      ),
      renderDelta(rubric, comparison),
      renderDiff(rubric, comparison.traceChanges, (change) => (
        change.status === 'removed' ? left.id : right.id
      ), {
        ids: holdQuestionIds(current),
        scenarioId: right.id,
      }),
    );
  }
  screen.append(el('div', { className: 'nav' },
    actionButton('Download Markdown', 'download-md'),
    actionButton('Download JSON', 'download-json'),
    actionButton('Choose another workflow', 'restart', false),
  ));
  main.append(screen);
}
