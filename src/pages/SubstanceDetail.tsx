import { Archive, ArchiveRestore, CalendarDays, ChartNoAxesColumn, Check, ChevronRight, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react';
import { formatDate, formatDateNumeric } from '../domain/dates';
import { getDay, missingDays, targetOn, trackingStart } from '../domain/days';
import { daysText, formatAmount, formatExact, formatMoney, formatPercent, showAmount } from '../domain/format';
import { REDUCTION_MIN_DAYS, reductionMilestones, soberMilestones } from '../domain/milestones';
import { savings } from '../domain/savings';
import { periodStats, streaks } from '../domain/stats';
import type { Substance } from '../domain/types';
import { daysOf, deleteSubstance, setArchived, useStore } from '../state/store';
import { confirmZero, modeLabel } from '../ui/actions';
import { EntryRow } from '../ui/DaySheet';
import { SubstanceIcon } from '../ui/icons';
import { ask, attempt, openSheet, Page, Section, useToday } from '../ui/ui';
import { DotRow, Headline } from './Dashboard';
import { go } from '../router';

export function SubstanceDetail({ id }: { id: string }) {
  const data = useStore((s) => s.data);
  const currency = useStore((s) => s.settings.currency);
  const today = useToday();
  const sub = data.substances.find((s) => s.id === id);
  if (!sub) return <Page title="Látka neexistuje" back="/latky"><p>Možno bola medzitým zmazaná.</p></Page>;
  const days = daysOf(data, id);
  const abst = sub.trackingMode === 'abstinence';
  const missing = missingDays(sub.startDate, days, today);
  const st = periodStats(sub, days, trackingStart(sub.startDate, days), today, sub.displayUnit, today);
  const run = streaks(days, today);
  const target = targetOn(sub.targets, today);
  const upcoming = sub.targets.filter((t) => t.from > today);
  const money = savings(sub, days, today);
  const recent = data.entries.filter((e) => e.substanceId === id).sort((a, b) => (b.localDate + b.time).localeCompare(a.localDate + a.time)).slice(0, 5);

  const remove = async () => {
    const n = data.entries.filter((e) => e.substanceId === id).length;
    if (await ask({ title: `Zmazať látku ${sub.name}?`, body: `Natrvalo sa zmaže celá jej história: ${n} záznamov spotreby, označené dni aj denník. Ostatných látok sa to netýka. Ak ju chceš len skryť, použi archív.`, confirm: 'Zmazať natrvalo', danger: true }) &&
      (await attempt(() => deleteSubstance(id), 'Látka zmazaná'))) go('/latky', true);
  };
  return (
    <Page back="/latky" title={<span className="with-icon"><span className="glyph"><SubstanceIcon name={sub.icon} /></span>{sub.name}</span>}
      action={<a className="btn small" href={`#/latka/${id}/upravit`}><Pencil size={16} aria-hidden />Upraviť</a>}>
      {sub.status === 'archived' && <div className="note"><p>Látka je v archíve. Jej história ostáva zachovaná.</p><button className="btn small" onClick={() => attempt(() => setArchived(id, false), 'Látka obnovená')}><ArchiveRestore size={16} aria-hidden />Obnoviť</button></div>}
      {sub.description && <p className="muted">{sub.description}</p>}
      <section className="panel">
        <span className="muted">{modeLabel(sub)} od {formatDate(sub.startDate)}</span>
        <Headline sub={sub} days={days} today={today} />
        <DotRow sub={sub} days={days} today={today} />
        <div className="card-actions">
          <button className="btn primary" onClick={() => openSheet({ type: 'entry', substanceId: id })}><Plus size={18} aria-hidden />Zaznamenať</button>
          {getDay(days, today).kind !== 'zero' && <button className="btn good" onClick={() => confirmZero(sub, today)}><Check size={18} aria-hidden />Potvrdiť nulu</button>}
        </div>
      </section>
      {missing.length > 0 && <div className="note"><p>{daysText(missing.length)} bez záznamu. Kým ich nepotvrdíš, nepočítajú sa ani ako čisté, ani ako spotreba.</p><button className="btn small" onClick={() => openSheet({ type: 'fill', substanceId: id })}>Doplniť dni</button></div>}
      <ul className="rows">
        <li><a href={`#/kalendar/${id}`}><CalendarDays size={20} aria-hidden /><strong className="grow">Kalendár</strong><ChevronRight size={18} aria-hidden /></a></li>
        <li><a href={`#/statistiky/${id}`}><ChartNoAxesColumn size={20} aria-hidden /><strong className="grow">Grafy a štatistiky</strong><ChevronRight size={18} aria-hidden /></a></li>
        <li><a href={`#/dennik/${id}`}><NotebookPen size={20} aria-hidden /><strong className="grow">Denník</strong><ChevronRight size={18} aria-hidden /></a></li>
      </ul>
      <Section title="Prehľad">
        <dl className="table">
          {abst ? <>
            <Row k="Aktuálna séria" v={daysText(run.current)} />
            <Row k="Najdlhšia séria" v={daysText(run.longest)} />
            <Row k="Potvrdené čisté dni" v={formatExact(st.zeroDays)} />
            <Row k="Dni s relapsom" v={formatExact(st.consumedDays)} />
            <Row k="Abstinencia" v={st.abstinencePct ? formatPercent(st.abstinencePct, 1) : '–'} note={`${st.zeroDays} čistých z ${st.recordedDays} zaznamenaných dní`} />
          </> : <>
            <Row k="Východisko" v={sub.baseline ? showAmount(sub.baseline) : 'nenastavené'} />
            <Row k="Dnešný cieľ" v={target ? showAmount(target) : 'nenastavený'} />
            {upcoming.map((t) => <Row key={t.from} k={`Cieľ od ${formatDateNumeric(t.from)}`} v={t.value ? formatAmount(t.value, t.unit, true) : 'bez cieľa'} />)}
            {sub.targetDate && <Row k="Cieľ dosiahnuť do" v={formatDate(sub.targetDate)} />}
            <Row k="Denný priemer" v={st.dailyAvg ? formatAmount(st.dailyAvg, st.unit) : '–'} note={`z ${st.measuredDays} dní so známym množstvom`} />
            <Row k="Splnený cieľ" v={st.targetDays ? `${st.targetMetDays} z ${st.targetDays} dní` : '–'} />
          </>}
        </dl>
      </Section>
      {money && <Section title="Odhad úspor">
        <dl className="table">
          <Row k="Spolu" v={formatMoney(money.total, currency)} />
          <Row k="Tento mesiac" v={formatMoney(money.month, currency)} />
          <Row k="Tento rok" v={formatMoney(money.year, currency)} />
        </dl>
        <p className="hint">{abst ? `Odhad: potvrdené čisté dni (${money.countedDays}) × ${formatMoney(sub.dailySpend!, currency)}.` : `Odhad: ${formatMoney(sub.dailySpend!, currency)} za deň mínus skutočné náklady podľa cien v záznamoch, spolu ${daysText(money.countedDays)}.`}{money.skippedDays > 0 && ` Vynechané dni bez ceny: ${money.skippedDays}.`}</p>
      </Section>}
      <Milestones sub={sub} />
      {recent.length > 0 && <Section title="Posledné záznamy"><ul className="entries boxed">{recent.map((e) => <EntryRow key={e.id} entry={e} showDate={formatDateNumeric(e.localDate)} />)}</ul></Section>}
      <Section title="Správa látky">
        <div className="stack">
          {sub.status === 'active' && <button className="btn" onClick={() => attempt(() => setArchived(id, true), 'Presunuté do archívu').then((ok) => ok && go('/latky', true))}><Archive size={18} aria-hidden />Archivovať</button>}
          <button className="btn ghost-danger" onClick={remove}><Trash2 size={18} aria-hidden />Zmazať látku</button>
        </div>
      </Section>
    </Page>
  );
}

const Row = ({ k, v, note }: { k: string; v: string; note?: string }) => <div><dt>{k}{note && <small>{note}</small>}</dt><dd>{v}</dd></div>;

function Milestones({ sub }: { sub: Substance }) {
  const data = useStore((s) => s.data);
  const today = useToday();
  const days = daysOf(data, sub.id);
  const sober = soberMilestones(days, today);
  const red = reductionMilestones(sub, days);
  const abst = sub.trackingMode === 'abstinence';
  // Po prepnutí režimu ostávajú viditeľné aj úspechy z toho druhého, vždy oddelene.
  const showSober = abst || sober.some((m) => m.achievedOn);
  const showRed = !abst || red.some((m) => m.achievedOn);
  return (
    <>
      {showSober && <Section title="Míľniky abstinencie"><ul className="milestones">{(abst ? sober : sober.filter((m) => m.achievedOn)).map((m) => (
        <li key={m.days} className={m.achievedOn ? 'got' : ''}><span className="dot" aria-hidden /><strong>{m.label}</strong><span className="muted">{m.achievedOn ? `dosiahnuté ${formatDateNumeric(m.achievedOn)}` : `ešte ${daysText(m.remaining)}`}</span></li>
      ))}</ul></Section>}
      {showRed && <Section title="Míľniky znižovania">
        {red.length ? <ul className="milestones red">{(abst ? red.filter((m) => m.achievedOn) : red).map((m) => (
          <li key={m.key} className={m.achievedOn ? 'got' : ''}><span className="dot" aria-hidden /><strong>{m.label}</strong><span className="muted">{m.achievedOn ? `dosiahnuté ${formatDateNumeric(m.achievedOn)}` : `priemer do ${formatAmount(m.limit, m.unit)}`}</span></li>
        ))}</ul> : <p className="muted">Nastav východiskovú spotrebu alebo vlastný míľnik v úprave látky.</p>}
        <p className="hint">Míľnik platí, keď ho splní priemer za 7 dní, z ktorých sú aspoň {REDUCTION_MIN_DAYS} zaznamenané.</p>
      </Section>}
    </>
  );
}
