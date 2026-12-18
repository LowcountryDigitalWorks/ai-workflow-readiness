// SPDX-License-Identifier: Apache-2.0

import { compareEvaluations, formatChange } from '../engine/compare';
import type { Evaluation, TraceEntry } from '../engine/types';
import type { Answers, PrecedenceStep, Recommendation, Rubric, ScoreName } from '../rubric/types';
import { SCORE_NAMES } from '../rubric/types';
import { checklistFor, type PrePilotChecklist } from './checklist';

export interface SelectionLine {
  criterionId: string;
  prompt: string;
  labels: string[];
  optionIds: string[];
}

export interface ScoreLine {
  score: ScoreName;
  title: string;
  value: number;
  band: Evaluation['opportunity']['band'];
}

export interface ComparisonScoreLine {
  score: ScoreName;
  title: string;
  baseline: number;
  current: number;
  delta: number;
  baselineBand: Evaluation['opportunity']['band'];
  currentBand: Evaluation['opportunity']['band'];
}

export interface SummaryComparison {
  baselineWorkflow: string;
  baselineSelections: SelectionLine[];
  scores: ComparisonScoreLine[];
  baselineRecommendation: Recommendation;
  currentRecommendation: Recommendation;
  baselineStep: PrecedenceStep;
  currentStep: PrecedenceStep;
}

export interface SummaryDocument {
  rubricVersion: string;
  workflow: string;
  selections: SelectionLine[];
  scores: ScoreLine[];
  recommendation: Recommendation;
  decisionStep: PrecedenceStep;
  decisionWhy: string;
  checklist: PrePilotChecklist;
  reasons: string[];
  disclaimer: string;
  comparison?: SummaryComparison;
}

export interface SummaryBaseline {
  baselineWorkflow: string;
  baselineAnswers: Answers;
  baseline: Evaluation;
}

export const SUMMARY_DISCLAIMER =
  'This is an educational demo and not professional, legal, or compliance advice.';

function briefWhy(text: string): string {
  const match = /^[\s\S]*?[.!?](?:\s|$)/.exec(text);
  return (match ? match[0] : text).trim();
}

export function summaryLines(rubric: Rubric, result: Evaluation): string[] {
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

export function selectionLines(rubric: Rubric, answers: Answers): SelectionLine[] {
  return rubric.criteria.map((criterion) => {
    const value = answers[criterion.id];
    const ids = typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
    const known = criterion.options.filter((option) => ids.includes(option.id));
    return {
      criterionId: criterion.id,
      prompt: criterion.prompt,
      labels: known.map((option) => option.label),
      optionIds: known.map((option) => option.id),
    };
  });
}

function scoreLines(rubric: Rubric, evaluation: Evaluation): ScoreLine[] {
  return SCORE_NAMES.map((score) => ({
    score,
    title: rubric.scoreCopy[score].title,
    value: evaluation[score].score,
    band: evaluation[score].band,
  }));
}

export function summaryDocument(
  rubric: Rubric,
  workflow: string,
  answers: Answers,
  evaluation: Evaluation,
  baseline?: SummaryBaseline,
): SummaryDocument {
  const document: SummaryDocument = {
    rubricVersion: rubric.version,
    workflow,
    selections: selectionLines(rubric, answers),
    scores: scoreLines(rubric, evaluation),
    recommendation: evaluation.recommendation,
    decisionStep: evaluation.decision.step,
    decisionWhy: evaluation.decision.why,
    checklist: checklistFor(rubric, answers, evaluation),
    reasons: summaryLines(rubric, evaluation),
    disclaimer: SUMMARY_DISCLAIMER,
  };
  if (!baseline) return document;
  const comparison = compareEvaluations(baseline.baseline, evaluation);
  document.comparison = {
    baselineWorkflow: baseline.baselineWorkflow,
    baselineSelections: selectionLines(rubric, baseline.baselineAnswers),
    scores: comparison.scores.map((score) => ({
      score: score.score,
      title: rubric.scoreCopy[score.score].title,
      baseline: score.baseline,
      current: score.current,
      delta: score.delta,
      baselineBand: score.baselineBand,
      currentBand: score.currentBand,
    })),
    baselineRecommendation: comparison.baselineRecommendation,
    currentRecommendation: comparison.currentRecommendation,
    baselineStep: comparison.baselineStep,
    currentStep: comparison.currentStep,
  };
  return document;
}

function selectionBlock(lines: SelectionLine[]): string[] {
  if (lines.length === 0) return ['- No selections'];
  return lines.map((line) => {
    const picked = line.labels.length > 0 ? line.labels.join('; ') : 'No selection';
    return `- ${line.prompt}: ${picked}`;
  });
}

export function summaryMarkdown(document: SummaryDocument): string {
  const lines = [
    '# AI Workflow Readiness',
    '',
    'Educational demo. Opportunity, readiness, and risk stay separate. They are not added together and not averaged.',
    '',
    '## Workflow',
    '',
    document.workflow,
    '',
    '## Selections',
    '',
    ...selectionBlock(document.selections),
    '',
    '## Three separate scores',
    '',
    ...document.scores.map((score) => `- ${score.title}: ${score.value} (${score.band})`),
    '',
    '## Recommendation',
    '',
    document.recommendation,
    '',
    document.decisionWhy,
    '',
    `Rule: ${document.decisionStep}`,
    '',
    '## Pre-pilot checklist',
    '',
    `- ${document.checklist.oversight}`,
    `- ${document.checklist.approvalOwner}`,
    `- ${document.checklist.fallback}`,
    ...document.checklist.guardrails.map((line) => `- ${line}`),
    '',
    '## Main reasons',
    '',
    ...document.reasons.map((reason, index) => `${index + 1}. ${reason}`),
    '',
  ];
  if (document.comparison) {
    const comparison = document.comparison;
    const recommendation = comparison.baselineRecommendation === comparison.currentRecommendation
      ? `${comparison.currentRecommendation}, unchanged`
      : `${comparison.baselineRecommendation} to ${comparison.currentRecommendation}`;
    lines.push(
      '## What changed',
      '',
      `Baseline: ${comparison.baselineWorkflow}`,
      '',
      ...comparison.scores.map((score) => (
        `- ${score.title}: ${score.baseline} to ${score.current}, ${formatChange(score.delta)}`
      )),
      `- Recommendation: ${recommendation}`,
      '',
      '### Baseline selections',
      '',
      ...selectionBlock(comparison.baselineSelections),
      '',
    );
  }
  lines.push(document.disclaimer, '');
  return lines.join('\n');
}

export function summaryJson(document: SummaryDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function traceAmount(rubric: Rubric, entry: TraceEntry): string {
  const scoreTitle = entry.score ? rubric.scoreCopy[entry.score].title : '';
  if (!entry.score) return '';
  const signed = entry.contribution > 0 ? `+${entry.contribution}` : `${entry.contribution}`;
  return `${scoreTitle} ${signed}. `;
}
