// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';

// Needles are assembled so this file does not contain the contiguous strings
// it rejects. Labels below are what a failure prints.

const patterns = [
  {
    label: 'agent-id',
    test(text) {
      return /\bbc-[0-9a-f]{8}/i.test(text);
    },
  },
  {
    label: 'agent-session-link',
    needle: ['cursor.com/', 'agents'].join(''),
  },
  {
    label: 'background-agent-link',
    needle: ['cursor.com/', 'background-agent'].join(''),
  },
  {
    label: 'agent-query',
    needle: ['bcId', '='].join(''),
  },
  {
    label: 'pr-body-marker',
    needle: ['CURSOR_AGENT_', 'PR_BODY'].join(''),
  },
];

function privateLabels(text) {
  const found = [];
  const lower = text.toLowerCase();
  for (const pattern of patterns) {
    if (pattern.test) {
      if (pattern.test(text)) found.push(pattern.label);
      continue;
    }
    if (pattern.needle && lower.includes(pattern.needle.toLowerCase())) found.push(pattern.label);
  }
  return found;
}

async function readInput() {
  const file = process.argv[2];
  if (file && file !== '-') return readFileSync(file, 'utf8');
  if (process.stdin.isTTY) {
    process.stderr.write('public-metadata-check: pass a file path or pipe text on stdin\n');
    process.exit(2);
  }
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const labels = privateLabels(await readInput());
if (labels.length > 0) {
  process.stderr.write(`public-metadata-check: private pattern matched (${labels.join(', ')})\n`);
  process.exit(1);
}
