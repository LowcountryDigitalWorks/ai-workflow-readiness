// SPDX-License-Identifier: Apache-2.0

import { bandFor, decide, evaluate, type Evaluation } from '../src/engine';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import type { Answers, ScoreName } from '../src/rubric/types';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

const expected: Record<
  string,
  {
    opportunity: number;
    readiness: number;
    risk: number;
    readinessRaw: number;
    recommendation: Evaluation['recommendation'];
    step: Evaluation['decision']['step'];
    bands: Record<ScoreName, Evaluation['opportunity']['band']>;
  }
> = {
  // 34+28+18=80; readiness 40+24+12+18+16=110; risk 4+8+10+3+5=30
  'plimwort-salon': {
    opportunity: 80,
    readiness: 100,
    risk: 30,
    readinessRaw: 110,
    recommendation: 'PROCEED',
    step: 'proceed-if-thresholds-met',
    bands: { opportunity: 'high', readiness: 'high', risk: 'low' },
  },
  // 34+16+12=62; readiness 40+12+6+10+6=74; risk 14+16+10+3+5=48
  'quillbark-outfitters': {
    opportunity: 62,
    readiness: 74,
    risk: 48,
    readinessRaw: 74,
    recommendation: 'PILOT',
    step: 'pilot-if-thresholds-met',
    bands: { opportunity: 'moderate', readiness: 'high', risk: 'moderate' },
  },
  // 22+16+4=42; readiness 40+16=56; risk 4+16+10+3+5+8=46
  'kettlewhim-pottery': {
    opportunity: 42,
    readiness: 56,
    risk: 46,
    readinessRaw: 56,
    recommendation: 'PREPARE',
    step: 'prepare',
    bands: { opportunity: 'moderate', readiness: 'moderate', risk: 'moderate' },
  },
  // 22+28+12=62; readiness 40+24+6+18+16=104; risk 4+8+4+3=19
  'spokehenge-cycles': {
    opportunity: 62,
    readiness: 100,
    risk: 19,
    readinessRaw: 104,
    recommendation: 'PILOT',
    step: 'pilot-if-thresholds-met',
    bands: { opportunity: 'moderate', readiness: 'high', risk: 'low' },
  },
  // 34+28+18=80; readiness 110; risk 4+8+4+22=38, HOLD on the children flag
    'buttonlark-homework-club': {
    opportunity: 80,
    readiness: 100,
    risk: 38,
    readinessRaw: 110,
    recommendation: 'HOLD',
    step: 'sensitive-or-high-impact-flag',
    bands: { opportunity: 'high', readiness: 'high', risk: 'low' },
  },
  // 34+28+18=80; readiness 40+24+12+18+16=110; risk 4+(14*2)+4+3+8=47
  'bramblewick-general': {
    opportunity: 80,
    readiness: 100,
    risk: 47,
    readinessRaw: 110,
    recommendation: 'PILOT',
    step: 'pilot-if-thresholds-met',
    bands: { opportunity: 'high', readiness: 'high', risk: 'moderate' },
  },
  // 22+16+12=50; readiness 40+12+6+10+6=74; risk 14+(8*2)+4+3=37
  'pebblewick-scoop': {
    opportunity: 50,
    readiness: 74,
    risk: 37,
    readinessRaw: 74,
    recommendation: 'PILOT',
    step: 'pilot-if-thresholds-met',
    bands: { opportunity: 'moderate', readiness: 'high', risk: 'low' },
  },
  // 34+28+12=74; readiness 40+24+6+18+16=104; risk 4+(4*2)+4+3=19
  'hearthline-hardware': {
    opportunity: 74,
    readiness: 100,
    risk: 19,
    readinessRaw: 104,
    recommendation: 'PROCEED',
    step: 'proceed-if-thresholds-met',
    bands: { opportunity: 'high', readiness: 'high', risk: 'low' },
  },
  // 34+16+4=54; readiness 40+12+10+16=78; risk 4+(14*2)+4+3+5+22=66, HOLD on safety-critical
  'brackwater-plumbing': {
    opportunity: 54,
    readiness: 78,
    risk: 66,
    readinessRaw: 78,
    recommendation: 'HOLD',
    step: 'sensitive-or-high-impact-flag',
    bands: { opportunity: 'moderate', readiness: 'high', risk: 'moderate' },
  },
  // 34+28+18=80; readiness 110; risk 4+(8*2)+24+5+22=71, HOLD on health
  'lanternfen-dental': {
    opportunity: 80,
    readiness: 100,
    risk: 71,
    readinessRaw: 110,
    recommendation: 'HOLD',
    step: 'sensitive-or-high-impact-flag',
    bands: { opportunity: 'high', readiness: 'high', risk: 'high' },
  },
  // 34+16+12=62; readiness 40+12+6+10+16=84; risk 4+(8*2)+10+3+5=38
  'tidewrack-inn': {
    opportunity: 62,
    readiness: 84,
    risk: 38,
    readinessRaw: 84,
    recommendation: 'PILOT',
    step: 'pilot-if-thresholds-met',
    bands: { opportunity: 'moderate', readiness: 'high', risk: 'low' },
  },
  // 34+28+12=74; readiness 40+12+6+10+6=74; risk 14+(14*2)+4+3+8=57
  'marshpenny-books': {
    opportunity: 74,
    readiness: 74,
    risk: 57,
    readinessRaw: 74,
    recommendation: 'PILOT',
    step: 'pilot-if-thresholds-met',
    bands: { opportunity: 'high', readiness: 'high', risk: 'moderate' },
  },
  // 34+28+18=80; readiness 40+12+12+10=74; risk 29+(8*2)+24+3+5=77, no flag
  'wrenthrush-landscape': {
    opportunity: 80,
    readiness: 74,
    risk: 77,
    readinessRaw: 74,
    recommendation: 'HOLD',
    step: 'risk-at-or-above-hold-threshold',
    bands: { opportunity: 'high', readiness: 'high', risk: 'high' },
  },
  // 34+16+4=54; readiness 40+12+10+16=78; risk 4+(8*2)+4+3+5=32
  'fenwhistle-dispatch': {
    opportunity: 54,
    readiness: 78,
    risk: 32,
    readinessRaw: 78,
    recommendation: 'PILOT',
    step: 'pilot-if-thresholds-met',
    bands: { opportunity: 'moderate', readiness: 'high', risk: 'low' },
  },
  // 22+28+12=62; readiness 40+12+6+10+6=74; risk 14+(14*2)+10+3+8=63
  'wickhollow-market': {
    opportunity: 62,
    readiness: 74,
    risk: 63,
    readinessRaw: 74,
    recommendation: 'PILOT',
    step: 'pilot-if-thresholds-met',
    bands: { opportunity: 'moderate', readiness: 'high', risk: 'moderate' },
  },
  // 34+28+18=80; readiness 110; risk 4+(8*2)+10+3+8+22=63, HOLD on the credit flag
  'tradewell-supply': {
    opportunity: 80,
    readiness: 100,
    risk: 63,
    readinessRaw: 110,
    recommendation: 'HOLD',
    step: 'sensitive-or-high-impact-flag',
    bands: { opportunity: 'high', readiness: 'high', risk: 'moderate' },
  },
};

function sum(result: Evaluation, score: ScoreName): number {
  return result.trace
    .filter((entry) => entry.score === score)
    .reduce((total, entry) => total + entry.contribution, 0);
}

function scenario(id: string): Answers {
  const found = scenarios.find((item) => item.id === id);
  if (!found) throw new Error(`missing scenario ${id}`);
  return found.answers;
}

describe('scenarios', () => {
  it('covers the workflow families and includes a HOLD example', () => {
    expect(scenarios).toHaveLength(16);
    expect(scenarios.map((item) => item.family)).toEqual([
      'Appointment reminders and scheduling',
      'Inbound inquiry triage',
      'Invoicing and bookkeeping follow-up',
      'Internal document and SOP search',
      'Notes about children',
      'Vendor invoice reconciliation',
      'Seasonal shift scheduling',
      'Internal FAQ and knowledge-base drafting',
      'Trades / Field Service',
      'Healthcare-adjacent admin',
      'Guest-facing hospitality',
      'Bookkeeping / Accounting',
      'Post-job review requests',
      'Trades dispatch / intake',
      'Retail inventory reordering',
      'Wholesale / B2B credit requests',
    ]);
    const results = scenarios.map((item) => evaluate(rubric, item.answers));
    expect(results.some((result) => result.recommendation === 'HOLD')).toBe(true);
    const newcomers = ['bramblewick-general', 'pebblewick-scoop', 'hearthline-hardware'];
    const profile = (id: string) => {
      const result = evaluate(rubric, scenario(id));
      return `${result.opportunity.score}/${result.readiness.score}/${result.risk.score}/${result.recommendation}`;
    };
    const added = newcomers.map((id) => profile(id));
    expect(new Set(added).size).toBe(added.length);
    const earlier = scenarios
      .map((item) => item.id)
      .filter((id) => !newcomers.includes(id))
      .map((id) => profile(id));
    for (const item of added) expect(earlier).not.toContain(item);
    const fresh = [
      'brackwater-plumbing',
      'lanternfen-dental',
      'tidewrack-inn',
      'marshpenny-books',
      'wrenthrush-landscape',
    ];
    const freshProfiles = fresh.map((id) => profile(id));
    expect(new Set(freshProfiles).size).toBe(freshProfiles.length);
    const prior = scenarios
      .map((item) => item.id)
      .filter((id) => !fresh.includes(id))
      .map((id) => profile(id));
    for (const item of freshProfiles) expect(prior).not.toContain(item);
    const brackwater = evaluate(rubric, scenario('brackwater-plumbing'));
    expect(brackwater.holdFlags).toEqual(['safety-critical']);
    expect(brackwater.risk.score).toBeGreaterThanOrEqual(rubric.thresholds.riskHold);
    const lanternfen = evaluate(rubric, scenario('lanternfen-dental'));
    expect(lanternfen.holdFlags).toEqual(['health']);
    expect(lanternfen.risk.score).toBeGreaterThanOrEqual(rubric.thresholds.riskHold);
    const wrenthrush = evaluate(rubric, scenario('wrenthrush-landscape'));
    expect(wrenthrush.holdFlags).toEqual([]);
    expect(wrenthrush.risk.score).toBeGreaterThanOrEqual(rubric.thresholds.riskHold);
    expect(wrenthrush.decision.step).toBe('risk-at-or-above-hold-threshold');
    const fenwhistle = evaluate(rubric, scenario('fenwhistle-dispatch'));
    expect(fenwhistle.holdFlags).toEqual([]);
    expect(fenwhistle.recommendation).toBe('PILOT');
    const wickhollow = evaluate(rubric, scenario('wickhollow-market'));
    expect(wickhollow.holdFlags).toEqual([]);
    expect(wickhollow.risk.score).toBe(63);
    expect(wickhollow.risk.score).toBe(rubric.thresholds.riskHold - 2);
    expect(wickhollow.recommendation).toBe('PILOT');
    const tradewell = evaluate(rubric, scenario('tradewell-supply'));
    expect(tradewell.holdFlags).toEqual(['financial-decisions-about-people']);
    expect(tradewell.risk.score).toBeLessThan(rubric.thresholds.riskHold);
    expect(tradewell.recommendation).toBe('HOLD');
    expect(tradewell.decision.step).toBe('sensitive-or-high-impact-flag');
  });

  it.each(scenarios.map((item) => item.id))('scores %s from the fixture', (id) => {
    const want = expected[id];
    if (!want) throw new Error(`missing expectation for ${id}`);
    const result = evaluate(rubric, scenario(id));
    expect(result.opportunity.score).toBe(want.opportunity);
    expect(result.readiness.score).toBe(want.readiness);
    expect(result.readiness.raw).toBe(want.readinessRaw);
    expect(result.risk.score).toBe(want.risk);
    expect(result.recommendation).toBe(want.recommendation);
    expect(result.decision.step).toBe(want.step);
    expect(result.opportunity.band).toBe(want.bands.opportunity);
    expect(result.readiness.band).toBe(want.bands.readiness);
    expect(result.risk.band).toBe(want.bands.risk);
    expect(sum(result, 'opportunity')).toBe(result.opportunity.score);
    expect(sum(result, 'readiness')).toBe(result.readiness.score);
    expect(sum(result, 'risk')).toBe(result.risk.score);
    expect(result).not.toHaveProperty('overall');
    expect(result).not.toHaveProperty('total');
    expect(JSON.stringify(result)).not.toMatch(/combined score/i);
  });

  it('answers every question with a known option', () => {
    for (const item of scenarios) {
      for (const criterion of rubric.criteria) {
        const value = item.answers[criterion.id];
        const ids = typeof value === 'string' ? [value] : value ?? [];
        expect(ids.length).toBeGreaterThan(0);
        for (const id of ids) {
          expect(criterion.options.some((option) => option.id === id)).toBe(true);
        }
      }
    }
  });
});

describe('HOLD precedence', () => {
  it('forces HOLD on a sensitive flag even when the scores would be PROCEED', () => {
    const held = evaluate(rubric, scenario('buttonlark-homework-club'));
    expect(held.recommendation).toBe('HOLD');
    expect(held.risk.score).toBeLessThan(rubric.thresholds.riskHold);
    expect(held.holdFlags).toEqual(['children']);
    const cleared = evaluate(rubric, {
      ...scenario('buttonlark-homework-club'),
      information: ['ordinary'],
    });
    expect(cleared.recommendation).toBe('PROCEED');
    expect(cleared.holdFlags).toEqual([]);
    expect(cleared.opportunity.score).toBe(held.opportunity.score);
    expect(cleared.readiness.score).toBe(held.readiness.score);
  });

  it('uses the flag step before the risk step when both would match', () => {
    const result = evaluate(rubric, {
      frequency: 'few-per-month',
      repetition: 'mostly-judgment',
      documentation: 'little-written',
      'input-stability': 'varies',
      'staff-grip': 'invent',
      review: 'none-yet',
      impact: 'might-be-seen',
      destination: 'internal',
      information: ['invoices', 'contact', 'ordinary', 'children'],
    });
    expect(result.risk.score).toBeGreaterThanOrEqual(rubric.thresholds.riskHold);
    expect(result.recommendation).toBe('HOLD');
    expect(result.decision.step).toBe('sensitive-or-high-impact-flag');
  });

  it('holds at the risk threshold and not one point below, with no sensitive flag', () => {
    const base = {
      frequency: 'few-per-month',
      repetition: 'mostly-judgment',
      documentation: 'little-written',
      'input-stability': 'varies',
      'staff-grip': 'invent',
    } as const;
    const atHold = evaluate(rubric, {
      ...base,
      review: 'none-yet',
      impact: 'might-be-seen',
      destination: 'internal',
      information: ['invoices', 'contact', 'ordinary'],
    });
    // 29 + (8*2) + 4 + 8 + 5 + 3 = 65
    expect(atHold.risk.score).toBe(65);
    expect(atHold.recommendation).toBe('HOLD');
    expect(atHold.decision.step).toBe('risk-at-or-above-hold-threshold');
    expect(atHold.holdFlags).toEqual([]);

    const under = evaluate(rubric, {
      ...base,
      review: 'none-yet',
      impact: 'outcome-could-change',
      destination: 'internal',
      information: ['ordinary'],
    });
    // 29 + (14*2) + 4 + 3 = 64
    expect(under.risk.score).toBe(64);
    expect(under.recommendation).toBe('PREPARE');
    expect(under.decision.step).toBe('prepare');
  });
});

describe('unknown, empty, and boundary inputs', () => {
  it('lowers readiness when an answer is Not sure and keeps it in the trace', () => {
    const sure = evaluate(rubric, scenario('quillbark-outfitters'));
    const unsure = evaluate(rubric, { ...scenario('quillbark-outfitters'), frequency: 'not-sure' });
    expect(unsure.readiness.score).toBe(sure.readiness.score - 8);
    expect(unsure.opportunity.score).toBe(sure.opportunity.score - 34);
    expect(unsure.trace.some((entry) => entry.kind === 'unknown' && entry.optionId === 'not-sure')).toBe(true);
    expect(unsure.recommendation).toBe('PREPARE');
  });

  it('traces every unanswered question on an empty input', () => {
    const result = evaluate(rubric, {});
    const unanswered = result.trace.filter((entry) => entry.kind === 'unanswered');
    expect(unanswered).toHaveLength(rubric.criteria.length);
    expect(result.opportunity.score).toBe(0);
    expect(result.readiness.raw).toBe(40 + rubric.criteria.length * rubric.unanswered.readiness);
    expect(result.readiness.score).toBe(0);
    expect(result.risk.score).toBe(0);
    expect(result.recommendation).toBe('PREPARE');
    expect(result.trace.some((entry) => entry.kind === 'clamp' && entry.score === 'readiness')).toBe(true);
  });

  it('traces a minimal input and does not ignore the remaining questions', () => {
    const result = evaluate(rubric, { frequency: 'many-per-day' });
    expect(result.opportunity.score).toBe(34);
    expect(result.readiness.score).toBe(0);
    expect(result.risk.score).toBe(0);
    expect(result.trace.filter((entry) => entry.kind === 'unanswered')).toHaveLength(rubric.criteria.length - 1);
    expect(result.recommendation).toBe('PREPARE');
  });

  it('rejects a multi-select that mixes Not sure with another option', () => {
    const base = scenario('kettlewhim-pottery');
    const forward = evaluate(rubric, { ...base, information: ['ordinary', 'not-sure'] });
    const backward = evaluate(rubric, { ...base, information: ['not-sure', 'ordinary'] });
    expect(forward.opportunity).toEqual(backward.opportunity);
    expect(forward.readiness).toEqual(backward.readiness);
    expect(forward.risk).toEqual(backward.risk);
    expect(forward.recommendation).toEqual(backward.recommendation);
    const informationTrace = forward.trace.filter((entry) => entry.criterionId === 'information');
    expect(informationTrace.some((entry) => entry.kind === 'selection' || entry.kind === 'unknown')).toBe(false);
    expect(informationTrace.some((entry) => entry.kind === 'unrecognized' && entry.optionId === '(mixed unknown)')).toBe(true);
    const ordinary = evaluate(rubric, { ...base, information: ['ordinary'] });
    const unsure = evaluate(rubric, { ...base, information: ['not-sure'] });
    expect(forward.risk.score).not.toBe(ordinary.risk.score);
    expect(forward.readiness.score).not.toBe(unsure.readiness.score);
  });

  it('traces an unrecognized option instead of dropping it', () => {
    const result = evaluate(rubric, { frequency: 'no-such-option' });
    expect(result.trace.some((entry) => entry.kind === 'unrecognized' && entry.why.includes('no-such-option'))).toBe(true);
    expect(result.readiness.raw).toBe(
      40 + rubric.unrecognized.readiness + (rubric.criteria.length - 1) * rubric.unanswered.readiness,
    );
  });

  it('is deterministic, including multi-select order and duplicates', () => {
    const first = evaluate(rubric, scenario('plimwort-salon'));
    const second = evaluate(rubric, scenario('plimwort-salon'));
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    const forward = evaluate(rubric, {
      ...scenario('kettlewhim-pottery'),
      information: ['contact', 'ordinary', 'invoices', 'ordinary'],
    });
    const backward = evaluate(rubric, {
      ...scenario('kettlewhim-pottery'),
      information: ['invoices', 'contact', 'ordinary'],
    });
    expect(JSON.stringify(forward)).toBe(JSON.stringify(backward));
  });

  it('does not mutate the answer object', () => {
    const answers = structuredClone(scenario('plimwort-salon'));
    const snapshot = structuredClone(answers);
    evaluate(rubric, answers);
    expect(answers).toEqual(snapshot);
  });

  it('places band edges on the rubric boundaries', () => {
    expect(bandFor(rubric, 0)).toBe('low');
    expect(bandFor(rubric, 39)).toBe('low');
    expect(bandFor(rubric, 40)).toBe('moderate');
    expect(bandFor(rubric, 69)).toBe('moderate');
    expect(bandFor(rubric, 70)).toBe('high');
    expect(bandFor(rubric, 100)).toBe('high');
  });

  it('applies recommendation thresholds at their exact edges', () => {
    const proceed = rubric.thresholds.proceed;
    const pilot = rubric.thresholds.pilot;
    const hold = rubric.thresholds.riskHold;
    const high = { opportunity: 100, readiness: 100, risk: 0 };
    expect(decide(rubric, {
      opportunity: proceed.opportunityMin,
      readiness: proceed.readinessMin,
      risk: proceed.riskMax,
    }, []).recommendation).toBe('PROCEED');
    expect(decide(rubric, {
      opportunity: proceed.opportunityMin,
      readiness: proceed.readinessMin,
      risk: proceed.riskMax + 1,
    }, []).recommendation).toBe('PILOT');
    expect(decide(rubric, {
      opportunity: proceed.opportunityMin - 1,
      readiness: 100,
      risk: 0,
    }, []).recommendation).toBe('PILOT');
    expect(decide(rubric, {
      opportunity: 100,
      readiness: proceed.readinessMin - 1,
      risk: 0,
    }, []).recommendation).toBe('PILOT');
    expect(decide(rubric, {
      opportunity: pilot.opportunityMin,
      readiness: pilot.readinessMin,
      risk: pilot.riskMax,
    }, []).recommendation).toBe('PILOT');
    expect(decide(rubric, {
      opportunity: pilot.opportunityMin,
      readiness: pilot.readinessMin - 1,
      risk: 0,
    }, []).recommendation).toBe('PREPARE');
    expect(decide(rubric, {
      opportunity: pilot.opportunityMin - 1,
      readiness: 100,
      risk: 0,
    }, []).recommendation).toBe('PREPARE');
    expect(decide(rubric, { ...high, risk: hold }, []).step).toBe('risk-at-or-above-hold-threshold');
    expect(decide(rubric, { ...high, risk: hold - 1 }, []).recommendation).toBe('PILOT');
    expect(decide(rubric, high, ['children']).step).toBe('sensitive-or-high-impact-flag');
    expect(decide(rubric, { ...high, risk: 90 }, ['children']).step).toBe('sensitive-or-high-impact-flag');
    expect(decide(rubric, { opportunity: 0, readiness: 0, risk: 0 }, []).recommendation).toBe('PREPARE');
  });
});
