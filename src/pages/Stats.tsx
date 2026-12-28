import { useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { addDays, diffDays, formatDate, formatDateNumeric, formatDateShort, isValidDate, MONTHS, parts, WEEKDAYS, weekday } from '../domain/dates';
import { getDay, trackingStart, type DayMap } from '../domain/days';
import { daysText, formatAmount, formatExact, formatFormula, formatMoney, formatNumber, formatPercent, plural } from '../domain/format';
import { savings } from '../domain/savings';
import { buckets, changeVsPrevious, dailySeries, periodRange, periodStats, PERIODS, streaks, TREND_MIN_DAYS, usedUnits, type DailyPoint, type Period } from '../domain/stats';
import { areCompatible, compatibleUnits, unitLabel } from '../domain/units';
import type { Substance } from '../domain/types';
import { activeSubstances, daysOf, useStore } from '../state/store';
import { Empty, Field, openSheet, Page, Section, Segmented, useToday } from '../ui/ui';
import { SubstanceTabs } from './Calendar';

type Range = Period | 'custom';
const MAX_DAILY = 400;
const LABEL: Record<string, string> = { 7: '7 dní', 30: '30 dní', 90: '90 dní', 365: '365 dní', all: 'Všetko', custom: 'Vlastné' };

export default function Stats({ id }: { id?: string }) {
  const data = useStore((s) => s.data);
  const active = activeSubstances(data);
  const sub = data.substances.find((s) => s.id === id) ?? active[0];
  if (!sub) return <Page title="Štatistiky"><Empty title="Štatistiky čakajú na prvú látku" action={<a className="btn primary" href="#/latky/nova">Pridať látku</a>} /></Page>;
  return <Page title="Štatistiky"><SubstanceTabs value={sub.id} base="/statistiky" /><SubstanceStats key={sub.id} sub={sub} /></Page>;
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width)));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

function SubstanceStats({ sub }: { sub: Substance }) {
  const data = useStore((s) => s.data);
  const currency = useStore((s) => s.settings.currency);
  const today = useToday();
  const days = daysOf(data, sub.id);
  const start = trackingStart(sub.startDate, days);
  const [range, setRange] = useState<Range>(30);
  const [custom, setCustom] = useState({ from: addDays(today, -29), to: today });
  const [unit, setUnit] = useState(sub.displayUnit);
  const [bucket, setBucket] = useState<'week' | 'month' | 'pct'>('week');

  const customOk = isValidDate(custom.from) && isValidDate(custom.to) && custom.from <= custom.to && custom.to <= today;
  const wanted = range === 'custom' ? (customOk ? custom : periodRange(30, start, today)) : periodRange(range, start, today);
  // Dni pred začiatkom sledovania nie sú „chýbajúce“, preto sa do grafu nekreslia.
  const from = wanted.from < start && start <= wanted.to ? start : wanted.from;
  const { to } = wanted;
  const st = periodStats(sub, days, from, to, unit, today);
  const change = changeVsPrevious(sub, days, wanted.from, to, unit, today);
  const run = streaks(days, today);
  const units = usedUnits(sub, days);
  const options = [...new Set(units.flatMap(compatibleUnits))];
  const other = units.filter((u) => !areCompatible(u, unit));
  const abst = sub.trackingMode === 'abstinence';
  const money = savings(sub, days, today);
  const span = diffDays(from, to) + 1;
  const amt = (v: Parameters<typeof formatAmount>[0] | null | undefined) => (v == null ? '–' : formatAmount(v, unit));

  return (
    <>
      <div className="filters">
        <div className="scroll"><Segmented<Range> label="Obdobie" value={range} onChange={setRange} options={[...PERIODS, 'custom' as const].map((p) => ({ value: p, label: LABEL[p]! }))} /></div>
        {options.length > 1 && <label className="inline">Jednotka <select value={unit} onChange={(e) => setUnit(e.target.value)}>{options.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}</select></label>}
      </div>
      {range === 'custom' && <div className="pair even">
        <Field label="Od" error={!customOk && 'Skontroluj rozsah dátumov.'}><input type="date" max={today} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></Field>
        <Field label="Do"><input type="date" max={today} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></Field>
      </div>}

      <section className="panel chart-panel">
        <div className="section-head"><h2>{span > MAX_DAILY ? 'Priemerná denná spotreba po týždňoch' : 'Denná spotreba'}</h2><span className="muted">{unitLabel(unit)}</span></div>
        {st.recordedDays === 0 ? <p className="chart-empty">V tomto období nie je žiadny záznam.</p>
          : st.measuredDays === 0 ? <p className="chart-empty">V tomto období nie je množstvo v jednotke {unitLabel(unit)}.</p>
            : span > MAX_DAILY ? <><p className="hint">Pri viac ako {MAX_DAILY} dňoch graf ukazuje týždenné priemery. Jednotlivé dni uvidíš v kratšom období.</p><BucketChart sub={sub} days={days} from={from} to={to} unit={unit} by="week" /></>
              : <DailyChart sub={sub} days={days} points={dailySeries(sub, days, from, to, unit)} unit={unit} />}
        {(st.unknownAmountDays > 0 || st.excludedEntries > 0) && (
          <p className="hint">{st.unknownAmountDays > 0 && `${daysText(st.unknownAmountDays)} so spotrebou bez známeho množstva v ${unitLabel(unit)}. `}{st.excludedEntries > 0 && `${st.excludedEntries} ${plural(st.excludedEntries, 'záznam', 'záznamy', 'záznamov')} v inej jednotke (${other.map(unitLabel).join(', ')}) sa nedá prepočítať a v súčte nie je.`}</p>
        )}
      </section>

      <Section title="Za zvolené obdobie">
        <p className="muted">{formatDate(from)} – {formatDate(to)}</p>
        <dl className="table">
          <Row k="Celková spotreba" v={st.measuredDays ? amt(st.total) : '–'} />
          <Row k="Denný priemer" v={amt(st.dailyAvg)} note={`súčet delený počtom dní so známym množstvom (${st.measuredDays})`} />
          <Row k="Týždenný priemer" v={amt(st.weeklyAvg)} note="denný priemer × 7" />
          <Row k="Mesačný priemer" v={amt(st.monthlyAvg)} note="denný priemer × 30" />
          <Row k="Najviac za deň" v={amt(st.max?.value)} note={st.max ? formatDateNumeric(st.max.date) : undefined} />
          <Row k="Najmenej za deň" v={amt(st.min?.value)} note={st.min ? `${formatDateNumeric(st.min.date)}, len zaznamenané dni` : undefined} />
          <Row k={st.reductionPct?.lt(0) ? 'Zvýšenie oproti východisku' : 'Zníženie oproti východisku'} v={st.reductionPct ? formatPercent(st.reductionPct.abs(), 1) : '–'} note={st.baseline ? `denný priemer oproti ${formatAmount(st.baseline, unit)}` : 'nastav východiskovú spotrebu'} />
          <Row k="Zmena oproti predchádzajúcemu obdobiu" v={range === 'all' ? '–' : signed(change.pct)} note={range === 'all' ? 'pri celej histórii niet s čím porovnať' : `priemer ${formatDateShort(change.previous.from < addDays(wanted.from, -1) ? change.previous.from : addDays(wanted.from, -1))} – ${formatDateNumeric(addDays(wanted.from, -1))}: ${amt(change.previous.dailyAvg)}`} />
          {st.targetDays > 0 && <Row k="Splnený cieľ" v={`${st.targetMetDays} z ${st.targetDays} dní`} note="podľa cieľa platného v daný deň" />}
          <Row k="Zaznamenané dni" v={formatExact(st.recordedDays)} />
          <Row k="Dni bez záznamu" v={formatExact(st.unrecordedDays)} note="do priemerov ani percent nevstupujú" />
          <Row k="Potvrdené dni s nulou" v={formatExact(st.zeroDays)} />
          {abst && <Row k="Dni s relapsom" v={formatExact(st.consumedDays)} />}
          <Row k={abst ? 'Percento abstinencie' : 'Podiel dní s nulou'} v={st.abstinencePct ? formatPercent(st.abstinencePct, 1) : '–'} note={`${st.zeroDays} z ${st.recordedDays} zaznamenaných dní`} />
        </dl>
      </Section>

      <section className="panel chart-panel">
        <Segmented label="Priemery" value={bucket} onChange={setBucket} options={[{ value: 'week', label: 'Týždne' }, { value: 'month', label: 'Mesiace' }, { value: 'pct', label: 'Zníženie %' }]} />
        <h2>{bucket === 'pct' ? 'Zmena oproti východisku po týždňoch' : 'Priemerná denná spotreba'}</h2>
        {bucket === 'pct' && !st.baseline ? <p className="chart-empty">Nastav východiskovú spotrebu v úprave látky.</p>
          : st.measuredDays === 0 ? <p className="chart-empty">Zatiaľ niet čo spriemerovať.</p>
            : <BucketChart sub={sub} days={days} from={from} to={to} unit={unit} by={bucket === 'month' ? 'month' : 'week'} pct={bucket === 'pct'} />}
        <p className="hint">{bucket === 'pct' ? 'Nad nulou je zníženie, pod nulou zvýšenie.' : 'Priemer len zo zaznamenaných dní daného úseku.'}</p>
      </section>

      <Section title="Porovnanie období">
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Obdobie</th><th scope="col">Denný priemer</th><th scope="col">Zmena</th><th scope="col">Dni</th></tr></thead>
          <tbody>{PERIODS.map((p) => {
            const r = periodRange(p, start, today);
            const s = periodStats(sub, days, r.from, r.to, unit, today);
            return <tr key={p}><th scope="row">{LABEL[p]}</th><td>{amt(s.dailyAvg)}</td><td>{p === 'all' ? '–' : signed(changeVsPrevious(sub, days, r.from, r.to, unit, today).pct)}</td><td>{s.measuredDays}</td></tr>;
          })}</tbody>
        </table></div>
        <p className="hint">Zmena porovnáva denný priemer s rovnako dlhým obdobím predtým. Dni = počet dní, z ktorých je priemer.</p>
      </Section>

      <Section title="Série a úspory">
        <dl className="table">
          <Row k="Aktuálna séria dní s nulou" v={daysText(run.current)} />
          <Row k="Najdlhšia séria dní s nulou" v={daysText(run.longest)} />
          {money && <><Row k="Odhad úspor spolu" v={formatMoney(money.total, currency)} /><Row k="Odhad za tento mesiac" v={formatMoney(money.month, currency)} /><Row k="Odhad za tento rok" v={formatMoney(money.year, currency)} /></>}
        </dl>
      </Section>
    </>
  );
}

const signed = (pct: { gt(n: number): boolean } & Parameters<typeof formatPercent>[0] | null) => (pct ? `${pct.gt(0) ? '+' : ''}${formatPercent(pct, 1)}` : '–');
const Row = ({ k, v, note }: { k: string; v: string; note?: string }) => <div><dt>{k}{note && <small>{note}</small>}</dt><dd>{v}</dd></div>;

const HEIGHT = 250;
const axis = { stroke: 'var(--line)', tick: { fill: 'var(--muted)', fontSize: 12 }, tickLine: false } as const;
const tickNumber = (v: number) => formatNumber(v);

function DayBar(props: unknown) {
  const { x, y, width, height, payload } = props as { x: number; y: number; width: number; height: number; payload: DailyPoint };
  if (payload.value === null) return null;
  // Potvrdená nula nemá výšku, preto ju ukazuje zelená bodka na osi.
  if (payload.value === 0) return <circle cx={x + width / 2} cy={y - 3} r={Math.min(4, Math.max(2, width / 2))} fill="var(--good)" />;
  const r = Math.min(4, width / 2, height);
  return <path d={`M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`} fill={payload.over ? 'var(--warn)' : 'var(--accent)'} />;
}

function DailyChart({ sub, days, points, unit }: { sub: Substance; days: DayMap; points: DailyPoint[]; unit: string }) {
  const [box, width] = useWidth();
  const scroller = useRef<HTMLDivElement>(null);
  const plot = Math.max(width - 44, points.length * 7);
  const has = (k: 'avg7' | 'target' | 'baseline') => points.some((p) => p[k] !== null);
  const top = Math.max(...points.flatMap((p) => [p.value ?? 0, p.target ?? 0, p.baseline ?? 0])) || 1;
  const scale = niceScale(top);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [plot, points.length]);
  const chart = { data: points, height: HEIGHT, margin: { top: 12, right: 6, bottom: 0, left: 6 } };
  return (
    <>
      <div ref={box} className="chart" role="img" aria-label={`Denná spotreba látky ${sub.name}. Presné hodnoty sú v tabuľke pod grafom.`}>
        {width > 0 && <>
          {/* Os Y stojí, samotný graf sa pri dlhších obdobiach posúva. */}
          <div className="y-axis" aria-hidden>{scale.ticks.map((t) => <span key={t} style={{ bottom: 30 + (t / scale.max) * (HEIGHT - 42) }}>{tickNumber(t)}</span>)}</div>
          <div className="chart-scroll" ref={scroller}>
            <ComposedChart width={plot} {...chart}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="date" {...axis} tickFormatter={formatDateShort} minTickGap={26} height={30} />
              <YAxis hide domain={[0, scale.max]} ticks={scale.ticks} />
              <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--hover)' }} content={(p) => <Tip point={p.active ? (p.payload?.[0]?.payload as DailyPoint | undefined) : undefined} days={days} unit={unit} />} />
              <Bar dataKey="value" shape={DayBar} maxBarSize={22} isAnimationActive={false} minPointSize={0} />
              {has('baseline') && <Line dataKey="baseline" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="2 4" dot={false} activeDot={false} isAnimationActive={false} />}
              {has('target') && <Line dataKey="target" type="stepAfter" stroke="var(--target)" strokeWidth={2} strokeDasharray="7 4" dot={false} activeDot={false} isAnimationActive={false} />}
              {has('avg7') && <Line dataKey="avg7" stroke="var(--text)" strokeWidth={2} dot={false} activeDot={false} connectNulls={false} isAnimationActive={false} />}
            </ComposedChart>
          </div>
        </>}
      </div>
      <ul className="legend chart-legend">
        <li><span className="key bar" />Denný súčet</li>
        {points.some((p) => p.over) && <li><span className="key bar over" />Nad cieľom</li>}
        {points.some((p) => p.confirmedZero) && <li><span className="dot sober" />Potvrdená nula</li>}
        {has('avg7') && <li><span className="key line" />Trend, 7-dňový priemer</li>}
        {has('target') && <li><span className="key target" />Cieľ</li>}
        {has('baseline') && <li><span className="key base" />Východisko</li>}
      </ul>
      <p className="hint">Prázdne miesto znamená deň bez záznamu, nie nulu.{has('avg7') && ` Trend sa počíta len z dní s údajmi, najmenej z ${TREND_MIN_DAYS}.`}</p>
      <details><summary>Hodnoty v tabuľke</summary><div className="table-scroll tall"><table><thead><tr><th scope="col">Deň</th><th scope="col">Súčet</th><th scope="col">Záznamy</th></tr></thead>
        <tbody>{points.filter((p) => p.value !== null || p.unknown).reverse().map((p) => <tr key={p.date}><th scope="row"><button className="link" onClick={() => openSheet({ type: 'day', substanceId: sub.id, date: p.date })}>{formatDateNumeric(p.date)}</button></th><td>{p.value === null ? 'neznáme' : formatAmount(p.value, unit)}</td><td>{p.events}</td></tr>)}</tbody></table></div></details>
    </>
  );
}

function niceScale(max: number) {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
  const n = Math.ceil(max / step - 1e-9);
  return { max: step * n, ticks: Array.from({ length: n + 1 }, (_, i) => Number((i * step).toPrecision(12))) };
}

function Tip({ point, days, unit }: { point: DailyPoint | undefined; days: DayMap; unit: string }) {
  if (!point) return null;
  const day = getDay(days, point.date);
  return (
    <div className="tip">
      <span>{WEEKDAYS[weekday(point.date)]} {formatDate(point.date)}</span>
      <strong>{point.value !== null ? formatAmount(point.value, unit) : point.unknown ? 'Neznáme množstvo' : 'Bez záznamu'}</strong>
      {point.confirmedZero && <span>potvrdená nula</span>}
      {point.events > 0 && <span>{point.events} {plural(point.events, 'záznam', 'záznamy', 'záznamov')}</span>}
      {day.entries.slice(0, 4).map((e) => <span key={e.id}>{e.time} {formatFormula(e)}</span>)}
      {day.entries.length > 4 && <span>a ďalšie: {day.entries.length - 4}</span>}
      {point.target !== null && <span>cieľ {formatAmount(point.target, unit)}</span>}
    </div>
  );
}

function BucketChart({ sub, days, from, to, unit, by, pct }: { sub: Substance; days: DayMap; from: string; to: string; unit: string; by: 'week' | 'month'; pct?: boolean }) {
  const [box, width] = useWidth();
  const list = buckets(sub, days, from, to, unit, by).map((b) => ({ ...b, value: (pct ? b.reductionPct : b.avg)?.toNumber() ?? null }));
  const name = (key: string) => (by === 'month' ? `${MONTHS[parts(key).m - 1]!.slice(0, 3)} ${String(parts(key).y).slice(2)}` : formatDateShort(key));
  return (
    <div ref={box} className="chart" role="img" aria-label={`Stĺpcový graf: ${by === 'month' ? 'mesiace' : 'týždne'}`}>
      {width > 0 && (
        <BarChart width={width} height={210} data={list} margin={{ top: 10, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="key" {...axis} tickFormatter={name} minTickGap={18} />
          <YAxis {...axis} width={44} axisLine={false} tickFormatter={tickNumber} />
          {pct && <ReferenceLine y={0} stroke="var(--muted)" />}
          <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--hover)' }} content={(p) => {
            const b = p.active ? (p.payload?.[0]?.payload as (typeof list)[number] | undefined) : undefined;
            return b ? <div className="tip"><span>{by === 'month' ? `${MONTHS[parts(b.key).m - 1]} ${parts(b.key).y}` : `${formatDateShort(b.key)} – ${formatDateNumeric(b.to)}`}</span>
              <strong>{b.value === null ? 'Bez záznamu' : pct ? formatPercent(b.value, 1) : formatAmount(b.value, unit)}</strong><span>zaznamenané dni: {b.measuredDays}</span></div> : null;
          }} />
          <Bar dataKey="value" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
        </BarChart>
      )}
    </div>
  );
}
