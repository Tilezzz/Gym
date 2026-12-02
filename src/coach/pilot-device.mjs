import { PILOT_APP } from './pilot-fixtures.mjs';

const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' };
const STORE = 'keys';

async function open() {
  if (location.origin !== PILOT_APP || !isSecureContext) throw Error('pilot_origin_required');
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('stride-coach-openai-pilot', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readPilotDevice() {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get('device');
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export async function createPilotDevice() {
  const existing = await readPilotDevice();
  if (existing) return existing;
  const { privateKey, publicKey } = await crypto.subtle.generateKey(ALGORITHM, false, ['sign', 'verify']);
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', publicKey);
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  const device = { id, privateKey, publicKey: { kty, crv, x, y } };
  const db = await open();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).add(device, 'device');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    return device;
  } catch (error) {
    if (error?.name === 'ConstraintError') return readPilotDevice();
    throw error;
  } finally { db.close(); }
}
