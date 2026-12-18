# Security

AI Workflow Readiness is a static educational page. It runs in the browser from files it loads from its own origin. It does not collect answers, contact details, or accounts, and it does not call a model.

## Threat model

The page walks through one workflow at a time and can queue up to four of those workflows in the tab. A person selects options. The scoring functions, the portfolio order, the rubric reference, and the downgrade check run locally and keep the three scores separate. Selections live in memory for that tab. They are not written to web storage or cookies, and the page does not send them over the network. Copy link to selections writes the chosen question and option ids into the URL hash. The browser keeps that URL in its history. Changing an answer, or choosing another workflow, replaces the current address so that hash is removed and a reload starts fresh. Load saved JSON reads a local summary file in memory and keeps only question and option ids that match the rubric. Load portfolio JSON does the same for a portfolio file and rebuilds labels from the validated ids.

Download summary, and the portfolio Markdown and JSON downloads, build a file in memory and hand it to the browser as a blob URL. A summary file contains the current selections, the three separate scores, the recommendation, and the checklist. A what-if or comparison file also contains the baseline selections and the per-score change. A portfolio file contains each queued workflow's three scores, recommendation, sequencing group, and HOLD blockers. The page does not send that file anywhere and does not write it to web storage.

What this page is built to resist:

- Another site embedding the page, once a host sends `frame-ancestors` as a response header.
- The page loading scripts, styles, fonts, or connections from anywhere else.
- A form or plugin posting data out.
- A `<base>` tag sending later URLs somewhere else.
- The browser treating a response as a different file type than declared, when the host sends `X-Content-Type-Options`.
- Secrets and private session markers landing in the public git history.

What it does not do:

- It does not identify a person.
- It does not store a result.
- It does not review a real business.
- It is not a control for a production workflow.

The examples are fictional. The recommendation is a teaching label from the rubric in this repository.

## Content security policy

`index.html` sets the policy in a meta tag:

`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`

| Directive | Why it is there |
| --- | --- |
| `default-src 'self'` | Anything not named below can only come from this origin. |
| `script-src 'self'` | Only this site's scripts. No inline script. |
| `style-src 'self'` | Only this site's stylesheet. No inline style attributes. |
| `img-src 'self' data:` | Images from this site, plus a `data:` image if one is needed. |
| `font-src 'self'` | No remote fonts. The page uses a system font stack. |
| `connect-src 'none'` | No fetch, XHR, WebSocket, or beacon. |
| `object-src 'none'` | No plugins or embedded objects. |
| `base-uri 'none'` | No `<base>` tag. |
| `form-action 'none'` | No form submission. The page has no free-text fields and no forms. |
| `frame-ancestors 'none'` | Do not allow other sites to frame the page. |

`frame-ancestors` is enforced only when a host sends `Content-Security-Policy` as a response header. Browsers ignore that directive in a meta tag. The meta tag still includes it so the page policy and the header example stay the same list. `hosting/_headers` is the header copy. `hosting/headers.md` explains the other response headers. `hosting/github-pages.md` notes that GitHub Pages cannot set those headers, so the meta policy remains the fallback there. This repository does not enable Pages and does not deploy.

`npm run dev` turns off live reload because `connect-src 'none'` would block it. Use `npm run build` and `npm run preview` to see the page the browser tests run.

The print summary calls `window.print()` from this site's script. That stays inside `script-src 'self'`.

The summary download creates a blob URL and clicks a link with a `download` attribute. That is not a connection, so `connect-src 'none'` stays as written. The browser tests fail if that click reports a content-security-policy violation.

Copy link to selections puts rubric question and option ids in the URL hash and can place that URL on the clipboard. That URL is the current history entry. It is not a connection, a form post, or a web-storage write. The page reads a hash only to restore selections. A fragment that is not an `s1` selection hash, such as the skip link's `#content`, is ignored. Malformed `s1` text is rejected, and the page shows a short notice that does not repeat the hash. A valid hash clears an earlier notice. Anyone who can see the address bar or the browser history can see those ids. Changing an answer, or choosing another workflow, calls `history.replaceState` with the current path and query so the hash is gone and reloading that address starts fresh. An older history entry that still contains a selection link can open those selections. Load saved JSON reads a local file with `file.text()`, keeps only known question and option ids, and ignores every other field. A file over 64 KB, or a file that does not yield a selection, leaves the current answers in place and shows a short notice that does not repeat the file. Load portfolio JSON uses the same size cap and the same id checks, rebuilds labels from the validated answers, and does not write the URL hash. The page does not add a `<base>` element. `style-src 'self'` still disallows inline style attributes, so score meters set their width from stylesheet rules.

## Pre-push scan

`scripts/prepush-scan.sh` is a local fail-closed gate. Run it and require exit 0 before every push.

The gate binds one outgoing identity before it scans. Run it yourself and it uses the current branch tip. A detached HEAD is refused. When Git calls it as a pre-push hook, it reads the outgoing refs from standard input. It refuses a malformed revision, a ref that does not point at the stated commit, a value that is not a commit, and a remote base commit that is not available locally. The scanned object is that commit and its tree. Staged changes and uncommitted files are not the scanned object.

It downloads Betterleaks v1.7.4 for Linux x64 from the official GitHub release, checks the archive SHA256 against the digest on the GitHub release API, and scans on this machine. The tree scan exports that commit. The history scan uses a clean checkout of that commit and the outgoing range: the remote base when the hook supplies one, `origin/main` when you run the script yourself and that ref exists, otherwise the history reachable from the outgoing commit. It does not upload the repository, and it does not send candidates to a live validation service.

The same gate also rejects, in that commit's files, ref name, and outgoing commit messages:

- ids shaped like `bc-` plus eight hexadecimal characters
- agent-session links and background-agent links on `cursor.com`
- an agent id query parameter
- the automation marker that wraps generated pull-request text
- a private internal repository name, a company email address, and private keys

Tracked `.env` paths and a loopback host with a port are checked on the outgoing tree. The loopback check reads committed config and workflow files, not the working copy. The allowlist for those extra checks is empty. Needles that would match the scripts themselves are assembled at runtime so the checkers do not contain the contiguous strings. A match prints a label. It does not print the matched text.

If the identity is ambiguous, the digest cannot be fetched, the archive does not match, the scanner errors, or a pattern matches, the script exits non-zero. Do not push.

## Public metadata check

`scripts/public-metadata-check.mjs` is a dependency-free Node script for text that is about to be published. Pass `--scope` as `text` (the default), `pr`, `report`, `artifact`, or `tree`. Those scopes use one prose set:

- ids shaped like `bc-` plus eight hexadecimal characters
- agent-session links and background-agent links on `cursor.com`
- an agent id query parameter
- the automation marker that wraps generated pull-request text
- a private internal repository name, a company email address, and a private-key block

Tracked env filenames and the loopback host in committed config are not prose rules. `scripts/prepush-bind.mjs` applies those to the outgoing tree. Putting them in the prose set would make ordinary documentation look like a finding, so the scopes stay separate. None of the scopes drops a pattern another prose scope checks.

```sh
node scripts/public-metadata-check.mjs --scope pr path/to/file.txt
node scripts/public-metadata-check.mjs --scope report path/to/file.txt
node scripts/public-metadata-check.mjs --scope artifact path/to/file.txt
node scripts/public-metadata-check.mjs < path/to/file.txt
```

Exit 0 means none of those patterns matched. Exit 1 means one did. The failure names a label. It does not print the matched text. Exit 2 means the scope is unknown, or no file and no piped text were provided.

Continuous integration runs this script with `--scope report` on the Playwright report when browser tests fail, before that report can be uploaded. The upload is the Playwright HTML report only, and only after that scan exits 0. Traces, video, and screenshots are off, and the Playwright config does not pass an environment block into the report, so a report is not a place for tokens or environment variables.

## Project checks

`.github/workflows/ci.yml` runs on pull requests when they are opened, updated, reopened, or marked ready for review, and on pushes to `main`. Draft pull requests run the same checks. A pull-request update cancels only that pull request's in-progress run. A push to `main` is not cancelled.

The workflow token can read repository contents. The CodeQL job can also write security events. Checkout does not persist credentials. The workflow does not use `pull_request_target` or `workflow_run`, does not inherit secrets, and does not request a self-hosted or larger runner. Actions and reusable workflows are pinned to full commits.

`npm ci` installs from the lockfile. The dependency scan calls the shared npm scanner with network queries off and with no approved-findings file. The secret scan calls the shared history and tree scanner with canary verification on and the isolated runner off. On a pull request it passes that event's base and head commits. On a push to `main` the shared scanner uses the pushed commit. The CodeQL job analyzes JavaScript and TypeScript.

The four jobs are `check`, `dependency-scan`, `secret-scan`, and `codeql`.

## Dependencies and licenses

There are no runtime dependencies. Dev dependencies are pinned in `package.json` and `package-lock.json`. `npm audit --omit=dev` should report nothing, because that audit ignores dev dependencies and the runtime set is empty.

`npm run licenses` fails if an installed package uses a license outside the permissive set in `scripts/license-check.mjs`: MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, BlueOak-1.0.0, CC0-1.0, and Python-2.0.

Two MPL-2.0 names are the documented exception, and both are devDependencies the page does not load: axe-core and its Playwright helper, because the browser tests run that scan, and lightningcss (including its platform packages), because Vite uses it while building CSS. A different license on those names still fails. Any other MPL package fails.

`package.json` sets `"private": true` and `"license": "Apache-2.0"`.

## Reporting a vulnerability

Report a vulnerability through GitHub private vulnerability reporting for this repository, under Security Advisories. Do not open a public issue for a security report.

## Known limitations

- The meta policy cannot enforce `frame-ancestors`. A host has to send the header.
- The files in `hosting/` are examples. `npm run build` copies `hosting/_headers` to the build root without changing its bytes. Nothing in this repository publishes that directory or applies the headers.
- This repository does not set branch protection or required status checks. A pull request runs the workflow in that pull request. A passing check name is not a separate attestation from a protected default branch.
- GitHub Pages cannot set custom response headers.
- The automated browser scans are checks, not an accessibility conformance claim.
- The print view is a one-page summary generated when the scores are on screen. It includes a three-line checklist taken from the selections. The date is the local date at that time. It is not stored.
- The summary download is a blob URL created for that click. Closing the tab drops it. The page does not keep a copy.
- Selections disappear when the tab closes. Refreshing the page starts over.
