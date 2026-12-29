/**
 * What becomes of a password before it leaves the browser. The slow part is done here and not in the worker: a worker on the free plan has
 * 10 ms of computing per request. The server only ever stores a hash of the result.
 */
const ROUNDS = 300_000;
export const MIN_PASSWORD = 8;
const hex = (b: Uint8Array) => [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
export const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export async function stretch(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder(), raw = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('flash-one:' + salt), iterations: ROUNDS }, raw, 256)));
}
