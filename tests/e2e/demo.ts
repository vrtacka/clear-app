import { createBackup } from '../../src/data/backup';
import { addDays, today } from '../../src/domain/dates';
import type { ConsumptionEntry, DayStatus, Snapshot, Substance } from '../../src/domain/types';

/** Vymyslené údaje len pre testy. Do produkčnej aplikácie sa nikdy nedostanú. */
export function demoSnapshot(): Snapshot {
  const t = today();
  const base = { description: '', dosePer: null, baseline: null, targets: [], targetDate: null, customMilestones: [], dailySpend: null, unitPrice: null, status: 'active' as const, createdAt: Date.now(), updatedAt: Date.now() };
  const substances: Substance[] = [
    { ...base, id: 'nic', name: 'Nikotín', icon: 'pouch', measurementMode: 'dose', quantityUnit: 'ks', dosePerUnit: '4', doseUnit: 'mg', displayUnit: 'mg', trackingMode: 'reduction', order: 0,
      baseline: { value: '48', unit: 'mg' }, targets: [{ from: addDays(t, -120), value: '40', unit: 'mg' }, { from: addDays(t, -14), value: '28', unit: 'mg' }], customMilestones: [{ value: '12', unit: 'mg' }], startDate: addDays(t, -120), dailySpend: '5', unitPrice: '0.3' },
    { ...base, id: 'alk', name: 'Alkohol', icon: 'wine', measurementMode: 'simple', quantityUnit: 'glass', dosePerUnit: null, doseUnit: null, displayUnit: 'glass', trackingMode: 'abstinence', order: 1, startDate: addDays(t, -60), dailySpend: '4.5' },
    { ...base, id: 'kof', name: 'Kofeín', icon: 'coffee', measurementMode: 'dose', quantityUnit: 'cup', dosePerUnit: '80', doseUnit: 'mg', displayUnit: 'mg', trackingMode: 'reduction', order: 2, startDate: addDays(t, -20) },
  ];
  const entries: ConsumptionEntry[] = [];
  const days: DayStatus[] = [];
  const add = (s: string, d: string, time: string, q: number, unit: string, dose: string | null) =>
    entries.push({ id: `${s}-${d}-${time}`, substanceId: s, localDate: d, time, mode: dose ? 'dose' : 'simple', quantity: String(q), quantityUnit: unit, dosePerUnit: dose, doseUnit: dose ? 'mg' : null, dosePer: null,
      amount: String(dose ? q * Number(dose) : q), amountUnit: dose ? 'mg' : unit, unitPrice: s === 'nic' ? '0.3' : null, note: '', createdAt: 1, updatedAt: 1 });
  const sober = (s: string, d: string) => days.push({ id: `${s}-${d}`, substanceId: s, localDate: d, mark: 'sober', note: '', updatedAt: 1 });
  for (let i = 120; i >= 0; i--) {
    const d = addDays(t, -i);
    if (i % 17 === 3) continue;
    const pieces = Math.max(3, Math.round(12 * (i / 160 + 0.3) + ((i * 7) % 5) - 2));
    if (i === 9) sober('nic', d);
    else {
      add('nic', d, '08:10', Math.ceil(pieces / 2), 'ks', '4');
      if (i) add('nic', d, '15:30', Math.floor(pieces / 2), 'ks', '4');
    }
  }
  for (let i = 60; i >= 0; i--) {
    if (i === 40 || i === 23) add('alk', addDays(t, -i), '20:00', 2, 'glass', null);
    else if (i !== 41) sober('alk', addDays(t, -i));
  }
  for (let i = 20; i >= 1; i--) if (i % 6) add('kof', addDays(t, -i), '09:00', 1 + (i % 3), 'cup', '80');
  return { substances, entries, days, journal: [{ id: 'j', substanceId: 'nic', localDate: t, mood: 4, craving: 3, notes: 'Po obede prechádzka.', triggers: 'káva', helped: 'voda', observations: '', createdAt: 1, updatedAt: 1 }] };
}
export const demoFile = async () => ({ name: 'demo.json', mimeType: 'application/json', buffer: Buffer.from(await createBackup(demoSnapshot(), null)) });
