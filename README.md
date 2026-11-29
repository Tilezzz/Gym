# Stride · by Oivallus

Stride (formerly Ultra Performance) is a hybrid strength/endurance training PWA with local workout history and Garmin/Oura integration.

## Development status
**GitHub is the source of truth:** check `main`, open PRs, CI and live deployment before stating the current release.

- Public app: https://tilezzz.github.io/Gym/
- Repo: `Tilezzz/Gym`.
- Stride 6.5 stabilization merged through PR #1 (21 Nov 2026).
- Stride 6.6 was released through PR #8 (current `main` at last verified 29 Nov 2026).
- Stride 7.0 work is underway in separate reviewable PRs (including localization #9, UI foundation #10 and Coach work). Note that some PRs intentionally target another feature branch; do not casually retarget or merge them out of order.
- 6.6 production deployment and real iPhone history/device acceptance must be distinguished from proposed 7.0 code. Verify latest GitHub and deployed behavior.

## Preservation requirements
- Preserve the installed PWA identity, current `/Gym/` path, service-worker update mechanism, and manifest start_url/scope.
- Preserve localStorage key `ultra-performance-v6-fresh-20261106`, existing history/schema, planned versus completed exercise data, and exercise-swap links.
- Workout history is device-local. Cross-device synchronization is not assumed.
- Preserve Worker/Garmin/Oura authentication identifiers and endpoint configuration; no secret values in Git history or PR comments.
- Do not uninstall the existing iPhone PWA or clear browser data for cosmetic/icon updates.

## Automated checks
From the repository root with Node.js 22+:

```sh
node --test tests/*.test.cjs
node --check sw.js
```

Also syntax-check the inline `index.html` JavaScript, validate manifest, and follow existing GitHub CI. Report actual executed results and failures. Automated checks never replace physical installed-PWA/iPhone or live Garmin/Oura acceptance.

## Oivallus automated task handoff
1. Stride Product HQ approves a scoped task; open a GitHub Issue using `.github/ISSUE_TEMPLATE/codex-task.yml`.
2. The Issue holds user value, acceptance criteria, risk/rollback boundaries and prior PR links; it is the contract passed to Codex.
3. Codex implements the issue in a feature branch, opens a Draft PR, adds `Refs #123` to its body, records build/tests and iPhone acceptance gaps.
4. `.github/workflows/oivallus-issue-status.yml` labels linked Issues based on PR progress. GitHub CI verifies changed code. Product HQ can read PR statuses directly without copying all discussions.
5. The user explicitly approves merges and production releases; by default no more than one stable release/week.

Read `AGENTS.md` before using Codex. Chat, Work and Codex do **not** automatically share their entire histories; use GitHub Issues/PRs as the durable handoff.

## Release gate
A valid private JSON backup of device-local workout history, no data loss, regression acceptance, PWA identity/offline behavior, stable Garmin/Oura connections, and separate approval before merge/publish.
