/**
 * Lokálne šifrovanie cez Web Crypto API.
 *
 * heslo --PBKDF2-SHA-256--> KEK --AES-GCM--> zabalený dátový kľúč (DEK)
 * DEK --AES-GCM, náhodný IV pre každý záznam--> záznamy
 *
 * Heslo ani kľúče sa nikdy neukladajú. DEK po odomknutí existuje len v pamäti
 * ako neexportovateľný CryptoKey.
 */
export type Bytes = Uint8Array<ArrayBuffer>;

export const PBKDF2_ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 5_000_000;
export const MIN_PASSPHRASE = 8;

export class WrongPassphraseError extends Error {
  constructor() {
    super('Nesprávne heslo.');
    this.name = 'WrongPassphraseError';
  }
}

export interface LockMeta {
  version: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: Bytes };
  wrapIv: Bytes;
  wrappedKey: ArrayBuffer;
}

export interface Sealed {
  iv: Bytes;
  ct: ArrayBuffer;
}

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;

export async function deriveKey(passphrase: string, salt: Bytes, iterations: number, usages: KeyUsage[]): Promise<CryptoKey> {
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) throw new Error('Neplatné parametre šifrovania.');
  const material = await crypto.subtle.importKey('raw', utf8(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, usages);
}

const WRAP_AAD = utf8('clear-lock|1');

async function wrap(dek: CryptoKey, passphrase: string): Promise<LockMeta> {
  const salt = randomBytes(16);
  const wrapIv = randomBytes(12);
  const kek = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS, ['wrapKey']);
  const wrappedKey = await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv: wrapIv, additionalData: WRAP_AAD });
  return { version: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS, salt }, wrapIv, wrappedKey };
}

async function unwrap(meta: LockMeta, passphrase: string, extractable: boolean): Promise<CryptoKey> {
  const kek = await deriveKey(passphrase, meta.kdf.salt, meta.kdf.iterations, ['unwrapKey']);
  try {
    return await crypto.subtle.unwrapKey('raw', meta.wrappedKey, kek, { name: 'AES-GCM', iv: meta.wrapIv, additionalData: WRAP_AAD },
      { name: 'AES-GCM' }, extractable, ['encrypt', 'decrypt']);
  } catch {
    throw new WrongPassphraseError();
  }
}

export async function createLock(passphrase: string): Promise<{ meta: LockMeta; key: CryptoKey }> {
  const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const meta = await wrap(dek, passphrase);
  return { meta, key: await unwrap(meta, passphrase, false) };
}
export const openLock = (meta: LockMeta, passphrase: string): Promise<CryptoKey> => unwrap(meta, passphrase, false);
export async function changeLock(meta: LockMeta, oldPass: string, newPass: string): Promise<LockMeta> {
  return wrap(await unwrap(meta, oldPass, true), newPass);
}

/** `context` viaže šifrovaný text na konkrétne miesto, aby sa záznamy nedali zameniť. */
export async function seal(key: CryptoKey, value: unknown, context: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(context) }, key, utf8(JSON.stringify(value)));
  return { iv, ct };
}
export async function unseal<T>(key: CryptoKey, sealed: Sealed, context: string): Promise<T> {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv, additionalData: utf8(context) }, key, sealed.ct);
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export function toBase64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function fromBase64(text: string): Bytes {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', utf8(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
