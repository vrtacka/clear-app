import { useState } from 'react';
import { calculate } from '../domain/calc';
import { formatDateShort, isValidDate, isValidTime, nowTime, today } from '../domain/dates';
import { formatAmount, formatFormula, parseDecimal, toInput } from '../domain/format';
import { areCompatible, dimensionOf, unitLabel } from '../domain/units';
import { daysOf, saveEntry, useStore, type EntryDraft } from '../state/store';
import { getDay } from '../domain/days';
import { ask, attempt, Dialog, Field, NumberInput, toast, UnitSelect } from './ui';

export const isMeasured = (unit: string) => ['mass', 'volume'].includes(dimensionOf(unit));
/** Pri mg/ml sa dávka vzťahuje na ml; pri kusoch vždy na 1 kus. */
export const perUnit = (quantityUnit: string, current: string | null): string | null =>
  !isMeasured(quantityUnit) ? null : current && areCompatible(current, quantityUnit) ? current : quantityUnit;

export function EntryForm({ substanceId, date, entryId, onClose }: { substanceId: string; date?: string; entryId?: string; onClose: () => void }) {
  const sub = useStore((s) => s.data.substances.find((x) => x.id === substanceId))!;
  const data = useStore((s) => s.data);
  const old = data.entries.find((e) => e.id === entryId);
  // Úprava starého záznamu vychádza z jeho vlastnej snímky, nie z dnešných nastavení látky.
  const src = old ?? { mode: sub.measurementMode, quantity: '', quantityUnit: sub.quantityUnit, dosePerUnit: sub.dosePerUnit, doseUnit: sub.doseUnit, dosePer: sub.dosePer, unitPrice: sub.unitPrice, note: '' };
  const [day, setDay] = useState(old?.localDate ?? date ?? today());
  const [time, setTime] = useState(old?.time ?? nowTime());
  const [quantity, setQuantity] = useState(toInput(src.quantity));
  const [unit, setUnit] = useState(src.quantityUnit);
  const [dose, setDose] = useState(toInput(src.dosePerUnit));
  const [doseUnit, setDoseUnit] = useState(src.doseUnit ?? 'mg');
  const [price, setPrice] = useState(toInput(src.unitPrice));
  const [note, setNote] = useState(src.note);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const q = parseDecimal(quantity);
  const d = parseDecimal(dose);
  const p = price.trim() ? parseDecimal(price) : null;
  const dosePer = src.mode === 'dose' ? perUnit(unit, src.dosePer) : null;
  const errors = {
    quantity: q === null ? 'Zadaj číslo, napríklad 2,5.' : Number(q) === 0 ? 'Množstvo musí byť väčšie ako nula. Nulu potvrdíš tlačidlom „Potvrdiť nulu“.' : null,
    dose: src.mode === 'dose' && (d === null || Number(d) === 0) ? 'Zadaj dávku väčšiu ako nula.' : null,
    unit: !unit ? 'Napíš názov jednotky.' : null,
    day: !isValidDate(day) ? 'Vyber platný dátum.' : day > today() ? 'Dátum nemôže byť v budúcnosti.' : null,
    time: !isValidTime(time) ? 'Vyber čas.' : null,
    price: price.trim() && p === null ? 'Zadaj platnú sumu.' : null,
  };
  const valid = Object.values(errors).every((e) => !e) && (src.mode !== 'dose' || !!doseUnit);
  const draft = (): EntryDraft => ({
    substanceId, localDate: day, time, mode: src.mode, quantity: q!, quantityUnit: unit, dosePerUnit: src.mode === 'dose' ? d : null,
    doseUnit: src.mode === 'dose' ? doseUnit : null, dosePer, unitPrice: p, note: note.trim(),
  });
  const preview = q && !errors.quantity && !errors.dose && !errors.unit ? calculate(draft()) : null;
  const formula = preview && formatFormula({ ...draft(), amount: preview.value, amountUnit: preview.unit });
  const step = (by: number) => setQuantity(toInput(String(Math.max(0, Math.round((Number(q ?? 0) + by) * 1e6) / 1e6))));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!valid || busy) return;
    if (getDay(daysOf(data, substanceId), day).mark === 'sober' && !(await ask({
      title: 'Zmeniť potvrdený deň?', body: `${formatDateShort(day)} je potvrdený s nulovou spotrebou. Pridaním záznamu sa toto potvrdenie zruší.`, confirm: 'Pridať spotrebu',
    }))) return;
    setBusy(true);
    if (await attempt(() => saveEntry(draft(), old?.id))) {
      toast(old ? 'Záznam upravený' : `Zaznamenané: ${preview ? formatAmount(preview.value, preview.unit, true) : ''}`);
      onClose();
    } else setBusy(false);
  };

  return (
    <Dialog title={old ? 'Upraviť záznam' : 'Zaznamenať spotrebu'} subtitle={sub.name} onClose={onClose}>
      <form onSubmit={submit} className="form" noValidate>
        <Field label={src.mode === 'direct' ? 'Celkové množstvo' : 'Množstvo'} error={tried && (errors.quantity || errors.unit)}>
          <span className="qty">
            <button type="button" className="step" aria-label="Ubrať 1" onClick={() => step(-1)}>−</button>
            <NumberInput value={quantity} onChange={setQuantity} placeholder="0" label="Množstvo" />
            <button type="button" className="step" aria-label="Pridať 1" onClick={() => step(1)}>+</button>
            <UnitSelect value={unit} onChange={setUnit} label="Jednotka množstva" />
          </span>
        </Field>
        {src.mode === 'dose' && (
          <Field label={dosePer ? `Koncentrácia na 1 ${unitLabel(dosePer)}` : 'Dávka na 1 jednotku'} error={tried && errors.dose}>
            <span className="pair"><NumberInput value={dose} onChange={setDose} label="Dávka" /><UnitSelect value={doseUnit} onChange={setDoseUnit} label="Jednotka dávky" only="measured" /></span>
          </Field>
        )}
        {src.mode === 'dose' && (
          <div className="calc" aria-live="polite">
            <span>Vypočítaný obsah látky</span>
            <output>{formula ?? 'Doplň množstvo a dávku'}</output>
          </div>
        )}
        <div className="pair even">
          <Field label="Dátum" error={errors.day}><input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} /></Field>
          <Field label="Čas" error={errors.time}><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        </div>
        {(sub.dailySpend != null || sub.unitPrice != null || old?.unitPrice != null) && (
          <Field label={`Cena za 1 ${unitLabel(dosePer ?? unit)} (voliteľné)`} error={errors.price}><NumberInput value={price} onChange={setPrice} /></Field>
        )}
        <Field label="Poznámka (voliteľné)"><textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {src.mode === 'dose' && <p className="hint">Ide o deklarovaný obsah podľa zadanej dávky, nie o množstvo, ktoré telo skutočne vstrebalo.</p>}
        <button className="btn primary" disabled={busy}>{old ? 'Uložiť zmeny' : 'Zaznamenať'}</button>
      </form>
    </Dialog>
  );
}
