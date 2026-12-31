import { boundedJSON, signCoachBody } from './request-wire.mjs';
import { validateAdaptivePlan } from './adaptive-plan.mjs';
export { buildAdaptiveContext, validateAdaptivePlan, adaptSession, observeAdaptiveChanges, acknowledgeAdaptiveChanges, adaptiveObservations } from './adaptive-plan.mjs';

export const ADAPTIVE_ENDPOINT = '/coach/plan';
const levels = ['beginner', 'intermediate', 'advanced'];
const equipmentTypes = ['gym', 'kettlebell', 'bodyweight', 'running'];
const copy = {
    fi: {
        heading: 'AI Coach', approved: 'Hyväksytty AI-harjoitus', section: 'Hyväksytty AI-suunnitelma',
        help: 'Pyydä seuraava treeni. Coach hyödyntää harjoitushistoriaasi ja palautumistasi. Sinä hyväksyt muutokset.',
        defaultIntent: 'Suunnittele seuraava harjoitus nykyisen ohjelmani ja palautumiseni perusteella.',
        defaultStrength: 'Kehitä voimaa', defaultRunning: 'Kehitä juoksukestävyyttä',
        editDetails: 'Muokkaa tavoitteita, aikaa ja välineitä', summary: 'Ehdotuksen lähtötiedot',
        chooseExperience: 'Valitse kokemustaso', chooseEquipment: 'Vahvista käytettävissä olevat välineet',
        needsPreferences: 'Valitse kokemustaso ja vähintään yksi käytettävissä oleva väline tai juoksu ennen pyyntöä.',
        selectedOnly: 'Vain valitut päivät – muut suunnitellut treenit säilyvät.',
        weekReplacement: 'Koko viikon lukitsemattomien treenien korvaus',
        lockedDay: 'Valitse päivä, jolla ei ole lukittua treeniä.',
        outsideSlot: 'Ehdotus muuttaisi muita treenipäiviä. Pyydä uusi ehdotus; viikkoa ei muutettu.',
        replaceApproved: 'Hyväksyminen korvaa nykyisen AI-suunnitelman. Alkuperäiset treenit säilyvät.',
        serviceDisabled: 'AI-suunnittelu ei ole käytössä. Paikallinen Coach toimii edelleen.',
        serviceUnconfigured: 'AI-suunnittelun palvelinasetukset eivät ole valmiit. Paikallinen Coach toimii edelleen.',
        providerUnavailable: 'AI-palvelu ei vastannut hyväksyttävästi. Paikallinen Coach toimii edelleen.',
        networkUnavailable: 'Yhteys ei onnistunut. Paikallinen Coach toimii edelleen. Yritä myöhemmin.',
        intent: 'Mitä suunnitellaan?', priority: 'Ensisijainen tavoite', strength: 'Voimatavoite', running: 'Juoksutavoite',
        experience: 'Harjoittelukokemus', beginner: 'Aloittelija', intermediate: 'Keskitaso', advanced: 'Kokenut',
        equipment: 'Käytettävissä', gym: 'Sali', kettlebell: 'Kahvakuula', bodyweight: 'Kehonpaino', runningKit: 'Juoksu',
        slot1: 'Ensimmäinen treenipäivä', slot2: 'Toinen treenipäivä (valinnainen)', minutes: 'Minuuttia',
        limitWeek: 'Vain valitut treenipäivät seuraavan 7 päivän aikana. Ehdotus korvaa jakson nykyiset lukitsemattomat treenit.',
        weekLocked: 'Valitse päivät niin, että jokainen lukittu treeni mahtuu mukaan ja Coachille jää yksi vapaa päivä.',
        weekContext: 'Viikon kaikkia treenejä ei voitu tarkistaa. Treenimäärää ei voitu rajata.',
        consent: 'Salli tavoite-, treeni- ja palautumisyhteenveto AI:lle (vain tämä pyyntö).',
        ask: 'Ehdota seuraavaa treeniä', checking: 'Valmentaja muodostaa ehdotusta…',
        noAccess: 'Yhdistä tähän asennukseen Striden palvelin ja parita laite Asetuksissa.',
        offline: 'Uusi AI-ehdotus tarvitsee verkkoyhteyden. Hyväksytty suunnitelma ja paikallinen Coach ovat käytössä.',
        unavailable: 'AI-suunnittelu ei vastannut. Paikallinen Coach on käytössä.',
        invalid: 'Ehdotus ei läpäissyt tarkistusta. Tarkista tiedot tai pyydä uusi ehdotus.',
        changed: 'Päivä, harjoitukset tai palautuminen muuttui. Pyydä uusi ehdotus ennen hyväksymistä.',
        refresh: 'Uutta harjoittelutietoa on valmiina seuraavaan arvioon.',
        recheck: 'Palautuminen muuttui. Pyydä päivitetty AI-ehdotus.',
        approve: 'Hyväksy ehdotus', reject: 'Hylkää', cancel: 'Poista AI-suunnitelma',
        edit: 'Muokkaa pyyntöä', omitted: 'Alkuperäisestä suunnitelmasta pois', nextWeek: 'Seuraavan viikon ehdotus',
        impacts: 'Vaikutus tavoitteisiin', none: 'Ei poistettavia harjoituksia', proposed: 'AI-harjoitusehdotus',
        requiresConsent: 'Hyväksy tietojen lähettäminen tämän pyynnön ajaksi.',
        needsGoal: 'Anna vähintään yksi tavoite. Voit jättää toisen tavoitekentän tyhjäksi.',
        safetyBlocked: 'Tarkista paikallinen arvio ja päivän oiretila ennen uutta ehdotusta.',
        serviceAccess: 'Palvelin ei hyväksynyt tämän asennuksen laiteoikeutta. Tarkista käyttöoikeus tai paritus. Paikallinen Coach on käytössä.',
        serviceBusy: 'Palvelun käyttöraja tuli vastaan. Yritä myöhemmin uudelleen.',
        serviceTimeout: 'Valmentajan vastaus kesti liian kauan. Yritä myöhemmin uudelleen.',
        serviceContext: 'Palvelin ei voinut käyttää treenitietoja tähän pyyntöön. Tarkista päivät ja mahdolliset lukitukset.',
        completed: 'Suoritettu', time: 'Palautus', easy: 'Kevyt', moderate: 'Kohtalainen', hard: 'Kova',
        changeFailed: 'Valintaa ei voitu tallentaa. Tarkista harjoitukset ja yritä uudelleen.'
    },
    en: {
        heading: 'AI Coach', approved: 'Approved AI workout', section: 'Approved AI plan',
        help: 'Request your next workout. Coach uses your training history and recovery. You approve any changes.',
        defaultIntent: 'Plan my next workout based on my current programme and recovery.',
        defaultStrength: 'Build strength', defaultRunning: 'Build running endurance',
        editDetails: 'Edit goals, time and equipment', summary: 'Proposed planning inputs',
        chooseExperience: 'Select training experience', chooseEquipment: 'Confirm available equipment',
        needsPreferences: 'Select your training experience and at least one available equipment option or running before requesting.',
        selectedOnly: 'Selected days only – other planned workouts remain.',
        weekReplacement: 'Replace unlocked workouts across the week',
        lockedDay: 'Choose a day without a locked workout.',
        outsideSlot: 'The proposal would change other training days. Request a new proposal; your week has not changed.',
        replaceApproved: 'Approving replaces your current AI plan. Your original workouts are preserved.',
        serviceDisabled: 'AI planning is disabled. Local Coach remains available.',
        serviceUnconfigured: 'AI planning is not configured. Local Coach remains available.',
        providerUnavailable: 'The AI provider could not return an accepted response. Local Coach remains available.',
        networkUnavailable: 'Could not connect. Local Coach remains available. Try again later.',
        intent: 'What should Coach plan?', priority: 'Primary goal', strength: 'Strength goal', running: 'Running goal',
        experience: 'Training experience', beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced',
        equipment: 'Available equipment', gym: 'Gym', kettlebell: 'Kettlebell', bodyweight: 'Bodyweight', runningKit: 'Running',
        slot1: 'First training day', slot2: 'Second training day (optional)', minutes: 'Minutes',
        limitWeek: 'Train only on the selected days over the next 7 days. The proposal replaces existing unlocked workouts in that period.',
        weekLocked: 'Choose days that include every locked workout and leave one day free for Coach.',
        weekContext: 'Coach could not check every workout in this period, so it could not limit the workout count.',
        consent: 'Allow a summary of goals, training and recovery to be sent to AI (this request only).',
        ask: 'Suggest my next workout', checking: 'Coach is building a proposal…',
        noAccess: 'Connect the Stride server and pair this installation in Settings.',
        offline: 'A new AI proposal needs internet access. Your approved plan and Local Coach remain available.',
        unavailable: 'AI planning could not respond. Local Coach remains available.',
        invalid: 'The proposal did not pass validation. Check your inputs or request a new proposal.',
        changed: 'The date, training or recovery changed. Request a new proposal before approving.',
        refresh: 'New training information is ready for the next assessment.',
        recheck: 'Your recovery changed. Request an updated AI proposal.',
        approve: 'Approve proposal', reject: 'Reject', cancel: 'Remove AI plan',
        edit: 'Edit request', omitted: 'Left out of the original plan', nextWeek: 'Suggestion for next week',
        impacts: 'Impact on goals', none: 'No workouts to leave out', proposed: 'AI workout proposal',
        requiresConsent: 'Confirm data sharing for this request.',
        needsGoal: 'Enter at least one goal. You can leave the other goal field blank.',
        safetyBlocked: 'Review the local assessment and today’s symptoms before requesting a new proposal.',
        serviceAccess: 'The service did not accept this installation’s device access. Check permission or pairing. Local Coach remains available.',
        serviceBusy: 'The service reached a usage limit. Try again later.',
        serviceTimeout: 'Coach took too long to respond. Try again later.',
        serviceContext: 'The service could not use your training data for this request. Check the dates and any locked workouts.',
        completed: 'Completed', time: 'Rest', easy: 'Easy', moderate: 'Moderate', hard: 'Hard',
        changeFailed: 'Your choice could not be saved. Check your workouts and try again.'
    }
};

export function adaptiveText(language, key) {
    return copy[language]?.[key] ?? copy.en[key] ?? '';
}

// A fresh request carries confirmed preferences only, not the previous week-replacement choice.
export function adaptiveDefaults(state, language, start, end, preferences = null) {
    const profile = state?.profile ?? {};
    const window = (state?.plan ?? []).filter(item => item.status === 'planned'
        && item.date >= start && item.date <= end);
    const lockedDays = new Set(window.filter(item => item.locked).map(item => item.date));
    const completedDays = new Set((state?.plan ?? []).filter(item => item.status === 'done').map(item => item.date));
    const pending = window.filter(item => !lockedDays.has(item.date) && ['strength', 'run'].includes(item.sport))
        .sort((a, b) => a.date.localeCompare(b.date));
    const next = pending[0];
    const firstFree = Array.from({ length: 7 }, (_, offset) => new Date(Date.parse(start) + offset * 86400000).toISOString().slice(0, 10))
        .find(day => day <= end && !lockedDays.has(day) && !completedDays.has(day));
    const kinds = [...(Number(profile.strengthTarget) > 0 ? ['strength'] : []),
        ...(Number(profile.runTarget) > 0 ? ['running'] : [])];
    if (next) {
        const primary = next.sport === 'run' ? 'running' : 'strength';
        if (!kinds.includes(primary)) kinds.unshift(primary);
        else kinds.sort(a => a === primary ? -1 : 1);
    }
    const previousGoals = Array.isArray(preferences?.goals) ? preferences.goals.filter(goal =>
        ['strength', 'running'].includes(goal?.kind) && typeof goal.label === 'string' && goal.label.trim()) : [];
    const goals = previousGoals.length ? previousGoals : kinds.map(kind => ({
        kind, label: adaptiveText(language, kind === 'strength' ? 'defaultStrength' : 'defaultRunning')
    }));
    const minutes = Math.max(20, Math.min(120, Math.round(Number(next?.duration) || Number(profile.maxMinutes) || 40)));
    // A generated gym plan or default kettlebell weight is not proof of available equipment.
    return { intent: adaptiveText(language, 'defaultIntent'),
        experience: levels.includes(preferences?.experience) ? preferences.experience : '',
        goals, equipment: Array.isArray(preferences?.equipment)
            ? [...new Set(preferences.equipment.filter(kit => equipmentTypes.includes(kit)))] : [],
        slots: [{ day: next?.date ?? firstFree ?? '', minutes }], limitWeek: false };
}

export function adaptivePreferencesReady(input) {
    return levels.includes(input.experience) && Array.isArray(input.equipment)
        && input.equipment.length > 0 && input.equipment.every(kit => equipmentTypes.includes(kit));
}

// Fresh offers have narrower permissions than historical approved plans at re-open.
export function validateAdaptiveOffer(plan, context) {
    validateAdaptivePlan(plan, context);
    if (!Object.hasOwn(context, 'sessionLimit') && plan.omitted.some(id =>
        !context.planned.some(p => p.id === id && context.slots.some(slot => slot.day === p.day)))) {
        throw new RangeError('adaptive-plan:outside-slot');
    }
    return plan;
}

export function validateAdaptiveRequestScope(state, input, context) {
    if (input.limitWeek) return;
    const selected = new Set(context.slots.map(slot => slot.day));
    const planned = (state.plan ?? []).filter(item => item.status === 'planned' && selected.has(item.date));
    if (planned.some(item => item.locked)) throw new RangeError('adaptive-plan:locked-day');
    // Refuse to replace a selected day when the bounded context omitted any original workout.
    if (planned.some(item => !context.planned.some(p => p.id === item.id && p.day === item.date))) {
        throw new RangeError('adaptive-plan:limit-context');
    }
}
export function adaptiveSummary(input, language) {
    const t = key => adaptiveText(language, key);
    const dates = (input.slots ?? []).map(slot => {
        if (!slot.day) return '';
        const date = new Date(slot.day + 'T12:00:00Z');
        return (Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(language === 'fi' ? 'fi-FI' : 'en-GB',
            { day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(date) : slot.day) + ' · ' + slot.minutes + ' min';
    });
    return [...dates, ...(input.goals ?? []).map(g => g.label), t(input.experience || 'chooseExperience'),
        ...((input.equipment ?? []).length ? input.equipment.map(k => t(k === 'running' ? 'runningKit' : k)) : [t('chooseEquipment')]),
        t(input.limitWeek ? 'weekReplacement' : 'selectedOnly')].filter(Boolean).join('  •  ');
}
export function adaptiveForm({ language, esc, input, start, end, available, busy, status }) {
    const t = key => esc(adaptiveText(language, key));
    const selected = (value, wanted) => value === wanted ? 'selected' : '';
    const defaults = input ?? adaptiveDefaults({}, language, start, end);
    const detailsOpen = !adaptivePreferencesReady(defaults) || !defaults.goals.length || !defaults.slots[0]?.day
        || ['needsGoal', 'needsPreferences', 'invalid', 'serviceContext', 'weekLocked', 'weekContext', 'lockedDay'].includes(status);
    const goals = Object.fromEntries(defaults.goals.map(goal => [goal.kind, goal.label]));
    return `<form id="adaptive-coach-form" class="mt">
      <fieldset ${!available || busy ? 'disabled' : ''}>
        <div class="field"><label for="adaptive-intent">${t('intent')}</label>
          <textarea id="adaptive-intent" name="intent" maxlength="320" rows="2" required>${esc(defaults.intent)}</textarea></div>
        <p class="micro" id="adaptive-summary" aria-label="${t('summary')}">${esc(adaptiveSummary(defaults, language))}</p>
        ${!defaults.slots[0]?.day ? `<p class="warning mt">${t('lockedDay')}</p>` : ''}
        <details class="coach-manual-fields" id="adaptive-details" ${detailsOpen ? 'open' : ''}>
          <summary>${t('editDetails')}</summary>
        <div class="split">
          <div class="field"><label for="adaptive-strength">${t('strength')}</label>
            <input id="adaptive-strength" name="strength" maxlength="120" value="${esc(goals.strength ?? '')}"></div>
          <div class="field"><label for="adaptive-running">${t('running')}</label>
            <input id="adaptive-running" name="running" maxlength="120" value="${esc(goals.running ?? '')}"></div>
        </div>
        <div class="split">
          <div class="field"><label for="adaptive-priority">${t('priority')}</label>
            <select id="adaptive-priority" name="priority">
              <option value="strength" ${selected(defaults.goals[0]?.kind, 'strength')}>${t('strength')}</option>
              <option value="running" ${selected(defaults.goals[0]?.kind, 'running')}>${t('running')}</option>
            </select></div>
          <div class="field"><label for="adaptive-experience">${t('experience')}</label>
            <select id="adaptive-experience" name="experience">
                <option value="" ${selected(defaults.experience, '')}>${t('chooseExperience')}</option>${levels
                .map(level => `<option value="${level}" ${selected(defaults.experience, level)}>${t(level)}</option>`).join('')}</select></div>
        </div>
        <fieldset><legend>${t('equipment')}</legend><div class="btn-row">${equipmentTypes
            .map(kit => `<label class="check-row"><input type="checkbox" name="equipment" value="${kit}"
            ${defaults.equipment.includes(kit) ? 'checked' : ''}> ${t(kit === 'running' ? 'runningKit' : kit)}</label>`).join('')}</div></fieldset>
        ${[1, 2].map((n, i) => `<div class="split adaptive-slot">
          <div class="field"><label for="adaptive-day-${n}">${t('slot' + n)}</label>
            <input id="adaptive-day-${n}" name="day${n}" type="date" min="${esc(start)}" max="${esc(end)}" value="${esc(defaults.slots[i]?.day ?? '')}" ${n === 1 ? 'required' : ''}></div>
          <div class="field"><label for="adaptive-minutes-${n}">${t('minutes')} ${n}</label>
            <input id="adaptive-minutes-${n}" name="minutes${n}" type="number" inputmode="numeric" min="20" max="120" value="${esc(defaults.slots[i]?.minutes ?? 40)}" required></div></div>`).join('')}
        </details>
        <label class="check-row"><input type="checkbox" name="limitWeek" ${defaults.limitWeek ? 'checked' : ''}> ${t('limitWeek')}</label>
        <label class="check-row"><input type="checkbox" name="consent" required> ${t('consent')}</label>
        <button type="submit" class="btn primary block mt">${t(busy ? 'checking' : 'ask')}</button>
        ${status && !busy ? `<p class="warning mt" role="status">${t(status)}</p>` : ''}
      </fieldset>
    </form>`;
}

export function readAdaptiveForm(form) {
    const fd = new FormData(form);
    const primary = fd.get('priority') === 'running' ? 'running' : 'strength';
    const kinds = [primary, primary === 'running' ? 'strength' : 'running'];
    return {
        consent: fd.has('consent'),
        input: {
            intent: String(fd.get('intent') ?? '').trim(), experience: String(fd.get('experience') ?? ''),
            goals: kinds.map(kind => ({ kind, label: String(fd.get(kind) ?? '').trim() })).filter(goal => goal.label),
            equipment: fd.getAll('equipment').map(String),
            limitWeek: fd.has('limitWeek'),
            slots: [1, 2].filter(n => fd.get('day' + n)).map(n => ({
                day: String(fd.get('day' + n)), minutes: Number(fd.get('minutes' + n))
            }))
        }
    };
}

export async function requestAdaptivePlan(origin, credential, context, locale, signal) {
    const requestId = crypto.randomUUID();
    const raw = JSON.stringify({ requestId, locale: locale === 'fi' ? 'fi-FI' : 'en-GB', context });
    const authorization = await signCoachBody(origin, credential, requestId, raw, Date.now(), crypto, ADAPTIVE_ENDPOINT);
    const response = await fetch(origin + ADAPTIVE_ENDPOINT, {
        method: 'POST', cache: 'no-store', credentials: 'omit', signal,
        headers: { Authorization: authorization, 'Content-Type': 'application/json', 'X-Request-ID': requestId },
        body: raw
    });
    if (!response.ok) {
        const error = await boundedJSON(response).catch(() => null);
        throw Object.assign(new Error('adaptive-service'), { status: response.status, code: typeof error?.error?.code === 'string' ? error.error.code : null });
    }
    const plan = await boundedJSON(response);
    if (!plan) throw new RangeError('adaptive-response');
    return plan;
}

export function adaptiveRequestStatus(error, signal) {
    if (signal.aborted || error.status === 504) return 'serviceTimeout';
    if (error.status === 401 || error.status === 403) return 'serviceAccess';
    if (error.status === 503 && ['planning_disabled', 'coach_disabled'].includes(error.code)) return 'serviceDisabled';
    if (error.status === 503 && ['planning_unconfigured', 'coordinator_unconfigured', 'provider_unconfigured'].includes(error.code)) return 'serviceUnconfigured';
    if (error.status === 429) return 'serviceBusy';
    if (error.status === 502 || error.code === 'provider_unconfigured') return 'providerUnavailable';
    if (error instanceof TypeError && !error.status) return 'networkUnavailable';
    if ([400, 409, 422].includes(error.status)) return 'serviceContext';
    return 'unavailable';
}
