import { ArrowDown, ArrowUp, Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { addDays, formatDateShort, formatRelative, formatWithWeekday, eachDay } from '../domain/dates';
import { currentStreak, dayAmount, dayState, getDay, targetOn, type DayMap } from '../domain/days';
import { daysText, formatAmount, formatExact, plural } from '../domain/format';
import { nextSoberMilestone, reductionMilestones } from '../domain/milestones';
import { changeVsPrevious, periodStats } from '../domain/stats';
import { convert, areCompatible } from '../domain/units';
import type { LocalDate, Substance } from '../domain/types';
import { activeSubstances, daysOf, reorder, updateSettings, useStore } from '../state/store';
import { confirmZero, modeLabel, stateLabel } from '../ui/actions';
import { SubstanceIcon, Wordmark } from '../ui/icons';
import { attempt, Empty, openSheet, Page, useToday } from '../ui/ui';
import { isIOS, isStandalone } from '../pwa';

export function DotRow({ sub, days, today, count = 14 }: { sub: Substance; days: DayMap; today: LocalDate; count?: number }) {
  const list = [...eachDay(addDays(today, -(count - 1)), today)];
  return (
    <div className="dotrow" role="group" aria-label={`Posledných ${count} dní`}>
      {list.map((d) => {
        const st = dayState(getDay(days, d), sub);
        return <button key={d} className={d === today ? 'now' : ''} aria-label={`${formatDateShort(d)}: ${stateLabel(st, sub)}`} onClick={() => openSheet({ type: 'day', substanceId: sub.id, date: d })}><span className={`dot ${st}`} /></button>;
      })}
    </div>
  );
}

/** Hlavný údaj karty: séria čistých dní alebo dnešná spotreba oproti cieľu. */
export function Headline({ sub, days, today }: { sub: Substance; days: DayMap; today: LocalDate }) {
  if (sub.trackingMode === 'abstinence') {
    const n = currentStreak(days, today);
    return <p className="headline"><b>{formatExact(n)}</b> {plural(n, 'čistý deň', 'čisté dni', 'čistých dní')} po sebe</p>;
  }
  const day = getDay(days, today);
  const target = targetOn(sub.targets, today);
  const unit = target && areCompatible(target.unit, sub.displayUnit) ? sub.displayUnit : target?.unit ?? sub.displayUnit;
  const { value } = dayAmount(day, unit);
  const limit = target && convert(target.value, target.unit, unit);
  const ratio = limit && value ? (limit.gt(0) ? value.div(limit).toNumber() : value.gt(0) ? 2 : 0) : 0;
  return (
    <>
      <p className="headline">{value ? <><b>{formatAmount(value, unit)}</b> dnes</> : <><b className="quiet">Bez záznamu</b> dnes</>}</p>
      {limit && <div className="meter-wrap"><div className={ratio > 1 ? 'meter over' : 'meter'} aria-hidden><i style={{ width: `${Math.min(100, ratio * 100)}%` }} /></div><span className="muted">cieľ {formatAmount(limit, unit)}</span></div>}
    </>
  );
}

function Card({ sub, days, today }: { sub: Substance; days: DayMap; today: LocalDate }) {
  const last = useStore((s) => {
    let best = null as (typeof s.data.entries)[number] | null;
    for (const e of s.data.entries) if (e.substanceId === sub.id && (!best || e.localDate + e.time > best.localDate + best.time)) best = e;
    return best;
  });
  let next: string | null = null;
  if (sub.trackingMode === 'abstinence') {
    const m = nextSoberMilestone(days, today);
    if (m) next = `${m.label}, ešte ${daysText(m.remaining)}`;
  } else next = reductionMilestones(sub, days).find((m) => !m.achievedOn)?.label ?? null;
  return (
    <article className="card">
      <header>
        <a href={`#/latka/${sub.id}`}><span className="glyph"><SubstanceIcon name={sub.icon} /></span><span className="grow"><strong>{sub.name}</strong><span className="muted">{modeLabel(sub)}</span></span></a>
      </header>
      <Headline sub={sub} days={days} today={today} />
      <DotRow sub={sub} days={days} today={today} />
      <dl className="facts">
        <div><dt>Naposledy</dt><dd>{last ? `${formatAmount(last.amount, last.amountUnit, true)}, ${formatRelative(last.localDate, today)}` : 'žiadna spotreba'}</dd></div>
        {next && <div><dt>Ďalší míľnik</dt><dd>{next}</dd></div>}
      </dl>
      <div className="card-actions">
        <button className="btn" onClick={() => openSheet({ type: 'entry', substanceId: sub.id })}><Plus size={18} aria-hidden />Zaznamenať</button>
        {getDay(days, today).kind === 'zero'
          ? <button className="btn done" onClick={() => openSheet({ type: 'day', substanceId: sub.id, date: today })}><Check size={18} aria-hidden />Dnes nula</button>
          : <button className="btn good" onClick={() => confirmZero(sub, today)}><Check size={18} aria-hidden />Potvrdiť nulu</button>}
      </div>
    </article>
  );
}

export function Dashboard() {
  const data = useStore((s) => s.data);
  const settings = useStore((s) => s.settings);
  const today = useToday();
  const [sorting, setSorting] = useState(false);
  const subs = activeSubstances(data);

  if (!subs.length) {
    return (
      <Page title={<Wordmark />}>
        {isIOS() && !isStandalone() && <InstallNote />}
        <Empty title="Začni prvou látkou" action={<a className="btn primary" href="#/latky/nova">Pridať látku</a>}>
          Sleduj čisté dni alebo postupné znižovanie. Každá látka má vlastný kalendár, grafy a ciele. Všetko ostáva v tomto zariadení.
        </Empty>
      </Page>
    );
  }

  const abst = subs.filter((s) => s.trackingMode === 'abstinence');
  const red = subs.filter((s) => s.trackingMode === 'reduction');
  const zero = subs.reduce((n, s) => n + [...daysOf(data, s.id).values()].filter((d) => d.kind === 'zero').length, 0);
  let clean = 0;
  let recorded = 0;
  for (const s of abst) {
    const p = periodStats(s, daysOf(data, s.id), addDays(today, -6), today, s.displayUnit, today);
    clean += p.zeroDays;
    recorded += p.recordedDays;
  }
  const changes = red.map((s) => changeVsPrevious(s, daysOf(data, s.id), addDays(today, -6), today, s.displayUnit, today).pct).filter((p) => p !== null);
  const recent = [
    recorded ? `${clean} z ${recorded} zaznamenaných dní bolo čistých` : null,
    changes.length ? `${changes.filter((p) => p.lt(0)).length} z ${changes.length} ${plural(changes.length, 'látky', 'látok', 'látok')} má nižší priemer než týždeň predtým` : null,
  ].filter(Boolean);

  const day = 86_400_000;
  const since = settings.lastBackupAt ?? Math.min(...data.substances.map((s) => s.createdAt));
  const remind = settings.reminderDays > 0 && data.entries.length + data.days.length > 0 && Date.now() > (settings.reminderSnoozedUntil ?? 0) &&
    Date.now() - since > (settings.lastBackupAt ? settings.reminderDays : Math.min(3, settings.reminderDays)) * day;

  const move = (i: number, by: number) => {
    const ids = subs.map((s) => s.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    void attempt(() => reorder(ids));
  };
  return (
    <Page title={<Wordmark />} action={<span className="muted date">{formatWithWeekday(today)}</span>}>
      {isIOS() && !isStandalone() && <InstallNote />}
      {remind && (
        <div className="note">
          <p><strong>Urob si zálohu.</strong> {settings.lastBackupAt ? `Posledná je staršia ako ${daysText(settings.reminderDays)}.` : 'Zatiaľ nemáš žiadnu.'} Údaje sú len v tomto zariadení.</p>
          <div className="row"><a className="btn small primary" href="#/nastavenia/zaloha">Zálohovať</a><button className="btn small" onClick={() => attempt(() => updateSettings({ reminderSnoozedUntil: Date.now() + 3 * day }))}>Neskôr</button></div>
        </div>
      )}
      <section className="summary" aria-label="Súhrn">
        <dl>
          <div><dt>Aktívne látky</dt><dd>{subs.length}</dd></div>
          <div><dt>Abstinencia</dt><dd>{abst.length}</dd></div>
          <div><dt>Znižovanie</dt><dd>{red.length}</dd></div>
          <div><dt>Potvrdené dni s nulou</dt><dd>{formatExact(zero)}</dd></div>
        </dl>
        <p><span className="muted">Posledných 7 dní: </span>{recent.length ? recent.join('; ') + '.' : 'zatiaľ málo záznamov na porovnanie.'}</p>
      </section>
      <div className="section-head"><h2>Moje látky</h2>{subs.length > 1 && <button className="link" onClick={() => setSorting(!sorting)}>{sorting ? 'Hotovo' : 'Zmeniť poradie'}</button>}</div>
      {sorting ? (
        <ul className="rows">{subs.map((s, i) => (
          <li key={s.id} className="static"><SubstanceIcon name={s.icon} /><strong className="grow">{s.name}</strong>
            <button className="icon-btn" disabled={i === 0} aria-label={`Posunúť ${s.name} vyššie`} onClick={() => move(i, -1)}><ArrowUp size={19} /></button>
            <button className="icon-btn" disabled={i === subs.length - 1} aria-label={`Posunúť ${s.name} nižšie`} onClick={() => move(i, 1)}><ArrowDown size={19} /></button></li>
        ))}</ul>
      ) : <div className="cards">{subs.map((s) => <Card key={s.id} sub={s} days={daysOf(data, s.id)} today={today} />)}</div>}
    </Page>
  );
}

export const InstallNote = () => (
  <div className="note">
    <p><strong>Najprv si pridaj CLEAR. na plochu.</strong> V Safari ťukni na Zdieľať a potom na Pridať na plochu. Aplikácia na ploche má vlastné úložisko, takže údaje zadané tu v Safari by si preniesol len cez zálohu.</p>
  </div>
);
