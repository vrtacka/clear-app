import { useSyncExternalStore } from 'react';
import { calculate } from '../domain/calc';
import { buildDays, type DayMap } from '../domain/days';
import { defaultSettings, emptySnapshot, COLLECTIONS, type CollectionName, type ConsumptionEntry, type DayMark, type DayStatus,
  type JournalEntry, type LocalDate, type Settings, type Snapshot, type Substance } from '../domain/types';
import { NewerDataError } from '../data/migrations';
import { Repository, type Changes } from '../data/repository';
import Decimal from 'decimal.js';

export type Phase = 'loading' | 'locked' | 'ready' | 'error';
export interface State {
  phase: Phase;
  error: string | null;
  data: Snapshot;
  settings: Settings;
  hasLock: boolean;
  unreadable: number;
}

let state: State = { phase: 'loading', error: null, data: emptySnapshot(), settings: defaultSettings, hasLock: false, unreadable: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const getState = () => state;
export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => select(state));
}

let repo = new Repository();
export const setRepository = (r: Repository) => (repo = r);

/** Zápisy bežia po jednom, aby si dve rýchle akcie neprepísali výsledok. */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

/** Druhá otvorená karta sa dozvie len to, že má údaje znova načítať – nie samotné údaje. */
const channel = typeof BroadcastChannel === 'undefined' || import.meta.env?.MODE === 'test' ? null : new BroadcastChannel('clear-sync');
const announce = (what: 'data' | 'lock') => channel?.postMessage(what);
channel?.addEventListener('message', (e) => {
  if (e.data === 'lock') location.reload();
  else if (state.phase === 'ready') void enqueue(async () => set({ data: await repo.load(), settings: await repo.loadSettings() })).catch(() => undefined);
});

export function storageMessage(e: unknown): string {
  const name = (e as { name?: string; inner?: { name?: string } } | null)?.name;
  const inner = (e as { inner?: { name?: string } } | null)?.inner?.name;
  if (e instanceof NewerDataError) return e.message;
  if (name === 'QuotaExceededError' || inner === 'QuotaExceededError') return 'V zariadení nie je dosť miesta. Uvoľni miesto a skús to znova.';
  if (name === 'VersionError') return 'Údaje pochádzajú z novšej verzie aplikácie. Zavri všetky okná CLEAR. a otvor ju znova.';
  return 'Úložisko prehliadača nie je dostupné. Skontroluj, či nepoužívaš súkromné prehliadanie, a skús to znova.';
}

export async function start(): Promise<void> {
  try {
    await repo.open();
    const settings = await repo.loadSettings();
    if (repo.isLocked) return set({ phase: 'locked', settings, hasLock: true });
    const data = await repo.load();
    set({ phase: 'ready', data, settings, hasLock: repo.hasLock, unreadable: repo.unreadable, error: null });
  } catch (e) {
    set({ phase: 'error', error: storageMessage(e) });
  }
}

function applyChanges(data: Snapshot, changes: Changes): Snapshot {
  const next = { ...data };
  for (const name of COLLECTIONS) {
    const c = changes[name];
    if (!c) continue;
    const map = new Map((data[name] as { id: string }[]).map((r) => [r.id, r]));
    c.del?.forEach((id) => map.delete(id));
    (c.put as { id: string }[] | undefined)?.forEach((r) => map.set(r.id, r));
    (next as Record<CollectionName, unknown>)[name] = [...map.values()];
  }
  return next;
}

/** Zmena sa v rozhraní ukáže až po úspešnom zápise. */
const mutate = (build: (data: Snapshot) => Changes): Promise<void> =>
  enqueue(async () => {
    const changes = build(state.data);
    await repo.commit(changes);
    set({ data: applyChanges(state.data, changes) });
    announce('data');
  });

const newId = () => crypto.randomUUID();

/* ---------- látky ---------- */
export type SubstanceDraft = Omit<Substance, 'id' | 'order' | 'status' | 'createdAt' | 'updatedAt'>;

export async function saveSubstance(draft: SubstanceDraft, id?: string): Promise<string> {
  const finalId = id ?? newId();
  await mutate((d) => {
    const now = Date.now();
    const old = d.substances.find((s) => s.id === id);
    const order = old?.order ?? d.substances.reduce((m, s) => Math.max(m, s.order), -1) + 1;
    return { substances: { put: [{ ...draft, id: finalId, order, status: old?.status ?? 'active', createdAt: old?.createdAt ?? now, updatedAt: now }] } };
  });
  return finalId;
}
export const setArchived = (id: string, archived: boolean) =>
  mutate((d) => ({ substances: { put: d.substances.filter((s) => s.id === id).map((s) => ({ ...s, status: archived ? 'archived' : 'active', updatedAt: Date.now() })) } }));
export const deleteSubstance = (id: string) =>
  mutate((d) => {
    const ids = (rows: { id: string; substanceId: string }[]) => rows.filter((r) => r.substanceId === id).map((r) => r.id);
    return { substances: { del: [id] }, entries: { del: ids(d.entries) }, days: { del: ids(d.days) }, journal: { del: ids(d.journal) } };
  });
export const reorder = (ids: string[]) =>
  mutate((d) => ({ substances: { put: d.substances.filter((s) => ids.includes(s.id)).map((s) => ({ ...s, order: ids.indexOf(s.id) })) } }));

/* ---------- spotreba ---------- */
export type EntryDraft = Omit<ConsumptionEntry, 'id' | 'amount' | 'amountUnit' | 'createdAt' | 'updatedAt'>;

const findDay = (d: Snapshot, substanceId: string, date: LocalDate) => d.days.find((x) => x.substanceId === substanceId && x.localDate === date);
/** Stav dňa bez značky a bez poznámky nemá čo niesť, preto ho odstránime. */
function dayChange(d: Snapshot, substanceId: string, date: LocalDate, patch: Partial<Pick<DayStatus, 'mark' | 'note'>>): Changes['days'] {
  const old = findDay(d, substanceId, date);
  const next: DayStatus = { id: old?.id ?? newId(), substanceId, localDate: date, mark: old?.mark ?? null, note: old?.note ?? '', updatedAt: Date.now(), ...patch };
  if (next.mark === null && !next.note.trim()) return old ? { del: [old.id] } : {};
  return { put: [next] };
}

export async function saveEntry(draft: EntryDraft, id?: string): Promise<void> {
  const { value, unit } = calculate(draft);
  if (!new Decimal(value).gt(0)) throw new Error('Množstvo musí byť väčšie ako nula.');
  await mutate((d) => {
    const now = Date.now();
    const old = d.entries.find((e) => e.id === id);
    const entry: ConsumptionEntry = { ...draft, id: old?.id ?? newId(), amount: value, amountUnit: unit, createdAt: old?.createdAt ?? now, updatedAt: now };
    // Spotreba a potvrdená nula sa v jeden deň vylučujú.
    const clash = findDay(d, draft.substanceId, draft.localDate)?.mark === 'sober';
    return { entries: { put: [entry] }, days: clash ? dayChange(d, draft.substanceId, draft.localDate, { mark: null }) : {} };
  });
}
export const deleteEntry = (id: string) => mutate(() => ({ entries: { del: [id] } }));

/** Označenie čistého dňa odstráni záznamy spotreby toho dňa – rozhranie si to vopred nechá potvrdiť. */
export const markDay = (substanceId: string, date: LocalDate, mark: DayMark | null) =>
  mutate((d) => ({
    days: dayChange(d, substanceId, date, { mark }),
    entries: mark === 'sober' ? { del: d.entries.filter((e) => e.substanceId === substanceId && e.localDate === date).map((e) => e.id) } : {},
  }));
export const markSoberMany = (substanceId: string, dates: LocalDate[]) =>
  mutate((d) => {
    const taken = new Set(d.entries.filter((e) => e.substanceId === substanceId).map((e) => e.localDate));
    const byDate = new Map(d.days.filter((x) => x.substanceId === substanceId).map((x) => [x.localDate, x]));
    const put: DayStatus[] = [];
    for (const date of dates) {
      const old = byDate.get(date);
      if (taken.has(date) || old?.mark) continue;
      put.push({ id: old?.id ?? newId(), substanceId, localDate: date, mark: 'sober', note: old?.note ?? '', updatedAt: Date.now() });
    }
    return { days: { put } };
  });
export const saveDayNote = (substanceId: string, date: LocalDate, note: string) => mutate((d) => ({ days: dayChange(d, substanceId, date, { note }) }));

/* ---------- denník ---------- */
export type JournalDraft = Omit<JournalEntry, 'id' | 'createdAt' | 'updatedAt'>;
export const saveJournal = (draft: JournalDraft, id?: string) =>
  mutate((d) => {
    const now = Date.now();
    const old = d.journal.find((j) => j.id === id);
    return { journal: { put: [{ ...draft, id: old?.id ?? newId(), createdAt: old?.createdAt ?? now, updatedAt: now }] } };
  });
export const deleteJournal = (id: string) => mutate(() => ({ journal: { del: [id] } }));

/* ---------- nastavenia, zámok, zálohy ---------- */
export const updateSettings = (patch: Partial<Settings>) =>
  enqueue(async () => {
    const settings = { ...state.settings, ...patch };
    await repo.saveSettings(settings);
    set({ settings });
    announce('data');
  });

export const unlock = (passphrase: string) =>
  enqueue(async () => {
    await repo.unlock(passphrase);
    try {
      set({ phase: 'ready', data: await repo.load(), unreadable: repo.unreadable });
    } catch (e) {
      repo.forgetKey();
      set({ phase: 'error', error: storageMessage(e) });
    }
  });
export const lockNow = () =>
  enqueue(async () => {
    if (!repo.hasLock) return;
    repo.forgetKey();
    set({ phase: 'locked', data: emptySnapshot() });
  });
export const enableLock = (passphrase: string) =>
  enqueue(async () => {
    await repo.enableLock(passphrase);
    set({ hasLock: true });
    announce('lock');
  });
export const disableLock = (passphrase: string) =>
  enqueue(async () => {
    await repo.disableLock(passphrase);
    set({ hasLock: false });
    announce('lock');
  });
export const changePassphrase = (oldPass: string, newPass: string) =>
  enqueue(async () => {
    await repo.changePassphrase(oldPass, newPass);
    announce('lock');
  });

export const replaceAll = (data: Snapshot) =>
  enqueue(async () => {
    await repo.replaceAll(data);
    set({ data, unreadable: 0 });
    announce('data');
  });
export const wipeEverything = () =>
  enqueue(async () => {
    await repo.wipe();
    set({ phase: 'ready', data: emptySnapshot(), settings: defaultSettings, hasLock: false, unreadable: 0 });
    announce('lock');
  });

/* ---------- odvodené údaje ---------- */
let memo: { entries: unknown; days: unknown; result: Map<string, DayMap> } | null = null;
export function allDays(data: Snapshot): Map<string, DayMap> {
  if (!memo || memo.entries !== data.entries || memo.days !== data.days)
    memo = { entries: data.entries, days: data.days, result: buildDays(data.entries, data.days) };
  return memo.result;
}
const NO_DAYS: DayMap = new Map();
export const daysOf = (data: Snapshot, substanceId: string): DayMap => allDays(data).get(substanceId) ?? NO_DAYS;

const byOrder = (a: Substance, b: Substance) => a.order - b.order || a.createdAt - b.createdAt;
export const activeSubstances = (data: Snapshot) => data.substances.filter((s) => s.status === 'active').sort(byOrder);
export const archivedSubstances = (data: Snapshot) => data.substances.filter((s) => s.status === 'archived').sort(byOrder);
