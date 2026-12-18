// SPDX-License-Identifier: Apache-2.0

import { activeHoldBlockers, sequencingGroup, SEQUENCING_GROUPS, type SequencingGroup } from '../engine/sequence';
import { evaluate } from '../engine/evaluate';
import type { Answers, BandId, PrecedenceStep, Recommendation, Rubric, ScoreName } from '../rubric/types';
import { SCORE_NAMES } from '../rubric/types';
import { gatesFromThresholds, quadrantPositionNote } from './quadrant';
import { selectionLines, SUMMARY_DISCLAIMER, type SelectionLine } from './summary';

export const PORTFOLIO_LIMIT = 4;

export type PortfolioAdmission = 'ok' | 'duplicate' | 'full';

export interface PortfolioSource {
  id: string;
  label: string;
  scenarioId: string | null;
  answers: Answers;
}

export interface PortfolioScore {
  value: number;
  band: BandId;
}

export interface PortfolioWorkflow {
  id: string;
  label: string;
  scenarioId: string | null;
  sequencingGroup: SequencingGroup;
  recommendation: Recommendation;
  decisionStep: PrecedenceStep;
  scores: Record<ScoreName, PortfolioScore>;
  quadrant: string;
  holdBlockers: string[];
  selections: SelectionLine[];
}

export interface PortfolioDocument {
  rubricVersion: string;
  limit: number;
  disclaimer: string;
  sequencing: readonly SequencingGroup[];
  workflows: PortfolioWorkflow[];
}

const REC_RANK: Record<Recommendation, number> = {
  HOLD: 0,
  PREPARE: 1,
  PILOT: 2,
  PROCEED: 3,
};

export function portfolioAdmission(count: number, duplicate: boolean): PortfolioAdmission {
  if (duplicate) return 'duplicate';
  if (count >= PORTFOLIO_LIMIT) return 'full';
  return 'ok';
}

export function portfolioDocument(rubric: Rubric, items: readonly PortfolioSource[]): PortfolioDocument {
  const workflows = items.map((item) => {
    const result = evaluate(rubric, item.answers);
    const scores = {} as Record<ScoreName, PortfolioScore>;
    for (const score of SCORE_NAMES) {
      scores[score] = { value: result[score].score, band: result[score].band };
    }
    return {
      id: item.id,
      label: item.label,
      scenarioId: item.scenarioId,
      sequencingGroup: sequencingGroup(result),
      recommendation: result.recommendation,
      decisionStep: result.decision.step,
      scores,
      quadrant: quadrantPositionNote(
        scores.opportunity.value,
        scores.readiness.value,
        gatesFromThresholds(rubric.thresholds),
      ),
      holdBlockers: activeHoldBlockers(rubric, result),
      selections: selectionLines(rubric, item.answers),
    };
  });
  workflows.sort(compareWorkflows);
  return {
    rubricVersion: rubric.version,
    limit: PORTFOLIO_LIMIT,
    disclaimer: SUMMARY_DISCLAIMER,
    sequencing: SEQUENCING_GROUPS,
    workflows,
  };
}

export function portfolioMarkdown(document: PortfolioDocument): string {
  const lines = [
    '# Portfolio matrix',
    '',
    `Rubric ${document.rubricVersion}. Up to ${document.limit} workflows. Opportunity, readiness, and risk stay on their own rows and are not added together.`,
    '',
    document.disclaimer,
    '',
  ];
  for (const group of document.sequencing) {
    lines.push(`## ${group}`, '');
    const rows = document.workflows.filter((item) => item.sequencingGroup === group);
    if (rows.length === 0) {
      lines.push('None queued.', '');
      continue;
    }
    for (const row of rows) {
      lines.push(`### ${row.label}`, '');
      lines.push(`- Recommendation: ${row.recommendation}`);
      lines.push(`- Sequencing: ${row.sequencingGroup}`);
      lines.push(`- Decision step: ${row.decisionStep}`);
      for (const score of SCORE_NAMES) {
        const block = row.scores[score];
        const title = score.charAt(0).toUpperCase() + score.slice(1);
        lines.push(`- ${title}: ${block.value} (${block.band})`);
      }
      lines.push(`- ${row.quadrant}`);
      lines.push(`- HOLD blockers: ${row.holdBlockers.length === 0 ? 'none' : row.holdBlockers.join('; ')}`);
      lines.push('');
    }
  }
  return `${lines.join('\n').trim()}\n`;
}

export function portfolioJson(document: PortfolioDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

function compareWorkflows(left: PortfolioWorkflow, right: PortfolioWorkflow): number {
  const group = SEQUENCING_GROUPS.indexOf(left.sequencingGroup) - SEQUENCING_GROUPS.indexOf(right.sequencingGroup);
  if (group !== 0) return group;
  const recommendation = REC_RANK[right.recommendation] - REC_RANK[left.recommendation];
  if (recommendation !== 0) return recommendation;
  const risk = left.scores.risk.value - right.scores.risk.value;
  if (risk !== 0) return risk;
  const opportunity = right.scores.opportunity.value - left.scores.opportunity.value;
  if (opportunity !== 0) return opportunity;
  const readiness = right.scores.readiness.value - left.scores.readiness.value;
  if (readiness !== 0) return readiness;
  const label = left.label.localeCompare(right.label);
  if (label !== 0) return label;
  return left.id.localeCompare(right.id);
}
