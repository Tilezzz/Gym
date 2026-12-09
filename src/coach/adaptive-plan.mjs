const DAY = 86_400_000;
const equipmentTypes = ['gym', 'kettlebell', 'bodyweight', 'running'];
const levels = ['beginner', 'intermediate', 'advanced'];
const lowerBody = new Set(['hack', 'legpress', 'squat', 'rdl', 'hamcurl', 'hipthrust', 'calves',
    'kb-goblet', 'kb-split', 'kb-rdl', 'kb-calves', 'kb-swing']);
const perSide = new Set(['kb-split', 'kb-rdl', 'kb-row', 'kb-floor', 'kb-press', 'kb-calves', 'kb-core']);
const runTypes = ['run-easy', 'run-quality', 'run-long'];
const validDate = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
const age = (day, reference) => (Date.parse(reference) - Date.parse(day)) / DAY;
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const localId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(value);
const label = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const safetyStatus = value => ['limited', 'normal', 'unknown'].includes(value) ? value : 'unknown';
const legStatus = value => ['high', 'normal', 'unknown'].includes(value) ? value : 'unknown';

const exactFields = (value, fields) => value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));

function demand(ok, field) {
    if (!ok) throw new RangeError('adaptive-plan:' + field);
}

function recentHistory(state, day, allowed) {
    return (state.activities ?? [])
        .filter(item => validDate(item.date) && number(age(item.date, day), 0, 42)
            && ['strength', 'run'].includes(item.sport) && integer(item.duration, 1, 600))
        .sort((a, b) => b.date.localeCompare(a.date) || String(b.startedAt ?? '').localeCompare(String(a.startedAt ?? '')))
        .slice(0, 10)
        .map(item => {
            const result = {
                day: item.date,
                kind: item.sport === 'strength' ? 'strength' : runTypes.includes(item.kind) ? item.kind : 'run',
                minutes: item.duration
            };
            if (integer(item.sessionRpe, 1, 10)) result.rpe = item.sessionRpe;
            if (item.sport === 'strength') {
                // One actual set per movement gives broader evidence within the wire budget.
                const lifts = new Map();
                for (const set of item.sets ?? []) {
                    if (set.done !== true || !allowed.has(set.exerciseId) || lifts.has(set.exerciseId)
                        || !number(set.weight, 0, 500) || !integer(set.reps, 1, 50) || !integer(set.rir, 0, 6)) continue;
                    lifts.set(set.exerciseId, { id: set.exerciseId, kg: set.weight, reps: set.reps, rir: set.rir });
                    if (lifts.size === 5) break;
                }
                result.sets = [...lifts.values()];
            }
            return result;
        });
}

/** Builds an allowlisted snapshot. No identity, notes, raw device records or chat history. */
export function buildAdaptiveContext(state, input, catalog, day) {
    demand(validDate(day), 'day');
    demand(label(input.intent, 320), 'intent');
    demand(levels.includes(input.experience), 'experience');
    demand(Array.isArray(input.goals) && integer(input.goals.length, 1, 2), 'goals');
    const goals = input.goals.map(({ kind, label: goal }, index) => {
        demand(['strength', 'running'].includes(kind) && label(goal, 120), 'goal');
        return { kind, label: goal.trim(), priority: index + 1 };
    });
    demand(new Set(goals.map(goal => goal.kind)).size === goals.length, 'duplicate-goal');
    demand(Array.isArray(input.equipment) && input.equipment.every(item => equipmentTypes.includes(item)), 'equipment');
    const equipment = [...new Set(input.equipment)];
    demand(Array.isArray(input.slots) && integer(input.slots.length, 1, 2), 'slots');
    const slots = input.slots.map(slot => {
        demand(validDate(slot.day) && number(age(day, slot.day), 0, 6) && integer(slot.minutes, 20, 120), 'slot');
        return { day: slot.day, minutes: slot.minutes };
    }).sort((a, b) => a.day.localeCompare(b.day));
    demand(new Set(slots.map(slot => slot.day)).size === slots.length, 'duplicate-slot');

    const eligible = catalog.flatMap(exercise => {
        const needed = [exercise.bodyweight ? 'bodyweight' : exercise.venue === 'gym' ? 'gym' : 'kettlebell'];
        const skill = exercise.ballistic ? 'intermediate' : 'beginner';
        if (!needed.every(item => equipment.includes(item)) || levels.indexOf(skill) > levels.indexOf(input.experience)) return [];
        return [{ id: exercise.id, skill, equipment: needed }];
    });
    const gym = eligible.filter(item => item.equipment.includes('gym'));
    const portable = eligible.filter(item => !item.equipment.includes('gym'));
    const options = [...gym.slice(0, Math.max(12, 24 - portable.length)), ...portable].slice(0, 24);
    const allowed = new Set(options.map(exercise => exercise.id));
    const pending = (state.plan ?? []).filter(item => item.status === 'planned' && validDate(item.date)
        && number(age(day, item.date), 0, 6));
    const eligiblePending = pending.filter(item => localId(item.id) && localId(item.kind)
        && integer(item.duration, 15, 240));
    if (input.limitWeek) demand(pending.length <= 12 && pending.length === eligiblePending.length
        && new Set(pending.map(item => item.id)).size === pending.length, 'limit-context');
    const planned = eligiblePending
        .slice(0, 12).map(item => ({ id: item.id, day: item.date, kind: item.kind, minutes: item.duration, locked: item.locked === true }));

    const history = recentHistory(state, day, allowed);
    const context = {
        day, intent: input.intent.trim(), goals, experience: input.experience, equipment, slots, catalog: options, planned, history,
        recovery: { status: safetyStatus(input.recovery?.status), legLoad: legStatus(input.recovery?.legLoad) }
    };
    if (input.limitWeek) {
        const locked = planned.filter(item => item.locked);
        const lockedDays = new Set(locked.map(item => item.day));
        demand(lockedDays.size === locked.length && locked.length < slots.length
            && locked.every(item => slots.some(slot => slot.day === item.day)), 'limit-locked');
        context.sessionLimit = slots.length;
    }
    if (input.memory) {
        const memory = Object.fromEntries(['completed', 'accepted', 'rejected']
            .filter(key => integer(input.memory[key], 0, 10000)).map(key => [key, input.memory[key]]));
        if (Object.keys(memory).length) context.memory = memory;
    }
    const encoder = new TextEncoder();
    while (history.length > 1 && encoder.encode(JSON.stringify(context)).length > 3800) history.pop();
    return context;
}

function checkStrength(workout, context, constrained) {
    demand(Array.isArray(workout.exercises) && integer(workout.exercises.length, 1, 6)
        && Array.isArray(workout.segments) && !workout.segments.length, 'strength-shape');
    const seen = new Set();
    let sets = 0, legSets = 0, seconds = 300;
    for (const move of workout.exercises) {
        demand(exactFields(move, ['id', 'sets', 'reps', 'restSeconds', 'rir', 'kg']), 'exercise-shape');
        const allowed = context.catalog.find(item => item.id === move.id);
        demand(allowed && allowed.equipment.every(item => context.equipment.includes(item))
            && levels.indexOf(allowed.skill) <= levels.indexOf(context.experience) && !seen.has(move.id), 'exercise');
        seen.add(move.id);
        demand(integer(move.sets, 1, constrained ? 3 : 5) && integer(move.reps, 3, 25)
            && integer(move.restSeconds, 45, 300) && integer(move.rir, constrained ? 3 : 1, 5), 'dose');
        sets += move.sets;
        seconds += 60 + move.sets * (perSide.has(move.id) ? 100 : 50) + (move.sets - 1) * move.restSeconds;
        if (lowerBody.has(move.id)) legSets += move.sets;
        if (move.kg !== null) {
            const evidence = context.history.find(item => age(item.day, context.day) <= 21 && item.sets?.some(set => set.id === move.id && set.kg > 0
                && set.reps >= move.reps && set.rir >= 1));
            const previous = evidence?.sets.filter(set => set.id === move.id && set.reps >= move.reps && set.rir >= 1)
                .reduce((max, set) => Math.max(max, set.kg), 0);
            demand(previous > 0 && number(move.kg, 0, constrained ? previous : Math.min(previous * 1.05, previous + 2.5)), 'load');
        }
    }
    demand(sets <= (constrained ? 12 : 22) && (!constrained || legSets <= 4) && seconds <= workout.minutes * 60, 'strength-budget');
}

/** Independent browser gate, also required at re-open and explicit approval. */
export function validateAdaptivePlan(plan, context) {
    demand(exactFields(plan, ['sessions', 'omitted', 'nextWeek', 'goalImpacts']), 'shape');
    const unlocked = context.slots.filter(slot => !context.planned.some(p => p.day === slot.day && p.locked));
    demand(unlocked.length && Array.isArray(plan.sessions) && plan.sessions.length === unlocked.length, 'sessions');
    demand(Array.isArray(plan.omitted) && plan.omitted.length <= 12 && new Set(plan.omitted).size === plan.omitted.length
        && plan.omitted.every(id => context.planned.some(p => p.id === id && !p.locked)), 'omitted');
    if (Object.hasOwn(context, 'sessionLimit')) {
        const remaining = context.planned.filter(item => !plan.omitted.includes(item.id));
        demand(context.sessionLimit === context.slots.length && remaining.every(item => item.locked)
            && remaining.length + plan.sessions.length === context.sessionLimit, 'session-limit');
    }
    demand(label(plan.nextWeek, 800) && Array.isArray(plan.goalImpacts) && plan.goalImpacts.length === context.goals.length
        && plan.goalImpacts.every(value => label(value, 500)), 'explanation');
    const seenSlots = new Set();
    const constrained = context.recovery.status !== 'normal' || context.recovery.legLoad !== 'normal';
    for (const workout of plan.sessions) {
        demand(exactFields(workout, ['slot', 'title', 'rationale', 'kind', 'minutes', 'exercises', 'segments']), 'workout-shape');
        demand(integer(workout.slot, 0, context.slots.length - 1) && !seenSlots.has(workout.slot), 'slot');
        seenSlots.add(workout.slot);
        const slot = context.slots[workout.slot];
        demand(!context.planned.some(item => item.day === slot.day && item.locked), 'locked-day');
        demand(context.planned.every(item => item.day !== slot.day || plan.omitted.includes(item.id)), 'replaced-session');
        demand(integer(workout.minutes, 20, slot.minutes) && label(workout.title, 100) && label(workout.rationale, 600), 'session');
        if (workout.kind === 'strength') {
            checkStrength(workout, context, constrained);
            continue;
        }
        demand(context.equipment.includes('running') && runTypes.includes(workout.kind)
            && (!constrained || workout.kind === 'run-easy')
            && Array.isArray(workout.exercises) && !workout.exercises.length
            && Array.isArray(workout.segments) && integer(workout.segments.length, 1, 10), 'run-shape');
        demand(workout.segments.every(segment => exactFields(segment, ['title', 'minutes', 'effort']) && label(segment.title, 100) && integer(segment.minutes, 1, 120)
            && ['easy', 'moderate', 'hard'].includes(segment.effort)
            && (workout.kind === 'run-quality' || segment.effort === 'easy')), 'segments');
        demand(workout.segments.reduce((sum, segment) => sum + segment.minutes, 0) === workout.minutes, 'run-budget');
        if (workout.kind === 'run-easy') {
            const recent = context.history.some(item => item.kind === 'run-easy' && age(item.day, context.day) <= 21);
            demand((!constrained || workout.minutes <= 40)
                && (recent || context.experience !== 'beginner' || workout.minutes <= 30), 'easy-run-load');
        } else {
            const baseline = context.history.find(item => item.kind === workout.kind && age(item.day, context.day) <= 21);
            demand(baseline && workout.minutes <= Math.min(baseline.minutes + 10, Math.floor(baseline.minutes * 1.1)),
                'run-progression');
        }
        if (workout.kind === 'run-quality') {
            const hard = workout.segments.filter(segment => segment.effort === 'hard')
                .reduce((total, segment) => total + segment.minutes, 0);
            demand(context.experience !== 'beginner' && hard <= Math.min(20, Math.floor(workout.minutes * 0.4))
                && workout.segments[0].effort === 'easy' && workout.segments[0].minutes >= 8
                && workout.segments.at(-1).effort === 'easy' && workout.segments.at(-1).minutes >= 5, 'run-intensity');
        }
    }
    return plan;
}

/** Maps validated proposals to the existing session shape; no v6 schema change. */
export function adaptSession(session, catalog) {
    const strength = session.kind === 'strength';
    const exercises = session.exercises.map(move => {
        const exercise = catalog.find(item => item.id === move.id);
        demand(exercise, 'exercise');
        return { ...exercise, sets: move.sets, min: move.reps, max: move.reps, rest: move.restSeconds,
            adaptiveKg: move.kg, targetRir: move.rir };
    });
    return {
        title: session.title, kind: strength ? (exercises.every(ex => ex.venue === 'home') ? 'home-full' : 'gym-full-a') : session.kind,
        sport: strength ? 'strength' : 'run', venue: exercises[0]?.venue,
        estimatedMinutes: session.minutes, timeBudget: session.minutes, warmupMinutes: strength ? 5 : 0,
        exercises, segments: session.segments, reason: session.rationale,
        rirTarget: strength ? Math.max(...exercises.map(exercise => exercise.targetRir)) : 0, reduced: false
    };
}

const signals = ['workout', 'recovery', 'schedule', 'missed', 'goal', 'week', 'block'];
const blankQueue = () => ({ version: 1, observations: {}, pending: [] });

/** Idempotent local change detection. Payloads are revision IDs, never raw history. */
export function observeAdaptiveChanges(previous, observations) {
    const queue = previous?.version === 1 ? previous : blankQueue();
    const next = { ...queue, observations: { ...queue.observations }, pending: [...queue.pending] };
    for (const kind of signals) {
        const revision = observations[kind];
        if (!label(revision, 160) || revision === next.observations[kind]) continue;
        next.observations[kind] = revision;
        next.pending = [...next.pending.filter(item => item.kind !== kind), { kind, revision }];
    }
    return next;
}

export function acknowledgeAdaptiveChanges(queue, sent) {
    return { ...queue, pending: queue.pending.filter(item =>
        !sent.some(previous => previous.kind === item.kind && previous.revision === item.revision)) };
}

function revision(value) {
    // Change detection only. The approval binding is verified independently.
    let hash = 2166136261;
    const serialized = JSON.stringify(value);
    for (let i = 0; i < serialized.length; i++) {
        hash = Math.imul(hash ^ serialized.charCodeAt(i), 16777619);
    }
    return (hash >>> 0).toString(16);
}

export function adaptiveObservations(context, { week, block = null } = {}) {
    return {
        workout: revision(context.history),
        recovery: revision(context.recovery),
        schedule: revision(context.slots),
        missed: revision(context.planned),
        goal: revision([context.goals, context.experience, context.equipment]),
        week: week ?? context.day,
        block: revision(block)
    };
}
