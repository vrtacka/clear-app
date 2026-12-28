import { describe, expect, it } from 'vitest';
import { addDays, eachDay } from '../../src/domain/dates';
import { buildDays, currentStreak, dayState, getDay, longestStreak, missingDays, targetOn } from '../../src/domain/days';
import { nextSoberMilestone, reductionMilestones, soberMilestones } from '../../src/domain/milestones';
import { savings } from '../../src/domain/savings';
import { buckets, changeVsPrevious, dailySeries, periodStats, usedUnits } from '../../src/domain/stats';
import { days, entry, mark, sub } from './helpers';

const soberRange = (from: string, to: string) => [...eachDay(from, to)].map((d) => mark(d));
const T = '2026-01-10';

describe('abstinencia', () => {
  const s = sub({ trackingMode: 'abstinence' });
  it('potvrdená nula = čistý, spotreba = relaps, nič = bez záznamu', () => {
    const d = days([entry('2026-01-02', '1')], [mark('2026-01-01'), mark('2026-01-04', 'relapse')]);
    expect(['01', '02', '03', '04'].map((x) => dayState(getDay(d, `2026-01-${x}`), s))).toEqual(['sober', 'relapse', 'none', 'relapse']);
  });
  it('záznam spotreby má prednosť pred značkou čistého dňa', () => {
    expect(dayState(getDay(days([entry(T, '1')], [mark(T)]), T), s)).toBe('relapse');
  });
  it('relaps jednej látky neovplyvní druhú', () => {
    const marks = [...soberRange('2026-01-01', T), ...soberRange('2026-01-01', '2026-01-09').map((m) => ({ ...m, substanceId: 's2' }))];
    const all = buildDays([entry(T, '1', { substanceId: 's2' })], marks);
    expect(currentStreak(all.get('s1')!, T)).toBe(10);
    expect(currentStreak(all.get('s2')!, T)).toBe(0);
  });
  it('neukončený dnešok sériu neruší, chýbajúci minulý deň áno', () => {
    expect(currentStreak(days([], soberRange('2026-01-05', '2026-01-09')), T)).toBe(5);
    expect(currentStreak(days([], soberRange('2026-01-05', '2026-01-08')), T)).toBe(0);
  });
  it('spätná úprava prepočíta sériu a najdlhšia séria ostane správna', () => {
    const marks = soberRange('2026-01-01', T);
    expect(longestStreak(days([], marks))).toBe(10);
    const edited = days([entry('2026-01-07', '1')], marks);
    expect(currentStreak(edited, T)).toBe(3);
    expect(longestStreak(edited)).toBe(6);
  });
  it('percento abstinencie počíta len zaznamenané dni', () => {
    const st = periodStats(s, days([entry('2026-01-04', '1')], soberRange('2026-01-01', '2026-01-03')), '2026-01-01', T, 'mg', T);
    expect(st.abstinencePct!.toNumber()).toBe(75);
    expect([st.recordedDays, st.unrecordedDays]).toEqual([4, 5]);
  });
  it('míľniky prežijú neskorší relaps', () => {
    const d = days([entry('2026-01-08', '1')], soberRange('2026-01-01', '2026-01-07'));
    const m = soberMilestones(d, T);
    expect(m.find((x) => x.days === 7)!.achievedOn).toBe('2026-01-07');
    expect(m.find((x) => x.days === 14)!.achievedOn).toBeNull();
    expect(nextSoberMilestone(d, T)!.days).toBe(1);
  });
  it('chýbajúce dni nezahŕňajú dnešok', () => {
    expect(missingDays('2026-01-08', days([], []), T)).toEqual(['2026-01-08', '2026-01-09']);
    expect(missingDays('2026-02-01', new Map(), T)).toEqual([]);
  });
});

describe('znižovanie', () => {
  const s = sub({ targets: [{ from: '2026-01-01', value: '40', unit: 'mg' }, { from: '2026-01-05', value: '0.02', unit: 'g' }] });
  it('spotreba nie je relaps; cieľ sa posudzuje podľa verzie platnej v daný deň', () => {
    const d = days([entry('2026-01-04', '8'), entry('2026-01-05', '8'), entry('2026-01-06', '5')]);
    expect(['04', '05', '06'].map((x) => dayState(getDay(d, `2026-01-${x}`), s))).toEqual(['consumed', 'over', 'consumed']);
    expect(targetOn(s.targets, '2026-01-04')).toEqual({ value: '40', unit: 'mg' });
    expect(targetOn(s.targets, '2025-12-31')).toBeNull();
  });
  it('priemery, extrémy a percentá bez chýbajúcich dní', () => {
    const d = days([entry('2026-01-01', '10'), entry('2026-01-03', '5')], [mark('2026-01-04')]);
    const st = periodStats(s, d, '2026-01-01', T, 'mg', T);
    expect(st.total.toNumber()).toBe(60);
    expect([st.measuredDays, st.unrecordedDays, st.zeroDays]).toEqual([3, 6, 1]);
    expect(st.dailyAvg!.toNumber()).toBe(20);
    expect(st.weeklyAvg!.toNumber()).toBe(140);
    expect(st.monthlyAvg!.toNumber()).toBe(600);
    expect([st.max!.value.toNumber(), st.min!.value.toNumber()]).toEqual([40, 0]);
    expect(st.reductionPct!.toNumber()).toBe(50);
    expect([st.targetDays, st.targetMetDays]).toEqual([3, 3]);
  });
  it('zvýšenie nad východisko je záporné zníženie', () => {
    expect(periodStats(s, days([entry(T, '15')]), T, T, 'mg', T).reductionPct!.toNumber()).toBe(-50);
  });
  it('graf: chýbajúci deň je null, potvrdená nula je 0', () => {
    const p = dailySeries(s, days([entry('2026-01-01', '10')], [mark('2026-01-03')]), '2026-01-01', '2026-01-04', 'mg');
    expect(p.map((x) => x.value)).toEqual([40, null, 0, null]);
    expect(p.map((x) => x.avg7)).toEqual([null, null, null, null]);
  });
  it('nezlučiteľné jednotky sa nemiešajú', () => {
    const d = days([entry(T, '10'), entry(T, '2', { mode: 'direct', quantityUnit: 'ml' }), entry('2026-01-09', '3', { mode: 'direct', quantityUnit: 'ml' })]);
    const st = periodStats(s, d, '2026-01-01', T, 'mg', T);
    expect([st.total.toNumber(), st.excludedEntries, st.unknownAmountDays, st.measuredDays]).toEqual([40, 2, 1, 1]);
    expect(usedUnits(s, d)).toEqual(['mg', 'ml']);
  });
  it('relaps bez množstva sa nezapočíta ako nula', () => {
    const st = periodStats(s, days([entry('2026-01-09', '10')], [mark(T, 'relapse')]), '2026-01-09', T, 'mg', T);
    expect([st.dailyAvg!.toNumber(), st.unknownAmountDays]).toEqual([40, 1]);
  });
  it('porovnanie s predchádzajúcim obdobím', () => {
    const d = days([entry('2026-01-02', '10'), entry('2026-01-09', '5')]);
    expect(changeVsPrevious(s, d, '2026-01-04', T, 'mg', T).pct!.toNumber()).toBe(-50);
    expect(changeVsPrevious(s, days([entry(T, '1')]), '2026-01-04', T, 'mg', T).pct).toBeNull();
  });
  it('týždenné a mesačné priemery', () => {
    const d = days([entry('2026-01-30', '10'), entry('2026-02-01', '5')], [mark('2026-02-02')]);
    const week = buckets(s, d, '2026-01-26', '2026-02-08', 'mg', 'week');
    expect(week.map((b) => [b.key, b.avg!.toNumber(), b.measuredDays])).toEqual([['2026-01-26', 30, 2], ['2026-02-02', 0, 1]]);
    expect(buckets(s, d, '2026-01-01', '2026-02-28', 'mg', 'month').map((b) => b.avg!.toNumber())).toEqual([40, 10]);
  });
  it('míľniky potrebujú aspoň 4 zaznamenané dni zo 7', () => {
    const few = days([1, 2, 3].map((i) => entry(`2026-01-0${i}`, '5')));
    expect(reductionMilestones(s, few).every((m) => !m.achievedOn)).toBe(true);
    const ok = reductionMilestones(sub({ customMilestones: [{ value: '10', unit: 'mg' }] }), days([1, 2, 3, 4].map((i) => entry(`2026-01-0${i}`, '5'))));
    expect(ok.map((m) => [m.key, m.achievedOn])).toEqual([['p10', '2026-01-04'], ['p25', '2026-01-04'], ['p50', '2026-01-04'], ['c0', null]]);
  });
  it('prepnutie režimu nemení záznamy ani dosiahnuté míľniky', () => {
    const d = days([entry('2026-01-08', '1')], soberRange('2026-01-01', '2026-01-07'));
    const before = JSON.stringify([...d]);
    expect(dayState(getDay(d, '2026-01-08'), sub({ trackingMode: 'abstinence' }))).toBe('relapse');
    expect(dayState(getDay(d, '2026-01-08'), sub({ trackingMode: 'reduction' }))).toBe('consumed');
    expect(JSON.stringify([...d])).toBe(before);
    expect(soberMilestones(d, T)[2]!.achievedOn).toBe('2026-01-07');
  });
});

describe('historické snímky dávky', () => {
  it('zmena sily produktu nezmení staré záznamy', () => {
    const old = entry('2026-01-01', '10');
    const changed = sub({ dosePerUnit: '6' });
    const fresh = entry('2026-01-02', '10', { dosePerUnit: changed.dosePerUnit });
    const p = dailySeries(changed, days([old, fresh]), '2026-01-01', '2026-01-02', 'mg');
    expect(p.map((x) => x.value)).toEqual([40, 60]);
  });
});

describe('odhad úspor', () => {
  it('abstinencia: len potvrdené dni', () => {
    const r = savings(sub({ trackingMode: 'abstinence', dailySpend: '5.10' }), days([entry('2026-01-04', '1')], soberRange('2025-12-31', '2026-01-02')), T)!;
    expect([r.total.toString(), r.year.toString(), r.month.toString(), r.countedDays]).toEqual(['15.3', '10.2', '10.2', 3]);
  });
  it('znižovanie: rozdiel oproti cenám v záznamoch, dni bez ceny sa vynechajú', () => {
    const d = days([entry('2026-01-01', '10', { unitPrice: '0.3' }), entry('2026-01-02', '20', { unitPrice: '0.3' }), entry('2026-01-03', '1')], [mark('2026-01-04')]);
    const r = savings(sub({ dailySpend: '5' }), d, T)!;
    expect([r.total.toString(), r.countedDays, r.skippedDays]).toEqual(['6', 3, 1]);
  });
  it('bez nastavenej sumy sa nič neodhaduje', () => expect(savings(sub(), days([]), T)).toBeNull());
});

it('dlhá história sa spočíta rýchlo', () => {
  const from = '2016-01-01';
  const es = Array.from({ length: 3650 * 3 }, (_, i) => entry(addDays(from, Math.floor(i / 3)), '3'));
  const t0 = performance.now();
  const d = days(es);
  periodStats(sub({ startDate: from }), d, from, T, 'mg', T);
  dailySeries(sub({ startDate: from }), d, from, T, 'mg');
  expect(performance.now() - t0).toBeLessThan(2500);
});
