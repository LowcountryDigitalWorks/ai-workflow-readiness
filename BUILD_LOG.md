# Build log

## 2026-12-07 — v0.1 vertical slice

A local static page for one fictional workflow. It includes a versioned rubric, three separate scores, HOLD precedence, five invented scenarios, and a selection-only walkthrough.

Local checks on this date: typecheck, lint, 30 unit tests, the production build, 35 Playwright tests (Chromium, Firefox, and WebKit, desktop and phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies).

## 2026-12-07 — v0.1 release candidate

Layout for phone and wide windows, a one-page print summary, expanded automated browser checks, security notes, and example response headers.

Local checks on this date: typecheck, lint, 37 unit tests, the production build, 84 Playwright tests (14 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies).

## 2026-12-07 — v0.1 release-candidate correction

The pre-push gate now binds the outgoing commit and refuses an ambiguous ref. Prose checks cover pull-request, report, and artifact text. The production build copies the example header file to the build root unchanged. Project CI pins the dependency, secret-history, and CodeQL workflows, keeps draft pull requests in the run, and does not cancel a push to main.

Local checks on this date: typecheck, lint, 56 unit tests, the production build, 84 Playwright tests (14 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations. The print summary test passed. The release-artifact test matched `hosting/_headers` byte for byte.

## 2026-12-09 — outcome wording

PROCEED now says a risk of 40 is moderate and still meets the bar. PREPARE now says the miss is in opportunity or readiness, and that risk of 65 or more is already HOLD. Each recommendation has one educational next step on the screen and in the print summary. Thresholds and bands are unchanged.

Local checks on this date: typecheck, lint, 61 unit tests, the production build, 90 Playwright tests (15 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations. The print summary still fits on one page.

## 2026-12-18 — v0.2 what-if and comparison

Eight fictional workflows. A what-if keeps the current selections as a fixed baseline and shows the change in each score, the recommendation, and the rules. Two scenarios can be compared the same way. The scores stay on their own rows. The print summary adds a three-line pre-pilot checklist taken from the selections. Markdown and JSON summaries download from memory. A triggered HOLD step, or a rule-trace line, opens the question behind it.

Local checks on this date: typecheck, lint, 76 unit tests, the production build, 138 Playwright tests (23 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations. The print summary still fits on one page. Summary downloads reported no content-security-policy violations.

## 2026-12-18 — v0.3 path forward and selections link

A deterministic path lists at most three selection changes that move HOLD toward PREPARE, PREPARE toward PILOT, or PILOT toward PROCEED. Choosing a step opens that one change in what-if, with each score's delta and the rule-trace diff. PROCEED with low risk shows the guardrails to keep for a bounded pilot. Copy link to selections writes only rubric question and option ids into the URL hash. The page checks those ids locally and leaves the walkthrough unchanged when a hash is malformed. A completion count and Next unanswered sit with the questions. Each score has its own meter and band. Colors follow the system light or dark setting. The production build uses relative asset URLs so a static host can serve the folder from a subpath. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 100 unit tests, the production build, 192 Playwright tests (32 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page. Hash, storage, and content-security-policy checks reported no violations.

## 2026-12-18 — v0.4 portfolio, rubric reference, and downgrade check

A portfolio queues up to four workflows from the fictional list or from the selections on screen. The queue stays in the tab. Each row keeps opportunity, readiness, and risk separate, with the recommendation, any HOLD blockers, and a sequencing group taken from the precedence step that fired: Pilot First, Prepare Next, or Hold / Rescope. A row can be removed or reloaded into the walkthrough. Markdown and JSON for the matrix download from memory. How scoring works reads bands, thresholds, option deltas, hard-stop flags, and `PRECEDENCE_STEPS` from the rubric. Buttons switch that reference. There is no text field. For PROCEED and PILOT, the page lists at most three single-question changes that would weaken the recommendation, and a choice opens that change in what-if. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 113 unit tests, the production build, 240 Playwright tests (40 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page. Portfolio downloads, storage, and content-security-policy checks reported no violations.

## 2026-12-18 — v0.5 contrast, plain language, and pilot guardrails

Dark mode uses a lighter teal for primary buttons and the progress fill, with dark text, so the fill stays distinct from the dark card and the progress track. Recommendation badges have a light edge. Score meters mark the 40 and 70 boundaries. Question screens use a shorter header, one progress row, and a bottom bar for Back and Next on a phone. The recommendation leads the results. What-if shows each score as baseline, then current, with a direction word and a baseline mark. A path step that would drop a HOLD flag says to narrow the workflow, and not to change an answer only to clear HOLD. Five fictional workflows bring the library to 13. The prompts for steady inputs, destination, and staff explanation are plainer, and the impact, review, and information help text says what the choices mean. PILOT and PROCEED checklists add a kill switch, a shadow run, owners, a scope cap, an error log, access limits, and a vendor check, plus lines for customer-facing, automatic, and sensitive selections. The print summary states each score out of 100, prints a HOLD explanation once, and still fits on one page. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 119 unit tests, the production build, 264 Playwright tests (44 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page.

## 2026-12-18 — v0.6 shared-link hardening and selections re-import

A skip link on a shared page no longer treats an in-page anchor as a selection hash. Editing an answer, choosing another workflow, or starting over clears the current URL hash, so a reload starts fresh. The footer, the share note, and the security notes say a copied link encodes selections in the URL and in browser history, and that nothing is written to web storage or sent over the network. When the smallest set of changes has two or three steps, the page says those steps act together, and Preview all steps opens what-if with every step applied at once. The heading is Smallest set of changes. A question key that appears twice in a hash is dropped in either order. The path search copies only strings and string lists. A multi-select that mixes Not sure with another option is not scored. Review answers on a shared result keeps the label Edited shared workflow. Load saved JSON reads a summary file in this tab, keeps only known question and option ids, and leaves the page unchanged when the file is empty, too large, or not valid. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 128 unit tests, the production build, 300 Playwright tests (50 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page. Hash, import, storage, and content-security-policy checks reported no violations.

## 2026-12-18 — v0.7 onboarding, discovery, and readme

A purpose line sits under the lede. Why three scores shows the rubric titles and summaries, and How scoring works opens the bands tab. Try a sample workflow moves focus to the first card in the list. Score my own workflow (start blank) starts a blank walkthrough. A three-step line sits with those two buttons. Compare two scenarios and Load saved JSON stay on the start screen.

Each fictional workflow has one of five work types. Single-select chips show All and each type with a count, and a status line says how many of the 13 are showing. The filter stays in the tab. It is not written to the URL hash or to web storage.

Three preset pairs open Compare with that pair selected. A one-line caption above the grid is built from the decision step each side fired. When nothing is queued, the portfolio hides the empty sequencing groups and can load a starter set of four, one workflow for each recommendation. Ladder steps use plain-language titles, and the rule id is secondary text. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 131 unit tests, the production build, 318 Playwright tests (53 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page. Hash, filter, portfolio, storage, and content-security-policy checks reported no violations.

## 2026-12-18 — v0.8 quadrant, thresholds, and Markdown copy

The portfolio draws an inline chart when at least one workflow is queued. Opportunity runs across and readiness runs up. Dashed lines sit at the pilot and proceed cutoffs from the rubric. Each workflow uses its own shape for the recommendation, a short label, and an edge for the risk band. A marker can be clicked or activated from the keyboard, and focus moves to that workflow's card. Results and compare show each score's decision cutoffs and how far that score is from the next one. The three scores stay on separate rows. Copy Markdown sits with the download buttons on results and on the portfolio. It writes the summary to the clipboard and says whether that worked. The portfolio Markdown adds a quadrant note taken from opportunity and readiness. Heading focus moves to the heading of Start, the walkthrough, results, compare, the portfolio, and How scoring works. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 141 unit tests, the production build, 348 Playwright tests (58 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page. Quadrant, clipboard, storage, and content-security-policy checks reported no violations.

## 2026-12-18 — v0.9 margins, portfolio brief, and challenger fixes

A compare preset opened from the keyboard keeps focus on the lesson, which can take focus, or on the compare heading. The readme's opening privacy sentence now says the page does not write to web storage or send selections, and that a copied link still puts selection ids in the URL hash and in browser history. A partial JSON import says skipped entries were unrecognized, duplicated, or in conflict.

Results open a Decision margins disclosure. Each score states its own distance to the next cutoff. The disclosure names the precedence step that fired: a HOLD flag, the risk floor, the PROCEED cutoffs, the PILOT cutoffs, or a missed pilot cutoff. It lists at most three single answers that, moved one step, land closest to a weaker recommendation. One step is the neighboring option, or adding or removing one option. HOLD has no downgrade list. The three scores stay separate, and the weights are unchanged.

When at least one workflow is queued, Print portfolio brief opens the browser print dialog. The printed page keeps the portfolio heading, the quadrant chart, and the sequencing groups that contain a workflow, and it hides the library, downloads, and row actions. The one-workflow results print summary is unchanged. A browser check visits Start, the walkthrough, results, a compare preset, a portfolio starter set of four, and How scoring works, and it fails on an inline style, a cross-origin request, a web-storage write, a cookie write, or a page error. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 145 unit tests, the production build, 372 Playwright tests (62 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page. Margin, portfolio-print, storage, and content-security-policy checks reported no violations.

## 2026-12-18 — v1.0.0 release candidate visual polish

Package version 1.0.0. Coincident portfolio markers spread along the axis that has room and stay inside the plot, including the starter pair at opportunity 80 and readiness 100. On a narrow screen the chart scrolls inside its frame so the labels stay readable, and the page does not scroll sideways. Each marker has a larger touch target. The print summary puts the band on its own line under the score and still fits on one page. Threshold keys use a color swatch for each cutoff. Compare lists use a smaller type size on a narrow phone. The skip link stays off screen until it is focused. A heading focused by navigation does not draw a full-width outline unless the keyboard focused it. Decision sentences use plain language. How scoring works keeps the rule id on the secondary line. Scoring weights are unchanged. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 146 unit tests, the production build, 396 Playwright tests (66 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page. Quadrant, storage, and content-security-policy checks reported no violations.

## 2026-12-18 — v1.0.1 release-readiness hardening

Package version 1.0.1. Portfolio markers that share a point or sit near one another move apart inside the plot, in an order that follows the workflow id. Each label then takes the first open side of its marker. The unused marker offset helper is gone. On a phone, compare lists use the smaller type through 47.99rem. Marker labels have a stylesheet halo so they stay readable across the dashed guides. The quadrant legend is split into Shape = recommendation and Edge = risk band. The decision ladder describes each step in plain language. A pointer click on a compare preset lesson does not draw a focus box, and keyboard focus still does. The chart can be scrolled from the keyboard, with a phone-only hint. Results group Print, Download Markdown, Copy Markdown, and Download JSON under Export, and Add to portfolio, Compare two scenarios, and Review answers under Next steps. Scoring weights are unchanged. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 148 unit tests, the production build, 402 Playwright tests (67 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page for every fictional workflow and a blank walkthrough. Quadrant, storage, and content-security-policy checks reported no violations.

## 2026-12-18 — v1.1.0 hand-off briefs and expanded scenario library

Package version 1.1.0. The portfolio can download a CSV with one row per queued workflow, three separate score columns, option ids, and option labels. A spreadsheet formula guard prefixes a cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return. Compare can print a one-page comparison brief with both businesses, the three scores, HOLD blockers, what changed, and all nine selections side by side. Three fictional workflows join the library: Fenwhistle Heating & Air, Wickhollow Market, and Tradewell Supply Co. Two compare presets use those workflows. Scoring weights are unchanged. The content security policy is unchanged. Nothing is deployed.

Local checks on this date: typecheck, lint, 159 unit tests, the production build, 432 Playwright tests (72 on each of Chromium, Firefox, and WebKit desktop, and on Chromium, Firefox, and WebKit phone viewports), the production dependency audit (no findings), and the license check (134 packages, no runtime dependencies). Axe scans reported no serious or critical violations in light and dark color schemes. The print summary still fits on one page for every fictional workflow and a blank walkthrough. The comparison brief fits on one page for the five preset pairs, a same-scenario pair, and a long-label pair. Quadrant, storage, and content-security-policy checks reported no violations.
