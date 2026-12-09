import { boundedJSON, signCoachBody } from './request-wire.mjs';
export { buildAdaptiveContext, validateAdaptivePlan, adaptSession, observeAdaptiveChanges, acknowledgeAdaptiveChanges, adaptiveObservations } from './adaptive-plan.mjs';

export const ADAPTIVE_ENDPOINT = '/coach/plan';
const copy = {
    fi: {
        heading: 'Mukautuva AI-valmentaja', approved: 'Hyväksytty AI-harjoitus', section: 'Hyväksytty AI-suunnitelma',
        help: 'Kerro mitä tavoittelet ja milloin ehdit treenata. Saat tarkistettavan ehdotuksen.',
        intent: 'Mitä suunnitellaan?', priority: 'Ensisijainen tavoite', strength: 'Voimatavoite', running: 'Juoksutavoite',
        experience: 'Harjoittelukokemus', beginner: 'Aloittelija', intermediate: 'Keskitaso', advanced: 'Kokenut',
        equipment: 'Käytettävissä', gym: 'Sali', kettlebell: 'Kahvakuula', bodyweight: 'Kehonpaino', runningKit: 'Juoksu',
        slot1: 'Ensimmäinen treenipäivä', slot2: 'Toinen treenipäivä (valinnainen)', minutes: 'Minuuttia',
        limitWeek: 'Vain valitut treenipäivät seuraavan 7 päivän aikana. Ehdotus korvaa jakson nykyiset lukitsemattomat treenit.',
        weekLocked: 'Valitse päivät niin, että jokainen lukittu treeni mahtuu mukaan ja Coachille jää yksi vapaa päivä.',
        weekContext: 'Viikon kaikkia treenejä ei voitu tarkistaa. Treenimäärää ei voitu rajata.',
        consent: 'Salli tämän pyynnön tavoite-, harjoitus- ja palautumisyhteenvedon lähettäminen AI-palveluun.',
        ask: 'Pyydä harjoitusehdotus', checking: 'Valmentaja muodostaa ehdotusta…',
        noAccess: 'Yhdistä tähän asennukseen Striden palvelin ja parita laite Asetuksissa.',
        offline: 'Uusi AI-ehdotus tarvitsee verkkoyhteyden. Hyväksytty suunnitelma ja paikallinen Coach ovat käytössä.',
        unavailable: 'AI-suunnittelu ei vastannut tai käyttöoikeus puuttuu. Paikallinen Coach on käytössä.',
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
        serviceAccess: 'Palvelin ei hyväksynyt tämän asennuksen laiteoikeutta. Tarkista paritus Asetuksista.',
        serviceBusy: 'Palvelun käyttöraja tuli vastaan. Yritä myöhemmin uudelleen.',
        serviceTimeout: 'Valmentajan vastaus kesti liian kauan. Yritä myöhemmin uudelleen.',
        serviceContext: 'Palvelin ei voinut käyttää treenitietoja tähän pyyntöön. Tarkista päivät ja mahdolliset lukitukset.',
        completed: 'Suoritettu', time: 'Palautus', easy: 'Kevyt', moderate: 'Kohtalainen', hard: 'Kova',
        changeFailed: 'Valintaa ei voitu tallentaa. Tarkista harjoitukset ja yritä uudelleen.'
    },
    en: {
        heading: 'Adaptive AI Coach', approved: 'Approved AI workout', section: 'Approved AI plan',
        help: 'Tell Coach what you are training for and when you can train. Review the proposal before using it.',
        intent: 'What should Coach plan?', priority: 'Primary goal', strength: 'Strength goal', running: 'Running goal',
        experience: 'Training experience', beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced',
        equipment: 'Available equipment', gym: 'Gym', kettlebell: 'Kettlebell', bodyweight: 'Bodyweight', runningKit: 'Running',
        slot1: 'First training day', slot2: 'Second training day (optional)', minutes: 'Minutes',
        limitWeek: 'Train only on the selected days over the next 7 days. The proposal replaces existing unlocked workouts in that period.',
        weekLocked: 'Choose days that include every locked workout and leave one day free for Coach.',
        weekContext: 'Coach could not check every workout in this period, so it could not limit the workout count.',
        consent: 'Allow this request to send a summary of your goals, training and recovery to the AI service.',
        ask: 'Request workout proposal', checking: 'Coach is building a proposal…',
        noAccess: 'Connect the Stride server and pair this installation in Settings.',
        offline: 'A new AI proposal needs internet access. Your approved plan and Local Coach remain available.',
        unavailable: 'AI planning could not respond or access is unavailable. Local Coach remains available.',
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
        serviceAccess: 'The service did not accept this installation’s device access. Check pairing in Settings.',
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

export function adaptiveForm({ language, esc, input, start, end, available, busy, status }) {
    const t = key => esc(adaptiveText(language, key));
    const selected = (value, wanted) => value === wanted ? 'selected' : '';
    const defaults = input ?? { intent: '', experience: 'intermediate', equipment: ['gym', 'running'],
        goals: [], slots: [{ day: start, minutes: 40 }] };
    const goals = Object.fromEntries(defaults.goals.map(goal => [goal.kind, goal.label]));
    return `<form id="adaptive-coach-form" class="mt">
      <fieldset ${!available || busy ? 'disabled' : ''}>
        <div class="field"><label for="adaptive-intent">${t('intent')}</label>
          <textarea id="adaptive-intent" name="intent" maxlength="320" rows="3" required>${esc(defaults.intent)}</textarea></div>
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
            <select id="adaptive-experience" name="experience">${['beginner', 'intermediate', 'advanced']
                .map(level => `<option value="${level}" ${selected(defaults.experience, level)}>${t(level)}</option>`).join('')}</select></div>
        </div>
        <fieldset><legend>${t('equipment')}</legend><div class="btn-row">${['gym', 'kettlebell', 'bodyweight', 'running']
            .map(kit => `<label class="check-row"><input type="checkbox" name="equipment" value="${kit}"
            ${defaults.equipment.includes(kit) ? 'checked' : ''}> ${t(kit === 'running' ? 'runningKit' : kit)}</label>`).join('')}</div></fieldset>
        ${[1, 2].map((n, i) => `<div class="split adaptive-slot">
          <div class="field"><label for="adaptive-day-${n}">${t('slot' + n)}</label>
            <input id="adaptive-day-${n}" name="day${n}" type="date" min="${esc(start)}" max="${esc(end)}" value="${esc(defaults.slots[i]?.day ?? '')}" ${n === 1 ? 'required' : ''}></div>
          <div class="field"><label for="adaptive-minutes-${n}">${t('minutes')} ${n}</label>
            <input id="adaptive-minutes-${n}" name="minutes${n}" type="number" inputmode="numeric" min="20" max="120" value="${esc(defaults.slots[i]?.minutes ?? 40)}" required></div></div>`).join('')}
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
    if (!response.ok) throw Object.assign(new Error('adaptive-service'), { status: response.status });
    const plan = await boundedJSON(response);
    if (!plan) throw Error('adaptive-response');
    return plan;
}

export function adaptiveRequestStatus(error, signal) {
    if (signal.aborted || error.status === 504) return 'serviceTimeout';
    if (error.status === 401 || error.status === 403) return 'serviceAccess';
    if (error.status === 429) return 'serviceBusy';
    if ([400, 409, 422].includes(error.status)) return 'serviceContext';
    return 'unavailable';
}
