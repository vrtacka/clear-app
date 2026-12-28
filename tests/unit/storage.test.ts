import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { BackupError, createBackup, readBackup } from '../../src/data/backup';
import { WrongPassphraseError } from '../../src/data/crypto';
import { ClearDatabase } from '../../src/data/db';
import { migrate, NewerDataError } from '../../src/data/migrations';
import { Repository } from '../../src/data/repository';
import { snapshotProblems } from '../../src/data/validate';
import * as store from '../../src/state/store';
import type { Snapshot } from '../../src/domain/types';
import { entry, mark, sub } from './helpers';

const PASS = 'tajné heslo 123';
const sample = (): Snapshot => ({
  substances: [sub({ name: 'Žltý čaj', targets: [{ from: '2026-01-01', value: '30', unit: 'mg' }] }), sub({ id: 's2', trackingMode: 'abstinence' })],
  entries: [entry('2026-01-01', '10', { note: 'po obede' }), entry('2026-01-02', '2.5', { dosePerUnit: '200' })],
  days: [mark('2026-01-03'), mark('2026-01-03', 'relapse', 's2')],
  journal: [{ id: 'j1', substanceId: 's1', localDate: '2026-01-01', mood: 3, craving: 7, notes: 'súkromná myšlienka', triggers: 'stres', helped: 'prechádzka', observations: '', createdAt: 1, updatedAt: 1 }],
});
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: BackupError) => e.code);

let i = 0;
let repo: Repository;
beforeEach(async () => {
  repo = new Repository(new ClearDatabase(`test-${++i}`));
  await repo.open();
});
const reopen = async () => {
  const name = repo.db.name;
  repo.db.close();
  const r = new Repository(new ClearDatabase(name));
  await r.open();
  return (repo = r);
};
const rawDump = async () => JSON.stringify(await Promise.all(repo.db.tables.map((t) => t.toArray())));

describe('zálohy', () => {
  it('export a import vrátia všetky záznamy', async () => {
    const data = sample();
    expect((await readBackup(await createBackup(data, null), null)).data).toEqual(data);
    const enc = await createBackup(data, PASS);
    expect(enc).not.toContain('čaj');
    expect(enc).not.toContain('súkromná');
    expect(enc).not.toContain(PASS);
    expect((await readBackup(enc, PASS)).data).toEqual(data);
  });
  it('rozpozná zlé heslo, poškodenie, cudzí súbor aj novšiu verziu', async () => {
    const enc = await createBackup(sample(), PASS);
    const plain = await createBackup(sample(), null);
    expect(await code(readBackup(enc, null))).toBe('needs-password');
    expect(await code(readBackup(enc, 'zle heslo'))).toBe('wrong-password');
    const broken = JSON.parse(enc);
    broken.ciphertext = `${broken.ciphertext.slice(0, 40)}AAAA${broken.ciphertext.slice(44)}`;
    expect(await code(readBackup(JSON.stringify(broken), PASS))).toBe('wrong-password');
    expect(await code(readBackup(plain.replace('"quantity":"10"', '"quantity":"11"'), null))).toBe('corrupted');
    expect(await code(readBackup(plain.slice(0, -50), null))).toBe('corrupted');
    expect(await code(readBackup('ahoj', null))).toBe('not-backup');
    expect(await code(readBackup('{"format":"x"}', null))).toBe('not-backup');
    expect(await code(readBackup(plain.replace('"backupVersion":1', '"backupVersion":99'), null))).toBe('newer');
  });
  it('odmietne neplatný obsah aj so správnym kontrolným súčtom', async () => {
    const bad = sample();
    bad.entries[0]!.quantity = 'veľa';
    expect(await code(createBackup(bad, null).then((t) => readBackup(t, null)))).toBe('corrupted');
    const orphan = sample();
    orphan.entries[0]!.substanceId = 'neexistuje';
    expect(snapshotProblems(orphan)).toHaveLength(1);
  });
});

describe('databáza a zámok', () => {
  it('údaje prežijú zatvorenie a otvorenie', async () => {
    const data = sample();
    await repo.replaceAll(data);
    const loaded = await (await reopen()).load();
    const sorted = (s: Snapshot) => Object.values(s).map((rows) => [...rows].sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id)));
    expect(sorted(loaded)).toEqual(sorted(data));
  });
  it('zámok zašifruje existujúce aj nové záznamy', async () => {
    await repo.replaceAll(sample());
    expect(await rawDump()).toContain('súkromná myšlienka');
    await repo.enableLock(PASS);
    await repo.commit({ entries: { put: [entry('2026-02-01', '1', { note: 'nový záznam' })] } });
    const dump = await rawDump();
    for (const secret of ['čaj', 'súkromná', 'nový záznam', '2026-02-01', 'relapse', PASS]) expect(dump).not.toContain(secret);
    await reopen();
    expect(repo.isLocked).toBe(true);
    await expect(repo.load()).rejects.toThrow();
    await expect(repo.commit({ entries: { put: [entry('2026-02-02', '1')] } })).rejects.toThrow();
    await expect(repo.unlock('zle')).rejects.toThrow(WrongPassphraseError);
    await repo.unlock(PASS);
    expect((await repo.load()).entries).toHaveLength(3);
  });
  it('zmena a vypnutie hesla zachovajú údaje', async () => {
    await repo.replaceAll(sample());
    await repo.enableLock(PASS);
    await expect(repo.changePassphrase('zle', 'ine heslo 456')).rejects.toThrow(WrongPassphraseError);
    await repo.changePassphrase(PASS, 'ine heslo 456');
    await reopen();
    await expect(repo.unlock(PASS)).rejects.toThrow(WrongPassphraseError);
    await expect(repo.disableLock(PASS)).rejects.toThrow(WrongPassphraseError);
    await repo.disableLock('ine heslo 456');
    await reopen();
    expect(repo.isLocked).toBe(false);
    expect((await repo.load()).journal).toEqual(sample().journal);
  });
  it('poškodený riadok nahlási a nezmaže', async () => {
    await repo.replaceAll(sample());
    await repo.db.entries.put({ id: 'zly', v: { id: 'zly' } });
    expect((await repo.load()).entries).toHaveLength(2);
    expect(repo.unreadable).toBe(1);
    expect(await repo.db.entries.get('zly')).toBeDefined();
  });
  it('zmena schémy databázy zachová údaje', async () => {
    await repo.replaceAll(sample());
    const name = repo.db.name;
    repo.db.close();
    class V2 extends Dexie {
      constructor() {
        super(name);
        this.version(1).stores({ substances: 'id', entries: 'id', days: 'id', journal: 'id', meta: 'key' });
        this.version(2).stores({ extra: 'id' });
      }
    }
    const next = new V2();
    await next.open();
    expect(await next.table('entries').count()).toBe(2);
    next.close();
  });
  it('migrácie bežia postupne a novšie údaje odmietnu', async () => {
    const steps = { 1: (d: any) => ({ ...d, a: [{ v: 2 }] }), 2: (d: any) => ({ ...d, a: d.a.map((x: any) => ({ v: x.v + 1 })) }) };
    expect(migrate({}, 1, 3, steps)).toEqual({ a: [{ v: 3 }] });
    expect(() => migrate({}, 9)).toThrow(NewerDataError);
    await repo.db.meta.put({ key: 'dataVersion', value: 99 });
    await expect(repo.load()).rejects.toThrow(NewerDataError);
  });
});

describe('úkony v aplikácii', () => {
  const draft = { substanceId: 'x', localDate: '2026-01-05', time: '08:00', mode: 'dose' as const, quantity: '10', quantityUnit: 'ks', dosePerUnit: '4', doseUnit: 'mg', dosePer: null, unitPrice: null, note: '' };
  beforeEach(async () => {
    store.setRepository(repo);
    await store.start();
  });
  const data = () => store.getState().data;

  it('spotreba zruší potvrdenú nulu, čistý deň odstráni záznamy, poznámka ostane', async () => {
    await store.markDay('x', '2026-01-05', 'sober');
    await store.saveDayNote('x', '2026-01-05', 'poznámka');
    await store.saveEntry(draft);
    expect(data().days[0]).toMatchObject({ mark: null, note: 'poznámka' });
    expect(data().entries[0]).toMatchObject({ amount: '40', amountUnit: 'mg' });
    await store.markDay('x', '2026-01-05', 'sober');
    expect(data().entries).toHaveLength(0);
    expect(await repo.load()).toEqual(data());
  });
  it('súbežné označenia toho istého dňa nevytvoria duplicitu', async () => {
    await Promise.all([store.markDay('x', '2026-01-05', 'sober'), store.markDay('x', '2026-01-05', 'relapse'), store.saveDayNote('x', '2026-01-05', 'a')]);
    expect(data().days).toHaveLength(1);
    expect(data().days[0]).toMatchObject({ mark: 'relapse', note: 'a' });
  });
  it('úprava látky nezmení záznamy; hromadné potvrdenie vynechá zaznamenané dni', async () => {
    const { id: _i, order: _o, status: _s, createdAt: _c, updatedAt: _u, ...d } = sub();
    const id = await store.saveSubstance(d);
    await store.saveEntry({ ...draft, substanceId: id });
    await store.saveSubstance({ ...d, dosePerUnit: '6', trackingMode: 'abstinence' }, id);
    expect(data().entries[0]).toMatchObject({ dosePerUnit: '4', amount: '40' });
    await store.markSoberMany(id, ['2026-01-04', '2026-01-05', '2026-01-06']);
    expect(data().days.map((x) => x.localDate)).toEqual(['2026-01-04', '2026-01-06']);
  });
  it('zmazanie látky odstráni len jej údaje', async () => {
    await store.replaceAll(sample());
    await store.deleteSubstance('s1');
    expect(data()).toMatchObject({ substances: [{ id: 's2' }], entries: [], journal: [], days: [{ substanceId: 's2' }] });
  });
  it('nulové množstvo sa nedá uložiť ako spotreba', async () => {
    await expect(store.saveEntry({ ...draft, quantity: '0' })).rejects.toThrow('väčšie ako nula');
  });
});
