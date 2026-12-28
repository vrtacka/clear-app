import Dexie, { type Table } from 'dexie';
import type { Bytes } from './crypto';

/**
 * Riadok tabuľky: náhodné id a buď čitateľný obsah (`v`), alebo šifrovaný obsah (`iv` + `ct`).
 * Aplikácia drží rozbalené údaje v pamäti, preto tu nie sú indexy podľa látky či dátumu –
 * pri zapnutom zámku by prezrádzali, kedy a čo bolo zaznamenané.
 */
export interface Row {
  id: string;
  v?: unknown;
  iv?: Bytes;
  ct?: ArrayBuffer;
}
export interface MetaRow {
  key: string;
  value: unknown;
}

export class ClearDatabase extends Dexie {
  substances!: Table<Row, string>;
  entries!: Table<Row, string>;
  days!: Table<Row, string>;
  journal!: Table<Row, string>;
  /** settings, lock, dataVersion – nešifrované technické údaje */
  meta!: Table<MetaRow, string>;

  constructor(name = 'clear-db') {
    super(name);
    // Existujúce verzie nikdy nemeň ani neodstraňuj. Zmenu schémy pridaj ako this.version(2)….upgrade(…).
    this.version(1).stores({ substances: 'id', entries: 'id', days: 'id', journal: 'id', meta: 'key' });
  }
}
