// SPDX-License-Identifier: Apache-2.0

import type { PortfolioAdmission, PortfolioDocument } from '../plan/portfolio';
import { SCORE_NAMES, type Rubric, type ScoreName } from '../rubric/types';
import type { Scenario } from '../scenarios/scenarios';
import { el } from './dom';
import { renderQuadrant } from './quadrant';
import type { QueueState } from './state';

export interface LibraryChoice {
  scenario: Scenario;
  admission: PortfolioAdmission;
}

export function queueButton(queue: QueueState): HTMLButtonElement {
  const button = el('button', {
    className: 'secondary',
    attrs: { type: 'button', id: 'add-portfolio', 'data-action': 'add-portfolio' },
  });
  if (queue.queued) {
    button.textContent = 'Already in the portfolio';
    button.disabled = true;
  } else if (queue.count >= queue.limit) {
    button.textContent = 'Portfolio is full';
    button.disabled = true;
  } else {
    button.textContent = 'Add to portfolio';
  }
  return button;
}

export interface PortfolioComparePick {
  leftId: string;
  rightId: string;
}

export function renderPortfolio(
  main: HTMLElement,
  rubric: Rubric,
  document: PortfolioDocument,
  library: readonly LibraryChoice[],
  comparePick: PortfolioComparePick,
): void {
  const section = el('section', {
    attrs: { id: 'portfolio', 'aria-labelledby': 'portfolio-title' },
  },
  el('h2', { text: 'Portfolio matrix', attrs: { id: 'portfolio-title', tabindex: '-1' } }),
  el('p', {
    className: 'no-print',
    text: `Queue up to ${document.limit} workflows from the fictional list or from the selections you are scoring. The queue stays in this tab and is not saved. Each workflow keeps its own opportunity, readiness, and risk scores. Sequencing follows the precedence step that fired.`,
  }),
  el('p', {
    className: 'print-only print-kicker',
    text: 'Educational demo',
  }),
  el('p', {
    className: 'print-only',
    attrs: { id: 'portfolio-brief-note' },
    text: 'Portfolio executive brief. Opportunity, readiness, and risk stay on separate rows and are not added together. Sequencing follows the precedence step that fired.',
  }),
  el('p', {
    attrs: { id: 'portfolio-count' },
    text: `${document.workflows.length} of ${document.limit} queued.`,
  }),
  );
  if (document.workflows.length === 0) {
    section.append(
      el('p', {
        attrs: { id: 'portfolio-empty', role: 'status' },
        text: 'Nothing queued yet. Add up to four fictional workflows below to see how they sequence.',
      }),
      el('button', {
        className: 'no-print',
        text: 'Load a starter set of four',
        attrs: { type: 'button', id: 'portfolio-starter', 'data-action': 'portfolio-starter' },
      }),
    );
  } else {
    const chart = renderQuadrant(rubric, document.workflows.map((row) => ({
      id: row.id,
      label: row.label,
      opportunity: row.scores.opportunity.value,
      readiness: row.scores.readiness.value,
      risk: row.scores.risk.value,
      riskBand: row.scores.risk.band,
      recommendation: row.recommendation,
    })));
    if (chart) section.append(chart);
    for (const group of document.sequencing) {
      const rows = document.workflows.filter((item) => item.sequencingGroup === group);
      const block = el('section', {
        className: 'portfolio-group',
        attrs: {
          'data-sequencing-group': group,
          'data-empty': rows.length === 0 ? 'true' : 'false',
          'aria-labelledby': groupHeadingId(group),
        },
      },
      el('h3', { text: group, attrs: { id: groupHeadingId(group) } }),
      );
      if (rows.length === 0) {
        block.append(el('p', { text: 'None queued.' }));
      } else {
        block.append(el('div', { className: 'portfolio-grid' }, ...rows.map((row) => workflowCard(rubric, row))));
      }
      section.append(block);
    }
  }
  const downloads = el('div', { className: 'nav no-print' },
    downloadButton('Download portfolio Markdown', 'download-portfolio-md'),
    downloadButton('Copy Markdown', 'copy-md'),
    downloadButton('Download portfolio JSON', 'download-portfolio-json'),
    el('button', {
      className: 'secondary',
      text: 'Download portfolio CSV',
      attrs: { type: 'button', id: 'download-portfolio-csv', 'data-action': 'download-portfolio-csv' },
    }),
    el('p', { className: 'copy-status', attrs: { id: 'copy-status', role: 'status' } }),
  );
  if (document.workflows.length > 0) {
    downloads.append(el('button', {
      className: 'secondary',
      text: 'Print portfolio brief',
      attrs: { type: 'button', id: 'print-portfolio', 'data-action': 'print' },
    }));
  }
  if (document.workflows.length === 0) {
    downloads.querySelectorAll('button').forEach((button) => {
      if (button instanceof HTMLButtonElement) button.disabled = true;
    });
  }
  section.append(
    loadPortfolioControl(),
    compareQueuedControl(document, comparePick),
    el('h3', { className: 'no-print', text: 'Add a fictional workflow' }),
    el('ul', { className: 'scenario-list no-print', attrs: { id: 'portfolio-library' } }, ...library.map((choice) => {
      const button = el('button', {
        className: 'scenario',
        attrs: {
          type: 'button',
          'data-action': 'portfolio-add-scenario',
          'data-scenario-id': choice.scenario.id,
        },
      },
      el('span', { className: 'scenario-business', text: choice.scenario.business }),
      el('span', { className: 'scenario-work', text: choice.scenario.workType }),
      el('span', { className: 'scenario-family', text: choice.scenario.family }),
      el('span', { className: 'scenario-title', text: addLabel(choice) }));
      if (choice.admission !== 'ok') button.disabled = true;
      return el('li', {}, button);
    })),
    downloads,
    el('button', {
      className: 'text-button no-print',
      text: 'Choose a workflow',
      attrs: { type: 'button', 'data-action': 'restart' },
    }),
  );
  main.append(section);
}

function workflowCard(rubric: Rubric, row: PortfolioDocument['workflows'][number]): HTMLElement {
  const blockers = row.holdBlockers.length === 0
    ? 'HOLD blockers: none'
    : `HOLD blockers: ${row.holdBlockers.join('; ')}`;
  return el('article', {
    className: 'portfolio-card',
    attrs: {
      id: `portfolio-item-${row.id}`,
      tabindex: '-1',
      'data-portfolio-id': row.id,
      'data-recommendation': row.recommendation,
      'data-decision-step': row.decisionStep,
    },
  },
  el('h4', { text: row.label }),
  el('p', {
    className: `rec rec-${row.recommendation.toLowerCase()}`,
    text: row.recommendation,
  }),
  el('p', { text: `Sequencing: ${row.sequencingGroup}` }),
  el('ul', { className: 'side-scores' }, ...SCORE_NAMES.map((score) => scoreLine(rubric, score, row.scores[score]))),
  el('p', { text: blockers, attrs: { 'data-blockers': String(row.holdBlockers.length) } }),
  el('div', { className: 'nav' },
    el('button', {
      className: 'secondary',
      text: 'Reload in walkthrough',
      attrs: { type: 'button', 'data-action': 'portfolio-reload', 'data-item-id': row.id },
    }),
    el('button', {
      className: 'secondary',
      text: 'Remove from portfolio',
      attrs: { type: 'button', 'data-action': 'portfolio-remove', 'data-item-id': row.id },
    }),
  ),
  );
}

function scoreLine(
  rubric: Rubric,
  score: ScoreName,
  block: { value: number; band: string },
): HTMLElement {
  return el('li', {
    text: `${rubric.scoreCopy[score].title} ${block.value}, ${block.band} band`,
    attrs: { 'data-score': score, 'data-value': String(block.value), 'data-band': block.band },
  });
}

function downloadButton(text: string, action: string): HTMLButtonElement {
  return el('button', {
    className: 'secondary',
    text,
    attrs: { type: 'button', 'data-action': action },
  });
}

function loadPortfolioControl(): HTMLElement {
  return el('div', { className: 'share-box no-print', attrs: { id: 'load-portfolio' } },
    el('h3', { text: 'Load portfolio JSON' }),
    el('button', {
      className: 'secondary',
      text: 'Load portfolio JSON',
      attrs: { type: 'button', id: 'load-portfolio-json', 'data-action': 'load-portfolio-json' },
    }),
    el('input', {
      attrs: {
        id: 'load-portfolio-json-file',
        type: 'file',
        accept: '.json,application/json',
        hidden: '',
        tabindex: '-1',
      },
    }),
    el('p', {
      className: 'fine',
      text: 'Reads a portfolio JSON file this page downloaded. The file is read in this tab and is not uploaded.',
    }),
  );
}

function compareQueuedControl(
  document: PortfolioDocument,
  comparePick: PortfolioComparePick,
): HTMLElement {
  const queued = document.workflows;
  const leftId = queued.some((row) => row.id === comparePick.leftId) ? comparePick.leftId : queued[0]?.id ?? '';
  const rightFallback = queued.find((row) => row.id !== leftId)?.id ?? queued[0]?.id ?? '';
  const rightId = queued.some((row) => row.id === comparePick.rightId) ? comparePick.rightId : rightFallback;
  const left = queuedSelect('portfolio-compare-left', 'portfolio-compare-left', leftId, queued);
  const right = queuedSelect('portfolio-compare-right', 'portfolio-compare-right', rightId, queued);
  const button = el('button', {
    className: 'secondary',
    text: 'Compare these two',
    attrs: { type: 'button', id: 'compare-queued', 'data-action': 'compare-queued' },
  });
  if (queued.length < 2 || leftId === rightId || leftId.length === 0) button.disabled = true;
  if (queued.length < 2) {
    left.disabled = true;
    right.disabled = true;
  }
  return el('div', { className: 'share-box no-print', attrs: { id: 'compare-queued-block' } },
    el('h3', { text: 'Compare two queued workflows' }),
    el('label', { className: 'select-field' },
      el('span', { text: 'First queued workflow' }),
      left,
    ),
    el('label', { className: 'select-field' },
      el('span', { text: 'Second queued workflow' }),
      right,
    ),
    button,
  );
}

function queuedSelect(
  id: string,
  action: string,
  selected: string,
  queued: PortfolioDocument['workflows'],
): HTMLSelectElement {
  const select = el('select', {
    attrs: { id, 'data-action': action },
  }, ...queued.map((row) => el('option', {
    text: row.label,
    attrs: { value: row.id },
  })));
  if (selected) select.value = selected;
  return select;
}

function addLabel(choice: LibraryChoice): string {
  if (choice.admission === 'duplicate') return 'Already in the portfolio';
  if (choice.admission === 'full') return 'Portfolio is full';
  return 'Add to portfolio';
}

function groupHeadingId(group: string): string {
  return `group-${group.toLowerCase().replace(/[^a-z]+/g, '-')}`;
}
