import Decimal from 'decimal.js';
import { unitForm, unitLabel } from './units';
import type { Amount } from './types';

const NBSP = '\u00a0';

/** Prijme „2,5“ aj „2.5“. Vráti kanonický text, alebo null pri neplatnom vstupe. */
export function parseDecimal(raw: string): string | null {
  const text = raw.replace(/[\s\u00a0]/g, '').replace(',', '.');
  if (!/^(\d{1,9}(\.\d{0,8})?|\.\d{1,8})$/.test(text)) return null;
  return new Decimal(text).toFixed();
}

export const toInput = (v: string | null | undefined): string => (v == null ? '' : v.replace('.', ','));

function group(fixed: string): string {
  const [int = '0', frac] = fixed.split('.');
  const sign = int.startsWith('-') ? '−' : '';
  const grouped = int.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return sign + grouped + (frac ? `,${frac}` : '');
}

/** Presné zobrazenie bez zaokrúhlenia (vzorce, jednotlivé záznamy). */
export const formatExact = (v: Decimal.Value): string => group(new Decimal(v).toDecimalPlaces(10).toFixed());

/** Čitateľné zobrazenie: najviac `dp` miest, malé hodnoty na 3 platné číslice. */
export function formatNumber(v: Decimal.Value, dp = 2): string {
  const d = new Decimal(v);
  if (d.isZero()) return '0';
  const rounded = d.abs().lt(1) ? d.toSignificantDigits(3) : d.toDecimalPlaces(dp);
  return group(rounded.toFixed());
}

export function formatAmount(v: Decimal.Value, unit: string, exact = false): string {
  return `${exact ? formatExact(v) : formatNumber(v)}${NBSP}${unitForm(v, unit)}`;
}

export const showAmount = (a: Amount): string => formatAmount(a.value, a.unit, true);

export function formatPercent(v: Decimal.Value, dp = 0): string {
  return `${group(new Decimal(v).toDecimalPlaces(dp).toFixed())}${NBSP}%`;
}

const SYMBOLS: Record<string, string> = { EUR: '€', CZK: 'Kč', USD: '$', GBP: '£', PLN: 'zł', HUF: 'Ft', CHF: 'CHF' };
export const CURRENCIES = Object.keys(SYMBOLS);

export function formatMoney(v: Decimal.Value, currency: string): string {
  return `${group(new Decimal(v).toFixed(2))}${NBSP}${SYMBOLS[currency] ?? currency}`;
}

/** Slovenské tvary: 1 deň, 2 dni, 5 dní. */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n);
  return a === 1 ? one : a >= 2 && a <= 4 ? few : many;
}
export const daysText = (n: number): string => `${formatExact(n)}${NBSP}${plural(n, 'deň', 'dni', 'dní')}`;

export interface FormulaParts {
  quantity: string;
  quantityUnit: string;
  dosePerUnit: string | null;
  doseUnit: string | null;
  dosePer: string | null;
  amount: string;
  amountUnit: string;
}

/** „10 ks × 4 mg = 40 mg“ alebo „2 ml × 20 mg/ml = 40 mg“ */
export function formatFormula(p: FormulaParts): string {
  const q = formatAmount(p.quantity, p.quantityUnit, true);
  if (p.dosePerUnit == null || p.doseUnit == null) return q;
  const perPiece = !p.dosePer || !['ml', 'l', 'mcg', 'mg', 'g', 'kg'].includes(p.dosePer);
  const dose = `${formatExact(p.dosePerUnit)}${NBSP}${unitLabel(p.doseUnit)}${perPiece ? '' : `/${unitLabel(p.dosePer!)}`}`;
  return `${q} × ${dose} = ${formatAmount(p.amount, p.amountUnit, true)}`;
}
