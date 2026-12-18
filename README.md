# AI Workflow Readiness

AI Workflow Readiness is a local educational page for someone looking at a repeated small-business task. You choose a fictional workflow or start blank, answer with selections only, and read three separate scores — opportunity, readiness, and risk — plus one recommendation: PROCEED, PILOT, PREPARE, or HOLD. The scores are never blended. The page does not write selections to web storage and does not send them over the network. A copied link places those selection ids in the URL hash, and the browser keeps that URL in its history.

This tree is the 1.2.0 release candidate of that page. It is not deployed, and there is no release tag.

## Try it in three steps

1. Choose a sample workflow, or start blank.
2. Answer the nine selection questions.
3. Read the three scores and the recommendation.

## Feature map

| Feature | Source |
| --- | --- |
| Start screen, scores, compare, and what-if | `src/ui/render.ts`, `src/ui/app.ts` |
| Fictional workflows and work-type labels | `src/scenarios/scenarios.ts` |
| Rubric, bands, and score copy | `src/rubric/rubric.v1.json` |
| Three scores | `src/engine/evaluate.ts` |
| HOLD precedence | `src/engine/decide.ts`, `src/rubric/types.ts` |
| Compare difference | `src/engine/compare.ts`, `src/plan/lesson.ts` |
| Comparison print brief | `src/plan/compare-brief.ts`, `src/ui/render.ts`, `src/style.css` |
| Compare queued workflows | `src/ui/portfolio.ts`, `src/ui/render.ts`, `src/ui/app.ts`, `src/plan/compare-brief.ts` |
| Portfolio CSV | `src/plan/csv.ts`, `src/ui/portfolio.ts`, `src/ui/app.ts` |
| Load portfolio JSON | `src/share/portfolio-import.ts`, `src/ui/portfolio.ts`, `src/ui/app.ts` |
| What-if and path forward | `src/engine/path.ts` |
| Downgrade check | `src/engine/fragility.ts` |
| Decision margins | `src/plan/margin.ts`, `src/plan/threshold.ts` |
| Portfolio print brief | `src/ui/portfolio.ts`, `src/style.css` |
| Portfolio queue and sequencing | `src/ui/portfolio.ts`, `src/plan/portfolio.ts`, `src/engine/sequence.ts` |
| Portfolio quadrant | `src/ui/quadrant.ts`, `src/plan/quadrant.ts` |
| Decision thresholds and Markdown copy | `src/ui/threshold.ts`, `src/plan/threshold.ts`, `src/ui/copy-text.ts` |
| How scoring works | `src/ui/explorer.ts`, `src/plan/explorer.ts` |
| Pre-pilot checklist | `src/plan/checklist.ts` |
| Selection link | `src/share/hash.ts` |
| Load saved JSON | `src/share/import.ts` |
| Page styles | `src/style.css` |

## Engineering constraints

- The page is vanilla TypeScript. Vite writes a static `dist/` folder, and `vite.config.ts` sets `base` to `./`.
- `package.json` lists devDependencies only. The page does not load a UI framework, a font file, an analytics script, or any other third-party script.
- Answers are selections. There is no text field and no search field.
- The page does not write to `localStorage`, `sessionStorage`, `IndexedDB`, or cookies. A copied link puts selections in the URL hash, and the browser keeps that URL in its history. Work-type filters and the portfolio queue stay in the tab and are not written to the hash.
- `index.html` sends a content security policy that allows only the page's own files. `connect-src` is `'none'`.
- This repository does not deploy. GitHub Pages is not enabled. The production build copies `hosting/_headers` to the build root unchanged.
- `npm run check` is the typecheck, lint, unit tests, and production build. `npm run test:e2e` runs Playwright on Chromium, Firefox, and WebKit, on desktop profiles and phone-sized windows.
- `.github/workflows/ci.yml` runs the check job, a dependency scan, a secret scan, and CodeQL on pull requests, including drafts.

## What it is

A local static page for learning how a small rubric can explain an automation idea. The examples are invented shops and clubs. You can change any prefilled answer before the scores are shown. A rule trace lists every rule that fired, what it added or subtracted, and why. A line in that trace, and a triggered HOLD step, opens the question that produced it so the selection can be changed in what-if. From the scores, Print summary opens the browser print dialog. The print view is a one-page summary: the fictional name, the local date at that moment (not stored), the three scores out of 100 with the band on its own line, the recommendation, the decision explanation once, an educational next step for that recommendation, the main reasons, a pre-pilot checklist taken from the selections, and the educational disclaimer. Download Markdown and Download JSON build that summary in memory and start a file download. Copy Markdown writes that same summary to the clipboard and says whether the copy worked. Nothing is written to web storage and nothing is sent. A copied link does put the selections in the URL, and the browser keeps that URL in its history.

## What it is not

This is not a service. It does not review a real business, collect contact details, write answers to web storage, or call a model. Nothing you select is sent over the network. A copied link encodes those selections in the URL, and the browser keeps that URL in its history. The recommendation is a teaching label from this rubric.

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

Compare two scenarios uses the same difference. The left list is the baseline and the right list is the comparison. Both lists contain the fictional workflows. When the portfolio has queued items, those items appear in the same lists, so a custom queued workflow can sit beside a fictional benchmark. On the start screen, five preset pairs open that view with the pair already selected. A one-line caption above the grid is built from the decision step each side actually fired. Changing either list away from a preset removes the caption. The three scores stay on their own rows. From the portfolio, Compare these two opens the same view for two queued items, including custom, loaded, and shared workflows. HOLD jump buttons and the Markdown download use the snapshot answers for those sides. Back to portfolio returns to the queue.

Print comparison brief opens the browser print dialog. The printed page is a one-page comparison brief: both businesses, the three separate scores, HOLD blockers, what changed, and all nine selections side by side. A differing question is marked with the word `(differs)`. Pickers, buttons, HOLD jump buttons, threshold scales, and the rule-difference list stay off that printed page.

## Checklist and download

The pre-pilot checklist is an oversight checkpoint, an approval owner, and a fallback trigger, taken from the selected review, destination, information, and flags, plus the risk score. When the recommendation is PILOT or PROCEED, it also lists practical trial guardrails: a kill switch, a shadow run, a primary owner and a backup, a scope cap, an error log, least-privilege access, and a vendor data-use check. Customer-facing, automatic-send, and sensitive-data lines appear only when those selections are present. It is a classroom list, not a sign-off. The Markdown and JSON downloads contain the selections, the three scores and bands, the recommendation, the checklist, and the main reasons. The JSON file also lists each question's option ids so that file can be loaded again. A what-if or comparison download also contains the baseline selections and the per-score change. The file is built with `Blob` and a blob URL. The page does not call another origin to create it.

## Path forward

`pathForward` in `src/engine/path.ts` reads the current selections and searches for the smallest set of selection changes, at most three, that reaches a stronger recommendation: HOLD toward PREPARE, PREPARE toward PILOT, or PILOT toward PROCEED. A one-step change that reaches a still stronger tier is preferred. The search scores each candidate with `evaluate`, so HOLD precedence stays in `PRECEDENCE_STEPS` and the three scores are never added together. The results page lists those steps under the heading Smallest set of changes. That heading is the smallest set of selection changes that reaches a stronger tier. Choosing one step opens what-if with that one change against the current selections, including the per-score deltas and the rule-trace diff. When the set has two or three steps, the page says those steps act together, and Preview all steps opens what-if with every change applied at once, including the combined score deltas and the rule-trace diff. A step that would drop a HOLD flag says to narrow the workflow so it no longer touches that topic, and not to change an answer only to clear HOLD.

When the recommendation is already PROCEED and risk is in the low band, the page shows "Ready for bounded pilot" and the guardrails to keep: no sensitive-data or high-impact option, the review step, the destination, the information limits, and the risk score. PROCEED with moderate risk (a score of 40) keeps the same guardrails and says the risk is still within the proceed bar.

If no set of three changes can move the recommendation, the page says so and leaves the selections as they are.

## What could downgrade this

`fragilityChecks` in `src/engine/fragility.ts` runs only when the recommendation is PROCEED or PILOT. It tries each legal change to a single question and keeps changes that move the recommendation to a weaker tier: PROCEED toward PILOT, PREPARE, or HOLD, or PILOT toward PREPARE or HOLD. It keeps at most three, one question each, with the larger drop first. Each score is reported as its own before and after value. Choosing a change opens what-if with that one change against the current selections. PREPARE and HOLD do not get this list. Precedence stays in `PRECEDENCE_STEPS`, and the three scores are not added together.

## Decision margins

The results page opens a Decision margins disclosure beside the three scores. For each score it states the exact point distance to the next cutoff, using the same sentence as the scale under that score. A second line names the decision-ladder step that fired, in plain language: a HOLD flag, the risk floor, the PROCEED cutoffs, the PILOT cutoffs, or a missed pilot cutoff. It then lists at most three single answers that, moved one step, land closest to a weaker recommendation. One step is the neighboring option on a single-select question, or adding or removing one option on a multi-select question. A change that drops the recommendation is closer than a change that only narrows the gap. HOLD has no downgrade list, because it is already the last step. The disclosure is read-only. Weights and `PRECEDENCE_STEPS` are unchanged, and the three scores are not added together.

## Portfolio

The portfolio holds at most four workflows. Add one from the fictional list on the portfolio screen, or add the selections currently on screen, including a what-if draft. The queue stays in the tab. Nothing is written to web storage. When nothing is queued, the three sequencing groups are hidden. One line says nothing is queued yet, and Load a starter set of four queues Plimwort Salon, Quillbark Outfitters, Kettlewhim Pottery, and Buttonlark Homework Club, one for each recommendation. Each library button shows the work type and the family. Each row shows the three scores and bands, the recommendation, the HOLD blockers that are active (a fired flag, and the risk line when risk is at or above the hold threshold), and a sequencing group. The group is the label of the precedence step that fired:

- `proceed-if-thresholds-met` and `pilot-if-thresholds-met` are **Pilot First**.
- `prepare` is **Prepare Next**.
- `sensitive-or-high-impact-flag` and `risk-at-or-above-hold-threshold` are **Hold / Rescope**.

The page lists Pilot First, then Prepare Next, then Hold / Rescope. Inside a group, a stronger recommendation comes first, then lower risk, then higher opportunity, then higher readiness. When at least one workflow is queued, a chart plots opportunity across and readiness up, with dashed lines at the pilot and proceed cutoffs. Each workflow is a different shape for its recommendation, with a short label and an edge that shows the risk band. Markers that would overlap, including ones that share a point, move apart inside the plot, and each label moves to an open side of its marker. On a narrow screen the chart scrolls sideways inside its own frame so the labels stay large enough to read, and the page itself does not scroll sideways. Each marker includes a larger touch target. Choosing a marker moves focus to that workflow's card. The threshold key under each score uses a color swatch for the pilot, proceed, proceed-max, and hold ticks. Remove drops a row. Reload in walkthrough opens that workflow at question 1. Print portfolio brief opens the browser print dialog. The printed page keeps the portfolio heading, the quadrant chart, and the sequencing groups that have a workflow, and it hides the library, the download buttons, and the row actions. Download portfolio Markdown, Copy Markdown, Download portfolio JSON, and Download portfolio CSV build the matrix in memory. The Markdown line for each workflow includes a quadrant note taken from its opportunity and readiness scores. The CSV file has one row per queued workflow, in that same sequencing order, with opportunity, readiness, and risk in separate columns, the option ids, and the option labels. A CSV cell that starts with `=`, `+`, `-`, or `@`, including after leading whitespace or a non-breaking space, or that starts with a tab, a carriage return, or a newline, is prefixed with a quote mark so a spreadsheet does not treat it as a formula. The files do not add the three scores together. Load portfolio JSON reads a portfolio file this page downloaded. The control stays available when the queue is empty. The file is read in this tab and is not uploaded. The reader keeps only known question and option ids, rebuilds every label from those ids, assigns fresh in-memory ids, and recomputes the three scores. A single-workflow summary is refused with a notice that points to Load saved JSON on the start screen. If the queue already has workflows, the page asks before replacing them.

## How scoring works

How scoring works opens a reference read from `rubric.v1.json` and `PRECEDENCE_STEPS`. It shows the baselines, the band ranges, the proceed, pilot, and risk-hold thresholds, the unanswered and unrecognized readiness penalties, the five precedence steps in order with the sequencing group for each step, the hard-stop flag text, and every option's opportunity, readiness, and risk delta. A delta is the option effect multiplied by the question weight, which is what the scorer adds. Each ladder step uses a plain-language title and a plain-language description. Buttons switch the section, the question, and a filter for one score or for hard-stop options. There is no text field. The start screen also has a How scoring works button that opens this reference on the Bands tab.

## Selection link

The start screen lists the 16 fictional workflows with a work-type filter. The chips are All plus five closed categories, each with a count. The filter stays in the tab. It is not written to the URL hash or to web storage. Copy link to selections writes only rubric question and option ids into the URL hash, for example `#s1:frequency:many-per-day,information:ordinary+contact`. The page does not add a scenario name, a score, a work type, or any other field. The browser keeps that URL in its history. Nothing is written to web storage, and the page does not send the hash anywhere. Opening the link reads the hash locally, checks every id against `rubric.v1.json`, and ignores a token that is not in the rubric. A fragment that is not an `s1` selection hash, such as the skip link's `#content`, is ignored and does not change the selections on screen. A hash that starts with `s1` but does not match the selections grammar, including strings that look like markup, is rejected and the page shows a short notice that nothing was changed. The notice does not repeat the hash. A repeated question key is dropped in full, whichever copy comes first. Changing an answer, or choosing another workflow, replaces the current address so the hash is gone. Reloading that address starts from the landing page. A history entry that still contains a selection link can open those selections.

## Load saved JSON

Load saved JSON, on the landing page and on the results page, reads a JSON summary that this page downloaded. The control is a button and a file input. There is no text field. The page reads the file with `file.text()` and keeps the text in memory. It does not upload the file. The reader accepts a document only when it is at most 64 KB and its `selections` list yields known question ids and known option ids from `rubric.v1.json`. A file that also contains an unrecognized id, a repeated question, or two entries that cannot both be kept still loads the entries that are valid, and the notice says those skipped entries were unrecognized, duplicated, or in conflict. Single-select questions keep one option. Multi-select questions keep known options, and Not sure cannot be combined with another option. Option ids are preferred. If a line has no option ids, a label is used only when it matches that question's rubric label exactly. Every other field is ignored, including names, prompts, and scores, and those strings are never shown. Keys named `__proto__`, `constructor`, and `prototype` are dropped. A file that is empty, too large, or does not yield a selection leaves the current answers in place and shows a short notice. The notice does not repeat the file.

## Progress, meters, and theme

Each question screen shows the question number and how many questions are answered, blank, or "Not sure" on one row. Next unanswered moves to the next blank or unknown question. On a phone, Back and Next stay pinned to the bottom of the question screen. The results screen leads with the recommendation and shows the completion count only when a question is still blank. Each of the three scores has its own meter, band label, and `aria-valuetext`. Under each meter, a scale marks that score's decision cutoffs and says how far the score is from the next one. Compare shows the same scale in a shorter form on each score. The three scores stay on separate rows. What-if places the score change under the choices, with the baseline and the current value, a direction word, and a baseline mark on the meter. The meters are not combined. Colors follow `prefers-color-scheme`. The type is a system font stack. No font file or image is loaded from another origin. The skip link stays fully off screen until it is focused. A heading that receives focus after a pointer navigation does not draw an outline; keyboard focus still does.

## Static build

The production build sets Vite `base` to `./`. Script, style, and icon URLs in `dist/index.html` are relative to the page, so a static host can serve that folder from a subpath. The content security policy is unchanged. This repository does not deploy.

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
