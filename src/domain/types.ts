/** Desatinné čísla ukladáme ako text ("2.5"), aby sa nikdy nestratila presnosť. */
export type DecimalString = string;
/** Lokálny kalendárny dátum YYYY-MM-DD (nikdy nie UTC). */
export type LocalDate = string;

export type MeasurementMode = 'simple' | 'dose' | 'direct';
export type TrackingMode = 'abstinence' | 'reduction';

export interface Amount {
  value: DecimalString;
  unit: string;
}

/** Cieľ platný od daného dňa. Staršie verzie sa pri zmene cieľa nemenia. */
export interface TargetVersion {
  from: LocalDate;
  /** null = od tohto dňa bez cieľa */
  value: DecimalString | null;
  unit: string;
}

export interface Substance {
  id: string;
  name: string;
  description: string;
  icon: string;
  measurementMode: MeasurementMode;
  quantityUnit: string;
  dosePerUnit: DecimalString | null;
  doseUnit: string | null;
  /** Jednotka, na ktorú sa dávka vzťahuje (napr. ml pri mg/ml). */
  dosePer: string | null;
  /** Preferovaná jednotka zobrazenia denného súčtu. */
  displayUnit: string;
  trackingMode: TrackingMode;
  baseline: Amount | null;
  targets: TargetVersion[];
  targetDate: LocalDate | null;
  customMilestones: Amount[];
  startDate: LocalDate;
  dailySpend: DecimalString | null;
  /** Cena za jednu jednotku množstva. */
  unitPrice: DecimalString | null;
  status: 'active' | 'archived';
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** Záznam spotreby nesie vlastnú kópiu nastavení merania (snapshot). */
export interface ConsumptionEntry {
  id: string;
  substanceId: string;
  localDate: LocalDate;
  /** HH:mm, lokálny čas */
  time: string;
  mode: MeasurementMode;
  quantity: DecimalString;
  quantityUnit: string;
  dosePerUnit: DecimalString | null;
  doseUnit: string | null;
  dosePer: string | null;
  amount: DecimalString;
  amountUnit: string;
  unitPrice: DecimalString | null;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export type DayMark = 'sober' | 'relapse';

export interface DayStatus {
  id: string;
  substanceId: string;
  localDate: LocalDate;
  mark: DayMark | null;
  note: string;
  updatedAt: number;
}

export interface JournalEntry {
  id: string;
  substanceId: string;
  localDate: LocalDate;
  mood: number | null;
  craving: number | null;
  notes: string;
  triggers: string;
  helped: string;
  observations: string;
  createdAt: number;
  updatedAt: number;
}

export interface Snapshot {
  substances: Substance[];
  entries: ConsumptionEntry[];
  days: DayStatus[];
  journal: JournalEntry[];
}

export type CollectionName = keyof Snapshot;
export const COLLECTIONS: CollectionName[] = ['substances', 'entries', 'days', 'journal'];
export const emptySnapshot = (): Snapshot => ({ substances: [], entries: [], days: [], journal: [] });

/** Nešifrované nastavenia – neobsahujú žiadne osobné záznamy. */
export interface Settings {
  theme: 'dark' | 'light' | 'system';
  currency: string;
  autoLockMinutes: number;
  reminderDays: number;
  lastBackupAt: number | null;
  lastBackupVersion: number | null;
  lastBackupEncrypted: boolean | null;
  reminderSnoozedUntil: number | null;
}

export const defaultSettings: Settings = {
  theme: 'dark',
  currency: 'EUR',
  autoLockMinutes: 5,
  reminderDays: 14,
  lastBackupAt: null,
  lastBackupVersion: null,
  lastBackupEncrypted: null,
  reminderSnoozedUntil: null,
};
