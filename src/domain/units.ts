import Decimal from 'decimal.js';

/**
 * Jednotky a ich rozmery. Prevod je povolený len v rámci jedného rozmeru.
 * Kusy, vrecúška, cigarety… sú zámerne samostatné rozmery: 1 vrecúško nie je 1 cigareta.
 */
interface UnitDef {
  label: string;
  dimension: string;
  /** násobok základnej jednotky rozmeru */
  factor: string;
  /** tvary: 1, 2–4, 5+/0, desatinné */
  forms?: [string, string, string, string];
}

export const UNITS: Record<string, UnitDef> = {
  mcg: { label: 'mcg', dimension: 'mass', factor: '0.001' },
  mg: { label: 'mg', dimension: 'mass', factor: '1' },
  g: { label: 'g', dimension: 'mass', factor: '1000' },
  kg: { label: 'kg', dimension: 'mass', factor: '1000000' },
  ml: { label: 'ml', dimension: 'volume', factor: '1' },
  l: { label: 'l', dimension: 'volume', factor: '1000' },
  ks: { label: 'ks', dimension: 'count:ks', factor: '1' },
  pouch: { label: 'vrecúška', dimension: 'count:pouch', factor: '1', forms: ['vrecúško', 'vrecúška', 'vrecúšok', 'vrecúška'] },
  cigarette: { label: 'cigarety', dimension: 'count:cigarette', factor: '1', forms: ['cigareta', 'cigarety', 'cigariet', 'cigarety'] },
  tablet: { label: 'tablety', dimension: 'count:tablet', factor: '1', forms: ['tableta', 'tablety', 'tabliet', 'tablety'] },
  capsule: { label: 'kapsuly', dimension: 'count:capsule', factor: '1', forms: ['kapsula', 'kapsuly', 'kapsúl', 'kapsuly'] },
  session: { label: 'sedenia', dimension: 'count:session', factor: '1', forms: ['sedenie', 'sedenia', 'sedení', 'sedenia'] },
  glass: { label: 'poháre', dimension: 'count:glass', factor: '1', forms: ['pohár', 'poháre', 'pohárov', 'pohára'] },
  cup: { label: 'šálky', dimension: 'count:cup', factor: '1', forms: ['šálka', 'šálky', 'šálok', 'šálky'] },
};

export const MASS_UNITS = ['mcg', 'mg', 'g', 'kg'];
export const VOLUME_UNITS = ['ml', 'l'];
export const COUNT_UNITS = ['ks', 'pouch', 'cigarette', 'tablet', 'capsule', 'session', 'glass', 'cup'];

const known = (id: string): UnitDef | undefined => (Object.hasOwn(UNITS, id) ? UNITS[id] : undefined);

/** Ak používateľ napíše známu jednotku ako vlastnú („ML“, „µg“), použijeme známu. */
export function normalizeUnit(raw: string): string {
  const text = raw.trim().replace(/\s+/g, ' ');
  const lower = text.toLowerCase();
  if (lower === 'µg' || lower === 'μg' || lower === 'ug') return 'mcg';
  if (known(lower)) return lower;
  for (const [id, def] of Object.entries(UNITS)) {
    if (def.label === lower || def.forms?.includes(lower)) return id;
  }
  return text;
}

export function isCustomUnit(unit: string): boolean {
  return !known(unit);
}

export function dimensionOf(unit: string): string {
  return known(unit)?.dimension ?? `custom:${unit.trim().toLowerCase()}`;
}

export function areCompatible(a: string, b: string): boolean {
  return dimensionOf(a) === dimensionOf(b);
}

export class IncompatibleUnitsError extends Error {
  constructor(from: string, to: string) {
    super(`Jednotky „${unitLabel(from)}“ a „${unitLabel(to)}“ sa nedajú prevádzať.`);
    this.name = 'IncompatibleUnitsError';
  }
}

export function convert(value: Decimal.Value, from: string, to: string): Decimal {
  if (!areCompatible(from, to)) throw new IncompatibleUnitsError(from, to);
  const v = new Decimal(value);
  if (from === to) return v;
  return v.times(known(from)?.factor ?? '1').div(known(to)?.factor ?? '1');
}

/** Jednotky, medzi ktorými možno pre danú jednotku prepínať. */
export function compatibleUnits(unit: string): string[] {
  const dim = dimensionOf(unit);
  if (dim === 'mass') return MASS_UNITS;
  if (dim === 'volume') return VOLUME_UNITS;
  return [unit];
}

export function unitLabel(unit: string): string {
  return known(unit)?.label ?? unit;
}

export function unitForm(value: Decimal.Value, unit: string): string {
  const def = known(unit);
  if (!def?.forms) return def?.label ?? unit;
  const v = new Decimal(value).abs();
  if (!v.isInteger()) return def.forms[3];
  if (v.eq(1)) return def.forms[0];
  if (v.gte(2) && v.lte(4)) return def.forms[1];
  return def.forms[2];
}
