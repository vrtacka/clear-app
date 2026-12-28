import Decimal from 'decimal.js';
import { addDays, diffDays, eachDay, minDate } from './dates';
import { areCompatible, convert } from './units';
import type { Amount, ConsumptionEntry, DayMark, DayStatus, LocalDate, Substance, TargetVersion } from './types';

/**
 * zero     – používateľ výslovne potvrdil nulovú spotrebu
 * consumed – existuje záznam spotreby alebo ručne označený relaps
 * none     – deň bez záznamu (nikdy sa nepovažuje za nulu)
 */
export type DayKind = 'zero' | 'consumed' | 'none';

export interface DayInfo {
  date: LocalDate;
  kind: DayKind;
  mark: DayMark | null;
  note: string;
  entries: ConsumptionEntry[];
}
export type DayMap = Map<LocalDate, DayInfo>;

const blank = (date: LocalDate): DayInfo => ({ date, kind: 'none', mark: null, note: '', entries: [] });

export function buildDays(entries: ConsumptionEntry[], statuses: DayStatus[]): Map<string, DayMap> {
  const all = new Map<string, DayMap>();
  const slot = (substanceId: string, date: LocalDate): DayInfo => {
    let days = all.get(substanceId);
    if (!days) all.set(substanceId, (days = new Map()));
    let day = days.get(date);
    if (!day) days.set(date, (day = blank(date)));
    return day;
  };
  for (const s of statuses) {
    const day = slot(s.substanceId, s.localDate);
    day.mark = s.mark;
    day.note = s.note;
  }
  for (const e of entries) slot(e.substanceId, e.localDate).entries.push(e);
  for (const days of all.values()) {
    for (const day of days.values()) {
      day.entries.sort((a, b) => a.time.localeCompare(b.time) || a.createdAt - b.createdAt);
      const positive = day.entries.some((e) => new Decimal(e.amount).gt(0));
      day.kind = positive || day.mark === 'relapse' ? 'consumed' : day.mark === 'sober' ? 'zero' : 'none';
    }
  }
  return all;
}

export const getDay = (days: DayMap, date: LocalDate): DayInfo => days.get(date) ?? blank(date);

export interface DayAmount {
  /** null = množstvo v danej jednotke nie je známe */
  value: Decimal | null;
  /** počet záznamov v nezlučiteľných jednotkách, ktoré v súčte nie sú */
  excluded: number;
}

export function dayAmount(day: DayInfo, unit: string): DayAmount {
  if (day.kind === 'none') return { value: null, excluded: 0 };
  if (day.kind === 'zero') return { value: new Decimal(0), excluded: 0 };
  let sum: Decimal | null = null;
  let excluded = 0;
  for (const e of day.entries) {
    if (areCompatible(e.amountUnit, unit)) sum = (sum ?? new Decimal(0)).plus(convert(e.amount, e.amountUnit, unit));
    else excluded++;
  }
  return { value: sum, excluded };
}

/** Cieľ, ktorý platil v daný deň (nie dnešný cieľ). */
export function targetOn(targets: TargetVersion[], date: LocalDate): Amount | null {
  let best: TargetVersion | null = null;
  for (const t of targets) if (t.from <= date && (!best || t.from >= best.from)) best = t;
  return best && best.value != null ? { value: best.value, unit: best.unit } : null;
}

export type DayState = 'sober' | 'relapse' | 'consumed' | 'over' | 'none';

export function dayState(day: DayInfo, substance: Pick<Substance, 'trackingMode' | 'targets'>): DayState {
  if (day.kind === 'none') return 'none';
  if (day.kind === 'zero') return 'sober';
  if (substance.trackingMode === 'abstinence') return 'relapse';
  const target = targetOn(substance.targets, day.date);
  if (!target) return 'consumed';
  const { value } = dayAmount(day, target.unit);
  return value && value.gt(target.value) ? 'over' : 'consumed';
}

/** Skutočný začiatok sledovania: dátum začiatku alebo starší spätný záznam. */
export function trackingStart(startDate: LocalDate, days: DayMap): LocalDate {
  let start = startDate;
  for (const d of days.values()) if (d.kind !== 'none') start = minDate(start, d.date);
  return start;
}

export interface Streak {
  from: LocalDate;
  to: LocalDate;
  length: number;
}

/** Súvislé úseky potvrdených čistých dní. Deň bez záznamu sériu ukončí. */
export function soberStreaks(days: DayMap): Streak[] {
  const dates = [...days.values()].filter((d) => d.kind === 'zero').map((d) => d.date).sort();
  const out: Streak[] = [];
  for (const date of dates) {
    const last = out[out.length - 1];
    if (last && diffDays(last.to, date) === 1) {
      last.to = date;
      last.length++;
    } else out.push({ from: date, to: date, length: 1 });
  }
  return out;
}

/** Dnešok bez záznamu sériu ešte neprerušuje – deň sa neskončil. */
export function currentStreak(days: DayMap, today: LocalDate): number {
  let date = getDay(days, today).kind === 'none' ? addDays(today, -1) : today;
  let n = 0;
  while (days.get(date)?.kind === 'zero') {
    n++;
    date = addDays(date, -1);
  }
  return n;
}
export const longestStreak = (days: DayMap): number => soberStreaks(days).reduce((m, s) => Math.max(m, s.length), 0);

/** Uplynulé dni bez záznamu. Dnešok sa nepočíta. */
export function missingDays(startDate: LocalDate, days: DayMap, today: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  const start = trackingStart(startDate, days);
  if (start >= today) return out;
  for (const d of eachDay(start, addDays(today, -1))) if (getDay(days, d).kind === 'none') out.push(d);
  return out;
}
