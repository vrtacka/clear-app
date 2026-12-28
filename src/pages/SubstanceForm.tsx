import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { calculate } from '../domain/calc';
import { formatDate, isValidDate, today as todayOf } from '../domain/dates';
import { formatAmount, formatFormula, parseDecimal, toInput } from '../domain/format';
import { areCompatible, compatibleUnits, unitLabel } from '../domain/units';
import type { MeasurementMode, TargetVersion, TrackingMode } from '../domain/types';
import { daysOf, saveSubstance, useStore, type SubstanceDraft } from '../state/store';
import { missingDays } from '../domain/days';
import { perUnit, isMeasured } from '../ui/EntryForm';
import { SUBSTANCE_ICONS, SubstanceIcon } from '../ui/icons';
import { attempt, Field, NumberInput, openSheet, Page, Section, Segmented, UnitSelect } from '../ui/ui';
import { getState } from '../state/store';
import { go } from '../router';

interface Template { label: string; name: string; icon: string; mode: MeasurementMode; unit: string; doseUnit?: string }
const TEMPLATES: Template[] = [
  { label: 'Alkohol', name: 'Alkohol', icon: 'wine', mode: 'simple', unit: 'glass' },
  { label: 'Nikotín', name: 'Nikotín', icon: 'pouch', mode: 'dose', unit: 'ks', doseUnit: 'mg' },
  { label: 'Kofeín', name: 'Kofeín', icon: 'coffee', mode: 'dose', unit: 'cup', doseUnit: 'mg' },
  { label: 'THC', name: 'THC', icon: 'leaf', mode: 'simple', unit: 'g' },
  { label: 'Vlastná látka', name: '', icon: 'dot', mode: 'simple', unit: 'ks' },
];
const MODE_HELP: Record<MeasurementMode, string> = {
  simple: 'Zapisuješ počet alebo množstvo, napríklad 10 cigariet alebo 0,5 g.',
  dose: 'Zapisuješ počet kusov a dávku na kus. Súčet sa vypočíta, napríklad 10 ks × 4 mg = 40 mg. Funguje aj koncentrácia: 2 ml × 20 mg/ml = 40 mg.',
  direct: 'Zapisuješ rovno celkové množstvo látky, napríklad 40 mg.',
};
interface TargetRow { from: string; value: string; unit: string; locked: boolean }

export function SubstanceForm({ id }: { id?: string }) {
  const old = useStore((s) => s.data.substances.find((x) => x.id === id));
  const today = todayOf();
  const [tpl, setTpl] = useState<string | null>(null);
  const [f, setF] = useState(() => ({
    name: old?.name ?? '', icon: old?.icon ?? 'dot', description: old?.description ?? '', mode: old?.measurementMode ?? ('simple' as MeasurementMode),
    unit: old?.quantityUnit ?? 'ks', dose: toInput(old?.dosePerUnit), doseUnit: old?.doseUnit ?? 'mg', dosePer: old?.dosePer ?? null as string | null,
    displayUnit: old?.displayUnit ?? 'ks', tracking: old?.trackingMode ?? ('abstinence' as TrackingMode), start: old?.startDate ?? today,
    baseline: toInput(old?.baseline?.value), baselineUnit: old?.baseline?.unit ?? null as string | null, targetDate: old?.targetDate ?? '',
    spend: toInput(old?.dailySpend), price: toInput(old?.unitPrice),
  }));
  const [targets, setTargets] = useState<TargetRow[]>(() => (old?.targets ?? []).map((t) => ({ from: t.from, value: toInput(t.value), unit: t.unit, locked: t.from < today })));
  const [goals, setGoals] = useState(() => (old?.customMilestones ?? []).map((m) => ({ value: toInput(m.value), unit: m.unit })));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  if (id && !old) return <Page title="Látka neexistuje" back="/latky"><p>Možno bola medzitým zmazaná.</p></Page>;

  const resultUnit = f.mode === 'dose' ? f.doseUnit : f.unit;
  const displayUnit = areCompatible(f.displayUnit, resultUnit) ? f.displayUnit : resultUnit;
  const baselineUnit = f.baselineUnit && areCompatible(f.baselineUnit, resultUnit) ? f.baselineUnit : displayUnit;
  const dosePer = f.mode === 'dose' ? perUnit(f.unit, f.dosePer) : null;
  const reduction = f.tracking === 'reduction';
  const applyTemplate = (t: Template) => {
    setTpl(t.label);
    put({ name: t.name, icon: t.icon, mode: t.mode, unit: t.unit, doseUnit: t.doseUnit ?? 'mg', displayUnit: t.mode === 'dose' ? t.doseUnit ?? 'mg' : t.unit });
  };
  const opt = (v: string) => (v.trim() ? parseDecimal(v) : null);
  const bad = (v: string) => (v.trim() && parseDecimal(v) === null ? 'Zadaj platné číslo.' : null);
  const openTargets = targets.filter((t) => !t.locked);
  const hasPast = targets.some((t) => t.locked);
  const errors = {
    name: !f.name.trim() ? 'Zadaj názov látky.' : null,
    unit: !f.unit || (f.mode === 'dose' && !f.doseUnit) ? 'Napíš názov jednotky.' : null,
    dose: f.mode === 'dose' && f.dose.trim() && (!parseDecimal(f.dose) || Number(parseDecimal(f.dose)) === 0) ? 'Zadaj dávku väčšiu ako nula.' : null,
    start: !isValidDate(f.start) || f.start > today ? 'Vyber dnešný alebo minulý dátum.' : null,
    baseline: reduction ? bad(f.baseline) : null,
    targets: reduction ? (
      openTargets.some((t) => !isValidDate(t.from) || !t.unit || (t.value.trim() && parseDecimal(t.value) === null)) ? 'Skontroluj dátumy a hodnoty cieľov.'
        : hasPast && openTargets.some((t) => t.from < today) ? 'Nový cieľ môže platiť najskôr od dneška. Minulé ciele sa nemenia.'
          : new Set(targets.map((t) => t.from)).size !== targets.length ? 'Pre jeden deň môže platiť len jeden cieľ.' : null) : null,
    goals: reduction && goals.some((g) => parseDecimal(g.value) === null || !g.unit) ? 'Doplň hodnotu míľnika alebo ho odstráň.' : null,
    targetDate: reduction && f.targetDate && !isValidDate(f.targetDate) ? 'Vyber platný dátum.' : null,
    spend: bad(f.spend), price: bad(f.price),
  };
  const valid = Object.values(errors).every((e) => !e);
  const err = (k: keyof typeof errors) => tried && errors[k];

  const doseValue = parseDecimal(f.dose);
  const example = f.mode === 'dose' && doseValue && f.unit && f.doseUnit
    ? (() => {
      const input = { mode: 'dose' as const, quantity: '10', quantityUnit: f.unit, dosePerUnit: doseValue, doseUnit: f.doseUnit, dosePer };
      const r = calculate(input);
      return formatFormula({ ...input, amount: r.value, amountUnit: r.unit });
    })() : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!valid) {
      requestAnimationFrame(() => document.querySelector('.field.bad, .err')?.scrollIntoView({ block: 'center' }));
      return;
    }
    if (busy) return;
    setBusy(true);
    const baseline = parseDecimal(f.baseline);
    const draft: SubstanceDraft = {
      name: f.name.trim(), description: f.description.trim(), icon: f.icon, measurementMode: f.mode, quantityUnit: f.unit,
      dosePerUnit: f.mode === 'dose' ? opt(f.dose) : null, doseUnit: f.mode === 'dose' ? f.doseUnit : null, dosePer, displayUnit,
      trackingMode: f.tracking, startDate: f.start, dailySpend: opt(f.spend), unitPrice: opt(f.price),
      // V režime abstinencie ostávajú ciele znižovania uložené pre prípadné prepnutie späť.
      baseline: reduction ? (baseline ? { value: baseline, unit: baselineUnit } : null) : old?.baseline ?? null,
      targets: reduction ? targets.map((t): TargetVersion => ({ from: t.from, value: opt(t.value), unit: t.unit })).sort((a, b) => a.from.localeCompare(b.from)) : old?.targets ?? [],
      targetDate: reduction ? f.targetDate || null : old?.targetDate ?? null,
      customMilestones: reduction ? goals.map((g) => ({ value: parseDecimal(g.value)!, unit: g.unit })) : old?.customMilestones ?? [],
    };
    let saved = '';
    if (!(await attempt(async () => (saved = await saveSubstance(draft, id)), old ? 'Zmeny uložené' : 'Látka pridaná'))) return setBusy(false);
    go(`/latka/${saved}`, true);
    const data = getState().data;
    if (!old && f.tracking === 'abstinence' && missingDays(draft.startDate, daysOf(data, saved), today).length) openSheet({ type: 'fill', substanceId: saved });
  };
  const setTarget = (row: TargetRow, p: Partial<TargetRow>) => setTargets(targets.map((t) => (t === row ? { ...t, ...p } : t)));

  return (
    <Page title={old ? 'Upraviť látku' : 'Nová látka'} back={old ? `/latka/${id}` : '/latky'}>
      <form className="form wide" onSubmit={submit} noValidate>
        {!old && <div className="field"><span className="label">Šablóna</span><div className="chips">{TEMPLATES.map((t) => (
          <button type="button" key={t.label} aria-pressed={tpl === t.label} onClick={() => applyTemplate(t)}><SubstanceIcon name={t.icon} size={18} />{t.label}</button>
        ))}</div></div>}
        <Field label="Názov" error={err('name')}><input value={f.name} maxLength={80} autoComplete="off" onChange={(e) => put({ name: e.target.value })} /></Field>
        <div className="field"><span className="label">Ikona</span><div className="icon-grid" role="group" aria-label="Ikona">{Object.entries(SUBSTANCE_ICONS).map(([k, v]) => (
          <button type="button" key={k} aria-label={v.label} aria-pressed={f.icon === k} onClick={() => put({ icon: k })}><SubstanceIcon name={k} /></button>
        ))}</div></div>
        <Field label="Popis (voliteľné)"><textarea rows={2} maxLength={500} value={f.description} onChange={(e) => put({ description: e.target.value })} /></Field>

        <Section title="Meranie">
          <Segmented label="Spôsob merania" value={f.mode} onChange={(mode) => put({ mode })} options={[{ value: 'simple', label: 'Množstvo' }, { value: 'dose', label: 'Počet × dávka' }, { value: 'direct', label: 'Celkom' }]} />
          <p className="hint">{MODE_HELP[f.mode]}</p>
          <div className="field"><span className="label">{f.mode === 'dose' ? 'Čo počítaš' : 'Jednotka'}</span><UnitSelect key={`u${tpl}`} value={f.unit} onChange={(unit) => put({ unit })} label="Jednotka množstva" />{err('unit') && <span className="hint err">{errors.unit}</span>}</div>
          {f.mode === 'dose' && <>
            {isMeasured(f.unit) && compatibleUnits(f.unit).length > 1 && (
              <Field label="Koncentrácia je uvedená na 1"><select value={dosePer!} onChange={(e) => put({ dosePer: e.target.value })}>{compatibleUnits(f.unit).map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}</select></Field>
            )}
            <Field label={dosePer ? `Bežná koncentrácia na 1 ${unitLabel(dosePer)}` : 'Bežná dávka na 1 jednotku'} error={err('dose')} hint={example ? `Ukážka: ${example}` : 'Dávku môžeš pri každom zázname zmeniť.'}>
              <span className="pair"><NumberInput value={f.dose} onChange={(dose) => put({ dose })} label="Dávka" /><UnitSelect key={`d${tpl}`} value={f.doseUnit} onChange={(doseUnit) => put({ doseUnit })} label="Jednotka dávky" only="measured" /></span>
            </Field>
            {old && <p className="hint">Zmena dávky platí len pre nové záznamy. Staršie si ponechajú pôvodný výpočet.</p>}
          </>}
          {compatibleUnits(resultUnit).length > 1 && <Field label="Denný súčet zobrazovať v"><select value={displayUnit} onChange={(e) => put({ displayUnit: e.target.value })}>{compatibleUnits(resultUnit).map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}</select></Field>}
        </Section>

        <Section title="Cieľ sledovania">
          <Segmented label="Režim" value={f.tracking} onChange={(tracking) => put({ tracking })} options={[{ value: 'abstinence', label: 'Abstinencia' }, { value: 'reduction', label: 'Znižovanie' }]} />
          <p className="hint">{reduction ? 'Spotreba sa neoznačuje ako relaps. Porovnáva sa s tvojím východiskom a cieľom.' : 'Cieľom je nulová spotreba. Deň so spotrebou je relaps, deň bez záznamu ostáva nezaznamenaný.'}{old && ' Prepnutie režimu nezmení žiadne záznamy.'}</p>
          <p className="hint">Pri alkohole, benzodiazepínoch či opioidoch môže byť náhle vysadenie nebezpečné. Postup si dohodni s lekárom, CLEAR. ho nenavrhuje.</p>
          <Field label="Sledovať od" error={err('start')}><input type="date" max={today} value={f.start} onChange={(e) => put({ start: e.target.value })} /></Field>
          {reduction && <>
            <Field label="Východisková denná spotreba (voliteľné)" error={err('baseline')} hint="Od nej sa počíta percento zníženia.">
              <span className="pair"><NumberInput value={f.baseline} onChange={(baseline) => put({ baseline })} label="Východisková spotreba" /><CompatSelect of={resultUnit} value={baselineUnit} onChange={(u) => put({ baselineUnit: u })} /></span>
            </Field>
            <div className={err('targets') ? 'field bad' : 'field'}><span className="label">Denný cieľ a plán (voliteľné)</span>
              {targets.map((t, i) => t.locked ? (
                <p key={i} className="locked-row">{t.value ? formatAmount(parseDecimal(t.value) ?? 0, t.unit, true) : 'Bez cieľa'}<span className="muted">od {formatDate(t.from)}, história sa nemení</span></p>
              ) : (
                <div key={i} className="target-row">
                  <input type="date" aria-label="Cieľ platí od" value={t.from} min={hasPast ? today : undefined} onChange={(e) => setTarget(t, { from: e.target.value })} />
                  <NumberInput value={t.value} onChange={(value) => setTarget(t, { value })} label="Denný cieľ" placeholder="bez cieľa" /><CompatSelect of={resultUnit} value={t.unit} onChange={(unit) => setTarget(t, { unit })} />
                  <button type="button" className="icon-btn" aria-label="Odstrániť cieľ" onClick={() => setTargets(targets.filter((x) => x !== t))}><X size={18} /></button>
                </div>
              ))}
              {err('targets') && <span className="hint err" role="alert">{errors.targets}</span>}
              <button type="button" className="btn small" onClick={() => setTargets([...targets, { from: hasPast || targets.length ? today : f.start, value: '', unit: displayUnit, locked: false }])}><Plus size={17} aria-hidden />{targets.length ? 'Pridať ďalší cieľ' : 'Nastaviť cieľ'}</button>
              <span className="hint">Každý cieľ platí od svojho dátumu, kým ho nenahradí ďalší. Hodnoty si určuješ len ty.</span>
            </div>
            <Field label="Cieľ chcem dosiahnuť do (voliteľné)" error={err('targetDate')}><input type="date" value={f.targetDate} onChange={(e) => put({ targetDate: e.target.value })} /></Field>
            <div className={err('goals') ? 'field bad' : 'field'}><span className="label">Vlastné míľniky (voliteľné)</span>
              {goals.map((g, i) => <div key={i} className="pair"><NumberInput value={g.value} placeholder="najviac denne" label="Míľnik – najviac denne" onChange={(value) => setGoals(goals.map((x, j) => (j === i ? { ...x, value } : x)))} /><CompatSelect of={resultUnit} value={g.unit} onChange={(unit) => setGoals(goals.map((x, j) => (j === i ? { ...x, unit } : x)))} />
                <button type="button" className="icon-btn" aria-label="Odstrániť míľnik" onClick={() => setGoals(goals.filter((_, j) => j !== i))}><X size={18} /></button></div>)}
              {err('goals') && <span className="hint err" role="alert">{errors.goals}</span>}
              <button type="button" className="btn small" onClick={() => setGoals([...goals, { value: '', unit: displayUnit }])}><Plus size={17} aria-hidden />Pridať míľnik</button>
            </div>
          </>}
        </Section>

        <Section title="Odhad úspor">
          <Field label="Bežné denné výdavky v minulosti (voliteľné)" error={err('spend')} hint="Suma za deň, keď prebiehala bežná spotreba."><NumberInput value={f.spend} onChange={(spend) => put({ spend })} /></Field>
          <Field label={`Cena za 1 ${unitLabel(dosePer ?? f.unit)} (voliteľné)`} error={err('price')} hint="Pri znižovaní sa z nej počíta, koľko deň naozaj stál. Uloží sa do každého nového záznamu."><NumberInput value={f.price} onChange={(price) => put({ price })} /></Field>
        </Section>
        {tried && !valid && <p className="hint err" role="alert">Niektoré polia treba opraviť.</p>}
        <button className="btn primary" disabled={busy}>{old ? 'Uložiť zmeny' : 'Pridať látku'}</button>
      </form>
    </Page>
  );
}

function CompatSelect({ of, value, onChange }: { of: string; value: string; onChange: (u: string) => void }) {
  const units = compatibleUnits(of);
  const all = units.includes(value) ? units : [value, ...units];
  return <select className="compat" aria-label="Jednotka" value={value} onChange={(e) => onChange(e.target.value)}>{all.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}</select>;
}
