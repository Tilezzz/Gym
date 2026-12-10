import { boundedJSON, signCoachBody } from './request-wire.mjs';

export const EXERCISE_ENDPOINT = '/coach/exercise-substitution';
export const LIBRARY_VERSION = 1;
export const exerciseGoals = ['strength', 'hypertrophy', 'endurance', 'general'];
const levels = ['beginner', 'intermediate', 'advanced'];
const reasons = ['same-purpose', 'available-equipment', 'fits-time', 'prior-practice', 'lower-complexity'];
const exact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));

function estimate(exercise, sets) {
    return sets ? Math.ceil((sets * (exercise.perSide ? 75 : 45) + (sets - 1) * exercise.rest) / 60) : 0;
}

export function buildExerciseContext({ draft, current, compatible, movementInfo, input, recovery, day, timezone, now, previous }) {
    if (!exerciseGoals.includes(input.goal) || !levels.includes(input.experience)
        || draft.date !== day || !current || !input.equipment.length) return null;
    const rows = draft.sets.filter(set => set.exerciseId === current.id);
    if (!rows.length || rows.length > 10 || rows.some(set => set.done)) return null;
    const duration = Number(draft.availableMinutes);
    const elapsed = Math.max(0, Math.ceil((now - Date.parse(draft.startedAt)) / 60000));
    if (!Number.isFinite(duration) || !Number.isFinite(elapsed)) return null;
    const remainingMinutes = Math.min(180, Math.floor(duration) - elapsed);
    const otherExercises = draft.session.exercises.filter(exercise => exercise.id !== current.id);
    const availableMinutes = remainingMinutes - otherExercises.reduce((minutes, exercise) =>
        minutes + estimate(exercise, draft.sets.filter(set => set.exerciseId === exercise.id && !set.done).length), 0);
    if (availableMinutes <= 0) return null;
    const original = current.plannedExerciseId || current.id;
    const candidates = compatible(original, {
        equipment: input.equipment, level: input.experience, excluded: draft.session.exercises.map(exercise => exercise.id)
    }).filter(exercise => {
        const { level, restrictions } = movementInfo[exercise.id];
        return estimate(exercise, rows.length) <= availableMinutes
            && (recovery === 'normal' || (level !== 'advanced' && !restrictions.includes('ballistic')));
    }).slice(0, 6).map(exercise => exercise.id);
    if (!candidates.length) return null;
    const history = [...new Set([original, current.id, ...candidates])].flatMap(id => {
        const set = previous(id);
        return set ? [{ id, kg: Number(set.weight), reps: Number(set.reps), rir: Number(set.rir) }] : [];
    });
    const other = [...new Set(otherExercises.map(exercise => exercise.id))].filter(id => Object.hasOwn(movementInfo, id)).slice(0, 20);
    return { day, timezone, goal: input.goal, experience: input.experience, equipment: input.equipment,
        remainingMinutes, availableMinutes, original, current: current.id, sets: rows.length, other, recovery, candidates, history };
}

export function exerciseBinding(draft, safety, context, locale, credentialId) {
    // Minute-by-minute changes are expected. Current time suitability is checked
    // again by rebuilding the candidate list at delivery and at approval.
    const { remainingMinutes, availableMinutes, ...stable } = context;
    return JSON.stringify([draft, safety.revision, stable, locale, credentialId]);
}

export function validateExerciseOffer(result, requestId, context, movementInfo) {
    if (!exact(result, ['version', 'requestId', 'alternatives']) || result.version !== LIBRARY_VERSION
        || result.requestId !== requestId || !Array.isArray(result.alternatives) || result.alternatives.length > 3
        || !result.alternatives.every(entry => exact(entry, ['id', 'reasons']) && context.candidates.includes(entry.id)
            && Array.isArray(entry.reasons) && entry.reasons.length >= 2 && entry.reasons.length <= reasons.length
            && entry.reasons.every(reason => reasons.includes(reason)) && new Set(entry.reasons).size === entry.reasons.length
            && entry.reasons.includes('same-purpose')
            && (!entry.reasons.includes('prior-practice') || context.history.some(item => item.id === entry.id))
            && (!entry.reasons.includes('lower-complexity')
                || levels.indexOf(movementInfo[entry.id].level) < levels.indexOf(movementInfo[context.current].level)))
        || new Set(result.alternatives.map(entry => entry.id)).size !== result.alternatives.length) throw Error('exercise-substitution-response');
    return result.alternatives;
}

export async function requestExerciseOffer(origin, credential, context, locale, signal, movementInfo) {
    const requestId = crypto.randomUUID();
    const raw = JSON.stringify({ version: LIBRARY_VERSION, requestId, locale: locale === 'fi' ? 'fi-FI' : 'en-GB', context });
    const authorization = await signCoachBody(origin, credential, requestId, raw, Date.now(), crypto, EXERCISE_ENDPOINT);
    const response = await fetch(origin + EXERCISE_ENDPOINT, {
        method: 'POST', cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
        headers: { Authorization: authorization, 'Content-Type': 'application/json', 'X-Request-ID': requestId },
        body: raw
    });
    if (!response.ok) throw Error('exercise-substitution-service');
    return validateExerciseOffer(await boundedJSON(response), requestId, context, movementInfo);
}
