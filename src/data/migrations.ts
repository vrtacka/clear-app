/**
 * Migrácie OBSAHU údajov. Bežia po odomknutí nad dešifrovanými údajmi a rovnako aj pri
 * importe staršej zálohy, takže databáza aj zálohy používajú tú istú cestu.
 *
 * Ako pridať zmenu: zvýš DATA_VERSION a doplň MIGRATIONS[pôvodná verzia].
 * Štruktúru tabuliek (Dexie) meň v db.ts pridaním ďalšieho this.version(n).
 */
export const DATA_VERSION = 1;

export type RawSnapshot = Record<string, Record<string, unknown>[]>;
export type Migration = (data: RawSnapshot) => RawSnapshot;

export const MIGRATIONS: Record<number, Migration> = {};

export class NewerDataError extends Error {
  constructor() {
    super('Údaje pochádzajú z novšej verzie aplikácie. Aktualizuj CLEAR. a skús to znova. Nič sa nezmenilo.');
    this.name = 'NewerDataError';
  }
}

export function migrate(data: RawSnapshot, from: number, to = DATA_VERSION, steps = MIGRATIONS): RawSnapshot {
  if (!Number.isInteger(from) || from < 1) throw new Error('Neznáma verzia údajov.');
  if (from > to) throw new NewerDataError();
  let current = structuredClone(data);
  for (let v = from; v < to; v++) {
    const step = steps[v];
    if (!step) throw new Error(`Chýba migrácia údajov z verzie ${v}.`);
    current = step(current);
  }
  return current;
}
