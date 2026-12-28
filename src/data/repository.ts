import { changeLock, createLock, openLock, seal, unseal, type LockMeta } from './crypto';
import { ClearDatabase, type Row } from './db';
import { DATA_VERSION, migrate, NewerDataError, type RawSnapshot } from './migrations';
import { isValidRecord } from './validate';
import { COLLECTIONS, defaultSettings, emptySnapshot, type CollectionName, type Settings, type Snapshot } from '../domain/types';

export type Changes = { [K in CollectionName]?: { put?: Snapshot[K][number][]; del?: string[] } };

/** Jediné miesto, ktoré zapisuje do IndexedDB. Šifruje pred zápisom, dešifruje po načítaní. */
export class Repository {
  private key: CryptoKey | null = null;
  private lock: LockMeta | null = null;
  /** riadky, ktoré sa nepodarilo prečítať; ostávajú v databáze nedotknuté */
  unreadable = 0;

  constructor(readonly db = new ClearDatabase()) {}

  get hasLock(): boolean {
    return this.lock !== null;
  }
  get isLocked(): boolean {
    return this.lock !== null && this.key === null;
  }

  async open(): Promise<void> {
    await this.db.open();
    await this.refreshLock();
  }
  async refreshLock(): Promise<void> {
    this.lock = ((await this.db.meta.get('lock'))?.value as LockMeta | undefined) ?? null;
    if (!this.lock) this.key = null;
  }

  async loadSettings(): Promise<Settings> {
    return { ...defaultSettings, ...((await this.db.meta.get('settings'))?.value as Partial<Settings> | undefined) };
  }
  async saveSettings(settings: Settings): Promise<void> {
    await this.db.meta.put({ key: 'settings', value: settings });
  }

  private async encode(name: CollectionName, value: { id: string }, key = this.key): Promise<Row> {
    if (key) return { id: value.id, ...(await seal(key, value, `${name}|${value.id}`)) };
    if (this.lock) throw new Error('Aplikácia je zamknutá.');
    return { id: value.id, v: value };
  }
  private async decode(name: CollectionName, row: Row): Promise<unknown> {
    if (row.ct && row.iv) {
      if (!this.key) throw new Error('Aplikácia je zamknutá.');
      return unseal(this.key, { iv: row.iv, ct: row.ct }, `${name}|${row.id}`);
    }
    return row.v;
  }

  async load(): Promise<Snapshot> {
    if (this.isLocked) throw new Error('Aplikácia je zamknutá.');
    const version = ((await this.db.meta.get('dataVersion'))?.value as number | undefined) ?? DATA_VERSION;
    if (version > DATA_VERSION) throw new NewerDataError();
    this.unreadable = 0;
    let raw: RawSnapshot = {};
    for (const name of COLLECTIONS) {
      const rows = await this.db.table<Row>(name).toArray();
      const decoded = await Promise.all(rows.map((r) => this.decode(name, r).catch(() => undefined)));
      raw[name] = decoded.filter((v): v is Record<string, unknown> => v !== undefined);
      this.unreadable += rows.length - raw[name].length;
    }
    const migrated = version < DATA_VERSION;
    if (migrated) raw = migrate(raw, version);
    const snap = emptySnapshot();
    for (const name of COLLECTIONS) {
      const valid = (raw[name] ?? []).filter((r) => isValidRecord(name, r));
      this.unreadable += (raw[name] ?? []).length - valid.length;
      (snap[name] as unknown[]) = valid;
    }
    if (migrated || version === DATA_VERSION) await this.finishMigration(snap, migrated);
    return snap;
  }
  private async finishMigration(snap: Snapshot, rewrite: boolean): Promise<void> {
    if (rewrite) await this.commit(Object.fromEntries(COLLECTIONS.map((n) => [n, { put: snap[n] }])) as Changes, true);
    else if (!(await this.db.meta.get('dataVersion'))) await this.db.meta.put({ key: 'dataVersion', value: DATA_VERSION });
  }

  /** Všetky zmeny jedného úkonu sa zapíšu naraz, alebo vôbec. */
  async commit(changes: Changes, stampVersion = false): Promise<void> {
    const work = await Promise.all(
      COLLECTIONS.filter((n) => changes[n]).map(async (name) => ({
        name,
        put: await Promise.all((changes[name]!.put ?? []).map((v) => this.encode(name, v))),
        del: changes[name]!.del ?? [],
      })),
    );
    await this.db.transaction('rw', [...work.map((w) => this.db.table(w.name)), this.db.meta], async () => {
      await this.assertSameLock();
      for (const w of work) {
        if (w.del.length) await this.db.table(w.name).bulkDelete(w.del);
        if (w.put.length) await this.db.table(w.name).bulkPut(w.put);
      }
      if (stampVersion) await this.db.meta.put({ key: 'dataVersion', value: DATA_VERSION });
    });
  }

  /** Iná karta mohla medzitým zmeniť zámok; starým kľúčom už zapisovať nesmieme. */
  private async assertSameLock(): Promise<void> {
    const stored = (await this.db.meta.get('lock'))?.value as LockMeta | undefined;
    if (Boolean(stored) !== Boolean(this.lock)) throw new Error('Nastavenie zámku sa zmenilo v inom okne. Otvor aplikáciu znova.');
  }

  async replaceAll(data: Snapshot): Promise<void> {
    const encoded = await Promise.all(COLLECTIONS.map(async (n) => ({ n, rows: await Promise.all(data[n].map((v) => this.encode(n, v))) })));
    await this.db.transaction('rw', [...COLLECTIONS.map((n) => this.db.table(n)), this.db.meta], async () => {
      await this.assertSameLock();
      for (const { n, rows } of encoded) {
        await this.db.table(n).clear();
        await this.db.table(n).bulkAdd(rows);
      }
      await this.db.meta.put({ key: 'dataVersion', value: DATA_VERSION });
    });
    this.unreadable = 0;
  }

  async unlock(passphrase: string): Promise<void> {
    if (this.lock) this.key = await openLock(this.lock, passphrase);
  }
  forgetKey(): void {
    this.key = null;
  }

  /** Prepíše všetky riadky; nové kľúče aj údaje sa uložia v jednej transakcii. */
  private async rewriteRows(convert: (name: CollectionName, row: Row) => Promise<Row>, lock: LockMeta | null): Promise<void> {
    const converted = await Promise.all(COLLECTIONS.map(async (n) => {
      const rows = await this.db.table<Row>(n).toArray();
      return { n, rows: await Promise.all(rows.map((r) => convert(n, r))) };
    }));
    await this.db.transaction('rw', [...COLLECTIONS.map((n) => this.db.table(n)), this.db.meta], async () => {
      for (const { n, rows } of converted) await this.db.table(n).bulkPut(rows);
      if (lock) await this.db.meta.put({ key: 'lock', value: lock });
      else await this.db.meta.delete('lock');
    });
  }
  async enableLock(passphrase: string): Promise<void> {
    if (this.lock) throw new Error('Zámok je už zapnutý.');
    const { meta, key } = await createLock(passphrase);
    await this.rewriteRows(async (n, r) => ({ id: r.id, ...(await seal(key, r.v, `${n}|${r.id}`)) }), meta);
    this.lock = meta;
    this.key = key;
  }
  async disableLock(passphrase: string): Promise<void> {
    if (!this.lock) return;
    this.key = await openLock(this.lock, passphrase);
    await this.rewriteRows(async (n, r) => ({ id: r.id, v: await this.decode(n, r) }), null);
    this.lock = null;
    this.key = null;
  }
  async changePassphrase(oldPass: string, newPass: string): Promise<void> {
    if (!this.lock) return;
    const meta = await changeLock(this.lock, oldPass, newPass);
    await this.db.meta.put({ key: 'lock', value: meta });
    this.lock = meta;
  }

  async wipe(): Promise<void> {
    await this.db.transaction('rw', this.db.tables, async () => {
      for (const t of this.db.tables) await t.clear();
      await this.db.meta.put({ key: 'dataVersion', value: DATA_VERSION });
    });
    this.key = null;
    this.lock = null;
    this.unreadable = 0;
  }
}
