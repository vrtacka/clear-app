import { expect, type Page } from '@playwright/test';
import { demoFile } from './demo';

export const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Hlavná navigácia' }).getByRole('link', { name }).click();
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

export async function createSubstance(page: Page, o: { template: string; name?: string; mode?: 'Abstinencia' | 'Znižovanie'; dose?: string; start?: string; baseline?: string; target?: string }) {
  await page.evaluate(() => (location.hash = '/latky/nova'));
  await button(page, o.template).click();
  if (o.name) await page.getByLabel('Názov', { exact: true }).fill(o.name);
  if (o.dose) await page.getByRole('textbox', { name: 'Dávka' }).fill(o.dose);
  await button(page, o.mode ?? 'Abstinencia').click();
  if (o.start) await page.getByLabel('Sledovať od').fill(o.start);
  if (o.baseline) await page.getByLabel('Východisková spotreba').fill(o.baseline);
  if (o.target) {
    await button(page, 'Nastaviť cieľ').click();
    await page.getByLabel('Denný cieľ', { exact: true }).fill(o.target);
  }
  await button(page, 'Pridať látku').click();
  await expect(page.getByRole('heading', { level: 1, name: o.name ?? o.template })).toBeVisible();
}
export async function addEntry(page: Page, quantity: string) {
  await button(page, 'Zaznamenať').first().click();
  const dialog = page.getByRole('dialog', { name: 'Zaznamenať spotrebu' });
  await dialog.getByRole('textbox', { name: 'Množstvo' }).fill(quantity);
  await dialog.getByRole('button', { name: 'Zaznamenať', exact: true }).click();
  await expect(dialog).toBeHidden();
}
export async function loadDemo(page: Page) {
  await page.goto('#/nastavenia');
  await button(page, 'Obnoviť zo zálohy').click();
  await page.locator('input[type=file]').setInputFiles(await demoFile());
  await button(page, 'Obnoviť údaje').click();
  await expect(page.getByText('Záloha obnovená')).toBeVisible();
}
/** Surový obsah celej databázy, ako leží v zariadení. */
export const rawDatabase = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('clear-db'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const out: Record<string, unknown[]> = {};
  for (const name of db.objectStoreNames) out[name] = await new Promise((ok) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => ok(r.result); });
  db.close();
  return JSON.stringify(out);
});
