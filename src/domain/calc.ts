import Decimal from 'decimal.js';
import { convert, dimensionOf } from './units';
import type { Amount, ConsumptionEntry, MeasurementMode } from './types';

export interface CalcInput {
  mode: MeasurementMode;
  quantity: string;
  quantityUnit: string;
  dosePerUnit: string | null;
  doseUnit: string | null;
  dosePer: string | null;
}

/**
 * Vypočíta deklarovaný obsah látky.
 * Hustotu ani koncentráciu nikdy nedomýšľame – bez dávky zostáva pôvodné množstvo a jednotka.
 */
export function calculate(input: CalcInput): Amount {
  if (input.mode !== 'dose') return { value: new Decimal(input.quantity).toFixed(), unit: input.quantityUnit };
  if (input.dosePerUnit == null || !input.doseUnit) throw new Error('Chýba dávka na jednotku.');
  const per = input.dosePer ?? input.quantityUnit;
  const pieces = convert(input.quantity, input.quantityUnit, per);
  return { value: pieces.times(input.dosePerUnit).toFixed(), unit: input.doseUnit };
}


export function sumEntries(entries: Pick<ConsumptionEntry, 'amount' | 'amountUnit'>[], preferredUnit?: string): Amount[] {
  const map = new Map<string, { unit: string; sum: Decimal }>();
  for (const e of entries) {
    const dim = dimensionOf(e.amountUnit);
    let slot = map.get(dim);
    if (!slot) {
      const unit = preferredUnit && dimensionOf(preferredUnit) === dim ? preferredUnit : e.amountUnit;
      map.set(dim, (slot = { unit, sum: new Decimal(0) }));
    }
    slot.sum = slot.sum.plus(convert(e.amount, e.amountUnit, slot.unit));
  }
  return [...map.values()].map((s) => ({ value: s.sum.toFixed(), unit: s.unit }));
}
