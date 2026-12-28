import Decimal from 'decimal.js';
import { addDays, diffDays } from './dates';
import { currentStreak, dayAmount, getDay, soberStreaks, type DayMap } from './days';
import { areCompatible, convert } from './units';
import type { Amount, LocalDate, Substance } from './types';
import { formatAmount } from './format';

export const SOBER_MILESTONES: { days: number; label: string }[] = [
  { days: 1, label: '24 hodín' }, { days: 3, label: '3 dni' }, { days: 7, label: '7 dní' }, { days: 14, label: '14 dní' },
  { days: 30, label: '30 dní' }, { days: 60, label: '60 dní' }, { days: 90, label: '90 dní' }, { days: 180, label: '180 dní' },
  { days: 365, label: '365 dní' }, { days: 730, label: '2 roky' }, { days: 1095, label: '3 roky' }, { days: 1825, label: '5 rokov' },
];

export interface SoberMilestone {
  days: number;
  label: string;
  /** deň, keď bol míľnik dosiahnutý prvýkrát; neskorší relaps ho neruší */
  achievedOn: LocalDate | null;
  remaining: number;
}

export function soberMilestones(days: DayMap, today: LocalDate): SoberMilestone[] {
  const streaks = soberStreaks(days);
  const current = currentStreak(days, today);
  return SOBER_MILESTONES.map((m) => {
    const run = streaks.find((s) => s.length >= m.days);
    return { ...m, achievedOn: run ? addDays(run.from, m.days - 1) : null, remaining: Math.max(0, m.days - current) };
  });
}

/** Najbližší míľnik aktuálnej série (aj keď bol v minulosti už raz dosiahnutý). */
export const nextSoberMilestone = (days: DayMap, today: LocalDate): SoberMilestone | null =>
  soberMilestones(days, today).find((m) => m.remaining > 0) ?? null;

export const REDUCTION_WINDOW = 7;
export const REDUCTION_MIN_DAYS = 4;

export interface ReductionMilestone {
  key: string;
  label: string;
  limit: Decimal;
  unit: string;
  achievedOn: LocalDate | null;
}

/**
 * Míľnik znižovania platí, keď je priemer zaznamenaných dní za 7 kalendárnych dní
 * (aspoň 4 zaznamenané) na hranici alebo pod ňou. Chýbajúce dni sa nepočítajú ako nula.
 */
export function reductionMilestones(sub: Pick<Substance, 'baseline' | 'customMilestones' | 'displayUnit'>, days: DayMap): ReductionMilestone[] {
  const list: ReductionMilestone[] = [];
  if (sub.baseline && new Decimal(sub.baseline.value).gt(0)) {
    for (const pct of [10, 25, 50]) {
      const limit = new Decimal(sub.baseline.value).times(100 - pct).div(100);
      list.push({ key: `p${pct}`, label: `${pct} % pod východiskom`, limit, unit: sub.baseline.unit, achievedOn: null });
    }
  }
  sub.customMilestones.forEach((c: Amount, i) =>
    list.push({ key: `c${i}`, label: `Najviac ${formatAmount(c.value, c.unit)} denne`, limit: new Decimal(c.value), unit: c.unit, achievedOn: null }));
  if (!list.length) return list;

  const dates = [...days.values()].filter((d) => d.kind !== 'none').map((d) => d.date).sort();
  for (const m of list) {
    const window: { date: LocalDate; value: Decimal }[] = [];
    for (const date of dates) {
      while (window[0] && diffDays(window[0].date, date) >= REDUCTION_WINDOW) window.shift();
      const { value, excluded } = dayAmount(getDay(days, date), m.unit);
      if (!value || excluded) continue;
      window.push({ date, value });
      if (window.length >= REDUCTION_MIN_DAYS && Decimal.sum(...window.map((w) => w.value)).div(window.length).lte(m.limit)) {
        m.achievedOn = date;
        break;
      }
    }
  }
  return list.sort((a, b) => (areCompatible(a.unit, b.unit) ? convert(b.limit, b.unit, a.unit).cmp(a.limit) : 0));
}
