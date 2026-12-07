# Security

AI Workflow Readiness is a static educational page. It runs in the browser from files it loads from its own origin. It does not collect answers, contact details, or accounts, and it does not call a model.

## Threat model

The page is one workflow walkthrough. A person selects options. The scoring functions run locally and keep the three scores separate. Selections live in memory for that tab and are not written to web storage, cookies, or a server.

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

## Pre-push scan

`scripts/prepush-scan.sh` is a local fail-closed gate. Run it and require exit 0 before every push.

It downloads Betterleaks v1.7.4 for Linux x64 from the official GitHub release, checks the archive SHA256 against the digest on the GitHub release API, and scans on this machine. It scans the tree at `HEAD` and the outgoing commit range, including commit messages. It does not upload the repository, and it does not send candidates to a live validation service.

The same script also rejects:

- ids shaped like `bc-` plus eight hexadecimal characters
- agent-session links and background-agent links on `cursor.com`
- an agent id query parameter
- the automation marker that wraps generated pull-request text
- a private internal repository name, a company email address, private keys, tracked `.env` files, and `localhost:` in committed config

The allowlist for those extra checks is empty. Needles that would match this script itself are assembled at runtime so the checker does not contain the contiguous strings.

If the digest cannot be fetched, the archive does not match, the scanner errors, or a pattern matches, the script exits non-zero. Do not push.

## Public metadata check

`scripts/public-metadata-check.mjs` is a dependency-free Node script for text that is about to be published outside git: pull-request text, a comment, a log, or an artifact. It looks for the same private patterns as the pre-push scan.

```sh
node scripts/public-metadata-check.mjs path/to/file.txt
node scripts/public-metadata-check.mjs < path/to/file.txt
```

Exit 0 means none of those patterns matched. Exit 1 means one did. The failure names a label. It does not print the matched text. Exit 2 means no file and no piped text were provided.

Continuous integration runs this script on the Playwright report when browser tests fail, before that report can be uploaded. The upload is the Playwright HTML report only, and only after that scan exits 0. Traces, video, and screenshots are off, and the Playwright config does not pass an environment block into the report, so a report is not a place for tokens or environment variables.

## Dependencies and licenses

There are no runtime dependencies. Dev dependencies are pinned in `package.json` and `package-lock.json`. `npm audit --omit=dev` should report nothing, because that audit ignores dev dependencies and the runtime set is empty.

`npm run licenses` fails if an installed package uses a license outside the permissive set in `scripts/license-check.mjs`: MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, BlueOak-1.0.0, CC0-1.0, and Python-2.0.

Two MPL-2.0 names are the documented exception, and both are devDependencies the page does not load: axe-core and its Playwright helper, because the browser tests run that scan, and lightningcss (including its platform packages), because Vite uses it while building CSS. A different license on those names still fails. Any other MPL package fails.

`package.json` sets `"private": true` and `"license": "Apache-2.0"`.

## Reporting a vulnerability

Report a vulnerability through GitHub private vulnerability reporting for this repository, under Security Advisories. Do not open a public issue for a security report.

## Known limitations

- The meta policy cannot enforce `frame-ancestors`. A host has to send the header.
- The files in `hosting/` are examples. Nothing in this repository applies them.
- GitHub Pages cannot set custom response headers.
- The automated browser scans are checks, not an accessibility conformance claim.
- The print view is a one-page summary generated when the scores are on screen. The date is the local date at that time. It is not stored.
- Selections disappear when the tab closes. Refreshing the page starts over.
