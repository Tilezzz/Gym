# AI Exercise Substitution

The Gym change stacks on [Workout Library Quality Fix #31](https://github.com/Tilezzz/Gym/pull/31), head `99217dde3038677a5524fb47d852319e530e4b17`. The Worker contract is in [stride-api #13](https://github.com/Tilezzz/stride-api/pull/13), head `3436eaaffcf52c2adbd21248f8cafe3704a58fbe`. The Worker change stacks on the open planning and diagnostics branches. The published frontend is Stride 7.0.0 at `e1bfa2c`. Production deployment metadata for the planning Worker could not be verified and the diagnostics PR records a prior 502 from the planning route.

## Behaviour and data

Open Switch exercise before completing the first set of a movement. The local choices remain available. On a paired installation, choose the goal and confirm the equipment and consent for one AI request. The experience field in the local library also sets the experience limit for the request. The signed request contains only the goal category, available equipment, experience, remaining workout time, remaining capacity for the movement, scope of the existing exercises, the latest eligible set for each relevant movement and the local recovery category. The browser checks the current shared safety state before requesting, showing and applying an offer.

The Worker independently rejects candidates that mismatch the planned movement, equipment, experience or remaining time. It returns up to three permitted exercise IDs and validated reason codes. The app translates the codes and requires an explicit approval for one movement. Acceptance checks the workout, local day, recovery, consented inputs and latest safety revision. It uses the existing v6 write guard. Finished rows, other exercises, plans and history are preserved. The replacement's own history determines its set prefill. If the device goes offline or the Worker returns an invalid or late response, use the local choices.

## QA and rollback

- Run `node --test --test-isolation=none tests/*.test.cjs`. For the browser-to-Worker regression, run `node tests/exercise-ai-browser.cjs /path/to/stride-api` against the pinned Worker branch. It compares all catalog records, verifies real synthetic device signatures against the local Worker and injects a model stub. It intercepts all browser traffic.
- Repeat on a physical iPhone using an isolated origin and a stub Worker. Cover FI/EN, paired access, cable crunch in the gym and at home, insufficient time, explicit approval, symptoms from a second view, retention of finished sets, and offline reopening. The Linux browser runs cover simulated iPhone viewport sizes.
- After separate approvals, verify the Worker planning release and its cost limits before enabling the dedicated substitution flag on an isolated Worker. Disable `COACH_EXERCISE_SUBSTITUTION_ENABLED` to close the route. Revert the Gym AI change while retaining the exercise library and local history. Keep site data and the new exercise IDs.
