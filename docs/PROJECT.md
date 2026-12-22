# Stride — project memory

Snapshot: 2026-12-22. Baseline: [Gym main b7ab1f9](https://github.com/Tilezzz/Gym/commit/b7ab1f910595977bd0a5e4ca18b25fc01e72bb88). This is a working project-memory document, not a release authorization.

## Product
Stride (formerly Ultra Performance) is an offline-first hybrid strength/endurance training PWA for gym, home and running. The product direction is a personalized, adaptive Coach with clear next-workout decisions, safe alternatives, progressive training, and minimal interaction overhead; preserve local functionality when external AI is unavailable. Use Finnish and English and prioritize installed iPhone PWA usability.

## Architecture verified at the baseline
- Frontend source: `Tilezzz/Gym`; production entry point: `https://tilezzz.github.io/Gym/`.
- `index.html`: primary UI, local workout/session engine, movement catalog and data persistence.
- `src/coach/`: local decision engine, context/contracts, adaptive plans, chat, wire and pilot components. Local safety and data protections remain authoritative.
- `sw.js` and `manifest.webmanifest`: PWA identity, updates and offline behavior. The version is 7.0.0; latest merged change at the baseline is PR #35.
- Separate paired Cloudflare Worker provides integrations and supported remote Coach paths. The current backend deployment, model availability, device permissions and runtime configuration are **not verified** by this frontend snapshot. Inspect the authorized backend separately when needed; never copy private backend information into this public repository.
- Workout history remains device-local; Garmin/Oura integration preservation does not imply cross-device workout history sync.

## Non-negotiable invariants
Preserve the deployed /Gym/ identity, manifest identity, v6 storage key/schema, existing history, actual completed sets, original versus performed exercise identity, exercise-specific loading/history/PRs, and offline session continuity. Preserve Garmin/Oura pairing. Do not clear site data, reinstall the installed PWA to force an update, or make migrations without explicit authorization, backed-up data and tested rollback. Never bypass local symptom/safety gating, or send unconsented AI requests. Keep synthetic tests isolated from user data and live provider calls. No credentials, device IDs, workout exports or private configuration in this public repository.

## Development team and authorization
- Product Owner approves scope and release decisions.
- Coordinator reads the current source, approved requirements, project memory and relevant open PRs; chooses Quick, Standard or Team effort, delegates independent tasks to Product/UX, Architect, Developer, QA/Security or Researcher when useful, and integrates/verifies results.
- Every implementation has explicit owner-approved scope and acceptance criteria. Use existing issue/PR records where available. Do not start another branch for an already open implementation without checking its diff and dependencies first.
- Keep production and main unchanged during planning. Use an isolated branch and draft PR for authorized changes; never merge, deploy, enable paid AI calls, grant access, or rotate secrets without separate explicit approval for that action. Normally at most one stable release/week; exceptions need explicit owner approval.
- Assign non-overlapping implementation ownership; conduct independent QA for material changes. Report the exact source baseline, evidence, untested gaps, rollback and next decision.
- Update these memory files within the approved scope; use the [roadmap](ROADMAP.md), [decisions](DECISIONS.md) and [status](STATUS.md).

## Existing guidance
- [Draft PR #2](https://github.com/Tilezzz/Gym/pull/2): proposed AGENTS.md, issue/PR templates, README and issue-status automation. Review and reconcile it with this memory before adopting its root guidance or workflow. Its proposal is **not active**. Do not create a competing AGENTS.md or adopt automation by implication.
- [Local safety](shared-local-safety.md), [adaptive activation](adaptive-coach-activation.md), [exercise library](exercise-library.md), [live Coach integration](7.0-live-coach-integration.md), [release verification](7.0-release-verification.md): feature-specific historical guidance; compare with current code. README/review notes contain old release-candidate status, not the current release status.
- CI: `.github/workflows/ci.yml` and `.github/workflows/release-upgrade.yml`. Treat historical CI as evidence for its exact commit, not a substitute for fresh candidate tests or physical device/live backend validation.
