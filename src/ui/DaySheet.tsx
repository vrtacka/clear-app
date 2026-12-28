import { Check, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react';

import { useState } from 'react';
import { sumEntries } from '../domain/calc';
import { formatDate, formatWithWeekday, isValidDate, today as todayOf } from '../domain/dates';
import { dayAmount, dayState, getDay, missingDays, targetOn } from '../domain/days';
import { daysText, formatAmount, formatFormula, showAmount } from '../domain/format';
import type { ConsumptionEntry } from '../domain/types';
import { activeSubstances, daysOf, deleteEntry, deleteJournal, markDay, markSoberMany, saveDayNote, saveEntry, saveJournal, useStore } from '../state/store';
import { confirmZero, stateLabel } from './actions';
import { SubstanceIcon } from './icons';
import { ask, attempt, Dialog, Field, openSheet, toast } from './ui';

export function EntryRow({ entry, showDate }: { entry: ConsumptionEntry; showDate?: string }) {
  const remove = async () => {
    if (await ask({ title: 'Zmazať záznam?', body: formatFormula(entry), confirm: 'Zmazať záznam', danger: true }) && (await attempt(() => deleteEntry(entry.id))))
      toast('Záznam zmazaný', { action: { label: 'Vrátiť', run: () => void attempt(() => saveEntry(entry), 'Záznam vrátený') } });
  };
  return (
    <li className="entry">
      <div>
        <strong>{formatFormula(entry)}</strong>
        <span className="muted">{showDate ? `${showDate}, ` : ''}{entry.time}{entry.note && <> – {entry.note}</>}</span>
      </div>
      <button className="icon-btn" aria-label={`Upraviť záznam ${entry.time}`} onClick={() => openSheet({ type: 'entry', substanceId: entry.substanceId, entryId: entry.id })}><Pencil size={17} /></button>
      <button className="icon-btn" aria-label={`Zmazať záznam ${entry.time}`} onClick={remove}><Trash2 size={17} /></button>
    </li>
  );
}

export function DaySheet({ substanceId, date, onClose }: { substanceId: string; date: string; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const sub = data.substances.find((s) => s.id === substanceId)!;
  const day = getDay(daysOf(data, substanceId), date);
  const state = dayState(day, sub);
  const [note, setNote] = useState(day.note);
  const target = sub.trackingMode === 'reduction' ? targetOn(sub.targets, date) : null;
  const totals = sumEntries(day.entries, sub.displayUnit);
  const journal = data.journal.filter((j) => j.substanceId === substanceId && j.localDate === date);
  const abst = sub.trackingMode === 'abstinence';
  const inTarget = target ? dayAmount(day, target.unit) : null;
  const diff = target && inTarget?.value ? inTarget.value.minus(target.value) : null;

  const clear = () => attempt(() => markDay(substanceId, date, null), 'Označenie dňa zrušené');
  return (
    <Dialog title={formatWithWeekday(date)} subtitle={sub.name} onClose={onClose}>
      <div className={`day-state ${state}`}>
        <span className={`dot ${state}`} aria-hidden />
        <div>
          <strong>{stateLabel(state, sub)}</strong>
          {totals.map((t) => <span key={t.unit}>{day.entries.some((e) => e.mode === 'dose') ? 'Odhadovaný deklarovaný obsah: ' : 'Spolu: '}{showAmount(t)}</span>)}
          {day.kind === 'consumed' && !day.entries.length && <span>Bez zadaného množstva</span>}
          {target && <span>Cieľ v tento deň: {showAmount(target)}{diff && !diff.isZero() && (diff.gt(0) ? `, o ${formatAmount(diff, target.unit)} viac` : `, o ${formatAmount(diff.abs(), target.unit)} menej`)}</span>}
        </div>
      </div>
      <div className="actions">
        <button className="btn primary" onClick={() => openSheet({ type: 'entry', substanceId, date })}><Plus size={18} aria-hidden />Pridať spotrebu</button>
        {day.kind !== 'zero' && <button className="btn good" onClick={() => confirmZero(sub, date)}><Check size={18} aria-hidden />{abst ? 'Označiť ako čistý' : 'Potvrdiť nulu'}</button>}
        {abst && day.kind !== 'consumed' && <button className="btn" onClick={() => attempt(() => markDay(substanceId, date, 'relapse'), 'Relaps zaznamenaný')}>Označiť relaps bez množstva</button>}
        {day.mark && <button className="btn" onClick={clear}>Zrušiť označenie dňa</button>}
      </div>
      {day.entries.length > 0 && <><h3>Záznamy</h3><ul className="entries">{day.entries.map((e) => <EntryRow key={e.id} entry={e} />)}</ul></>}
      <Field label="Poznámka k dňu">
        <textarea rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {note.trim() !== day.note && <button className="btn" onClick={() => attempt(() => saveDayNote(substanceId, date, note.trim()), 'Poznámka uložená')}>Uložiť poznámku</button>}
      <div className="section-head"><h3>Denník</h3><button className="link" onClick={() => openSheet({ type: 'journal', substanceId, date })}><NotebookPen size={16} aria-hidden />Pridať zápis</button></div>
      {journal.length ? <ul className="entries">{journal.map((j) => (
        <li className="entry" key={j.id}><div><strong>{j.mood ? MOODS[j.mood - 1] : 'Zápis'}{j.craving != null && `, chuť ${j.craving}/10`}</strong><span className="muted clamp">{j.notes || j.triggers || j.helped || j.observations}</span></div>
          <button className="icon-btn" aria-label="Upraviť zápis" onClick={() => openSheet({ type: 'journal', substanceId, journalId: j.id })}><Pencil size={17} /></button></li>
      ))}</ul> : <p className="muted">K tomuto dňu nemáš zápis.</p>}
    </Dialog>
  );
}

export const MOODS = ['Veľmi zle', 'Zle', 'Neutrálne', 'Dobre', 'Veľmi dobre'];

export function JournalForm({ substanceId, date, journalId, onClose }: { substanceId: string; date?: string; journalId?: string; onClose: () => void }) {
  const old = useStore((s) => s.data.journal.find((j) => j.id === journalId));
  const sub = useStore((s) => s.data.substances.find((x) => x.id === substanceId))!;
  const [f, setF] = useState({
    localDate: old?.localDate ?? date ?? todayOf(), mood: old?.mood ?? null, craving: old?.craving ?? null, notes: old?.notes ?? '',
    triggers: old?.triggers ?? '', helped: old?.helped ?? '', observations: old?.observations ?? '',
  });
  const put = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const badDate = !isValidDate(f.localDate) || f.localDate > todayOf();
  const empty = f.mood === null && f.craving === null && ![f.notes, f.triggers, f.helped, f.observations].some((t) => t.trim());
  const text = (key: 'notes' | 'triggers' | 'helped' | 'observations', label: string, rows = 2) => (
    <Field label={label}><textarea rows={rows} maxLength={10000} value={f[key]} onChange={(e) => put({ [key]: e.target.value })} /></Field>
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (badDate || empty) return;
    if (await attempt(() => saveJournal({ substanceId, ...f }, old?.id), 'Zápis uložený')) onClose();
  };
  const remove = async () => {
    if (await ask({ title: 'Zmazať zápis?', body: `Zápis z ${formatDate(old!.localDate)} sa natrvalo zmaže.`, confirm: 'Zmazať zápis', danger: true }) && (await attempt(() => deleteJournal(old!.id), 'Zápis zmazaný'))) onClose();
  };
  return (
    <Dialog title={old ? 'Upraviť zápis' : 'Nový zápis'} subtitle={sub.name} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Field label="Dátum" error={badDate && 'Vyber dnešný alebo minulý dátum.'}><input type="date" max={todayOf()} value={f.localDate} onChange={(e) => put({ localDate: e.target.value })} /></Field>
        <div className="field"><span className="label">Nálada</span>
          <div className="moods" role="group" aria-label="Nálada">{MOODS.map((m, i) => <button type="button" key={m} aria-pressed={f.mood === i + 1} onClick={() => put({ mood: f.mood === i + 1 ? null : i + 1 })}>{m}</button>)}</div>
        </div>
        <div className="field"><span className="label">Intenzita chuti{f.craving !== null && `: ${f.craving} z 10`}</span>
          <div className="scale" role="group" aria-label="Intenzita chuti od 0 do 10">{Array.from({ length: 11 }, (_, i) => <button type="button" key={i} aria-pressed={f.craving === i} onClick={() => put({ craving: f.craving === i ? null : i })}>{i}</button>)}</div>
        </div>
        {text('notes', 'Poznámky', 3)}
        {text('triggers', 'Spúšťače')}
        {text('helped', 'Čo pomohlo')}
        {text('observations', 'Vlastné postrehy')}
        <button className="btn primary" disabled={badDate || empty}>Uložiť zápis</button>
        {old && <button type="button" className="btn ghost-danger" onClick={remove}>Zmazať zápis</button>}
      </form>
    </Dialog>
  );
}

/** Hromadné, ale vždy výslovné potvrdenie dní bez záznamu. */
export function FillSheet({ substanceId, onClose }: { substanceId: string; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const sub = data.substances.find((s) => s.id === substanceId)!;
  const missing = missingDays(sub.startDate, daysOf(data, substanceId), todayOf());
  const [from, setFrom] = useState(missing[0] ?? todayOf());
  const [to, setTo] = useState(missing[missing.length - 1] ?? todayOf());
  const chosen = missing.filter((d) => d >= from && d <= to);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await attempt(() => markSoberMany(substanceId, chosen), `Potvrdené: ${daysText(chosen.length)}`)) onClose();
  };
  return (
    <Dialog title="Doplniť dni bez záznamu" subtitle={sub.name} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p>Ak v tomto období určite nebola žiadna spotreba, potvrď nulovú spotrebu naraz. Dni, ktoré už záznam majú, sa nezmenia.</p>
        <div className="pair even">
          <Field label="Od"><input type="date" max={todayOf()} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Do"><input type="date" max={todayOf()} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <button className="btn good" disabled={!chosen.length}>{chosen.length ? `Potvrdiť nulu pre ${daysText(chosen.length)}` : 'V tomto období nič nechýba'}</button>
      </form>
    </Dialog>
  );
}

export function OverviewDay({ date, onClose }: { date: string; onClose: () => void }) {
  const data = useStore((s) => s.data);
  return (
    <Dialog title={formatWithWeekday(date)} subtitle="Všetky aktívne látky" onClose={onClose}>
      <ul className="rows">{activeSubstances(data).map((s) => {
        const day = getDay(daysOf(data, s.id), date);
        const st = dayState(day, s);
        const total = sumEntries(day.entries, s.displayUnit).map((a) => showAmount(a)).join(' + ');
        return (
          <li key={s.id}><button onClick={() => openSheet({ type: 'day', substanceId: s.id, date })}>
            <SubstanceIcon name={s.icon} /><span className="grow"><strong>{s.name}</strong><span className="muted">{stateLabel(st, s)}{total && `, ${total}`}</span></span><span className={`dot ${st}`} aria-hidden />
          </button></li>
        );
      })}</ul>
    </Dialog>
  );
}
