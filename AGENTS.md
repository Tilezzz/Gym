# AGENTS.md — Stride / Oivallus

## Source of truth and handoff
- This is the Stride (formerly Ultra Performance) hybrid strength/running PWA repo. GitHub Issues are the durable, reviewable task specifications. GitHub PRs and CI reflect implementation status. Product HQ approves direction, Work is only for large planning tasks, and Codex implements the scoped Issue.
- A coding task MUST reference its approved GitHub Issue, acceptance criteria and relevant open PRs. Do not infer the decision solely from ChatGPT conversation history.
- Use `Refs #<issue-number>` (or `Closes #<issue-number>` if the PR fully resolves it) in the PR body. The in-repo workflow uses this to update Issue status labels.
- Do not edit Northstar or Horizon from this repository. Do not invent a new roadmap if current 7.0 PRs already implement the requirement.

## Source, privacy and PWA integrity
- Production: https://tilezzz.github.io/Gym/ ; source: `Tilezzz/Gym`. Preserve the existing `/Gym/` path, manifest identity, relative start_url/scope, and service-worker behavior.
- Keep localStorage key `ultra-performance-v6-fresh-20261106` and existing version-6 data schema unless explicit user-approved migration and tested rollback exist.
- Preserve on-device workout history, planned vs completed exercises, original load/PR data, exercise substitution identity, session continuity and offline mode.
- Do not assume the app synchronizes local history across devices. Do not clear storage, delete/reinstall the iPhone PWA, or rotate integration IDs without approval.
- Keep Garmin/Oura OAuth/Worker endpoints and secrets safe; never commit secrets, user workout exports, token dumps, or device identifiers.

## Before editing
1. Inspect current `main`, all relevant open PRs and the linked Issue. The status has evolved past 6.5/6.6; old README or chats may be stale.
2. Scope the smallest feature or fix. Use an isolated branch; no direct pushes to `main`.
3. Consider iPhone PWA identity, local data, offline behavior, session scheduling, coach decisions and Garmin/Oura boundaries.
4. For Stride AI Coach, keep synthetic previews and real-user data paths distinct; do not activate paid backend API calls or sync features without explicit scope and budget.

## Test and delivery
- For root-level PWA, run `node --test tests/*.test.cjs` and `node --check sw.js`; validate inline index.html script, manifest, and changed code using established CI commands.
- Verify affected behavior and report actual test/CI evidence. Simulated mobile/browser checks are not a substitute for installed-iPhone acceptance.
- For data/storage/PWA changes: preserve a readable private iPhone JSON export before changes; never remove existing installation to refresh icons.
- Open a Draft PR with `Refs #123`, changed files, tests, privacy risks, rollback, and still-needed on-device checks.
- User approves every merge and production release separately. Normally at most one stable release/week; exceptions need explicit authorization.
- Return the Issue → PR link, branch/head commit, executed tests, risks and next Product HQ decision rather than a copy-paste transcript.
