// SPDX-License-Identifier: Apache-2.0

import { compareEvaluations, evaluate, formatChange, fragilityChecks, holdQuestionIds, holdStepNote, pathForward } from '../engine';
import type { Evaluation, EvaluationComparison, FragilityCheck, PathStep, SensitivityMove, TraceChange, TraceEntry } from '../engine';
import { decisionMargins } from '../plan/margin';
import { checklistFor, type PrePilotChecklist } from '../plan/checklist';
import { completionCounts, nextUnansweredIndex } from '../plan/progress';
import { summaryLines, traceAmount } from '../plan/summary';
import type { Rubric, RubricCriterion, ScoreName } from '../rubric/types';
import { SCORE_NAMES } from '../rubric/types';
import { compareLessonCaption } from '../plan/lesson';
import { compareBrief, type CompareBrief, type CompareBriefSide } from '../plan/compare-brief';
import { explorerCatalog } from '../plan/explorer';
import { SUMMARY_DISCLAIMER } from '../plan/summary';
import {
  COMPARE_PRESETS,
  comparePresetFor,
  scenarioById,
  scenariosForWorkType,
  WORK_TYPES,
  workTypeCounts,
  workTypeSlug,
  type Scenario,
  type WorkTypeFilter,
} from '../scenarios/scenarios';
import { el } from './dom';
import { queueButton } from './portfolio';
import { thresholdScale } from './threshold';
import { changedCriterionIds, type AnswerMap, type CompareSideSnapshot, type CompareState, type QuestionState, type QueueState, type ResultState, type WhatIfState, type WorkflowSource } from './state';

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

export function selectionHeading(scenarioId: string | null, source: WorkflowSource | undefined): string {
  if (source === 'shared-edited') return 'Edited shared workflow';
  if (source === 'loaded') return 'Loaded selections';
  if (source === 'shared') return 'Shared selections';
  return workflowName(scenarioId);
}

function sourceEyebrow(source: WorkflowSource | undefined, scenario: Scenario | undefined): string {
  if (source === 'loaded') return 'Selections from a local file';
  if (source === 'shared' || source === 'shared-edited') return 'Selections from this link';
  if (scenario) return `Fictional example · ${scenario.family}`;
  return 'Your selections';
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

function completionBlock(rubric: Rubric, answers: AnswerMap, afterIndex: number): HTMLElement {
  const counts = completionCounts(rubric, answers);
  const next = nextUnansweredIndex(rubric, answers, afterIndex);
  const button = el('button', {
    className: 'secondary',
    text: 'Next unanswered',
    attrs: { type: 'button', id: 'next-unanswered', 'data-action': 'next-unanswered' },
  });
  if (next === null) button.disabled = true;
  return el('div', { className: 'completion' },
    el('p', {
      className: 'progress-label',
      attrs: { id: 'completion-count' },
      text: `${counts.answered} answered, ${counts.blank} blank, ${counts.unknown} not sure`,
    }),
    button,
  );
}

export function loadJsonControl(): HTMLElement {
  return el('div', { className: 'share-box' },
    el('button', {
      className: 'secondary',
      text: 'Load saved JSON',
      attrs: { type: 'button', id: 'load-json', 'data-action': 'load-json' },
    }),
    el('input', {
      attrs: {
        id: 'load-json-file',
        type: 'file',
        accept: '.json,application/json',
        hidden: '',
        tabindex: '-1',
      },
    }),
    el('p', {
      className: 'fine',
      text: 'Reads a JSON summary in this tab. The file is not uploaded.',
    }),
  );
}

export function shareBox(): HTMLElement {
  return el('div', { className: 'share-box' },
    el('button', {
      className: 'secondary',
      text: 'Copy link to selections',
      attrs: { type: 'button', id: 'copy-link', 'data-action': 'copy-link' },
    }),
    el('p', {
      className: 'fine',
      attrs: { id: 'share-note' },
      text: 'This link encodes these selections in the URL. The browser keeps that address in its history. Nothing is written to web storage or sent over the network.',
    }),
    el('p', { className: 'hint', attrs: { id: 'share-status', role: 'status' } }),
  );
}

function optionLabels(criterion: RubricCriterion, ids: readonly string[]): string {
  if (ids.length === 0) return 'unanswered';
  return ids
    .map((id) => criterion.options.find((option) => option.id === id)?.label ?? id)
    .join(', ');
}

function pathPanel(rubric: Rubric, answers: AnswerMap): HTMLElement {
  const path = pathForward(rubric, answers);
  const section = el('section', {
    className: 'path-forward',
    attrs: {
      id: 'path-forward',
      'data-path-mode': path.mode,
      'data-low-risk': path.lowRisk ? 'true' : 'false',
      'data-step-count': String(path.steps.length),
      'aria-labelledby': 'path-title',
    },
  });
  if (path.mode === 'ready' && path.lowRisk) {
    section.append(
      el('h2', { text: 'Ready for bounded pilot', attrs: { id: 'path-title' } }),
      el('p', {
        text: 'This workflow is PROCEED and risk is in the low band. These guardrails are the selections to keep in place for a bounded pilot.',
      }),
      el('ul', { attrs: { id: 'guardrails' } }, ...path.guardrails.map((line) => el('li', { text: line }))),
    );
    return section;
  }
  if (path.mode === 'ready') {
    section.append(
      el('h2', { text: 'PROCEED guardrails', attrs: { id: 'path-title' } }),
      el('p', {
        text: 'This workflow is already PROCEED. Risk is moderate and still meets the bar. These guardrails are the selections to keep in place.',
      }),
      el('ul', { attrs: { id: 'guardrails' } }, ...path.guardrails.map((line) => el('li', { text: line }))),
    );
    return section;
  }
  section.append(el('h2', { text: 'Smallest set of changes', attrs: { id: 'path-title' } }));
  if (path.mode === 'blocked' || path.steps.length === 0 || !path.target) {
    section.append(el('p', {
      attrs: { id: 'path-empty' },
      text: 'No change of up to three selections moves this result to a stronger recommendation. Precedence is unchanged, and the three scores stay separate.',
    }));
    return section;
  }
  const together = path.steps.length === 1
    ? `This selection change is the smallest set that moves ${path.recommendation} to ${path.target}. Each score stays on its own row. Select the step to preview that one change.`
    : `These ${path.steps.length} selection changes act together. They are the smallest set that moves ${path.recommendation} to ${path.target}. Each score stays on its own row. Preview one step to see that change alone, or preview all steps to apply the whole set and see the combined score changes and rule differences.`;
  section.append(el('p', { text: together }));
  if (path.steps.length >= 2) {
    section.append(el('button', {
      className: 'secondary',
      text: 'Preview all steps',
      attrs: { type: 'button', id: 'preview-all-steps', 'data-action': 'preview-all-steps' },
    }));
  }
  section.append(
    el('ol', { attrs: { id: 'path-steps' } }, ...path.steps.map((step) => pathStep(rubric, step))),
  );
  return section;
}

function marginPanel(rubric: Rubric, answers: AnswerMap): HTMLElement {
  const report = decisionMargins(rubric, answers);
  const sensitivity = report.sensitivity;
  const panel = el('details', {
    className: 'margin-panel',
    attrs: {
      id: 'decision-margins',
      open: '',
      'data-decision-step': report.gate.step,
      'data-margin-recommendation': report.recommendation,
      'data-sensitivity': sensitivity.applicable ? 'true' : 'false',
    },
  },
  el('summary', {},
    el('h2', { text: 'Decision margins', attrs: { id: 'decision-margins-title' } }),
  ),
  el('p', {
    attrs: { id: 'decision-gate', 'data-gate': report.gate.title, 'data-step-index': String(report.gate.index) },
    text: report.gate.detail,
  }),
  el('p', { text: 'Each distance belongs to one score. The three scores stay on separate rows.' }),
  el('ul', { attrs: { id: 'margin-scores' } }, ...report.scores.map((score) => el('li', {
    text: `${score.title}. ${score.text}`,
    attrs: {
      'data-margin-score': score.score,
      'data-points': String(score.points),
      'data-relation': score.relation,
      'data-line': String(score.line),
      'data-line-id': score.lineId,
    },
  }))),
  el('h3', { text: 'Closest one-step change', attrs: { id: 'margin-sensitivity-title' } }),
  );
  if (!sensitivity.applicable) {
    panel.append(el('p', {
      attrs: { id: 'margin-sensitivity-empty' },
      text: 'HOLD is the last step on this ladder. Moving one answer by one step cannot downgrade it.',
    }));
    return panel;
  }
  if (sensitivity.moves.length === 0) {
    panel.append(el('p', {
      attrs: { id: 'margin-sensitivity-empty' },
      text: 'No one-step change to a single answer moves these scores closer to a weaker recommendation.',
    }));
    return panel;
  }
  const lead = sensitivity.moves.length === 1
    ? 'This is the single answer that, moved one step, lands closest to a weaker recommendation.'
    : `These ${sensitivity.moves.length} answers, each moved one step, land closest to a weaker recommendation.`;
  panel.append(
    el('p', { text: `${lead} One question each. Each score stays on its own row.` }),
    el('ol', { attrs: { id: 'margin-calls' } }, ...sensitivity.moves.map((move) => marginCall(rubric, move))),
  );
  return panel;
}

function marginCall(rubric: Rubric, move: SensitivityMove): HTMLElement {
  const criterion = rubric.criteria.find((item) => item.id === move.criterionId);
  const prompt = criterion?.prompt ?? move.criterionId;
  const from = criterion ? optionLabels(criterion, move.from) : move.from.join(', ');
  const to = criterion ? optionLabels(criterion, move.to) : move.to.join(', ');
  const outcome = move.downgrades
    ? `This one-step change downgrades ${move.fromRecommendation} to ${move.toRecommendation}.`
    : `The recommendation stays ${move.toRecommendation}. ${slackLabel(move.slackAfter)}`;
  return el('li', {
    className: 'margin-call',
    attrs: {
      'data-margin-criterion': move.criterionId,
      'data-downgrades': move.downgrades ? 'true' : 'false',
      'data-slack': String(move.slackAfter),
      'data-to': move.to.join('+'),
    },
  },
  el('p', { className: 'margin-call-title', text: prompt }),
  el('p', { text: `From ${from} to ${to}.` }),
  el('p', { text: outcome, attrs: { 'data-margin-outcome': move.toRecommendation } }),
  el('ul', { className: 'side-scores' }, ...SCORE_NAMES.map((score) => el('li', {
    text: `${rubric.scoreCopy[score].title} ${move[score].before} to ${move[score].after}`,
    attrs: {
      'data-margin-score-change': score,
      'data-before': String(move[score].before),
      'data-after': String(move[score].after),
    },
  }))),
  );
}

function slackLabel(points: number): string {
  if (points === 1) return '1 point of slack remains before a downgrade.';
  return `${points} points of slack remain before a downgrade.`;
}

function fragilityPanel(rubric: Rubric, answers: AnswerMap): HTMLElement {
  const report = fragilityChecks(rubric, answers);
  const section = el('section', {
    className: 'path-forward',
    attrs: {
      id: 'fragility',
      'data-applicable': report.applicable ? 'true' : 'false',
      'aria-labelledby': 'fragility-title',
    },
  },
  el('h2', { text: 'What could downgrade this?', attrs: { id: 'fragility-title' } }),
  );
  if (!report.applicable) {
    section.append(el('p', {
      attrs: { id: 'fragility-empty' },
      text: `This check lists single selection changes that would weaken PROCEED or PILOT. The recommendation is ${report.recommendation}, so there is no downgrade list.`,
    }));
    return section;
  }
  if (report.checks.length === 0) {
    section.append(el('p', {
      attrs: { id: 'fragility-empty' },
      text: 'No single selection change moves this recommendation to a weaker tier.',
    }));
    return section;
  }
  const lead = report.checks.length === 1
    ? `This change is a single-answer downgrade from ${report.recommendation}`
    : `These ${report.checks.length} changes are single-answer downgrades from ${report.recommendation}`;
  section.append(
    el('p', {
      text: `${lead}, one question each, larger drop first. Each score stays on its own row. Select a change to preview it.`,
    }),
    el('ol', { attrs: { id: 'fragility-checks' } }, ...report.checks.map((check) => fragilityItem(rubric, check))),
  );
  return section;
}

function fragilityItem(rubric: Rubric, check: FragilityCheck): HTMLElement {
  const criterion = rubric.criteria.find((item) => item.id === check.criterionId);
  const prompt = criterion?.prompt ?? check.criterionId;
  const from = criterion ? optionLabels(criterion, check.from) : check.from.join(', ');
  const to = criterion ? optionLabels(criterion, check.to) : check.to.join(', ');
  const label = `Preview this downgrade: ${prompt}. From ${from} to ${to}. Recommendation ${check.fromRecommendation} to ${check.toRecommendation}.`;
  return el('li', {},
    el('button', {
      className: 'secondary',
      text: prompt,
      attrs: {
        type: 'button',
        'data-action': 'preview-step',
        'data-criterion-id': check.criterionId,
        'data-to': check.to.join('+'),
        'aria-label': label,
      },
    }),
    el('p', { text: `From ${from} to ${to}.` }),
    el('p', {
      text: `Recommendation: ${check.fromRecommendation} to ${check.toRecommendation}`,
      attrs: { 'data-fragility-recommendation': check.toRecommendation },
    }),
    el('ul', { className: 'side-scores' }, ...SCORE_NAMES.map((score) => el('li', {
      text: `${rubric.scoreCopy[score].title} ${check[score].before} to ${check[score].after}`,
      attrs: {
        'data-fragility-score': score,
        'data-before': String(check[score].before),
        'data-after': String(check[score].after),
      },
    }))),
  );
}

function pathStep(rubric: Rubric, step: PathStep): HTMLElement {
  const criterion = rubric.criteria.find((item) => item.id === step.criterionId);
  const prompt = criterion?.prompt ?? step.criterionId;
  const from = criterion ? optionLabels(criterion, step.from) : step.from.join(', ');
  const to = criterion ? optionLabels(criterion, step.to) : step.to.join(', ');
  const note = holdStepNote(rubric, step);
  const item = el('li', { className: 'path-step' },
    el('button', {
      className: 'path-card',
      attrs: {
        type: 'button',
        'data-action': 'preview-step',
        'data-criterion-id': step.criterionId,
        'data-to': step.to.join('+'),
      },
    },
    el('span', { className: 'path-card-preview', text: 'Preview this step' }),
    el('span', { className: 'path-card-title', text: prompt }),
    el('span', { text: `From ${from} to ${to}.` })),
  );
  if (note) item.append(el('p', { className: 'path-guardrail', text: note }));
  return item;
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

function holdJumps(
  rubric: Rubric,
  evaluation: Evaluation,
  scenarioId: string | null,
  compareSide?: 'baseline' | 'comparison',
): HTMLElement | null {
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
    if (compareSide) attrs['data-compare-side'] = compareSide;
    return el('button', { className: 'secondary', text: prompt, attrs });
  });
  return el('div', { className: 'hold-jumps' },
    el('p', { text: 'Open the question that forced this HOLD.' }),
    ...buttons,
  );
}

function openQuestionButton(
  rubric: Rubric,
  entry: TraceEntry,
  scenarioId: string | null,
  compareSide?: 'baseline' | 'comparison',
): HTMLButtonElement | null {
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
  if (compareSide) attrs['data-compare-side'] = compareSide;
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

function decisionJumps(
  rubric: Rubric,
  evaluation: Evaluation,
  scenarioId: string | null,
  compareSide?: 'baseline' | 'comparison',
): HTMLElement[] {
  if (evaluation.recommendation !== 'HOLD') return [];
  const block = holdJumps(rubric, evaluation, scenarioId, compareSide);
  return block ? [block] : [];
}

export function renderStart(
  main: HTMLElement,
  rubric: Rubric,
  scenarios: readonly Scenario[],
  filter: WorkTypeFilter,
): void {
  const shown = scenariosForWorkType(scenarios, filter);
  const counts = workTypeCounts(scenarios);
  const questionCount = rubric.criteria.length;
  main.append(
    el('section', {
      className: 'why-scores',
      attrs: { 'aria-labelledby': 'start-title' },
    },
    el('h2', { text: 'Why three scores', attrs: { id: 'start-title', tabindex: '-1' } }),
    el('p', { text: 'Kept separate, never blended.' }),
    el('div', { className: 'scores score-copy' }, ...SCORE_NAMES.map((score) => {
      const copy = rubric.scoreCopy[score];
      return el('article', {
        className: 'score-card',
        attrs: { 'data-score-copy': score, 'aria-labelledby': `why-${score}` },
      },
      el('h3', { text: copy.title, attrs: { id: `why-${score}` } }),
      el('p', { text: copy.summary }));
    })),
    el('button', {
      className: 'text-button',
      text: 'How scoring works',
      attrs: { type: 'button', id: 'why-scoring', 'data-action': 'explorer-bands' },
    }),
    ),
    el('h2', { text: 'Choose a fictional workflow' }),
    el('p', {
      text: 'Pick a made-up example, or start blank and answer each question yourself. This page does not review a real business, write answers to web storage, or call a model.',
    }),
    el('div', { className: 'entry-actions' },
      el('button', {
        text: 'Try a sample workflow',
        attrs: { type: 'button', id: 'try-sample', 'data-action': 'focus-samples' },
      }),
      el('button', {
        className: 'secondary',
        text: 'Score my own workflow (start blank)',
        attrs: { type: 'button', id: 'start-blank', 'data-action': 'blank' },
      }),
    ),
    el('p', {
      className: 'steps-line',
      text: `1. Choose a sample or start blank → 2. Answer ${questionCount} selection questions → 3. Read three scores and a recommendation.`,
    }),
    el('p', {
      className: 'fine',
      text: 'Use Tab to move, the arrow keys or Space to select, and Enter to continue.',
    }),
    el('div', { className: 'nav' },
      el('button', {
        className: 'secondary',
        text: 'Compare two scenarios',
        attrs: { type: 'button', 'data-action': 'compare' },
      }),
    ),
    loadJsonControl(),
    el('section', {
      className: 'compare-presets',
      attrs: { 'aria-labelledby': 'compare-presets-title' },
    },
    el('h3', { text: 'See why the scores stay separate', attrs: { id: 'compare-presets-title' } }),
    el('div', { className: 'preset-list' }, ...COMPARE_PRESETS.map((preset) => el('button', {
      className: 'secondary',
      text: preset.label,
      attrs: {
        type: 'button',
        id: `compare-preset-${preset.id}`,
        'data-action': 'compare-preset',
        'data-preset-id': preset.id,
      },
    }))),
    ),
    el('div', {
      className: 'filter-row',
      attrs: { role: 'group', 'aria-label': 'Work type' },
    },
    filterChip('All', scenarios.length, 'all', filter === 'all'),
    ...WORK_TYPES.map((type) => filterChip(type, counts[type], type, filter === type)),
    ),
    el('p', {
      className: 'fine',
      attrs: { id: 'scenario-count', role: 'status' },
      text: `Showing ${shown.length} of ${scenarios.length}`,
    }),
  );
  if (shown.length === 0) {
    main.append(el('p', {
      attrs: { id: 'scenario-empty', tabindex: '-1' },
      text: 'No sample workflow matches this work type.',
    }));
  } else {
    main.append(el('ol', {
      className: 'scenario-list',
      attrs: { id: 'scenario-list' },
    }, ...shown.map((scenario) => scenarioCard(scenario))));
  }
  main.append(el('p', {
    className: 'fine',
    text: `Rubric ${rubric.version}. ${questionCount} questions. ${scenarios.length} fictional workflows. Scores stay separate.`,
  }));
}

function filterChip(label: string, count: number, value: WorkTypeFilter, pressed: boolean): HTMLButtonElement {
  return el('button', {
    className: 'secondary',
    text: `${label} (${count})`,
    attrs: {
      type: 'button',
      id: `work-filter-${workTypeSlug(value)}`,
      'data-action': 'filter-work',
      'data-work-type': value,
      'aria-pressed': pressed ? 'true' : 'false',
    },
  });
}

function scenarioCard(scenario: Scenario): HTMLElement {
  const button = el('button', {
    className: 'scenario',
    attrs: {
      type: 'button',
      'data-action': 'scenario',
      'data-scenario-id': scenario.id,
      'data-work-type': scenario.workType,
    },
  },
  el('span', { className: 'scenario-business', text: scenario.business }),
  el('span', { className: 'scenario-work', text: scenario.workType }),
  el('span', { className: 'scenario-family', text: scenario.family }),
  el('span', { className: 'scenario-title', text: scenario.title }));
  return el('li', {}, button);
}

export function renderQuestions(main: HTMLElement, rubric: Rubric, state: QuestionState, queue: QueueState): void {
  const criterion = rubric.criteria[state.step];
  if (!criterion) return;
  const scenario = state.scenarioId ? scenarioById(state.scenarioId) : undefined;
  const heading = selectionHeading(state.scenarioId, state.source);
  const intro: Node[] = [
    el('p', { className: 'eyebrow', text: sourceEyebrow(state.source, scenario) }),
    el('h2', { text: heading, attrs: { id: 'step-title', tabindex: '-1' } }),
  ];
  if (scenario && !state.source) intro.push(el('p', { text: scenario.summary }));
  const last = state.step + 1 === rubric.criteria.length;
  const progressLabel = `Question ${state.step + 1} of ${rubric.criteria.length}`;
  const nav = el('div', { className: 'nav nav-sticky' });
  if (state.step > 0) {
    nav.append(el('button', {
      className: 'secondary',
      text: 'Back',
      attrs: { type: 'button', 'data-action': 'back' },
    }));
  }
  nav.append(
    el('button', {
      text: last ? 'See scores' : 'Next',
      attrs: { type: 'button', 'data-action': 'next' },
    }),
    queueButton(queue),
  );
  const counts = completionCounts(rubric, state.answers);
  const next = nextUnansweredIndex(rubric, state.answers, state.step);
  const jump = el('button', {
    className: 'secondary',
    text: 'Next unanswered',
    attrs: { type: 'button', id: 'next-unanswered', 'data-action': 'next-unanswered' },
  });
  if (next === null) jump.disabled = true;
  main.append(
    ...intro,
    el('div', { className: 'progress-row' },
      el('p', { className: 'progress-label', attrs: { id: 'progress-label' }, text: progressLabel }),
      el('p', {
        className: 'progress-label',
        attrs: { id: 'completion-count' },
        text: `${counts.answered} answered, ${counts.blank} blank, ${counts.unknown} not sure`,
      }),
      jump,
    ),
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
    shareBox(),
    el('button', {
      className: 'text-button',
      text: 'Choose another workflow',
      attrs: { type: 'button', 'data-action': 'restart' },
    }),
    nav,
  );
}

function scoreMeter(
  rubric: Rubric,
  scoreName: ScoreName,
  title: string,
  score: number,
  band: string,
  baseline?: number,
  compact = false,
): HTMLElement {
  const meter = el('meter', {
    className: 'sr-only',
    text: `${score} out of 100, ${band} band`,
    attrs: {
      min: '0',
      max: '100',
      value: String(score),
      'data-band': band,
      'aria-label': `${title} score ${score} out of 100`,
      'aria-valuetext': `${title} ${score} out of 100, ${band} band`,
    },
  });
  const fill = el('span', { className: 'meter-fill', attrs: { 'data-value': String(score) } });
  const track = el('div', { className: 'meter-track' },
    el('span', { className: 'zone zone-low' }),
    el('span', { className: 'zone zone-moderate' }),
    el('span', { className: 'zone zone-high' }),
    fill,
  );
  if (baseline !== undefined) {
    track.append(el('span', {
      className: 'meter-tick',
      attrs: { 'data-value': String(baseline), 'data-baseline-tick': 'true' },
    }));
  }
  return el('div', { className: 'meter-block' },
    el('div', { className: 'meter-visual', attrs: { 'aria-hidden': 'true' } },
      track,
      el('div', { className: 'meter-scale' },
        el('span', { text: 'low' }),
        el('span', { text: 'moderate' }),
        el('span', { text: 'high' }),
      ),
    ),
    meter,
    thresholdScale(rubric, scoreName, score, compact),
  );
}

function scoreCard(rubric: Rubric, result: Evaluation, score: ScoreName): HTMLElement {
  const block = result[score];
  const copy = rubric.scoreCopy[score];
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
  scoreMeter(rubric, score, copy.title, block.score, block.band),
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
    ...checklist.guardrails.map((line) => el('li', { className: 'checklist-guardrail', text: line })),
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
  name: string,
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
  el('header', { className: 'print-header' },
    el('p', { className: 'print-kicker', text: 'Educational demo' }),
    el('h1', { text: 'AI Workflow Readiness', attrs: { id: 'print-title' } }),
    el('h2', { text: name, attrs: { id: 'print-scenario' } }),
    el('p', { text: localDateStamp(), attrs: { id: 'print-date' } }),
  ),
  el('section', {},
    el('h2', { text: 'Recommendation' }),
    el('p', {
      className: `rec rec-${result.recommendation.toLowerCase()}`,
      text: copy.title,
    }),
    el('p', { text: result.decision.why, attrs: { id: 'print-why' } }),
    el('p', { text: copy.nextAction, attrs: { id: 'print-next-action' } }),
  ),
  el('section', {},
    el('h2', { text: 'Three separate scores' }),
    el('ul', { className: 'print-scores' }, ...SCORE_NAMES.map((score) => {
      const block = result[score];
      return el('li', { className: 'print-score' },
        el('span', { className: 'print-score-name', text: rubric.scoreCopy[score].title }),
        el('strong', { text: String(block.score) }),
        el('span', { className: 'print-outof', text: '/ 100' }),
        el('span', { className: 'print-band', text: `Band: ${block.band}` }),
      );
    })),
  ),
  el('section', {},
    el('h2', { text: 'Main reasons' }),
    el('ol', { attrs: { id: 'print-reasons' } }, ...summaryLines(rubric, result).map((line) => el('li', { text: line }))),
  ),
  el('section', {},
    el('h2', { text: 'Pre-pilot checklist' }),
    checklistList(checklist, PRINT_CHECKLIST_IDS),
  ),
  );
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

export function renderResults(main: HTMLElement, rubric: Rubric, state: ResultState, queue: QueueState): void {
  const scenario = state.scenarioId ? scenarioById(state.scenarioId) : undefined;
  const name = selectionHeading(state.scenarioId, state.source);
  const result = evaluate(rubric, state.answers);
  const copy = rubric.recommendationCopy[result.recommendation];
  const checklist = checklistFor(rubric, state.answers, result);
  const eyebrow = sourceEyebrow(state.source, scenario);
  const counts = completionCounts(rubric, state.answers);
  const completion = counts.blank > 0 ? completionBlock(rubric, state.answers, -1) : null;
  const screen = el('div', { className: 'screen-results' },
    el('p', { className: 'eyebrow', text: eyebrow }),
    el('h2', { className: 'result-name', text: name }),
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
    ...(completion ? [completion] : []),
    el('section', { attrs: { 'aria-labelledby': 'scores-title' } },
      el('h2', { text: 'Three separate scores', attrs: { id: 'scores-title' } }),
      el('p', { text: 'Opportunity, readiness, and risk are not added together and not averaged.' }),
      el('div', { className: 'scores' }, ...SCORE_NAMES.map((score) => scoreCard(rubric, result, score))),
    ),
    marginPanel(rubric, state.answers),
    pathPanel(rubric, state.answers),
    fragilityPanel(rubric, state.answers),
    el('section', { attrs: { 'aria-labelledby': 'checklist-title' } },
      el('h2', { text: 'Pre-pilot checklist', attrs: { id: 'checklist-title' } }),
      el('p', { text: 'These lines come from the selections. They are a classroom checklist, not a sign-off.' }),
      checklistList(checklist, SCREEN_CHECKLIST_IDS),
    ),
    el('section', { className: 'trace', attrs: { 'aria-labelledby': 'why-title' } },
      el('h2', { text: 'Why these results', attrs: { id: 'why-title' } }),
      traceToggle(result.trace.length),
      el('div', { className: 'trace-body', attrs: { id: 'trace-body' } },
        el('ol', {}, ...result.trace.map((entry) => traceItem(rubric, entry, null, result))),
      ),
    ),
    el('div', { className: 'nav result-actions no-print' },
      el('div', { className: 'nav-primary' },
        actionButton('Try a what-if', 'what-if', false),
      ),
      el('div', { className: 'result-action-groups' },
        el('div', {
          className: 'action-cluster',
          attrs: { role: 'group', 'aria-labelledby': 'export-actions-title' },
        },
        el('p', { className: 'action-cluster-title', text: 'Export', attrs: { id: 'export-actions-title' } }),
        el('div', { className: 'nav-secondary' },
          actionButton('Print summary', 'print'),
          actionButton('Download Markdown', 'download-md'),
          actionButton('Copy Markdown', 'copy-md'),
          actionButton('Download JSON', 'download-json'),
        ),
        ),
        el('div', {
          className: 'action-cluster',
          attrs: { role: 'group', 'aria-labelledby': 'next-steps-title' },
        },
        el('p', { className: 'action-cluster-title', text: 'Next steps', attrs: { id: 'next-steps-title' } }),
        el('div', { className: 'nav-secondary' },
          queueButton(queue),
          actionButton('Compare two scenarios', 'compare'),
          actionButton('Review answers', 'review'),
        ),
        ),
      ),
      el('button', {
        className: 'text-button',
        text: 'Choose another workflow',
        attrs: { type: 'button', 'data-action': 'restart' },
      }),
      el('p', { className: 'copy-status', attrs: { id: 'copy-status', role: 'status' } }),
    ),
    shareBox(),
    loadJsonControl(),
  );
  main.append(renderPrintSheet(rubric, name, result, state.answers, null), screen);
}

function directionLabel(delta: number): { word: string; label: string } {
  if (delta > 0) return { word: 'up', label: `up ${delta}` };
  if (delta < 0) return { word: 'down', label: `down ${Math.abs(delta)}` };
  return { word: 'same', label: 'same' };
}

function renderDelta(rubric: Rubric, comparison: EvaluationComparison): HTMLElement {
  const cards = comparison.scores.map((score) => {
    const title = rubric.scoreCopy[score.score].title;
    const band = score.baselineBand === score.currentBand
      ? `Band: ${score.currentBand}`
      : `Band: ${score.baselineBand} to ${score.currentBand}`;
    const direction = directionLabel(score.delta);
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
    el('p', { className: 'score-value' },
      el('span', { className: 'sr-only', text: 'baseline ' }),
      el('span', { text: String(score.baseline) }),
      el('span', { attrs: { 'aria-hidden': 'true' }, text: ' → ' }),
      el('span', { className: 'sr-only', text: 'current ' }),
      el('span', { text: String(score.current) }),
      el('span', {
        className: 'delta-pill',
        attrs: { 'data-direction': direction.word },
        text: direction.label,
      }),
    ),
    scoreMeter(rubric, score.score, title, score.current, score.currentBand, score.baseline, true),
    el('p', { text: band }));
  });
  return el('section', { attrs: { 'aria-labelledby': 'delta-title' } },
    el('h2', { text: 'What changed', attrs: { id: 'delta-title' } }),
    el('div', { attrs: { id: 'delta-live', role: 'status' } },
      el('p', { text: 'Each score is compared on its own. The three scores are not added together and not averaged.' }),
      el('div', { className: 'scores delta-strip' }, ...cards),
      el('p', { attrs: { id: 'delta-recommendation' }, text: recommendationShift(comparison) }),
    ),
  );
}

function renderDiff(
  rubric: Rubric,
  changes: TraceChange[],
  scenarioFor: (change: TraceChange) => string | null,
  hold: { ids: readonly string[]; scenarioId: string | null },
  compareSideFor?: (change: TraceChange) => 'baseline' | 'comparison',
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
          const button = openQuestionButton(rubric, entry, scenarioFor(change), compareSideFor?.(change));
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
              if (compareSideFor) attrs['data-compare-side'] = 'comparison';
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

export function renderWhatIf(main: HTMLElement, rubric: Rubric, state: WhatIfState, queue: QueueState): void {
  const name = selectionHeading(state.scenarioId, state.source);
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
    queueButton(queue),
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
      text: name,
      attrs: { id: 'step-title', tabindex: '-1' },
    }),
    el('p', {
      text: 'The baseline stays fixed. Change a selection to see how the three scores, the recommendation, and the rules move.',
    }),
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
    renderDelta(rubric, comparison),
    el('h2', { text: 'Selections that differ' }),
    changedBlock,
    renderDiff(rubric, comparison.traceChanges, () => null, {
      ids: holdQuestionIds(current),
      scenarioId: null,
    }),
    nav,
    shareBox(),
  );
  const note = comparison.traceChanges.length === 0 && comparison.scores.every((score) => score.delta === 0)
    ? null
    : deltaSentence(rubric, comparison);
  main.append(
    renderPrintSheet(rubric, name, current, state.draft, note),
    screen,
  );
}

export interface ComparePickerItem {
  id: string;
  label: string;
}

function scenarioSelect(
  id: string,
  action: string,
  selected: string,
  scenarios: readonly Scenario[],
  queued: readonly ComparePickerItem[],
): HTMLSelectElement {
  const select = el('select', {
    attrs: { id, 'data-action': action },
  },
  ...scenarios.map((scenario) => el('option', {
    text: `${scenario.business} — ${scenario.title}`,
    attrs: { value: scenario.id },
  })),
  ...queued.map((item) => el('option', {
    text: item.label,
    attrs: { value: item.id },
  })),
  );
  select.value = selected;
  return select;
}

export function snapshotFromScenario(scenario: Scenario): CompareSideSnapshot {
  return {
    id: scenario.id,
    business: scenario.business,
    title: scenario.title,
    scenarioId: scenario.id,
    answers: copyAnswers(scenario.answers),
  };
}

function copyAnswers(answers: Scenario['answers'] | AnswerMap): AnswerMap {
  const next: AnswerMap = {};
  for (const [key, value] of Object.entries(answers)) {
    next[key] = typeof value === 'string' ? value : [...value];
  }
  return next;
}

function sideScoreList(rubric: Rubric, result: Evaluation): HTMLElement {
  return el('ul', { className: 'side-scores' }, ...SCORE_NAMES.map((score) => {
    const block = result[score];
    return el('li', {
      attrs: { 'data-side-score': score, 'data-value': String(block.score) },
    },
    el('span', { text: `${rubric.scoreCopy[score].title} ${block.score}, band ${block.band}` }),
    thresholdScale(rubric, score, block.score, true),
    );
  }));
}

export function renderCompare(
  main: HTMLElement,
  rubric: Rubric,
  scenarios: readonly Scenario[],
  state: CompareState,
  queued: readonly ComparePickerItem[] = [],
): void {
  const left = resolveCompareSide(state, 'left', scenarios);
  const right = resolveCompareSide(state, 'right', scenarios);
  const picker = el('div', { className: 'compare-pickers' },
    el('label', { className: 'select-field' },
      el('span', { text: 'Baseline scenario' }),
      scenarioSelect('compare-left', 'compare-left', state.leftId, scenarios, queued),
    ),
    el('label', { className: 'select-field' },
      el('span', { text: 'Comparison scenario' }),
      scenarioSelect('compare-right', 'compare-right', state.rightId, scenarios, queued),
    ),
  );
  const screen = el('div', { className: 'screen-compare' },
    el('h2', { text: 'Compare two scenarios', attrs: { id: 'compare-title', tabindex: '-1' } }),
    el('p', {
      text: 'Two workflows, side by side. Change is the comparison minus the baseline. Opportunity, readiness, and risk stay on their own rows and are not added together.',
    }),
    picker,
  );
  if (!left || !right) {
    screen.append(el('p', { text: 'Choose a workflow on each side.' }));
  } else {
    const baseline = evaluate(rubric, left.answers);
    const current = evaluate(rubric, right.answers);
    const comparison = compareEvaluations(baseline, current);
    const leftCopy = rubric.recommendationCopy[baseline.recommendation];
    const rightCopy = rubric.recommendationCopy[current.recommendation];
    if (comparePresetFor(state.leftId, state.rightId)) {
      const catalog = explorerCatalog(rubric);
      const leftStep = catalog.steps.find((step) => step.step === baseline.decision.step);
      const rightStep = catalog.steps.find((step) => step.step === current.decision.step);
      if (leftStep && rightStep) {
        screen.append(el('p', {
          className: 'lesson',
          attrs: { id: 'compare-lesson', tabindex: '-1' },
          text: compareLessonCaption(
            { business: left.business, step: leftStep },
            { business: right.business, step: rightStep },
          ),
        }));
      }
    }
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
          ...decisionJumps(rubric, baseline, left.scenarioId, 'baseline'),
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
          ...decisionJumps(rubric, current, right.scenarioId, 'comparison'),
        ),
      ),
      renderDelta(rubric, comparison),
      renderDiff(rubric, comparison.traceChanges, (change) => (
        change.status === 'removed' ? left.scenarioId : right.scenarioId
      ), {
        ids: holdQuestionIds(current),
        scenarioId: right.scenarioId,
      }, (change) => (change.status === 'removed' ? 'baseline' : 'comparison')),
    );
  }
  const nav = el('div', { className: 'nav' },
    el('button', {
      className: 'secondary',
      text: 'Print comparison brief',
      attrs: { type: 'button', id: 'print-compare', 'data-action': 'print' },
    }),
    actionButton('Download Markdown', 'download-md'),
    actionButton('Download JSON', 'download-json'),
  );
  if (state.fromPortfolio) {
    nav.append(el('button', {
      className: 'secondary',
      text: 'Back to portfolio',
      attrs: { type: 'button', id: 'back-to-portfolio', 'data-action': 'open-portfolio' },
    }));
  }
  nav.append(actionButton('Choose another workflow', 'restart', false));
  screen.append(nav);
  if (left && right) {
    const preset = comparePresetFor(state.leftId, state.rightId);
    let lesson: string | null = null;
    if (preset) {
      const catalog = explorerCatalog(rubric);
      const leftStep = catalog.steps.find((step) => step.step === evaluate(rubric, left.answers).decision.step);
      const rightStep = catalog.steps.find((step) => step.step === evaluate(rubric, right.answers).decision.step);
      if (leftStep && rightStep) {
        lesson = compareLessonCaption(
          { business: left.business, step: leftStep },
          { business: right.business, step: rightStep },
        );
      }
    }
    main.append(renderComparePrintSheet(compareBrief(rubric, left, right, lesson)), screen);
    return;
  }
  main.append(screen);
}

function resolveCompareSide(
  state: CompareState,
  which: 'left' | 'right',
  scenarios: readonly Scenario[],
): CompareSideSnapshot | null {
  const id = which === 'left' ? state.leftId : state.rightId;
  const snapshot = which === 'left' ? state.pair?.left : state.pair?.right;
  if (snapshot && snapshot.id === id) return snapshot;
  const scenario = scenarios.find((item) => item.id === id) ?? scenarioById(id);
  return scenario ? snapshotFromScenario(scenario) : snapshot ?? null;
}

function differsCell(prompt: string, differs: boolean): HTMLElement {
  if (!differs) return el('td', { text: prompt });
  return el('td', {},
    prompt,
    ' ',
    el('span', { className: 'compare-differs', text: '(differs)' }),
  );
}

function holdBlockerText(blockers: readonly string[]): string {
  return blockers.length === 0 ? 'HOLD blockers: none' : `HOLD blockers: ${blockers.join('; ')}`;
}

function compareBriefSide(side: CompareBriefSide): HTMLElement {
  return el('section', {
    className: 'compare-brief-side',
    attrs: { 'data-brief-side': side.role.toLowerCase() },
  },
  el('p', { className: 'print-kicker', text: side.role }),
  el('h2', { text: side.business }),
  el('p', { text: side.title }),
  el('p', {
    className: `rec rec-${side.recommendation.toLowerCase()}`,
    text: side.recommendation,
  }),
  el('p', { text: side.decisionWhy }),
  el('ul', { className: 'compare-brief-scores' }, ...side.scores.map((score) => el('li', {
    text: `${score.title} ${score.value} / 100 · Band: ${score.band}`,
  }))),
  el('p', { text: holdBlockerText(side.holdBlockers) }),
  );
}

function renderComparePrintSheet(brief: CompareBrief): HTMLElement {
  const changed = el('section', {},
    el('h2', { text: 'What changed' }),
    ...brief.scores.map((score) => {
      const title = score.score.charAt(0).toUpperCase() + score.score.slice(1);
      const named = brief.left.scores.find((item) => item.score === score.score)?.title ?? title;
      return el('p', {
        text: `${named}: ${score.baseline} to ${score.current} (${formatChange(score.delta)})`,
      });
    }),
    el('p', { text: `Recommendation: ${brief.recommendationShift}` }),
  );
  if (brief.identical) {
    changed.append(el('p', {
      text: 'Both sides use the same selections, so every score and the recommendation match.',
    }));
  } else if (brief.lesson) {
    changed.append(el('p', { text: brief.lesson }));
  }
  const table = el('table', { className: 'compare-brief-table' },
    el('thead', {},
      el('tr', {},
        el('th', { text: 'Question' }),
        el('th', { text: 'Baseline' }),
        el('th', { text: 'Comparison' }),
      ),
    ),
    el('tbody', {}, ...brief.rows.map((row) => el('tr', {
      attrs: { 'data-differs': row.differs ? 'true' : 'false' },
    },
    differsCell(row.prompt, row.differs),
    el('td', { text: row.baseline }),
    el('td', { text: row.comparison }),
    ))),
  );
  return el('article', {
    className: 'print-sheet print-compare',
    attrs: { id: 'print-compare-sheet', 'aria-labelledby': 'print-compare-title' },
  },
  el('header', { className: 'print-header' },
    el('p', { className: 'print-kicker', text: 'Educational demo' }),
    el('h1', { text: 'AI Workflow Readiness', attrs: { id: 'print-compare-title' } }),
    el('h2', { text: `Comparison brief: ${brief.left.business} vs ${brief.right.business}` }),
    el('p', { text: localDateStamp(), attrs: { id: 'print-compare-date' } }),
  ),
  el('div', { className: 'compare-brief-grid' },
    compareBriefSide(brief.left),
    compareBriefSide(brief.right),
  ),
  changed,
  el('section', {},
    el('h2', { text: 'Selections side by side' }),
    table,
  ),
  el('p', { text: brief.disclaimer || SUMMARY_DISCLAIMER, attrs: { id: 'print-compare-disclaimer' } }),
  );
}
