import { describe, expect, it } from 'vitest';
import { addDays, diffDays, eachDay, formatWithWeekday, isValidDate, localDateOf, localTimeOf, monthGrid, shiftMonth, weekday, weekStart } from '../../src/domain/dates';

describe('kalendár', () => {
  it('priestupné roky', () => {
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2100-02-29')).toBe(false);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(monthGrid(2028, 2).filter(Boolean)).toHaveLength(29);
  });
  it('dni v týždni začínajú pondelkom', () => {
    expect(weekday('2026-12-28')).toBe(0);
    expect(weekday('2027-01-01')).toBe(4);
    expect(weekday('1969-12-31')).toBe(2);
    expect(monthGrid(2026, 12).indexOf('2026-12-01')).toBe(1);
    expect(monthGrid(2026, 11).indexOf('2026-11-01')).toBe(6);
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
    expect(formatWithWeekday('2026-12-28')).toBe('pondelok 28. decembra 2026');
  });
  it('prechod medzi mesiacmi a rokmi', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ y: 2027, m: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ y: 2025, m: 12 });
    expect(shiftMonth(2026, 5, -12)).toEqual({ y: 2025, m: 5 });
  });
  it('zmena letného času nevynechá ani nezdvojí deň', () => {
    expect(new Date(2026, 2, 28).getTimezoneOffset()).not.toBe(new Date(2026, 2, 30).getTimezoneOffset());
    expect([...eachDay('2026-03-28', '2026-03-30')]).toEqual(['2026-03-28', '2026-03-29', '2026-03-30']);
    expect([...eachDay('2026-10-24', '2026-10-26')]).toHaveLength(3);
    expect(diffDays('2026-03-01', '2026-11-01')).toBe(245);
  });
  it('používa miestny, nie UTC dátum', () => {
    const justAfterMidnight = new Date(2026, 5, 15, 0, 30);
    expect(justAfterMidnight.toISOString().slice(0, 10)).toBe('2026-06-14');
    expect(localDateOf(justAfterMidnight)).toBe('2026-06-15');
    expect(localTimeOf(justAfterMidnight)).toBe('00:30');
  });
});
