import Decimal from 'decimal.js';
import { addDays, diffDays, eachDay, maxDate, minDate, parts, weekStart, ymd } from './dates';
import { currentStreak, dayAmount, getDay, longestStreak, targetOn, trackingStart, type DayMap } from './days';
import { areCompatible, convert } from './units';
import type { Amount, LocalDate, Substance } from './types';

export interface PeriodStats {
  from: LocalDate;
  to: LocalDate;
  unit: string;
  total: Decimal;
  /** dni so známym množstvom vrátane potvrdenej nuly – menovateľ priemerov */
  measuredDays: number;
  recordedDays: number;
  unrecordedDays: number;
  /** zaznamenané dni, ktorých množstvo v tejto jednotke nepoznáme */
  unknownAmountDays: number;
  /** záznamy v nezlučiteľných jednotkách vynechané zo súčtu */
  excludedEntries: number;
  zeroDays: number;
  consumedDays: number;
  dailyAvg: Decimal | null;
  weeklyAvg: Decimal | null;
  monthlyAvg: Decimal | null;
  max: { value: Decimal; date: LocalDate } | null;
  min: { value: Decimal; date: LocalDate } | null;
  /** čisté / zaznamenané dni × 100 */
  abstinencePct: Decimal | null;
  /** kladné = zníženie oproti východisku, záporné = zvýšenie */
  reductionPct: Decimal | null;
  baseline: Decimal | null;
  targetDays: number;
  targetMetDays: number;
}

export const DAYS_PER_MONTH = '30';

export function reductionFrom(baseline: Decimal | null, value: Decimal | null): Decimal | null {
  return baseline && value && baseline.gt(0) ? baseline.minus(value).div(baseline).times(100) : null;
}
export const inUnit = (a: Amount | null, unit: string): Decimal | null =>
  a && areCompatible(a.unit, unit) ? convert(a.value, a.unit, unit) : null;

type Sub = Pick<Substance, 'startDate' | 'baseline' | 'targets'>;

export function periodStats(sub: Sub, days: DayMap, from: LocalDate, to: LocalDate, unit: string, today: LocalDate): PeriodStats {
  const start = maxDate(from, trackingStart(sub.startDate, days));
  const end = minDate(to, today);
  const s: PeriodStats = {
    from: start, to: end, unit, total: new Decimal(0), measuredDays: 0, recordedDays: 0, unrecordedDays: 0,
    unknownAmountDays: 0, excludedEntries: 0, zeroDays: 0, consumedDays: 0, dailyAvg: null, weeklyAvg: null, monthlyAvg: null,
    max: null, min: null, abstinencePct: null, reductionPct: null, baseline: inUnit(sub.baseline, unit), targetDays: 0, targetMetDays: 0,
  };
  if (start > end) return s;
  for (const date of eachDay(start, end)) {
    const day = getDay(days, date);
    if (day.kind === 'none') {
      if (date !== today) s.unrecordedDays++;
      continue;
    }
    s.recordedDays++;
    if (day.kind === 'zero') s.zeroDays++;
    else s.consumedDays++;
    const target = targetOn(sub.targets, date);
    if (target) {
      const t = dayAmount(day, target.unit);
      // Čiastočne známy súčet môže cieľ prekročiť, ale nikdy nedokáže jeho splnenie.
      if (t.value && (t.excluded === 0 || t.value.gt(target.value))) {
        s.targetDays++;
        if (t.value.lte(target.value)) s.targetMetDays++;
      }
    }
    const { value, excluded } = dayAmount(day, unit);
    s.excludedEntries += excluded;
    if (!value) {
      s.unknownAmountDays++;
      continue;
    }
    s.measuredDays++;
    s.total = s.total.plus(value);
    if (!s.max || value.gt(s.max.value)) s.max = { value, date };
    if (!s.min || value.lt(s.min.value)) s.min = { value, date };
  }
  if (s.measuredDays) {
    s.dailyAvg = s.total.div(s.measuredDays);
    s.weeklyAvg = s.dailyAvg.times(7);
    s.monthlyAvg = s.dailyAvg.times(DAYS_PER_MONTH);
  }
  if (s.recordedDays) s.abstinencePct = new Decimal(s.zeroDays).div(s.recordedDays).times(100);
  s.reductionPct = reductionFrom(s.baseline, s.dailyAvg);
  return s;
}

export type Period = 7 | 30 | 90 | 365 | 'all';
export const PERIODS: Period[] = [7, 30, 90, 365, 'all'];

export function periodRange(period: Period, start: LocalDate, today: LocalDate): { from: LocalDate; to: LocalDate } {
  return { from: period === 'all' ? minDate(start, today) : addDays(today, -(period - 1)), to: today };
}

/** Zmena denného priemeru oproti rovnako dlhému predchádzajúcemu obdobiu, v %. Kladná = viac. */
export function changeVsPrevious(sub: Sub, days: DayMap, from: LocalDate, to: LocalDate, unit: string, today: LocalDate):
  { previous: PeriodStats; pct: Decimal | null } {
  const len = diffDays(from, to) + 1;
  const now = periodStats(sub, days, from, to, unit, today);
  const previous = periodStats(sub, days, addDays(from, -len), addDays(from, -1), unit, today);
  const pct = now.dailyAvg && previous.dailyAvg?.gt(0)
    ? now.dailyAvg.minus(previous.dailyAvg).div(previous.dailyAvg).times(100) : null;
  return { previous, pct };
}

export const streaks = (days: DayMap, today: LocalDate) => ({ current: currentStreak(days, today), longest: longestStreak(days) });

export interface DailyPoint {
  date: LocalDate;
  /** null = chýbajúce údaje, graf ich nekreslí */
  value: number | null;
  confirmedZero: boolean;
  unknown: boolean;
  events: number;
  excluded: number;
  avg7: number | null;
  target: number | null;
  baseline: number | null;
  over: boolean;
}

export const TREND_MIN_DAYS = 3;

export function dailySeries(sub: Sub, days: DayMap, from: LocalDate, to: LocalDate, unit: string): DailyPoint[] {
  const baseline = inUnit(sub.baseline, unit)?.toNumber() ?? null;
  const values = new Map<LocalDate, Decimal | null>();
  for (const d of eachDay(addDays(from, -6), to)) values.set(d, dayAmount(getDay(days, d), unit).value);
  const out: DailyPoint[] = [];
  for (const date of eachDay(from, to)) {
    const day = getDay(days, date);
    const { value, excluded } = dayAmount(day, unit);
    const target = inUnit(targetOn(sub.targets, date), unit);
    let avg7: number | null = null;
    if (value) {
      const window = [...eachDay(addDays(date, -6), date)].map((d) => values.get(d)).filter((v): v is Decimal => !!v);
      if (window.length >= TREND_MIN_DAYS) avg7 = Decimal.sum(...window).div(window.length).toNumber();
    }
    out.push({
      date, value: value?.toNumber() ?? null, confirmedZero: day.kind === 'zero', unknown: day.kind === 'consumed' && !value,
      events: day.entries.length, excluded, avg7, target: target?.toNumber() ?? null, baseline,
      over: !!value && !!target && value.gt(target),
    });
  }
  return out;
}

export interface Bucket {
  key: LocalDate;
  to: LocalDate;
  measuredDays: number;
  avg: Decimal | null;
  reductionPct: Decimal | null;
}

/** Priemerná denná spotreba po týždňoch alebo mesiacoch, len zo zaznamenaných dní. */
export function buckets(sub: Sub, days: DayMap, from: LocalDate, to: LocalDate, unit: string, by: 'week' | 'month'): Bucket[] {
  const map = new Map<LocalDate, { to: LocalDate; n: number; sum: Decimal }>();
  for (const date of eachDay(from, to)) {
    const { y, m } = parts(date);
    const key = by === 'week' ? weekStart(date) : ymd(y, m, 1);
    const b = map.get(key) ?? { to: date, n: 0, sum: new Decimal(0) };
    b.to = date;
    const { value } = dayAmount(getDay(days, date), unit);
    if (value) {
      b.n++;
      b.sum = b.sum.plus(value);
    }
    map.set(key, b);
  }
  const baseline = inUnit(sub.baseline, unit);
  return [...map].map(([key, b]) => {
    const avg = b.n ? b.sum.div(b.n) : null;
    return { key, to: b.to, measuredDays: b.n, avg, reductionPct: reductionFrom(baseline, avg) };
  });
}

/** Jednotky, v ktorých má látka nejaké údaje (po jednej na rozmer). */
export function usedUnits(sub: Pick<Substance, 'displayUnit'>, days: DayMap): string[] {
  const units = [sub.displayUnit];
  for (const day of days.values())
    for (const e of day.entries) if (!units.some((u) => areCompatible(u, e.amountUnit))) units.push(e.amountUnit);
  return units;
}
