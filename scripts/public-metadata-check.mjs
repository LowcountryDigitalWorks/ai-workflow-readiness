// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';

// Needles are assembled so this file does not contain the contiguous strings
// it rejects. Labels below are what a failure prints.

// Prose surfaces share one set. Filename and config-host rules stay in the
// pre-push binder, because those rules describe committed paths and config
// files rather than pull-request, report, or artifact text.
const prosePatterns = [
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
  {
    label: 'internal-repository',
    needle: ['business-', 'operations'].join(''),
  },
  {
    label: 'company-email',
    needle: ['@lowcountrydigitalworks.', 'com'].join(''),
  },
  {
    label: 'private-key',
    test(text) {
      return /-----BEGIN (?:RSA |OPENSSH |EC |DSA |PGP )?PRIVATE KEY-----/.test(text);
    },
  },
];

const scopes = {
  text: prosePatterns,
  pr: prosePatterns,
  report: prosePatterns,
  artifact: prosePatterns,
  tree: prosePatterns,
};

function privateLabels(text, patterns) {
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

function usage() {
  process.stderr.write('public-metadata-check: pass a file path or pipe text on stdin\n');
  process.exit(2);
}

function parseArgs(argv) {
  let scope = 'text';
  const rest = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--scope') {
      const value = argv[index + 1];
      index += 1;
      if (!value || !Object.hasOwn(scopes, value)) {
        process.stderr.write('public-metadata-check: unknown scope\n');
        process.exit(2);
      }
      scope = value;
      continue;
    }
    rest.push(arg);
  }
  if (rest.length > 1) usage();
  return { scope, file: rest[0] };
}

async function readInput(file) {
  if (file && file !== '-') return readFileSync(file, 'utf8');
  if (process.stdin.isTTY) usage();
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const parsed = parseArgs(process.argv.slice(2));
const labels = privateLabels(await readInput(parsed.file), scopes[parsed.scope]);
if (labels.length > 0) {
  process.stderr.write(`public-metadata-check: private pattern matched (${labels.join(', ')})\n`);
  process.exit(1);
}
