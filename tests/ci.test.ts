// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');

describe('project CI', () => {
  it('runs on pull-request updates and on main, with pull-request cancellation only', () => {
    expect(workflow).toContain('types: [opened, synchronize, reopened, ready_for_review]');
    expect(workflow).toContain('branches: [main]');
    expect(workflow).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
    expect(workflow).toContain('github.run_id');
    expect(workflow).not.toContain('pull_request_target');
    expect(workflow).not.toContain('workflow_run');
  });

  it('keeps the token read-only except for the CodeQL job', () => {
    expect(workflow).toContain('permissions:\n  contents: read');
    expect(workflow.match(/security-events: write/g)).toHaveLength(1);
    expect(workflow).toContain('persist-credentials: false');
    expect(workflow).not.toMatch(/\bsecrets\s*:/);
    expect(workflow).not.toContain('self-hosted');
    expect(workflow).not.toContain('id-token:');
    expect(workflow).not.toContain('packages:');
  });

  it('pins every action and reusable workflow to a full commit', () => {
    const uses = workflow.match(/uses:\s+\S+/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(5);
    for (const line of uses) {
      expect(line).toMatch(/@[0-9a-f]{40}$/);
    }
    expect(workflow).toContain(
      'security-dependencies-npm.yml@2f38cc69535af5f91cf06048b6412136873270b3',
    );
    expect(workflow).toContain(
      'security-secrets.yml@48aae1bb54e5857a0113e0a02928b7646de1286c',
    );
    expect(workflow).toContain(
      'security-codeql-js.yml@a377e52ba698e93d012aa553e4de4af39ba75799',
    );
  });

  it('scans dependencies offline and binds the secret scan to the event commits', () => {
    expect(workflow).toContain('online_queries: false');
    expect(workflow).not.toContain('accepted_findings');
    expect(workflow).toContain('verify_canary: true');
    expect(workflow).toContain('use_isolated_runner: false');
    expect(workflow).toContain("scan_is_pull_request: ${{ github.event_name == 'pull_request' }}");
    expect(workflow).toContain('scan_base_sha: ${{ github.event.pull_request.base.sha || \'\' }}');
    expect(workflow).toContain('scan_head_sha: ${{ github.event.pull_request.head.sha || \'\' }}');
    expect(workflow).toContain('npm ci');
    expect(workflow).not.toContain('npm install');
  });

  it('scans a failed browser report before the only upload', () => {
    expect(workflow).toContain('node scripts/public-metadata-check.mjs --scope report "$file"');
    expect(workflow).toContain("if: failure() && steps.report_scan.outcome == 'success'");
    expect(workflow).toContain('path: playwright-report/');
    expect(workflow.match(/actions\/upload-artifact@/g)).toHaveLength(1);
  });
});
