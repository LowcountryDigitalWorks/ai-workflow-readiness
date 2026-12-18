// SPDX-License-Identifier: Apache-2.0

import type { Answers } from '../rubric/types';

export interface Scenario {
  id: string;
  title: string;
  business: string;
  family: string;
  summary: string;
  answers: Answers;
}

export const scenarios: readonly Scenario[] = [
  {
    id: 'plimwort-salon',
    title: 'Appointment reminders',
    business: 'Plimwort Salon',
    family: 'Appointment reminders and scheduling',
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
];

export function scenarioById(id: string): Scenario | undefined {
  return scenarios.find((scenario) => scenario.id === id);
}
