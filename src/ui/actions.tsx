import { formatDate } from '../domain/dates';
import { getDay } from '../domain/days';
import { daysText, plural } from '../domain/format';
import type { DayState } from '../domain/days';
import type { LocalDate, Substance } from '../domain/types';
import { daysOf, getState, markDay } from '../state/store';
import { ask, attempt } from './ui';

export const stateLabel = (state: DayState, sub: Pick<Substance, 'trackingMode'>): string => ({
  sober: sub.trackingMode === 'abstinence' ? 'Čistý deň' : 'Potvrdená nulová spotreba',
  relapse: 'Relaps',
  consumed: 'Zaznamenaná spotreba',
  over: 'Cieľ prekročený',
  none: 'Bez záznamu',
})[state];

export async function confirmZero(sub: Substance, date: LocalDate): Promise<boolean> {
  const n = getDay(daysOf(getState().data, sub.id), date).entries.length;
  if (n && !(await ask({
    title: 'Nahradiť záznamy spotreby?',
    body: `${formatDate(date)} má ${n} ${plural(n, 'záznam', 'záznamy', 'záznamov')} spotreby. Potvrdením nulovej spotreby sa zmažú.`,
    confirm: 'Zmazať a potvrdiť nulu', danger: true,
  }))) return false;
  return attempt(() => markDay(sub.id, date, 'sober'), sub.trackingMode === 'abstinence' ? 'Čistý deň potvrdený' : 'Nulová spotreba potvrdená');
}
export const modeLabel = (sub: Pick<Substance, 'trackingMode'>) => (sub.trackingMode === 'abstinence' ? 'Abstinencia' : 'Znižovanie');
export { daysText };
