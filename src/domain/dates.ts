import type { LocalDate } from './types';

/**
 * Dátumy sú čisté kalendárne reťazce. Aritmetika beží na UTC poludní z ich zložiek,
 * takže ju časové pásmo ani zmena letného času nemôže posunúť.
 */
const pad = (n: number, l = 2) => String(n).padStart(l, '0');

export const ymd = (y: number, m: number, d: number): LocalDate => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

export function parts(date: LocalDate): { y: number; m: number; d: number } {
  const [y = 0, m = 0, d = 0] = date.split('-').map(Number);
  return { y, m, d };
}

const toSerial = (date: LocalDate): number => {
  const { y, m, d } = parts(date);
  return Math.round(Date.UTC(y, m - 1, d, 12) / 86_400_000 - 0.5);
};
const fromSerial = (n: number): LocalDate => {
  const t = new Date((n + 0.5) * 86_400_000);
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};

export function isValidDate(date: unknown): date is LocalDate {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const { y } = parts(date);
  return y >= 1900 && y <= 2200 && fromSerial(toSerial(date)) === date;
}
export const isValidTime = (t: unknown): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** Dnešný dátum podľa miestneho času zariadenia. */
export const localDateOf = (t: Date): LocalDate => ymd(t.getFullYear(), t.getMonth() + 1, t.getDate());
export const localTimeOf = (t: Date): string => `${pad(t.getHours())}:${pad(t.getMinutes())}`;
export const today = (): LocalDate => localDateOf(new Date());
export const nowTime = (): string => localTimeOf(new Date());

export const addDays = (date: LocalDate, n: number): LocalDate => fromSerial(toSerial(date) + n);
export const diffDays = (from: LocalDate, to: LocalDate): number => toSerial(to) - toSerial(from);
export const minDate = (a: LocalDate, b: LocalDate): LocalDate => (a < b ? a : b);
export const maxDate = (a: LocalDate, b: LocalDate): LocalDate => (a > b ? a : b);

export function* eachDay(from: LocalDate, to: LocalDate): Generator<LocalDate> {
  for (let n = toSerial(from), end = toSerial(to); n <= end; n++) yield fromSerial(n);
}

/** 0 = pondelok … 6 = nedeľa. 1. 1. 1970 bol štvrtok. */
export const weekday = (date: LocalDate): number => (((toSerial(date) + 3) % 7) + 7) % 7;
export const weekStart = (date: LocalDate): LocalDate => addDays(date, -weekday(date));
export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Bunky mesiaca od pondelka; null sú prázdne miesta. */
export function monthGrid(y: number, m: number): (LocalDate | null)[] {
  const cells: (LocalDate | null)[] = Array(weekday(ymd(y, m, 1))).fill(null);
  for (let d = 1; d <= daysInMonth(y, m); d++) cells.push(ymd(y, m, d));
  while (cells.length % 7) cells.push(null);
  return cells;
}
export function shiftMonth(y: number, m: number, by: number): { y: number; m: number } {
  const n = y * 12 + (m - 1) + by;
  return { y: Math.floor(n / 12), m: (n % 12) + 1 };
}

export const MONTHS = ['január', 'február', 'marec', 'apríl', 'máj', 'jún', 'júl', 'august', 'september', 'október', 'november', 'december'];
const MONTHS_GEN = ['januára', 'februára', 'marca', 'apríla', 'mája', 'júna', 'júla', 'augusta', 'septembra', 'októbra', 'novembra', 'decembra'];
export const WEEKDAYS_SHORT = ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];
export const WEEKDAYS = ['pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota', 'nedeľa'];

export const formatDate = (date: LocalDate): string => {
  const { y, m, d } = parts(date);
  return `${d}. ${MONTHS_GEN[m - 1]} ${y}`;
};
export const formatDateShort = (date: LocalDate): string => {
  const { m, d } = parts(date);
  return `${d}.\u00a0${m}.`;
};
export const formatDateNumeric = (date: LocalDate): string => `${formatDateShort(date)}\u00a0${parts(date).y}`;
export const formatWithWeekday = (date: LocalDate): string => `${WEEKDAYS[weekday(date)]} ${formatDate(date)}`;
export const formatRelative = (date: LocalDate, now: LocalDate): string => {
  const n = diffDays(date, now);
  return n === 0 ? 'dnes' : n === 1 ? 'včera' : n === 2 ? 'predvčerom' : formatDateNumeric(date);
};
