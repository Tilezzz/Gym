# Stride — delivery roadmap

Baseline and evidence: [STATUS.md](STATUS.md). Priorities below are **proposed for owner review**, not new coding or deployment approval. Review existing draft PRs first; reconcile conflicts, dependencies and test evidence rather than building duplicate features.

| ID | Priority | Outcome | Acceptance criteria / next action | Status |
|---|---|---|---|---|
| TEAM-01 | P0 | Shared project memory and coordinated work | Verify docs-only onboarding; reconcile existing [#2](https://github.com/Tilezzz/Gym/pull/2) before adopting AGENTS.md and issue-status automation. | In review |
| STR-READY | P0 | Reliable, understandable AI Coach availability | Diagnose current backend/device/model readiness read-only when authorized; reproduce exact error states, keep offline fallback and symptom/consent guards. Review [#34](https://github.com/Tilezzz/Gym/pull/34). No paid/live calls without approval. | Proposed; #34 draft |
| STR-SWAP | P1 | Useful substitutions during a workout | Reconcile [#32](https://github.com/Tilezzz/Gym/pull/32) with merged [#35](https://github.com/Tilezzz/Gym/pull/35); verify ranking/coverage for gym, home and kettlebell, clear local vs AI choices, equipment/level/duplicate/safety checks, preserve completed sets and exact-ID history, offline flow and FI/EN mobile. No forced unsafe alternatives. | Proposed; #32 draft |
| STR-PLAN | P1 | Personal, adaptive next-workout planning | Review #34 and the current planning contract before extending; adapt to verified context within understandable defaults and user consent; ensure valid catalog IDs on both sides, local fallback, bounded costs and user-controlled changes. | Proposed |
| STR-STRENGTH | P2 | Broader, progressive gym and kettlebell workout choice | Review [#28](https://github.com/Tilezzz/Gym/pull/28) for training targets, duration trimming, progression, existing history and regression coverage. | #28 draft; review pending |
| STR-QA | P0 release gate | Verified and recoverable PWA | Candidate Node and affected browser tests; actual installed-iPhone/Safari upgrade and offline smoke; consent/revocation and safety; preserve private backup and history; authorized backend readiness checks when relevant. | Required for release |

Before proposing implementation:
1. Read exact current main and the relevant open PR branch/diff; compare changes after the baseline.
2. Identify whether the existing proposal meets the current user goal, has superseded code, depends on an unmerged backend contract, or needs a narrower corrective change.
3. Present an integrated plan, measurable criteria, dependencies and risk, obtain explicit owner approval for implementation.
4. Verify approved candidate, and request a separate merge/release decision.
