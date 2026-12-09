// SPDX-License-Identifier: Apache-2.0

import {
  BAND_IDS,
  PRECEDENCE_STEPS,
  RECOMMENDATIONS,
  SCORE_NAMES,
  type Band,
  type BandId,
  type HoldFlag,
  type PenaltyRule,
  type PrecedenceStep,
  type QuestionInput,
  type Recommendation,
  type RecommendationCopy,
  type Rubric,
  type RubricCriterion,
  type RubricOption,
  type ScoreName,
  type TextBlock,
  type Thresholds,
  type ValidationResult,
} from './types.ts';

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((item, index) => item === right[index]);
}

function readTextBlock(
  value: unknown,
  path: string,
  errors: string[],
  requireNextAction = false,
): TextBlock | null {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object with title and summary`);
    return null;
  }
  if (!nonEmpty(value.title)) errors.push(`${path}.title must be a non-empty string`);
  if (!nonEmpty(value.summary)) errors.push(`${path}.summary must be a non-empty string`);
  if (requireNextAction && !nonEmpty(value.nextAction)) {
    errors.push(`${path}.nextAction must be a non-empty string`);
  }
  if (!nonEmpty(value.title) || !nonEmpty(value.summary) || (requireNextAction && !nonEmpty(value.nextAction))) {
    return null;
  }
  const block: TextBlock = { title: value.title.trim(), summary: value.summary.trim() };
  if (nonEmpty(value.nextAction)) block.nextAction = value.nextAction.trim();
  return block;
}

function readPenalty(value: unknown, path: string, errors: string[]): PenaltyRule | null {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object`);
    return null;
  }
  if (!isInt(value.readiness) || value.readiness >= 0 || value.readiness < -40) {
    errors.push(`${path}.readiness must be a negative integer from -40 to -1`);
  }
  if (!nonEmpty(value.explanation)) {
    errors.push(`${path}.explanation must be a non-empty string`);
  }
  if (!isInt(value.readiness) || value.readiness >= 0 || !nonEmpty(value.explanation)) {
    return null;
  }
  return { readiness: value.readiness, explanation: value.explanation.trim() };
}

function readOption(
  value: unknown,
  path: string,
  flagIds: ReadonlySet<string>,
  errors: string[],
): RubricOption | null {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object`);
    return null;
  }
  if (!nonEmpty(value.id) || !ID_PATTERN.test(value.id)) {
    errors.push(`${path}.id must be a lowercase slug`);
  }
  if (!nonEmpty(value.label)) errors.push(`${path}.label must be a non-empty string`);
  if (!nonEmpty(value.explanation)) {
    errors.push(`${path}.explanation must be a non-empty string`);
  }
  if (typeof value.unknown !== 'boolean') {
    errors.push(`${path}.unknown must be true or false`);
  }
  if (!Array.isArray(value.flags) || value.flags.some((flag) => typeof flag !== 'string')) {
    errors.push(`${path}.flags must be an array of strings`);
  } else {
    for (const flag of value.flags) {
      if (!flagIds.has(flag)) errors.push(`${path} uses unknown hold flag "${flag}"`);
    }
  }
  if (!isRecord(value.effects)) {
    errors.push(`${path}.effects must be an object`);
    return null;
  }
  const effects: Partial<Record<ScoreName, number>> = {};
  const keys = Object.keys(value.effects);
  if (keys.length === 0) errors.push(`${path}.effects must include at least one score`);
  for (const key of keys) {
    if (!SCORE_NAMES.includes(key as ScoreName)) {
      errors.push(`${path}.effects has unknown score "${key}"`);
      continue;
    }
    const effect = value.effects[key];
    if (!isInt(effect) || effect < -40 || effect > 40) {
      errors.push(`${path}.effects.${key} must be an integer from -40 to 40`);
      continue;
    }
    effects[key as ScoreName] = effect;
  }
  if (value.unknown === true) {
    const readiness = effects.readiness;
    if (readiness === undefined || readiness >= 0) {
      errors.push(`${path} is unknown and must lower readiness`);
    }
  }
  if (
    !nonEmpty(value.id) ||
    !nonEmpty(value.label) ||
    !nonEmpty(value.explanation) ||
    typeof value.unknown !== 'boolean' ||
    !Array.isArray(value.flags)
  ) {
    return null;
  }
  return {
    id: value.id,
    label: value.label.trim(),
    effects,
    flags: value.flags.filter((flag): flag is string => typeof flag === 'string'),
    unknown: value.unknown,
    explanation: value.explanation.trim(),
  };
}

function readCriterion(
  value: unknown,
  index: number,
  flagIds: ReadonlySet<string>,
  errors: string[],
): RubricCriterion | null {
  const path = `criteria[${index}]`;
  if (!isRecord(value)) {
    errors.push(`${path} must be an object`);
    return null;
  }
  if (!nonEmpty(value.id) || !ID_PATTERN.test(value.id)) {
    errors.push(`${path}.id must be a lowercase slug`);
  }
  if (!nonEmpty(value.prompt)) errors.push(`${path}.prompt must be a non-empty string`);
  if (!nonEmpty(value.help)) errors.push(`${path}.help must be a non-empty string`);
  if (value.input !== 'single' && value.input !== 'multi') {
    errors.push(`${path}.input must be "single" or "multi"`);
  }
  if (!isInt(value.weight) || value.weight < 1 || value.weight > 5) {
    errors.push(`${path}.weight must be an integer from 1 to 5`);
  }
  if (!Array.isArray(value.options) || value.options.length < 2) {
    errors.push(`${path}.options must contain at least two options`);
    return null;
  }
  const options: RubricOption[] = [];
  const seen = new Set<string>();
  value.options.forEach((option, optionIndex) => {
    const parsed = readOption(option, `${path}.options[${optionIndex}]`, flagIds, errors);
    if (!parsed) return;
    if (seen.has(parsed.id)) errors.push(`${path} has duplicate option id "${parsed.id}"`);
    seen.add(parsed.id);
    options.push(parsed);
  });
  const unknownCount = options.filter((option) => option.unknown).length;
  if (unknownCount !== 1) {
    errors.push(`${path} must have exactly one unknown option`);
  }
  if (
    !nonEmpty(value.id) ||
    !nonEmpty(value.prompt) ||
    !nonEmpty(value.help) ||
    (value.input !== 'single' && value.input !== 'multi') ||
    !isInt(value.weight)
  ) {
    return null;
  }
  return {
    id: value.id,
    prompt: value.prompt.trim(),
    help: value.help.trim(),
    input: value.input as QuestionInput,
    weight: value.weight,
    options,
  };
}

function readThresholds(value: unknown, errors: string[]): Thresholds | null {
  if (!isRecord(value) || !isRecord(value.proceed) || !isRecord(value.pilot)) {
    errors.push('thresholds must include riskHold, proceed, and pilot');
    return null;
  }
  const fields: Array<[unknown, string]> = [
    [value.riskHold, 'thresholds.riskHold'],
    [value.proceed.opportunityMin, 'thresholds.proceed.opportunityMin'],
    [value.proceed.readinessMin, 'thresholds.proceed.readinessMin'],
    [value.proceed.riskMax, 'thresholds.proceed.riskMax'],
    [value.pilot.opportunityMin, 'thresholds.pilot.opportunityMin'],
    [value.pilot.readinessMin, 'thresholds.pilot.readinessMin'],
    [value.pilot.riskMax, 'thresholds.pilot.riskMax'],
  ];
  let ok = true;
  for (const [field, path] of fields) {
    if (!isInt(field) || field < 0 || field > 100) {
      errors.push(`${path} must be an integer from 0 to 100`);
      ok = false;
    }
  }
  if (!ok) return null;
  const thresholds: Thresholds = {
    riskHold: value.riskHold as number,
    proceed: {
      opportunityMin: value.proceed.opportunityMin as number,
      readinessMin: value.proceed.readinessMin as number,
      riskMax: value.proceed.riskMax as number,
    },
    pilot: {
      opportunityMin: value.pilot.opportunityMin as number,
      readinessMin: value.pilot.readinessMin as number,
      riskMax: value.pilot.riskMax as number,
    },
  };
  if (thresholds.proceed.opportunityMin < thresholds.pilot.opportunityMin) {
    errors.push('proceed opportunityMin must be at least the pilot opportunityMin');
  }
  if (thresholds.proceed.readinessMin < thresholds.pilot.readinessMin) {
    errors.push('proceed readinessMin must be at least the pilot readinessMin');
  }
  if (thresholds.proceed.riskMax > thresholds.pilot.riskMax) {
    errors.push('proceed riskMax must be at most the pilot riskMax');
  }
  if (thresholds.proceed.riskMax >= thresholds.riskHold) {
    errors.push('proceed riskMax must be below riskHold');
  }
  if (thresholds.pilot.riskMax >= thresholds.riskHold) {
    errors.push('pilot riskMax must be below riskHold');
  }
  if (thresholds.pilot.riskMax + 1 !== thresholds.riskHold) {
    errors.push('riskHold must be exactly one point above pilot riskMax so high risk cannot skip HOLD');
  }
  return thresholds;
}

function readBands(value: unknown, errors: string[]): Band[] | null {
  if (!Array.isArray(value)) {
    errors.push('bands must be an array');
    return null;
  }
  const bands: Band[] = [];
  for (const [index, item] of value.entries()) {
    if (!isRecord(item)) {
      errors.push(`bands[${index}] must be an object`);
      continue;
    }
    if (!BAND_IDS.includes(item.id as BandId)) {
      errors.push(`bands[${index}].id must be low, moderate, or high`);
    }
    if (!nonEmpty(item.label)) errors.push(`bands[${index}].label must be a non-empty string`);
    if (!isInt(item.min) || !isInt(item.max) || item.min < 0 || item.max > 100 || item.min > item.max) {
      errors.push(`bands[${index}] min and max must be integers covering part of 0 to 100`);
      continue;
    }
    if (!nonEmpty(item.label) || !BAND_IDS.includes(item.id as BandId)) continue;
    bands.push({
      id: item.id as BandId,
      label: item.label.trim(),
      min: item.min,
      max: item.max,
    });
  }
  const ids = bands.map((band) => band.id);
  if (!sameStrings([...ids].sort(), [...BAND_IDS].sort())) {
    errors.push('bands must include low, moderate, and high exactly once');
  }
  const ordered = [...bands].sort((a, b) => a.min - b.min);
  if (ordered[0]?.min !== 0 || ordered[ordered.length - 1]?.max !== 100) {
    errors.push('bands must start at 0 and end at 100');
  }
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    if (!previous || !current) continue;
    if (current.min !== previous.max + 1) {
      errors.push('bands must meet without gaps or overlaps');
    }
  }
  return bands.length === BAND_IDS.length ? ordered : null;
}

function readScoreMap(
  value: unknown,
  errors: string[],
): Record<ScoreName, number> | null {
  if (!isRecord(value)) {
    errors.push('baselines must be an object');
    return null;
  }
  const baselines = {} as Record<ScoreName, number>;
  for (const score of SCORE_NAMES) {
    const baseline = value[score];
    if (!isInt(baseline) || baseline < 0 || baseline > 100) {
      errors.push(`baselines.${score} must be an integer from 0 to 100`);
      return null;
    }
    baselines[score] = baseline;
  }
  if (Object.keys(value).some((key) => !SCORE_NAMES.includes(key as ScoreName))) {
    errors.push('baselines has an unknown score');
  }
  return baselines;
}

function readWhyMap(value: unknown, errors: string[]): Record<ScoreName, string> | null {
  if (!isRecord(value)) {
    errors.push('baselineWhy must be an object');
    return null;
  }
  const why = {} as Record<ScoreName, string>;
  for (const score of SCORE_NAMES) {
    if (!nonEmpty(value[score])) {
      errors.push(`baselineWhy.${score} must be a non-empty string`);
      return null;
    }
    why[score] = value[score].trim();
  }
  return why;
}

function readCopyMap<T extends string>(
  value: unknown,
  keys: readonly T[],
  path: string,
  errors: string[],
): Record<T, TextBlock> | null {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object`);
    return null;
  }
  const copy = {} as Record<T, TextBlock>;
  let ok = true;
  for (const key of keys) {
    const block = readTextBlock(value[key], `${path}.${key}`, errors);
    if (!block) {
      ok = false;
      continue;
    }
    copy[key] = block;
  }
  return ok ? copy : null;
}

function readRecommendationMap(
  value: unknown,
  errors: string[],
): Record<Recommendation, RecommendationCopy> | null {
  if (!isRecord(value)) {
    errors.push('recommendationCopy must be an object');
    return null;
  }
  const copy = {} as Record<Recommendation, RecommendationCopy>;
  let ok = true;
  for (const key of RECOMMENDATIONS) {
    const block = readTextBlock(value[key], `recommendationCopy.${key}`, errors, true);
    if (!block?.nextAction) {
      ok = false;
      continue;
    }
    copy[key] = { title: block.title, summary: block.summary, nextAction: block.nextAction };
  }
  return ok ? copy : null;
}

export function validateRubric(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { ok: false, errors: ['rubric must be an object'] };
  }
  if (!nonEmpty(input.version) || !/^\d+\.\d+\.\d+$/.test(input.version)) {
    errors.push('version must be a dotted version string such as 1.0.0');
  }
  const baselines = readScoreMap(input.baselines, errors);
  const baselineWhy = readWhyMap(input.baselineWhy, errors);
  const bands = readBands(input.bands, errors);
  const thresholds = readThresholds(input.thresholds, errors);
  const unanswered = readPenalty(input.unanswered, 'unanswered', errors);
  const unrecognized = readPenalty(input.unrecognized, 'unrecognized', errors);

  const holdFlags: HoldFlag[] = [];
  if (!Array.isArray(input.holdFlags) || input.holdFlags.length === 0) {
    errors.push('holdFlags must be a non-empty array');
  } else {
    const seen = new Set<string>();
    for (const [index, item] of input.holdFlags.entries()) {
      if (!isRecord(item) || !nonEmpty(item.id) || !ID_PATTERN.test(item.id)) {
        errors.push(`holdFlags[${index}].id must be a lowercase slug`);
        continue;
      }
      if (seen.has(item.id)) errors.push(`duplicate hold flag "${item.id}"`);
      seen.add(item.id);
      if (!nonEmpty(item.label) || !nonEmpty(item.explanation)) {
        errors.push(`holdFlags[${index}] needs a label and explanation`);
        continue;
      }
      holdFlags.push({
        id: item.id,
        label: item.label.trim(),
        explanation: item.explanation.trim(),
      });
    }
  }

  if (!Array.isArray(input.precedence)) {
    errors.push('precedence must be an array');
  } else if (!sameStrings(input.precedence.filter((step): step is string => typeof step === 'string'), PRECEDENCE_STEPS)) {
    errors.push(`precedence must be exactly ${PRECEDENCE_STEPS.join(', ')}`);
  }

  const flagIds = new Set(holdFlags.map((flag) => flag.id));
  const criteria: RubricCriterion[] = [];
  if (!Array.isArray(input.criteria) || input.criteria.length === 0) {
    errors.push('criteria must be a non-empty array');
  } else {
    const seen = new Set<string>();
    input.criteria.forEach((criterion, index) => {
      const parsed = readCriterion(criterion, index, flagIds, errors);
      if (!parsed) return;
      if (seen.has(parsed.id)) errors.push(`duplicate criterion id "${parsed.id}"`);
      seen.add(parsed.id);
      criteria.push(parsed);
    });
  }

  const usedFlags = new Set(criteria.flatMap((criterion) => criterion.options.flatMap((option) => option.flags)));
  for (const flag of holdFlags) {
    if (!usedFlags.has(flag.id)) errors.push(`hold flag "${flag.id}" is never used by an option`);
  }

  const scoreCopy = readCopyMap(input.scoreCopy, SCORE_NAMES, 'scoreCopy', errors);
  const recommendationCopy = readRecommendationMap(input.recommendationCopy, errors);

  if (
    errors.length > 0 ||
    !nonEmpty(input.version) ||
    !baselines ||
    !baselineWhy ||
    !bands ||
    !thresholds ||
    !unanswered ||
    !unrecognized ||
    holdFlags.length === 0 ||
    criteria.length === 0 ||
    !scoreCopy ||
    !recommendationCopy
  ) {
    return { ok: false, errors };
  }

  const rubric: Rubric = {
    version: input.version,
    baselines,
    baselineWhy,
    bands,
    thresholds,
    holdFlags,
    precedence: [...PRECEDENCE_STEPS],
    unanswered,
    unrecognized,
    criteria,
    scoreCopy,
    recommendationCopy,
  };
  return { ok: true, rubric };
}

export function isPrecedenceStep(value: string): value is PrecedenceStep {
  return PRECEDENCE_STEPS.some((step) => step === value);
}
