# AI Workflow Readiness

Educational demo. A person chooses one fictional workflow, or starts blank, and answers with selections only. The page shows three separate scores — opportunity, readiness, and risk — each from 0 to 100 with a band, plus one recommendation: PROCEED, PILOT, PREPARE, or HOLD. The scores are never blended into one number. Two workflows can be compared side by side, and a what-if keeps the current answers as a fixed baseline while one selection changes.

## What it is

A local static page for learning how a small rubric can explain an automation idea. The examples are invented shops and clubs. You can change any prefilled answer before the scores are shown. A rule trace lists every rule that fired, what it added or subtracted, and why. A line in that trace, and a triggered HOLD step, opens the question that produced it so the selection can be changed in what-if. From the scores, Print summary opens the browser print dialog. The print view is a one-page summary: the fictional name, the local date at that moment (not stored), the three scores and bands, the recommendation, an educational next step for that recommendation, the main reasons, a pre-pilot checklist taken from the selections (an oversight checkpoint, an approval owner, and a fallback trigger), a HOLD explanation when the recommendation is HOLD, and the educational disclaimer. Download Markdown and Download JSON build that summary in memory and start a file download. Nothing is stored and nothing is sent.

## What it is not

This is not a service. It does not review a real business, collect contact details, store answers, or call a model. Nothing you select is saved. The recommendation is a teaching label from this rubric.

## How scoring works

The rubric is `src/rubric/rubric.v1.json` (version 1.0.0). A hand-written validator checks it when the unit tests run and again when the production bundle is built.

Each score starts at a baseline: opportunity 0, readiness 40, risk 0. A selected option adds points on one or more scores. The points are multiplied by that question's weight. Impact has weight 2; the other questions have weight 1. Results are capped at 0 and 100. Bands are low (0–39), moderate (40–69), and high (70–100).

"Not sure" lowers readiness and is marked in the trace. A question left blank does the same, by 5 readiness points, and is not dropped. An option id that is not in the rubric is traced as unrecognized and also lowers readiness.

## HOLD precedence

The order is the constant `PRECEDENCE_STEPS` in `src/rubric/types.ts`. The same list is stored on the rubric. The validator rejects any other order. `src/engine/decide.ts` walks that list from top to bottom and stops at the first match. It does not reorder the steps, and it does not combine the three scores.

1. **sensitive-or-high-impact-flag.** Health information, legal matters or legal decisions, financial decisions about a person, information about children, employment decisions about a person, or a safety-critical step. HOLD, even when opportunity and readiness are high and risk is low.
2. **risk-at-or-above-hold-threshold.** Risk is 65 or higher. HOLD. There is no gap between the pilot risk maximum (64) and this line.
3. **proceed-if-thresholds-met.** Opportunity is at least 70, readiness is at least 70, and risk is at most 40. The low band ends at 39, so a risk of 40 is moderate and still meets this bar. PROCEED.
4. **pilot-if-thresholds-met.** Opportunity is at least 50, readiness is at least 45, and risk is at most 64. PILOT.
5. **prepare.** Opportunity or readiness missed the pilot bar, while risk stayed at 64 or below and no hold flag fired. Risk above 64 is already HOLD. PREPARE.

Invoices and payment status raise risk. They are not, by themselves, a financial decision about a person, and they do not force HOLD.

## What-if and comparison

What-if copies the current selections into a baseline and leaves that copy fixed. Changing one question scores the draft again. The page shows each score as baseline, current, and the change (current minus baseline), then the recommendation change, then the rules that were added, removed, or changed. It does not add the three scores together.

Compare two scenarios uses the same difference. The left list is the baseline and the right list is the comparison. Both lists contain only the fictional workflows.

## Checklist and download

The pre-pilot checklist is three sentences from the selected review, destination, information, and flags, plus the risk score. It is a classroom list, not a sign-off. The Markdown and JSON downloads contain the selections, the three scores and bands, the recommendation, the checklist, and the main reasons. A what-if or comparison download also contains the baseline selections and the per-score change. The file is built with `Blob` and a blob URL. The page does not call another origin to create it.

## Run locally

Node.js 26 (see `.nvmrc`).

```sh
npm ci
npm run build
npm run preview
```

Open the URL Vite prints. It uses 127.0.0.1. The page loads only its own files.

`npm run dev` turns off the dev-server live reload because the page's content security policy does not allow that connection. Use the preview command above to see the demo the browser tests run.

## Tests and checks

```sh
npm run check
npm run test:e2e
npm run licenses
npm audit --omit=dev
sh scripts/prepush-scan.sh
```

`npm run check` is the typecheck, lint, unit tests, and production build. The production build copies `hosting/_headers` to the build root without changing its bytes.

`npm run test:e2e` runs Playwright on Chromium, Firefox, and WebKit. Desktop projects use the desktop device profiles. Phone-sized projects use a Pixel 5 profile, an iPhone 13 profile, and a Firefox window at 390 by 844. Firefox does not support the mobile device flags the other phone profiles set, so that project sets the viewport only. The run includes an automated axe-core scan of the walkthrough, of each scenario result, and of the print view, and it fails on serious or critical violations. That scan is automated checking, not a full accessibility conformance claim. The same run checks keyboard focus through the flow, screen-reader names on the score cards and the trace toggle, 320px reflow, the widths 360, 390, 768, 1024, and 1440, 200% page zoom, and reduced motion. It fails if the page requests another origin, reports a content-security-policy violation, or writes to web storage or cookies.

`npm run licenses` fails if any installed package uses a license outside the permissive set named in `scripts/license-check.mjs`. Two MPL-2.0 exceptions are documented there, and both are devDependencies that the page does not load: axe-core (and its Playwright helper), because the browser tests require that scan, and lightningcss, because Vite uses it to transform CSS while building.

`sh scripts/prepush-scan.sh` is a local fail-closed scan. It binds the current branch tip, or the refs Git passes to a pre-push hook, and refuses a detached HEAD or a ref that does not match that commit. It downloads Betterleaks v1.7.4 for Linux x64 from the official GitHub release, checks the archive SHA256 against the digest on the GitHub release API, and scans that commit and its outgoing history on this machine. It does not scan staged or uncommitted files, and it does not upload the repository.

`node scripts/public-metadata-check.mjs --scope pr path/to/file.txt` checks text for a pull request. Use `--scope report` or `--scope artifact` for those surfaces. The default scope checks the same prose set. See `SECURITY.md`.

## Security and hosting

`SECURITY.md` describes the threat model, each content-security-policy directive, the pre-push scan, the public metadata check, the project checks, the dependency and license rules, and how to report a vulnerability through GitHub private vulnerability reporting.

`hosting/_headers` is an example for a host that reads the Cloudflare Pages or Netlify header file. `hosting/headers.md` and `hosting/github-pages.md` explain those headers. GitHub Pages cannot set them. This repository does not deploy and does not enable Pages.

## Outside this repository

A manual review with assistive technology is not part of the automated browser matrix. The header files are examples until a host that can send them is chosen. There is no release tag.

## License and scope

Apache-2.0 covers the source code in this repository only. The Lowcountry Digital Works name, logos and branding, LDW internal methodologies, private integrations, customer information and operational assets are not part of this repository and are not licensed under it. Scenarios are fictional. Output is educational and not professional, legal or compliance advice.

JSON files have no comment syntax, so the SPDX identifier is on the source files that allow comments.
