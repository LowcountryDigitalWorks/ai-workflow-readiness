// SPDX-License-Identifier: Apache-2.0

import type { Answers } from '../rubric/types';

export const WORK_TYPES = [
  'Customer messages & reminders',
  'Intake & triage',
  'Documents & knowledge',
  'Money & bookkeeping',
  'Scheduling & field notes',
] as const;

export type WorkType = (typeof WORK_TYPES)[number];

export type WorkTypeFilter = 'all' | WorkType;

export interface Scenario {
  id: string;
  title: string;
  business: string;
  family: string;
  workType: WorkType;
  summary: string;
  answers: Answers;
}

export interface ComparePreset {
  id: string;
  label: string;
  leftId: string;
  rightId: string;
}

export const scenarios: readonly Scenario[] = [
  {
    id: 'plimwort-salon',
    title: 'Appointment reminders',
    business: 'Plimwort Salon',
    family: 'Appointment reminders and scheduling',
    workType: 'Customer messages & reminders',
    summary:
      'The front desk at this fictional salon sends reminder notes for haircut appointments. The steps are written down, the fields are the same each time, and a person checks every note before it goes out. The notes use a client name and a phone number. They do not include health information.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'same-fields',
      'staff-grip': 'follow',
      review: 'every-item',
      impact: 'easy-to-fix',
      destination: 'after-approval',
      information: ['ordinary', 'contact'],
    },
  },
  {
    id: 'quillbark-outfitters',
    title: 'Inbound inquiry triage',
    business: 'Quillbark Outfitters',
    family: 'Inbound inquiry triage',
    workType: 'Intake & triage',
    summary:
      'Staff at this fictional outdoor shop sort incoming questions about packs, repairs, and store hours. The volume is high, the questions are not all shaped the same way, and only a sample is reviewed. Notes exist, with gaps.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mixed',
      documentation: 'some-notes',
      'input-stability': 'mostly-similar',
      'staff-grip': 'gaps',
      review: 'sample',
      impact: 'might-be-seen',
      destination: 'after-approval',
      information: ['ordinary', 'contact'],
    },
  },
  {
    id: 'kettlewhim-pottery',
    title: 'Invoice follow-up',
    business: 'Kettlewhim Pottery',
    family: 'Invoicing and bookkeeping follow-up',
    workType: 'Money & bookkeeping',
    summary:
      'This fictional studio sends a few invoice reminders each week. Amounts and wording vary, little is written down, and the owner still builds each note from scratch. A person checks every draft before it is sent. The notes mention payment status, not a decision about a person’s credit or benefits.',
    answers: {
      frequency: 'several-per-week',
      repetition: 'mixed',
      documentation: 'little-written',
      'input-stability': 'varies',
      'staff-grip': 'invent',
      review: 'every-item',
      impact: 'might-be-seen',
      destination: 'after-approval',
      information: ['ordinary', 'contact', 'invoices'],
    },
  },
  {
    id: 'spokehenge-cycles',
    title: 'Shop manual search',
    business: 'Spokehenge Cycles',
    family: 'Internal document and SOP search',
    workType: 'Documents & knowledge',
    summary:
      'Mechanics at this fictional shop look up their own repair notes several times a week. The manuals are written, a person checks what they use, and the notes stay in the shop. The questions are similar but not identical.',
    answers: {
      frequency: 'several-per-week',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'mostly-similar',
      'staff-grip': 'follow',
      review: 'every-item',
      impact: 'easy-to-fix',
      destination: 'internal',
      information: ['ordinary'],
    },
  },
  {
    id: 'buttonlark-homework-club',
    title: 'Afternoon notes',
    business: 'Buttonlark Homework Club',
    family: 'Notes about children',
    workType: 'Documents & knowledge',
    summary:
      'This fictional after-school club wants a helper that drafts end-of-day notes about each child’s afternoon. The routine is written, a person would review every draft, and the drafts would stay in the staff book. The subject is children, so the rubric returns HOLD even though the other scores would have cleared PROCEED.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'same-fields',
      'staff-grip': 'follow',
      review: 'every-item',
      impact: 'easy-to-fix',
      destination: 'internal',
      information: ['children'],
    },
  },
  {
    id: 'bramblewick-general',
    title: 'Vendor invoice reconciliation',
    business: 'Bramblewick General',
    family: 'Vendor invoice reconciliation',
    workType: 'Money & bookkeeping',
    summary:
      'Clerks at this fictional general store match vendor invoices to delivery notes many times a day. The fields are the same each time, the routine is written, and a person checks every match before it is filed. A wrong amount could change what the store pays. The notes mention invoices and payment status, not a decision about a person’s credit.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'same-fields',
      'staff-grip': 'follow',
      review: 'every-item',
      impact: 'outcome-could-change',
      destination: 'internal',
      information: ['ordinary', 'invoices'],
    },
  },
  {
    id: 'pebblewick-scoop',
    title: 'Seasonal shift scheduling',
    business: 'Pebblewick Scoop',
    family: 'Seasonal shift scheduling',
    workType: 'Scheduling & field notes',
    summary:
      'Managers at this fictional seasonal ice-cream shop draft the weekly shift sheet. The work mixes a repeated form with judgment about the busy hours. Some notes exist, and a person reviews a sample of the drafts. The sheet stays in the shop. The manager still decides who works, so this is not an employment decision about a person.',
    answers: {
      frequency: 'several-per-week',
      repetition: 'mixed',
      documentation: 'some-notes',
      'input-stability': 'mostly-similar',
      'staff-grip': 'gaps',
      review: 'sample',
      impact: 'might-be-seen',
      destination: 'internal',
      information: ['ordinary'],
    },
  },
  {
    id: 'hearthline-hardware',
    title: 'Internal FAQ drafting',
    business: 'Hearthline Hardware',
    family: 'Internal FAQ and knowledge-base drafting',
    workType: 'Documents & knowledge',
    summary:
      'Floor staff at this fictional hardware store draft answers for a shop FAQ from questions that repeat all day. A written routine exists, a person checks every draft, and the drafts stay on the staff shelf. The notes are ordinary operations text.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'mostly-similar',
      'staff-grip': 'follow',
      review: 'every-item',
      impact: 'easy-to-fix',
      destination: 'internal',
      information: ['ordinary'],
    },
  },
  {
    id: 'brackwater-plumbing',
    title: 'Technician job notes',
    business: 'Brackwater Plumbing & Drain',
    family: 'Trades / Field Service',
    workType: 'Scheduling & field notes',
    summary:
      'Technicians at this fictional plumbing shop write job notes that include gas and water shutoff steps. The work happens many times a day, the notes mix a repeated form with judgment, and a person checks every note before it stays in the shop. The notes include a customer phone number and a shutoff step where a mistake could hurt someone or damage property.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mixed',
      documentation: 'some-notes',
      'input-stability': 'varies',
      'staff-grip': 'gaps',
      review: 'every-item',
      impact: 'outcome-could-change',
      destination: 'internal',
      information: ['ordinary', 'contact', 'safety-critical'],
    },
  },
  {
    id: 'lanternfen-dental',
    title: 'Appointment reminder confirmations',
    business: 'Lanternfen Family Dental',
    family: 'Healthcare-adjacent admin',
    workType: 'Customer messages & reminders',
    summary:
      'The front desk at this fictional dental office sends appointment reminder confirmations. The fields are the same each time, a written routine exists, and a person would look at every note, but the notes go out automatically. The reminders include a phone number and health information about the visit.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'same-fields',
      'staff-grip': 'follow',
      review: 'every-item',
      impact: 'might-be-seen',
      destination: 'automatic',
      information: ['contact', 'health'],
    },
  },
  {
    id: 'tidewrack-inn',
    title: 'Guest message drafts',
    business: 'Tidewrack Inn',
    family: 'Guest-facing hospitality',
    workType: 'Customer messages & reminders',
    summary:
      'Staff at this fictional inn draft replies to guest messages. The messages mix routine questions with judgment, some notes exist, and a person approves every reply before it is sent. The drafts use a guest name and a phone number. They do not include health, legal, or payment decisions.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mixed',
      documentation: 'some-notes',
      'input-stability': 'mostly-similar',
      'staff-grip': 'gaps',
      review: 'every-item',
      impact: 'might-be-seen',
      destination: 'after-approval',
      information: ['ordinary', 'contact'],
    },
  },
  {
    id: 'marshpenny-books',
    title: 'Receipt coding',
    business: 'Marshpenny Books',
    family: 'Bookkeeping / Accounting',
    workType: 'Money & bookkeeping',
    summary:
      'Bookkeepers at this fictional shop sort client receipts and code routine transactions. The work repeats many times a day, some notes exist, and a person reviews a sample before the codes stay inside the shop. The notes mention invoices and payment status, not a decision about a person\'s credit.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'some-notes',
      'input-stability': 'mostly-similar',
      'staff-grip': 'gaps',
      review: 'sample',
      impact: 'outcome-could-change',
      destination: 'internal',
      information: ['ordinary', 'invoices'],
    },
  },
  {
    id: 'wrenthrush-landscape',
    title: 'Post-job review requests',
    business: 'Wrenthrush Lawn & Landscape',
    family: 'Post-job review requests',
    workType: 'Customer messages & reminders',
    summary:
      'This fictional lawn crew wants review requests to go out automatically after each job. The fields are the same each time, some notes exist, and no person reviews a request before it is sent. The notes use a customer name and a phone number. Nothing in the workflow is a safety, health, legal, or employment decision. The risk score is what forces HOLD.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'some-notes',
      'input-stability': 'same-fields',
      'staff-grip': 'gaps',
      review: 'none-yet',
      impact: 'might-be-seen',
      destination: 'automatic',
      information: ['ordinary', 'contact'],
    },
  },
  {
    id: 'fenwhistle-dispatch',
    title: 'Service call dispatch',
    business: 'Fenwhistle Heating & Air',
    family: 'Trades dispatch / intake',
    workType: 'Intake & triage',
    summary:
      'Dispatch staff at this fictional heating and air shop sort incoming service calls and web requests into routine maintenance, repair, and quote requests. The calls arrive many times a day in very different shapes. Some notes exist, a person checks every sorted request, and the sorted list stays inside the shop. Sorting a request does not decide any gas, electrical, or shutoff step.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mixed',
      documentation: 'some-notes',
      'input-stability': 'varies',
      'staff-grip': 'gaps',
      review: 'every-item',
      impact: 'might-be-seen',
      destination: 'internal',
      information: ['ordinary', 'contact'],
    },
  },
  {
    id: 'wickhollow-market',
    title: 'Supplier reorder lists',
    business: 'Wickhollow Market',
    family: 'Retail inventory reordering',
    workType: 'Money & bookkeeping',
    summary:
      "The owner of this fictional neighborhood market drafts supplier reorder lists from shelf counts several times a week. The steps are mostly the same each time, and some notes exist. A person reviews a sample of the lists, and purchase orders go to suppliers only after the owner approves them. A wrong quantity could change what the market spends. The lists mention invoices and payment status, not a decision about a person's credit.",
    answers: {
      frequency: 'several-per-week',
      repetition: 'mostly-same',
      documentation: 'some-notes',
      'input-stability': 'mostly-similar',
      'staff-grip': 'gaps',
      review: 'sample',
      impact: 'outcome-could-change',
      destination: 'after-approval',
      information: ['ordinary', 'invoices'],
    },
  },
  {
    id: 'tradewell-supply',
    title: 'Trade account credit replies',
    business: 'Tradewell Supply Co.',
    family: 'Wholesale / B2B credit requests',
    workType: 'Money & bookkeeping',
    summary:
      'The office at this fictional wholesale supplier drafts replies to trade customers who ask for a higher credit limit or a payment plan. The routine is written down, the fields are the same each time, and a person reviews every draft before it goes out after approval. The drafts recommend whether to approve credit or a payment plan for a customer, which is a financial decision about a person, so the rubric returns HOLD even though opportunity and readiness are high and risk is under the hold line.',
    answers: {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'same-fields',
      'staff-grip': 'follow',
      review: 'every-item',
      impact: 'might-be-seen',
      destination: 'after-approval',
      information: ['ordinary', 'invoices', 'financial-decisions-about-people'],
    },
  },
];

export function scenarioById(id: string): Scenario | undefined {
  return scenarios.find((scenario) => scenario.id === id);
}

export function isWorkType(value: string): value is WorkType {
  return (WORK_TYPES as readonly string[]).includes(value);
}

export function parseWorkTypeFilter(value: string): WorkTypeFilter | null {
  if (value === 'all' || isWorkType(value)) return value;
  return null;
}

export function workTypeSlug(value: WorkTypeFilter): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function scenariosForWorkType(
  list: readonly Scenario[],
  filter: WorkTypeFilter,
): readonly Scenario[] {
  if (filter === 'all') return list;
  return list.filter((scenario) => scenario.workType === filter);
}

export function workTypeCounts(list: readonly Scenario[]): Record<WorkType, number> {
  const counts = Object.fromEntries(WORK_TYPES.map((type) => [type, 0])) as Record<WorkType, number>;
  for (const scenario of list) counts[scenario.workType] += 1;
  return counts;
}

export const COMPARE_PRESETS: readonly ComparePreset[] = [
  {
    id: 'high-opportunity-hold',
    label: "High opportunity, still HOLD (children's information)",
    leftId: 'buttonlark-homework-club',
    rightId: 'plimwort-salon',
  },
  {
    id: 'risk-forces-hold',
    label: 'When risk alone forces HOLD',
    leftId: 'wrenthrush-landscape',
    rightId: 'hearthline-hardware',
  },
  {
    id: 'small-practice-gap',
    label: 'Small differences in practice',
    leftId: 'tidewrack-inn',
    rightId: 'quillbark-outfitters',
  },
  {
    id: 'near-risk-line',
    label: 'Just under the risk hold line vs over it',
    leftId: 'wickhollow-market',
    rightId: 'wrenthrush-landscape',
  },
  {
    id: 'flag-beats-high-scores',
    label: 'High scores, still HOLD (a credit decision about a customer)',
    leftId: 'tradewell-supply',
    rightId: 'bramblewick-general',
  },
];

export function comparePresetById(id: string): ComparePreset | undefined {
  return COMPARE_PRESETS.find((preset) => preset.id === id);
}

export function comparePresetFor(leftId: string, rightId: string): ComparePreset | undefined {
  return COMPARE_PRESETS.find((preset) => preset.leftId === leftId && preset.rightId === rightId);
}

/** One fictional workflow for each recommendation, used only as an in-memory queue. */
export const STARTER_SET_IDS = [
  'plimwort-salon',
  'quillbark-outfitters',
  'kettlewhim-pottery',
  'buttonlark-homework-club',
] as const;
