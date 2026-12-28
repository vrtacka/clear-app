import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useState } from 'react';
import { formatDate, monthGrid, MONTHS, parts, shiftMonth, WEEKDAYS, WEEKDAYS_SHORT } from '../domain/dates';
import { dayAmount, dayState, getDay, type DayState } from '../domain/days';
import { formatAmount, formatNumber } from '../domain/format';
import { unitLabel } from '../domain/units';
import { activeSubstances, daysOf, useStore } from '../state/store';
import { stateLabel } from '../ui/actions';
import { Empty, openSheet, Page, useToday } from '../ui/ui';
import { SubstanceIcon } from '../ui/icons';
import { go } from '../router';

const GLYPH: Record<DayState, string> = { sober: '✓', relapse: '✕', consumed: '•', over: '↑', none: '' };

export function SubstanceTabs({ value, base, all }: { value: string | undefined; base: string; all?: boolean }) {
  const data = useStore((s) => s.data);
  const chosen = data.substances.find((s) => s.id === value);
  const list = activeSubstances(data);
  if (chosen?.status === 'archived') list.push(chosen);
  return (
    <nav className="chips scroll" aria-label="Výber látky">
      {all && <button aria-pressed={!value} onClick={() => go(base, true)}>Všetky</button>}
      {list.map((s) => <button key={s.id} aria-pressed={s.id === value} onClick={() => go(`${base}/${s.id}`, true)}><SubstanceIcon name={s.icon} size={17} />{s.name}</button>)}
    </nav>
  );
}

export function Calendar({ id }: { id?: string }) {
  const data = useStore((s) => s.data);
  const today = useToday();
  const now = parts(today);
  const [{ y, m }, setMonth] = useState({ y: now.y, m: now.m });
  const active = activeSubstances(data);
  const sub = data.substances.find((s) => s.id === id);
  if (!active.length && !sub) return <Page title="Kalendár"><Empty title="Kalendár čaká na prvú látku" action={<a className="btn primary" href="#/latky/nova">Pridať látku</a>} /></Page>;

  const shift = (by: number) => {
    const n = shiftMonth(y, m, by);
    if (n.y >= 1900 && n.y <= 2200) setMonth(n);
  };
  const cells = monthGrid(y, m);
  const states: DayState[] = !sub ? ['sober', 'relapse', 'consumed', 'over', 'none'] : sub.trackingMode === 'abstinence' ? ['sober', 'relapse', 'none'] : ['sober', 'consumed', 'over', 'none'];
  const names: Record<DayState, string> = { sober: sub?.trackingMode === 'reduction' ? 'Potvrdená nula' : 'Čistý deň', relapse: 'Relaps', consumed: 'Spotreba', over: 'Nad cieľom', none: 'Bez záznamu' };
  return (
    <Page title="Kalendár">
      <SubstanceTabs value={sub?.id} base="/kalendar" all />
      <section className="panel calendar">
        <div className="cal-nav">
          <button className="icon-btn" aria-label="Predchádzajúci rok" onClick={() => shift(-12)}><ChevronsLeft size={20} /></button>
          <button className="icon-btn" aria-label="Predchádzajúci mesiac" onClick={() => shift(-1)}><ChevronLeft size={20} /></button>
          <h2 aria-live="polite">{MONTHS[m - 1]} {y}</h2>
          <button className="icon-btn" aria-label="Nasledujúci mesiac" onClick={() => shift(1)}><ChevronRight size={20} /></button>
          <button className="icon-btn" aria-label="Nasledujúci rok" onClick={() => shift(12)}><ChevronsRight size={20} /></button>
        </div>
        <div className="cal-grid head" aria-hidden>{WEEKDAYS_SHORT.map((d, i) => <abbr key={d} title={WEEKDAYS[i]}>{d}</abbr>)}</div>
        <div className="cal-grid">
          {cells.map((date, i) => {
            if (!date) return <span key={`x${i}`} />;
            const future = date > today;
            const d = parts(date).d;
            const cls = date === today ? 'cell today' : 'cell';
            if (!sub) return (
              <button key={date} className={`${cls} multi`} disabled={future} aria-label={formatDate(date)} onClick={() => openSheet({ type: 'overview', date })}>
                <span>{d}</span><span className="mini">{active.slice(0, 6).map((s) => { const st = dayState(getDay(daysOf(data, s.id), date), s); return st === 'none' ? null : <i key={s.id} className={`dot ${st}`} />; })}</span>
              </button>
            );
            const day = getDay(daysOf(data, sub.id), date);
            const st = dayState(day, sub);
            const { value } = dayAmount(day, sub.displayUnit);
            const text = sub.trackingMode === 'reduction' && value && st !== 'sober' ? `${formatNumber(value, value.gte(100) ? 0 : 1)}${st === 'over' ? '↑' : ''}` : GLYPH[st];
            return (
              <button key={date} className={`${cls} ${st}`} disabled={future} onClick={() => openSheet({ type: 'day', substanceId: sub.id, date })}
                aria-label={`${formatDate(date)}: ${stateLabel(st, sub)}${value && st !== 'sober' ? `, ${formatAmount(value, sub.displayUnit)}` : ''}${date === today ? ', dnes' : ''}`}>
                <span>{d}</span><small>{text}</small>
              </button>
            );
          })}
        </div>
        <ul className="legend">{states.map((s) => <li key={s}><span className={`dot ${s}`} aria-hidden />{names[s]}</li>)}</ul>
        {sub?.trackingMode === 'reduction' && <p className="hint">Čísla pod dňom sú denný súčet v {unitLabel(sub.displayUnit)}.</p>}
        {(y !== now.y || m !== now.m) && <button className="btn small" onClick={() => setMonth({ y: now.y, m: now.m })}>Späť na dnešok</button>}
      </section>
      {sub && <button className="btn" onClick={() => openSheet({ type: 'fill', substanceId: sub.id })}>Doplniť dni bez záznamu</button>}
    </Page>
  );
}
