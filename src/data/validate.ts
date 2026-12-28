import { isValidDate, isValidTime } from '../domain/dates';
import type { CollectionName, Snapshot } from '../domain/types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 20_000): v is string => typeof v === 'string' && v.length <= max;
const filled = (v: unknown, max = 200): v is string => str(v, max) && v.trim() !== '';
const dec = (v: unknown): v is string => str(v, 40) && /^\d+(\.\d+)?$/.test(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nul = (v: unknown, check: (x: unknown) => boolean) => v === null || check(v);
const one = (v: unknown, options: readonly unknown[]) => options.includes(v);
const amount = (v: unknown) => isObj(v) && dec(v.value) && filled(v.unit);
const list = (v: unknown, check: (x: unknown) => boolean) => Array.isArray(v) && v.length <= 5000 && v.every(check);
const MODES = ['simple', 'dose', 'direct'] as const;
const scale = (max: number, min = 0) => (v: unknown) => num(v) && Number.isInteger(v) && v >= min && v <= max;

const VALIDATORS: Record<CollectionName, (r: Obj) => boolean> = {
  substances: (r) =>
    filled(r.id) && filled(r.name) && str(r.description) && str(r.icon, 60) && one(r.measurementMode, MODES) && filled(r.quantityUnit) &&
    nul(r.dosePerUnit, dec) && nul(r.doseUnit, filled) && nul(r.dosePer, filled) && filled(r.displayUnit) &&
    one(r.trackingMode, ['abstinence', 'reduction']) && nul(r.baseline, amount) &&
    list(r.targets, (t) => isObj(t) && isValidDate(t.from) && nul(t.value, dec) && filled(t.unit)) &&
    nul(r.targetDate, isValidDate) && list(r.customMilestones, amount) && isValidDate(r.startDate) && nul(r.dailySpend, dec) &&
    nul(r.unitPrice, dec) && one(r.status, ['active', 'archived']) && num(r.order) && num(r.createdAt) && num(r.updatedAt),
  entries: (r) =>
    filled(r.id) && filled(r.substanceId) && isValidDate(r.localDate) && isValidTime(r.time) && one(r.mode, MODES) && dec(r.quantity) &&
    filled(r.quantityUnit) && nul(r.dosePerUnit, dec) && nul(r.doseUnit, filled) && nul(r.dosePer, filled) && dec(r.amount) &&
    filled(r.amountUnit) && nul(r.unitPrice, dec) && str(r.note) && num(r.createdAt) && num(r.updatedAt),
  days: (r) => filled(r.id) && filled(r.substanceId) && isValidDate(r.localDate) && one(r.mark, ['sober', 'relapse', null]) && str(r.note) && num(r.updatedAt),
  journal: (r) =>
    filled(r.id) && filled(r.substanceId) && isValidDate(r.localDate) && nul(r.mood, scale(5, 1)) && nul(r.craving, scale(10)) && str(r.notes) &&
    str(r.triggers) && str(r.helped) && str(r.observations) && num(r.createdAt) && num(r.updatedAt),
};

export const isValidRecord = (name: CollectionName, record: unknown): boolean => isObj(record) && VALIDATORS[name](record);

/** Vráti zoznam problémov; prázdny zoznam = snímka je v poriadku. */
export function snapshotProblems(raw: unknown): string[] {
  if (!isObj(raw)) return ['Chýbajú údaje.'];
  const problems: string[] = [];
  for (const name of Object.keys(VALIDATORS) as CollectionName[]) {
    const rows = raw[name];
    if (!Array.isArray(rows)) {
      problems.push(`Chýba časť „${name}“.`);
      continue;
    }
    const bad = rows.filter((r) => !isValidRecord(name, r)).length;
    if (bad) problems.push(`${name}: ${bad} neplatných záznamov.`);
    else if (new Set(rows.map((r) => (r as Obj).id)).size !== rows.length) problems.push(`${name}: duplicitné identifikátory.`);
  }
  if (problems.length) return problems;
  const snap = raw as unknown as Snapshot;
  const ids = new Set(snap.substances.map((s) => s.id));
  const orphans = [...snap.entries, ...snap.days, ...snap.journal].filter((r) => !ids.has(r.substanceId)).length;
  if (orphans) problems.push(`${orphans} záznamov nepatrí k žiadnej látke.`);
  const keys = snap.days.map((d) => `${d.substanceId}|${d.localDate}`);
  if (new Set(keys).size !== keys.length) problems.push('Niektorý deň má viac stavov.');
  return problems;
}
