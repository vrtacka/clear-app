import { deriveKey, fromBase64, PBKDF2_ITERATIONS, randomBytes, seal, sha256, toBase64, unseal, type Bytes } from './crypto';
import { DATA_VERSION, migrate, NewerDataError, type RawSnapshot } from './migrations';
import { snapshotProblems } from './validate';
import type { Snapshot } from '../domain/types';

export const BACKUP_FORMAT = 'clear-backup';
export const BACKUP_VERSION = 1;
const CONTEXT = `${BACKUP_FORMAT}|1`;

interface Payload {
  dataVersion: number;
  data: Snapshot;
}
interface Header {
  format: typeof BACKUP_FORMAT;
  backupVersion: number;
  createdAt: string;
  encrypted: boolean;
}

export type BackupErrorCode = 'not-backup' | 'corrupted' | 'newer' | 'needs-password' | 'wrong-password';
const MESSAGES: Record<BackupErrorCode, string> = {
  'not-backup': 'Tento súbor nie je záloha aplikácie CLEAR.',
  corrupted: 'Záloha je poškodená alebo neúplná. Tvoje súčasné údaje sa nezmenili.',
  newer: 'Záloha pochádza z novšej verzie aplikácie. Najprv aktualizuj CLEAR.',
  'needs-password': 'Záloha je šifrovaná. Zadaj heslo, s ktorým bola vytvorená.',
  'wrong-password': 'Zálohu sa nepodarilo odomknúť. Heslo je nesprávne alebo je súbor poškodený.',
};
export class BackupError extends Error {
  constructor(readonly code: BackupErrorCode) {
    super(MESSAGES[code]);
    this.name = 'BackupError';
  }
}

export async function createBackup(data: Snapshot, password: string | null, now = new Date()): Promise<string> {
  const payload: Payload = { dataVersion: DATA_VERSION, data };
  const header: Header = { format: BACKUP_FORMAT, backupVersion: BACKUP_VERSION, createdAt: now.toISOString(), encrypted: password !== null };
  if (password === null) return JSON.stringify({ ...header, checksum: await sha256(JSON.stringify(payload)), payload });
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS, ['encrypt']);
  const { iv, ct } = await seal(key, payload, CONTEXT);
  return JSON.stringify({
    ...header,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    ciphertext: toBase64(ct),
  });
}

export interface ParsedBackup {
  createdAt: string;
  encrypted: boolean;
  data: Snapshot;
}

export async function readBackup(text: string, password: string | null): Promise<ParsedBackup> {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    // Orezaný súbor zálohy nie je platný JSON, ale stále ho vieme spoznať podľa hlavičky.
    throw new BackupError(text.slice(0, 200).includes(BACKUP_FORMAT) ? 'corrupted' : 'not-backup');
  }
  if (typeof raw !== 'object' || raw === null || raw.format !== BACKUP_FORMAT) throw new BackupError('not-backup');
  if (!Number.isInteger(raw.backupVersion) || (raw.backupVersion as number) < 1) throw new BackupError('corrupted');
  if ((raw.backupVersion as number) > BACKUP_VERSION) throw new BackupError('newer');

  let payload: Payload;
  if (raw.encrypted === true) {
    if (!password) throw new BackupError('needs-password');
    let key: CryptoKey;
    let iv: Bytes;
    let ct: Bytes;
    try {
      const kdf = raw.kdf as { iterations: number; salt: string };
      key = await deriveKey(password, fromBase64(kdf.salt), kdf.iterations, ['decrypt']);
      iv = fromBase64((raw.cipher as { iv: string }).iv);
      ct = fromBase64(raw.ciphertext as string);
    } catch {
      throw new BackupError('corrupted');
    }
    try {
      payload = await unseal<Payload>(key, { iv, ct: ct.buffer }, CONTEXT);
    } catch {
      throw new BackupError('wrong-password');
    }
  } else {
    payload = raw.payload as Payload;
    if (!payload || (await sha256(JSON.stringify(payload))) !== raw.checksum) throw new BackupError('corrupted');
  }
  let data: RawSnapshot;
  try {
    data = migrate(payload.data as unknown as RawSnapshot, payload.dataVersion);
  } catch (e) {
    throw new BackupError(e instanceof NewerDataError ? 'newer' : 'corrupted');
  }
  if (snapshotProblems(data).length) throw new BackupError('corrupted');
  return { createdAt: String(raw.createdAt ?? ''), encrypted: raw.encrypted === true, data: data as unknown as Snapshot };
}

export const isEncryptedBackup = (text: string): boolean => {
  try {
    const raw = JSON.parse(text);
    return raw?.format === BACKUP_FORMAT && raw.encrypted === true;
  } catch {
    return false;
  }
};
