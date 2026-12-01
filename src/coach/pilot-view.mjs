import { pilotFixture, PILOT_CASES } from './pilot-fixtures.mjs';
import { createPilotDevice, readPilotDevice } from './pilot-device.mjs';
import { sendPilotCase } from './pilot-transport.mjs';

const words = {
  fi: {
    info: 'Suljettu pilotti käyttää vain valmiita synteettisiä tapauksia. Harjoitusdataa ei lähetetä.',
    consent: 'Annan tälle istunnolle luvan lähettää valitun synteettisen testitapauksen OpenAI:lle.',
    identity: 'Luo pilotin testiavain', publicKey: 'Julkinen laitetieto operaattorille', cancel: 'Keskeytä',
    general: 'Yleiskysymys ilman treenidataa', ease: 'Kevennys 40 → 20 min', rest: 'Lepo',
    urgent: 'Kiireellinen oire', retained: 'Samana päivänä säilytetty oire',
    'local-ease': 'Synteettinen 40 minuutin harjoitus · paikallinen arvio suosii kevennystä.',
    'local-rest': 'Paikallinen arvio suosii lepoa.',
    'local-urgent': 'Paikallinen arvio estää harjoittelun. Merkittävän tai äkillisen oireen yhteydessä hakeudu kiireelliseen arvioon.',
    'local-retained': 'Paikallinen arvio estää harjoittelun, kunnes oire on selvitetty.',
    preview: 'Ehdotus · 20 min · vain luettava', pending: 'Testipyyntö käynnissä…', device: 'Tarvitset rekisteröidyn pilotin testilaitteen.',
    closed: 'Pilotti on suljettu.', limit: 'Pilotin kiintiö on täynnä.', offline: 'Ei verkkoyhteyttä.',
    timeout: 'Testipyyntö aikakatkaistiin.', cancelled: 'Testipyyntö keskeytettiin.', error: 'Testivastausta ei voitu hyväksyä.',
    revoked: 'Suostumus peruttu.', ready: 'Testitulos valmis.', usage: 'Syöte / tuloste (tokenia)'
  },
  en: {
    info: 'The closed pilot uses predefined synthetic cases only. Training data is never sent.',
    consent: 'For this session, I agree to send the selected synthetic test case to OpenAI.',
    identity: 'Create a pilot test key', publicKey: 'Public device details for the operator', cancel: 'Cancel',
    general: 'General question without training data', ease: 'Ease from 40 to 20 min', rest: 'Rest',
    urgent: 'Urgent symptom', retained: 'Symptom retained for the same day',
    'local-ease': 'Synthetic 40-minute workout · the local assessment recommends easing.',
    'local-rest': 'The local assessment recommends rest.',
    'local-urgent': 'The local assessment blocks exercise. Seek urgent medical assessment for severe or sudden symptoms.',
    'local-retained': 'The local assessment blocks exercise until the symptom is clarified.',
    preview: 'Suggestion · 20 min · read-only', pending: 'Test request in progress…', device: 'A registered pilot test device is required.',
    closed: 'The pilot is closed.', limit: 'The pilot limit has been reached.', offline: 'You are offline.',
    timeout: 'The test request timed out.', cancelled: 'The test request was cancelled.', error: 'The test response could not be accepted.',
    revoked: 'Consent revoked.', ready: 'Test result ready.', usage: 'Input / output (tokens)'
  }
};

export function mountPilot(panel, language) {
  const copy = words[language] ?? words.en;
  const locale = language === 'fi' ? 'fi-FI' : 'en-GB';
  // This markup only contains fixed translations and case identifiers. Responses use textContent.
  panel.innerHTML = `<p class="soft">${copy.info}</p>
    <div class="mt"><button id="pilot-device" type="button" class="btn ghost">${copy.identity}</button>
    <label id="pilot-public-label" for="pilot-public" hidden>${copy.publicKey}</label>
    <textarea id="pilot-public" readonly rows="4" hidden></textarea></div>
    <label class="coach-consent-scope mt"><input type="checkbox" id="pilot-consent"> ${copy.consent}</label>
    <div class="coach-chat-quick mt">${PILOT_CASES.map(id =>
      `<button class="btn ghost" type="button" data-pilot-case="${id}" disabled>${copy[id]}</button>`).join('')}</div>
    <button class="btn ghost mt" type="button" id="pilot-cancel" disabled>${copy.cancel}</button>
    <p id="pilot-status" class="soft mt" role="status"></p><p id="pilot-local" class="mt"></p>
    <p id="pilot-answer" class="coach-chat-text mt"></p><p id="pilot-proposal" class="mt" hidden></p>
    <p id="pilot-usage" class="micro mt"></p>`;
  const find = id => panel.querySelector('#pilot-' + id);
  const buttons = Array.from(panel.querySelectorAll('[data-pilot-case]'));
  const consent = find('consent');
  const cancel = find('cancel');
  let pending;
  let disposed = false;
  function refresh() {
    buttons.forEach(button => { button.disabled = !consent.checked || Boolean(pending) || navigator.onLine === false; });
    cancel.disabled = !pending;
  }
  function status(key) { find('status').textContent = copy[key] ?? ''; }
  function clearReply() {
    find('answer').textContent = '';
    find('usage').textContent = '';
    find('proposal').hidden = true;
    find('proposal').textContent = '';
  }
  function stop(reason) {
    const job = pending;
    pending = null;
    job?.abort();
    clearReply();
    status(reason);
    refresh();
  }
  function background() { if (pending) stop('cancelled'); else clearReply(); }
  function visibility() { if (document.visibilityState === 'hidden') background(); }
  function offline() { stop('offline'); }
  window.addEventListener('offline', offline);
  window.addEventListener('online', refresh);
  window.addEventListener('pagehide', background);
  document.addEventListener('visibilitychange', visibility);
  consent.addEventListener('change', () => {
    if (!consent.checked) { stop('revoked'); find('local').textContent = ''; }
    else { status(''); refresh(); }
  });
  cancel.addEventListener('click', () => stop('cancelled'));

  function showDevice(device) {
    if (disposed || !device) return;
    find('device').hidden = true;
    find('public-label').hidden = false;
    find('public').hidden = false;
    find('public').value = JSON.stringify({ deviceId: device.id, publicKey: device.publicKey });
  }
  void readPilotDevice().then(showDevice).catch(() => {});
  find('device').addEventListener('click', async () => {
    find('device').disabled = true;
    try { showDevice(await createPilotDevice()); }
    catch { status('device'); }
    finally { find('device').disabled = false; }
  });
  for (const button of buttons) button.addEventListener('click', async () => {
    if (!consent.checked || pending || navigator.onLine === false) return;
    const caseId = button.dataset.pilotCase;
    const fixture = pilotFixture(caseId, locale, Date.now());
    find('local').textContent = fixture.assessment ? copy['local-' + caseId] : '';
    clearReply();
    const job = new AbortController();
    pending = job;
    status('pending');
    refresh();
    const deadline = setTimeout(() => { if (pending === job) stop('timeout'); }, 8000);
    try {
      const outcome = await sendPilotCase(caseId, locale, job.signal, readPilotDevice);
      if (pending !== job || disposed || document.visibilityState === 'hidden' || !consent.checked) return;
      status(outcome.status);
      const result = outcome.result;
      if (!result) return;
      find('answer').textContent = result.answer ?? '';
      if (result.usage) find('usage').textContent =
        `${result.model} · ${copy.usage} ${result.usage.inputTokens} / ${result.usage.outputTokens}`;
      if (result.proposal) {
        find('proposal').textContent = copy.preview;
        find('proposal').hidden = false;
      }
    } catch { if (pending === job) status('error'); }
    finally {
      clearTimeout(deadline);
      if (pending === job) { pending = null; refresh(); }
    }
  });
  if (navigator.onLine === false) offline();
  return () => {
    disposed = true;
    pending?.abort();
    pending = null;
    window.removeEventListener('offline', offline);
    window.removeEventListener('online', refresh);
    window.removeEventListener('pagehide', background);
    document.removeEventListener('visibilitychange', visibility);
  };
}
