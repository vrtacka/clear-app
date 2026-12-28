import { describe, expect, it } from 'vitest';
import { calculate, sumEntries } from '../../src/domain/calc';
import { areCompatible, compatibleUnits, convert, IncompatibleUnitsError, normalizeUnit, unitForm } from '../../src/domain/units';
import { formatAmount, formatFormula, formatNumber, parseDecimal } from '../../src/domain/format';
import { entry } from './helpers';

const dose = (quantity: string, dosePerUnit: string, quantityUnit = 'ks', dosePer: string | null = null) =>
  calculate({ mode: 'dose', quantity, quantityUnit, dosePerUnit, doseUnit: 'mg', dosePer });
const nb = (s: string) => s.replace(/\u00a0/g, ' ');

describe('množstvo × dávka', () => {
  it.each([['10', '4', '40'], ['2.5', '200', '500'], ['3', '0.5', '1.5'], ['3', '0.1', '0.3'], ['0.1', '0.2', '0.02']])('%s × %s mg = %s mg', (q, d, r) => {
    expect(dose(q, d)).toEqual({ value: r, unit: 'mg' });
  });
  it('koncentrácia 2 ml × 20 mg/ml = 40 mg, aj pri zadaní v litroch', () => {
    expect(dose('2', '20', 'ml', 'ml').value).toBe('40');
    expect(dose('0.002', '20', 'l', 'ml').value).toBe('40');
  });
  it('viac záznamov za deň: 5×4 + 3×4 + 2×4 = 40 mg', () => {
    expect(sumEntries([entry('2026-01-01', '5'), entry('2026-01-01', '3'), entry('2026-01-01', '2')])).toEqual([{ value: '40', unit: 'mg' }]);
  });
  it('bez dávky ostáva pôvodná jednotka', () => {
    expect(calculate({ mode: 'simple', quantity: '5', quantityUnit: 'ml', dosePerUnit: null, doseUnit: null, dosePer: null })).toEqual({ value: '5', unit: 'ml' });
  });
  it('ml sa bez koncentrácie nikdy nezmenia na mg', () => {
    expect(() => dose('2', '20', 'ml', 'ks')).toThrow(IncompatibleUnitsError);
  });
});

describe('jednotky', () => {
  it('prevádza zlučiteľné jednotky presne', () => {
    expect(convert('1', 'g', 'mg').toString()).toBe('1000');
    expect(convert('1', 'l', 'ml').toString()).toBe('1000');
    expect(convert('250', 'mcg', 'mg').toString()).toBe('0.25');
    expect(convert('1.5', 'kg', 'g').toString()).toBe('1500');
  });
  it('odmieta nezlučiteľné jednotky', () => {
    expect(() => convert('1', 'ml', 'mg')).toThrow(IncompatibleUnitsError);
    expect(() => convert('1', 'pouch', 'cigarette')).toThrow(IncompatibleUnitsError);
    expect(areCompatible('dúšok', 'ks')).toBe(false);
    expect(areCompatible('Dúšok', 'dúšok')).toBe(true);
    expect(compatibleUnits('dúšok')).toEqual(['dúšok']);
  });
  it('nezlučiteľné súčty ostávajú oddelené', () => {
    const totals = sumEntries([entry('2026-01-01', '1'), entry('2026-01-01', '2', { mode: 'direct', quantityUnit: 'ml' }), entry('2026-01-01', '1', { mode: 'direct', quantityUnit: 'g' })], 'mg');
    expect(totals).toEqual([{ value: '1004', unit: 'mg' }, { value: '2', unit: 'ml' }]);
  });
  it('rozpozná známu jednotku napísanú ručne a zvládne mená ako „constructor“', () => {
    expect(normalizeUnit(' ML ')).toBe('ml');
    expect(normalizeUnit('µg')).toBe('mcg');
    expect(normalizeUnit('dúšok')).toBe('dúšok');
    expect(unitForm(2, 'constructor')).toBe('constructor');
  });
});

describe('formátovanie', () => {
  it('slovenské čísla, tvary a vzorce', () => {
    expect(nb(formatFormula({ quantity: '10', quantityUnit: 'ks', dosePerUnit: '4', doseUnit: 'mg', dosePer: null, amount: '40', amountUnit: 'mg' }))).toBe('10 ks × 4 mg = 40 mg');
    expect(nb(formatFormula({ quantity: '2', quantityUnit: 'ml', dosePerUnit: '20', doseUnit: 'mg', dosePer: 'ml', amount: '40', amountUnit: 'mg' }))).toBe('2 ml × 20 mg/ml = 40 mg');
    expect(nb(formatAmount('1', 'cigarette'))).toBe('1 cigareta');
    expect(nb(formatAmount('3', 'cigarette'))).toBe('3 cigarety');
    expect(nb(formatAmount('12', 'cigarette'))).toBe('12 cigariet');
    expect(nb(formatNumber('12345.678'))).toBe('12 345,68');
    expect(formatNumber('0.0004')).toBe('0,0004');
  });
  it('číselný vstup', () => {
    expect(parseDecimal('2,5')).toBe('2.5');
    expect(parseDecimal('007')).toBe('7');
    for (const bad of ['', '-1', '1e5', '1,2,3', 'abc', '.', ',']) expect(parseDecimal(bad)).toBeNull();
  });
});
