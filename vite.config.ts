// SPDX-License-Identifier: Apache-2.0
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';
import { validateRubric } from './src/rubric/validate.ts';

function copyHostingHeaders(): Plugin {
  let destination = '';
  return {
    name: 'copy-hosting-headers',
    apply: 'build',
    configResolved(config) {
      destination = resolve(config.root, config.build.outDir, '_headers');
    },
    writeBundle() {
      const source = fileURLToPath(new URL('./hosting/_headers', import.meta.url));
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(source, destination);
    },
  };
}

function rubricGate(): Plugin {
  return {
    name: 'rubric-gate',
    apply: 'build',
    buildStart() {
      const path = fileURLToPath(new URL('./src/rubric/rubric.v1.json', import.meta.url));
      const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
      const result = validateRubric(raw);
      if (!result.ok) {
        this.error(`Rubric v1 failed validation:\n${result.errors.join('\n')}`);
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [rubricGate(), copyHostingHeaders()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    hmr: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    sourcemap: false,
    cssCodeSplit: false,
    modulePreload: {
      polyfill: false,
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
