// SPDX-License-Identifier: Apache-2.0

import {
  EXPLORER_FOCUSES,
  EXPLORER_TABS,
  formatEffect,
  optionMatchesFocus,
  type ExplorerCatalog,
  type ExplorerFocus,
  type ExplorerOption,
  type ExplorerTab,
} from '../plan/explorer';
import type { ScoreName } from '../rubric/types';
import { el } from './dom';

export interface ExplorerView {
  tab: ExplorerTab;
  focus: ExplorerFocus;
  criterionId: string;
}

const TAB_LABEL: Record<ExplorerTab, string> = {
  bands: 'Bands and thresholds',
  ladder: 'Decision ladder',
  questions: 'Questions',
};

const FOCUS_LABEL: Record<ExplorerFocus, string> = {
  all: 'All options',
  opportunity: 'Opportunity',
  readiness: 'Readiness',
  risk: 'Risk',
  flags: 'Hard stops',
};

export function renderExplorer(main: HTMLElement, catalog: ExplorerCatalog, view: ExplorerView): void {
  const section = el('section', {
    className: 'explorer no-print',
    attrs: { id: 'scoring-explorer', 'aria-labelledby': 'explorer-title' },
  },
  el('h2', { text: 'How scoring works', attrs: { id: 'explorer-title', tabindex: '-1' } }),
  el('p', {
    text: `Rubric ${catalog.rubricVersion}. Bands, thresholds, option deltas, hard-stop flags, and the decision ladder are read from the rubric. PRECEDENCE_STEPS sets the order. The three scores are not added together.`,
  }),
  el('div', { className: 'tab-row', attrs: { role: 'group', 'aria-label': 'Scoring reference' } },
    ...EXPLORER_TABS.map((tab) => pressedButton(TAB_LABEL[tab], view.tab === tab, {
      id: `explorer-tab-${tab}`,
      'data-action': 'explorer-tab',
      'data-tab': tab,
    })),
  ),
  );
  if (view.tab === 'bands') section.append(bandsPanel(catalog));
  if (view.tab === 'ladder') section.append(ladderPanel(catalog));
  if (view.tab === 'questions') section.append(questionsPanel(catalog, view));
  main.append(section);
}

function bandsPanel(catalog: ExplorerCatalog): HTMLElement {
  return el('div', { attrs: { id: 'explorer-panel', 'data-explorer-tab': 'bands' } },
    el('h3', { text: 'Starting points' }),
    el('ul', { className: 'explorer-list' }, ...catalog.baselines.map((item) => el('li', {
      text: `${item.title} starts at ${item.value}. ${item.why}`,
      attrs: { 'data-baseline': item.score, 'data-value': String(item.value) },
    }))),
    el('h3', { text: 'Bands' }),
    el('ul', { className: 'explorer-list', attrs: { id: 'explorer-bands' } }, ...catalog.bands.map((band) => el('li', {
      text: `${band.label}: ${band.min}–${band.max}`,
      attrs: { 'data-band': band.id, 'data-min': String(band.min), 'data-max': String(band.max) },
    }))),
    el('h3', { text: 'Thresholds' }),
    el('ul', { className: 'explorer-list', attrs: { id: 'explorer-thresholds' } },
      el('li', {
        text: `HOLD when risk is at or above ${catalog.riskHold}.`,
        attrs: { 'data-threshold': 'risk-hold', 'data-value': String(catalog.riskHold) },
      }),
      el('li', {
        text: `PROCEED when opportunity is at least ${catalog.proceed.opportunityMin}, readiness is at least ${catalog.proceed.readinessMin}, and risk is at most ${catalog.proceed.riskMax}.`,
        attrs: { 'data-threshold': 'proceed' },
      }),
      el('li', {
        text: `PILOT when opportunity is at least ${catalog.pilot.opportunityMin}, readiness is at least ${catalog.pilot.readinessMin}, and risk is at most ${catalog.pilot.riskMax}.`,
        attrs: { 'data-threshold': 'pilot' },
      }),
    ),
    el('h3', { text: 'Missing answers' }),
    el('ul', { className: 'explorer-list' },
      el('li', {
        text: `Unanswered: readiness ${formatEffect(catalog.unansweredReadiness)}. ${catalog.unansweredExplanation}`,
        attrs: { 'data-penalty': 'unanswered', 'data-value': String(catalog.unansweredReadiness) },
      }),
      el('li', {
        text: `Unrecognized: readiness ${formatEffect(catalog.unrecognizedReadiness)}. ${catalog.unrecognizedExplanation}`,
        attrs: { 'data-penalty': 'unrecognized', 'data-value': String(catalog.unrecognizedReadiness) },
      }),
    ),
  );
}

function ladderPanel(catalog: ExplorerCatalog): HTMLElement {
  return el('div', { attrs: { id: 'explorer-panel', 'data-explorer-tab': 'ladder' } },
    el('p', { text: 'The scorer walks this list from top to bottom and stops at the first match.' }),
    el('ol', { attrs: { id: 'explorer-ladder' } }, ...catalog.steps.map((step) => el('li', {
      attrs: {
        'data-step': step.step,
        'data-recommendation': step.recommendation,
        'data-sequencing-group': step.sequencingGroup,
      },
    },
    el('h3', { className: 'step-title', text: `${step.index}. ${step.heading}` }),
    el('p', { className: 'rule-id', text: `Rule id: ${step.step}` }),
    el('p', { text: `${step.recommendation}. Sequencing: ${step.sequencingGroup}.` }),
    el('p', { text: step.detail }),
    ))),
    el('h3', { text: 'Hard-stop flags' }),
    el('ul', { className: 'explorer-list', attrs: { id: 'explorer-flags' } }, ...catalog.holdFlags.map((flag) => el('li', {
      text: `${flag.label}. ${flag.explanation}`,
      attrs: { 'data-flag': flag.id },
    }))),
  );
}

function questionsPanel(catalog: ExplorerCatalog, view: ExplorerView): HTMLElement {
  const selected = catalog.questions.find((item) => item.id === view.criterionId) ?? catalog.questions[0];
  const panel = el('div', { attrs: { id: 'explorer-panel', 'data-explorer-tab': 'questions' } },
    el('div', { className: 'filter-row', attrs: { role: 'group', 'aria-label': 'Option filter' } },
      ...EXPLORER_FOCUSES.map((focus) => pressedButton(FOCUS_LABEL[focus], view.focus === focus, {
        id: `explorer-focus-${focus}`,
        'data-action': 'explorer-focus',
        'data-focus': focus,
      })),
    ),
    el('div', { className: 'question-nav', attrs: { role: 'group', 'aria-label': 'Questions' } },
      ...catalog.questions.map((question) => pressedButton(question.prompt, question.id === selected?.id, {
        id: `explorer-q-${question.id}`,
        'data-action': 'explorer-question',
        'data-criterion-id': question.id,
      })),
    ),
  );
  if (!selected) {
    panel.append(el('p', { text: 'This rubric has no questions.' }));
    return panel;
  }
  const shown = selected.options.filter((option) => optionMatchesFocus(option, view.focus));
  panel.append(
    el('h3', { text: selected.prompt, attrs: { id: 'explorer-question-title' } }),
    el('p', { text: selected.help }),
    el('p', {
      attrs: { id: 'explorer-weight', 'data-weight': String(selected.weight) },
      text: `Weight ${selected.weight}. A listed delta is the option effect multiplied by this weight. That is the amount the scorer adds.`,
    }),
  );
  if (shown.length === 0) {
    panel.append(el('p', {
      attrs: { id: 'explorer-options' },
      text: 'No option on this question matches this filter.',
    }));
    return panel;
  }
  panel.append(el('ul', {
    className: 'delta-list',
    attrs: { id: 'explorer-options' },
  }, ...shown.map((option) => optionCard(option, view.focus))));
  return panel;
}

function optionCard(option: ExplorerOption, focus: ExplorerFocus): HTMLElement {
  const deltas = focus === 'all' || focus === 'flags'
    ? option.deltas
    : option.deltas.filter((delta) => delta.score === focus);
  const flags = option.flags.length === 0
    ? 'Hard-stop flags: none'
    : `Hard-stop flags: ${option.flags.map((flag) => flag.label).join('; ')}`;
  return el('li', { attrs: { 'data-option': option.id } },
    el('h4', { text: option.label }),
    ...(option.unknown ? [el('p', { text: 'Marked unknown.' })] : []),
    el('ul', {}, ...deltas.map((delta) => deltaLine(delta))),
    el('p', { text: flags, attrs: { 'data-flags': option.flags.map((flag) => flag.id).join(' ') } }),
  );
}

function deltaLine(delta: { score: ScoreName; title: string; effect: number | null; weighted: number | null }): HTMLElement {
  const weighted = formatEffect(delta.weighted);
  const text = delta.effect !== null && delta.weighted !== null && delta.effect !== delta.weighted
    ? `${delta.title} ${weighted} (effect ${formatEffect(delta.effect)} × weight)`
    : `${delta.title} ${weighted}`;
  return el('li', {
    text,
    attrs: {
      'data-score': delta.score,
      'data-weighted': delta.weighted === null ? 'none' : String(delta.weighted),
    },
  });
}

function pressedButton(text: string, pressed: boolean, attrs: Record<string, string>): HTMLButtonElement {
  return el('button', {
    className: 'secondary',
    text,
    attrs: {
      type: 'button',
      'aria-pressed': pressed ? 'true' : 'false',
      ...attrs,
    },
  });
}
