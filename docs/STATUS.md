# Stride — verified status snapshot

Last verified: 2026-12-22. This file records source and historical CI evidence for their exact refs. It does not assert live device or backend correctness.

## Source and release
- Frontend `main`: [b7ab1f910595977bd0a5e4ca18b25fc01e72bb88](https://github.com/Tilezzz/Gym/commit/b7ab1f910595977bd0a5e4ca18b25fc01e72bb88), 2026-12-17, merged [PR #35](https://github.com/Tilezzz/Gym/pull/35) (manual exercise swaps including home kettlebell).
- `sw.js` identifies Stride 7.0.0, cache `ultra-performance-v7.0.0-stride-exercise-swap-choice`.
- GitHub Actions records a [successful Pages build/deploy for b7ab1f9](https://github.com/Tilezzz/Gym/actions/runs/50128767817). The live PWA/device UI was not exercised in this review.
- Historical docs (README, review notes, test-results.txt and per-feature reports) are not current status evidence on their own.

## Test evidence and open checks
- PR #35 head `1a411b15a31bb943f000f8793227f1ac14ee12f1`: [Stride checks](https://github.com/Tilezzz/Gym/actions/runs/50125167389) succeeded (Node 22/24); [Stride release upgrade](https://github.com/Tilezzz/Gym/actions/runs/50125167399) succeeded (Chromium). PR description reports 159 local Node tests; that count is historical, not rerun here.
- CI runs Node regression tests and syntax/manifest checks. Release-upgrade CI includes local offline upgrade from v6.6, local history, shared safety, adaptive coach and exercise library browser tests.
- `tests/coach-wire-browser.cjs`, `tests/coach-pilot-browser.cjs`, `tests/coach-live-browser.cjs` and `tests/calendar-theme-browser.cjs` are present but not invoked by these two checked-in workflows. Run relevant ones separately for a candidate that affects those paths; do not make real provider calls by default.
- The local movement catalog contains 66 entries at this baseline, while adaptive plan requests use a 29-entry snapshot of the original catalog (`index.html` lines 890–958 and 2695–2707). Expanding the plan catalog requires compatible front/back-end contracts. The adaptive activation documentation states that a closed app does not plan in the background.
- Source tests intentionally allow narrow strict matches: default home kettlebell core has one strict alternative; wider eligible manual browse is selectable. Verify breadth/ranking and meaningful safe alternatives separately; do not infer quality from basic swap regression passes.
- Physical iPhone Safari / installed-PWA acceptance, live provider/device connectivity and backend deployment state are **not verified** in this onboarding review.
- No new application test execution, live AI request, source-code change or production release was performed by the source-review agents.

## Active work to reconcile

| PR | Observed state | Scope |
|---|---|---|
| [#2](https://github.com/Tilezzz/Gym/pull/2) | Open draft | Existing project instructions, templates and proposed workflow; not merged |
| [#28](https://github.com/Tilezzz/Gym/pull/28) | Open draft | Strength A/B templates for gym and single kettlebell |
| [#32](https://github.com/Tilezzz/Gym/pull/32) | Open draft | AI exercise substitution; separate backend dependency and device/live-model checks |
| [#34](https://github.com/Tilezzz/Gym/pull/34) | Open draft | Simpler next-workout request and differentiated error handling; device/live readiness to verify |

The broader open 7.0 PR stack also needs dependency review if relevant. Do not close, merge or rewrite existing branches as part of onboarding.

## Onboarding outcome
Read-only parallel Architecture, Product/UX and QA/Security discovery completed. Coordinator proposes this docs-only memory for review, based on the pinned main. First product task: reconcile Coach connectivity/next-workout and exercise-swap drafts against latest main, then seek implementation approval. No approval for application implementation, merge, or release is implied by this snapshot.

## STR-COACH-01 candidate — 2026-12-31
- Based on main [`883794c`](https://github.com/Tilezzz/Gym/commit/883794c4879d2b7a83a777258090be1e2d16771f), including #35 manual swaps and #38 last performed sets. Carries the relevant #34 UI patch forward in an isolated candidate without rewriting its old draft branch. #32, #28 and the Worker are unchanged.
- New requests reuse previously confirmed experience, goals and equipment, or ask explicitly when these are unknown. Pick a next unlocked effective workout, keep weekly replacement visible and off on fresh requests, and reject off-slot omissions for new non-weekly offers. Previously approved plans retain their historical validator. Separate current service/configuration/access/provider/usage/timeout/context/network feedback; no changes to the signed request contract or local safety authority.
- Baseline: Node 24, 160/160 tests. Candidate: Node 24, 163/163 tests; syntax/manifest and whitespace checks passed. Independent QA reviewed the source diff. The expanded signed synthetic FI/EN browser test is prepared; local browser launch was blocked by the missing Chromium binary and download failure. Do not treat historical tests or this Node result as browser/device verification.
- Pending: exact draft CI (Node 22/24, Chromium), physical iPhone/PWA and isolated synthetic Worker contract review. Actual production backend version, model, access and provider availability are not verified; no live provider call was made. No main merge, release, migration, configuration or activation. Rollback before release is simply leaving this draft unmerged.
