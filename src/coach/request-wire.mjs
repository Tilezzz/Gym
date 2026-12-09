const encode = value => new TextEncoder().encode(value);
const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

export async function signCoachBody(origin, credential, requestId, raw, now = Date.now(), cryptoApi = crypto, path = '/coach/chat') {
  const nonce = base64url(cryptoApi.getRandomValues(new Uint8Array(16)));
  const timestamp = String(now);
  const digest = new Uint8Array(await cryptoApi.subtle.digest('SHA-256', encode(raw)));
  const bodyHash = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  const signed = ['STRIDE-COACH-V2', 'POST', path, origin, credential.id, timestamp, nonce, requestId, bodyHash].join('\n');
  const signature = await cryptoApi.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, credential.privateKey, encode(signed));
  return `CoachV2 ${credential.id}:${timestamp}:${nonce}:${base64url(signature)}`;
}

export async function boundedJSON(response) {
  if (!response.body || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) return null;
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      length += value.byteLength;
      if (length > 16384) { await reader.cancel(); return null; }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    await reader.cancel().catch(() => {});
    return null;
  } finally { reader.releaseLock(); }
}
