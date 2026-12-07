// SPDX-License-Identifier: Apache-2.0

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ALLOWED = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'Python-2.0',
]);

// MPL-2.0 is not in the permissive set. These dev-only tools are the exception:
// - axe-core and @axe-core/playwright: the browser tests require an axe-core scan.
// - lightningcss and its platform package: Vite uses them to transform CSS at
//   build time. They are not imported by the page.
// A different license on these names still fails. Any other MPL package fails.
const MPL_DEV_TOOLS = new Set(['axe-core', '@axe-core/playwright', 'lightningcss']);

function isAllowedMplTool(name) {
  if (MPL_DEV_TOOLS.has(name)) return true;
  return name.startsWith('lightningcss-');
}

const ALIASES = new Map([
  ['MIT', 'MIT'],
  ['ISC', 'ISC'],
  ['BSD-2-Clause', 'BSD-2-Clause'],
  ['BSD-3-Clause', 'BSD-3-Clause'],
  ['Apache-2.0', 'Apache-2.0'],
  ['Apache 2.0', 'Apache-2.0'],
  ['0BSD', '0BSD'],
  ['BlueOak-1.0.0', 'BlueOak-1.0.0'],
  ['CC0-1.0', 'CC0-1.0'],
  ['Python-2.0', 'Python-2.0'],
  ['MPL-2.0', 'MPL-2.0'],
]);

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function tokensOf(license) {
  if (Array.isArray(license)) {
    return license.flatMap((entry) => tokensOf(entry && entry.type ? entry.type : entry));
  }
  if (license && typeof license === 'object' && typeof license.type === 'string') {
    return tokensOf(license.type);
  }
  if (typeof license !== 'string' || license.trim() === '') return null;
  return license
    .replace(/[()]/g, ' ')
    .split(/\s+(?:OR|AND|WITH)\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

const root = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
if (root.private !== true) fail('package.json private must be true');
if (root.license !== 'Apache-2.0') fail('package.json license must be Apache-2.0');
if (root.dependencies && Object.keys(root.dependencies).length > 0) {
  fail('runtime dependencies are not allowed');
}

const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const packages = lock.packages ?? {};
let checked = 0;

for (const [key, meta] of Object.entries(packages)) {
  if (key === '') continue;
  const packageJsonPath = join(process.cwd(), key, 'package.json');
  if (!existsSync(packageJsonPath)) {
    if (meta && meta.optional) continue;
    fail(`Installed package is missing: ${key}`);
    continue;
  }
  const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  const name = typeof pkg.name === 'string' ? pkg.name : key;
  const tokens = tokensOf(pkg.license);
  if (!tokens || tokens.length === 0) {
    fail(`${name} has no license`);
    continue;
  }
  checked += 1;
  for (const token of tokens) {
    const normalized = ALIASES.get(token);
    if (normalized && ALLOWED.has(normalized)) continue;
    if (normalized === 'MPL-2.0' && isAllowedMplTool(name)) continue;
    fail(`${name} license "${token}" is outside the permissive set`);
  }
}

if (checked === 0) fail('no installed packages were checked');

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log(`License check passed for ${checked} packages. Runtime dependencies: 0.`);
