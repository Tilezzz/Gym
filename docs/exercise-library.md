# Workout Library Quality Fix

Gym main and the GitHub Pages build both reference `e1bfa2c` (Stride 7.0.0). The open #28 adds separate strength workout templates. This change adds movement entries and fixes substitutions in active workouts. The adaptive planning catalog continues to use the original IDs supported by its Worker.

A candidate must match the planned movement's direction and primary target. It must fit the selected equipment and experience and cannot duplicate another exercise in the workout. A gym session can use floor variations. Selecting Home models access to one kettlebell and bodyweight. Cable crunch, reverse crunch and floor crunch belong to trunk flexion. Side-plank hip lifts and side-lying oblique crunches belong to lateral flexion. Anti-rotation and anti-extension variants are separate. Use the read-only library toggle to browse movements outside the current role.

A swap changes the exercise and its uncompleted set rows together. Once the source movement has a completed set, it stays as recorded. The suggested load comes only from eligible history for the replacement's exact ID. Existing exercise IDs and the v6 data format stay the same. The movement metadata stays in the catalog.

Run `node --test --test-isolation=none tests/*.test.cjs` and `node tests/exercise-library-browser.cjs` with Playwright and OpenSSL. The browser test uses a local HTTPS origin and synthetic workouts. On a physical iPhone, use an isolated QA origin and repeat both languages in Safari and the installed PWA. Confirm cable crunch in the gym and at home, a no-result filter, offline reopening and a switch without changes to the other set rows.

To roll back candidate selection, revert this change and refresh all PWA views. Keep site data. Retain the new movement IDs in the catalog if users have already logged them and need their names and charts available. Existing stored set names and IDs remain in history.
