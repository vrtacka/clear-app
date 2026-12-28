import { calculate } from '../../src/domain/calc';
import { buildDays, type DayMap } from '../../src/domain/days';
import type { ConsumptionEntry, DayMark, DayStatus, Substance } from '../../src/domain/types';

let n = 0;
export const sub = (p: Partial<Substance> = {}): Substance => ({
  id: 's1', name: 'Nikotín', description: '', icon: 'pouch', measurementMode: 'dose', quantityUnit: 'ks', dosePerUnit: '4', doseUnit: 'mg',
  dosePer: null, displayUnit: 'mg', trackingMode: 'reduction', baseline: { value: '40', unit: 'mg' }, targets: [], targetDate: null,
  customMilestones: [], startDate: '2026-01-01', dailySpend: null, unitPrice: null, status: 'active', order: 0, createdAt: 1, updatedAt: 1, ...p,
});
export const entry = (localDate: string, quantity: string, p: Partial<ConsumptionEntry> = {}): ConsumptionEntry => {
  const base = { mode: 'dose' as const, quantity, quantityUnit: 'ks', dosePerUnit: '4', doseUnit: 'mg', dosePer: null, ...p };
  const r = calculate(base);
  return { id: `e${++n}`, substanceId: 's1', localDate, time: '08:00', unitPrice: null, note: '', createdAt: n, updatedAt: n, ...base, amount: r.value, amountUnit: r.unit, ...p };
};
export const mark = (localDate: string, m: DayMark | null = 'sober', substanceId = 's1'): DayStatus =>
  ({ id: `d${++n}`, substanceId, localDate, mark: m, note: '', updatedAt: 1 });
export const days = (entries: ConsumptionEntry[], marks: DayStatus[] = [], id = 's1'): DayMap => buildDays(entries, marks).get(id) ?? new Map();
