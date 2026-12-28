import Decimal from 'decimal.js';
import { parts, ymd } from './dates';
import type { DayInfo, DayMap } from './days';
import { areCompatible, convert } from './units';
import type { LocalDate, Substance } from './types';

export interface Savings {
  total: Decimal;
  month: Decimal;
  year: Decimal;
  countedDays: number;
  /** dni so spotrebou bez dostatočných údajov o cene */
  skippedDays: number;
}

type Sub = Pick<Substance, 'dailySpend' | 'trackingMode'>;

/** Výdavok dňa podľa cien uložených v záznamoch; null, ak niektorá cena chýba. */
export function daySpend(day: DayInfo): Decimal | null {
  if (day.kind === 'zero') return new Decimal(0);
  if (!day.entries.length || day.entries.some((e) => e.unitPrice == null)) return null;
  return day.entries.reduce((sum, e) => {
    // Cena platí za jednotku, na ktorú sa vzťahuje dávka (ml pri mg/ml), inak za jednotku množstva.
    const per = e.dosePer && areCompatible(e.quantityUnit, e.dosePer) ? e.dosePer : e.quantityUnit;
    return sum.plus(convert(e.quantity, e.quantityUnit, per).times(e.unitPrice!));
  }, new Decimal(0));
}

/** Každý deň prispeje najviac raz, preto sa úspora nemôže započítať dvakrát. */
export function savings(sub: Sub, days: DayMap, today: LocalDate): Savings | null {
  if (sub.dailySpend == null) return null;
  const { y, m } = parts(today);
  const monthFrom = ymd(y, m, 1);
  const yearFrom = ymd(y, 1, 1);
  const out: Savings = { total: new Decimal(0), month: new Decimal(0), year: new Decimal(0), countedDays: 0, skippedDays: 0 };
  for (const day of days.values()) {
    if (day.kind === 'none' || day.date > today) continue;
    if (day.kind === 'consumed' && sub.trackingMode === 'abstinence') continue;
    const spent = daySpend(day);
    if (!spent) {
      out.skippedDays++;
      continue;
    }
    const saved = new Decimal(sub.dailySpend).minus(spent);
    out.countedDays++;
    out.total = out.total.plus(saved);
    if (day.date >= yearFrom) out.year = out.year.plus(saved);
    if (day.date >= monthFrom) out.month = out.month.plus(saved);
  }
  return out;
}
