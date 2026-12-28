import { createServer, type Server } from 'node:http';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { addEntry, button, createSubstance, loadDemo, nav, rawDatabase } from './helpers';

const PASS = 'štyri slová stačia celkom';
const ready = (page: import('@playwright/test').Page) => page.evaluate(async () => {
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
});

test('sieť: len statické súbory vlastnej domény, žiadne osobné údaje', async ({ page, context }) => {
  const seen: { method: string; url: string; body: string | null }[] = [];
  context.on('request', (r) => seen.push({ method: r.method(), url: r.url(), body: r.postData() }));
  const sockets: string[] = [];
  page.on('websocket', (w) => sockets.push(w.url()));
  await page.goto('');
  await createSubstance(page, { template: 'Nikotín', name: 'TajnaLatka', mode: 'Znižovanie', dose: '4', baseline: '60' });
  await addEntry(page, '777');
  await page.goto('#/dennik/none');
  for (const s of ['Kalendár', 'Štatistiky', 'Nastavenia', 'Dashboard']) await nav(page, s);
  await page.reload();
  expect(seen.length).toBeGreaterThan(3);
  const origin = new URL(page.url()).origin;
  for (const r of seen) {
    if (r.url.startsWith('blob:') || r.url.startsWith('data:')) continue;
    const url = new URL(r.url);
    expect(url.origin).toBe(origin);
    expect(url.pathname).toMatch(/^\/clear-app\//);
    expect(url.search).toBe('');
    expect(r.method).toBe('GET');
    expect(r.body).toBeNull();
    expect(decodeURIComponent(r.url)).not.toMatch(/TajnaLatka|777/);
  }
  expect(sockets).toEqual([]);
  // Prehliadač odmietne cudzie spojenie, aj keby sa oň niekto pokúsil.
  expect(await page.evaluate(() => fetch('https://example.com/').then(() => 'prešlo', () => 'zablokované'))).toBe('zablokované');
  // Vyrovnávacia pamäť obsahuje iba súbory aplikácie.
  await ready(page);
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => Promise.all((await (await caches.open(k)).matchAll()).map(async (r) => r.url + (await r.text())))))).flat().join('\n'));
  expect(cached).toContain('index.html');
  expect(cached).not.toMatch(/TajnaLatka/);
});

test('offline: štart, údaje, grafy aj nový záznam bez siete', async ({ page, context }) => {
  await page.goto('');
  await ready(page);
  await loadDemo(page);
  await context.setOffline(true);
  await page.goto('./');
  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(3);
  await nav(page, 'Štatistiky');
  await expect(page.locator('.chart svg').first()).toBeVisible();
  await page.goto('#/latka/kof');
  await addEntry(page, '1');
  await expect(page.locator('.headline')).toContainText('80');
  expect(await page.evaluate(() => document.fonts.ready.then((f) => [...f].filter((x) => x.status === 'loaded').length))).toBeGreaterThan(0);
});

test('zámok: databáza je zašifrovaná a zle heslo neprejde', async ({ page }) => {
  await page.goto('');
  await loadDemo(page);
  expect(await rawDatabase(page)).toContain('Nikotín');
  await button(page, 'Zapnúť zámok').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nové heslo').fill(PASS);
  await dialog.getByLabel('Zopakuj heslo').fill(PASS);
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Zapnúť zámok' }).click();
  await expect(page.getByText('Zámok zapnutý')).toBeVisible();
  const raw = await rawDatabase(page);
  for (const secret of ['Nikotín', 'Alkohol', 'prechádzka', 'sober', 'localDate', PASS]) expect(raw).not.toContain(secret);

  await page.goto('#/latka/nic');
  await page.reload();
  await expect(button(page, 'Odomknúť')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Nikotín');
  await page.getByLabel('Heslo').fill('zlé heslo');
  await button(page, 'Odomknúť').click();
  await expect(page.getByRole('alert')).toContainText('Nesprávne heslo');
  await page.getByLabel('Heslo').fill(PASS);
  await button(page, 'Odomknúť').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nikotín' })).toBeVisible();

  await nav(page, 'Nastavenia');
  await button(page, 'Vytvoriť zálohu').click();
  await expect(page.getByText('dá vytvoriť len šifrovaná záloha')).toBeVisible();
  await button(page, 'Zavrieť').click();
  await button(page, 'Zamknúť teraz').click();
  await expect(button(page, 'Odomknúť')).toBeVisible();
});

test('zámok po odchode z aplikácie', async ({ page }) => {
  await page.goto('');
  await loadDemo(page);
  await button(page, 'Zapnúť zámok').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nové heslo').fill(PASS);
  await dialog.getByLabel('Zopakuj heslo').fill(PASS);
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Zapnúť zámok' }).click();
  await page.getByLabel('Zamknúť po odchode').selectOption('0');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(button(page, 'Odomknúť')).toBeVisible();
});

test('šifrovaná záloha: export, vymazanie, zlé heslo, obnova', async ({ page }) => {
  await page.goto('');
  await loadDemo(page);
  const before = JSON.parse(await rawDatabase(page));
  await button(page, 'Vytvoriť zálohu').click();
  await page.getByLabel('Heslo k zálohe').fill(PASS);
  await page.getByLabel('Zopakuj heslo').fill(PASS);
  await button(page, 'Pripraviť zálohu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Uložiť súbor').click()]);
  const text = readFileSync((await download.path())!, 'utf8');
  expect(download.suggestedFilename()).toMatch(/^clear-zaloha-\d{4}-\d\d-\d\d\.json$/);
  expect(text).not.toContain('Nikotín');
  await expect(page.getByText(/Posledná záloha: .* šifrovaná/)).toBeVisible();

  await button(page, 'Vymazať všetky údaje').click();
  await button(page, 'Pokračovať').click();
  await button(page, 'Vymazať všetko').click();
  await expect(page.getByRole('heading', { name: 'Začni prvou látkou' })).toBeVisible();

  await nav(page, 'Nastavenia');
  await button(page, 'Obnoviť zo zálohy').click();
  const pick = (content: string) => page.locator('input[type=file]').setInputFiles({ name: 'z.json', mimeType: 'application/json', buffer: Buffer.from(content) });
  await pick('nezmysel');
  await expect(page.getByRole('alert')).toContainText('nie je záloha');
  await pick(text);
  await page.getByLabel('Heslo k zálohe').fill('zlé heslo');
  await button(page, 'Otvoriť zálohu').click();
  await expect(page.getByRole('alert')).toContainText('Heslo je nesprávne');
  await page.getByLabel('Heslo k zálohe').fill(PASS);
  await button(page, 'Otvoriť zálohu').click();
  await button(page, 'Obnoviť údaje').click();
  await expect(page.getByText('Záloha obnovená')).toBeVisible();
  const after = JSON.parse(await rawDatabase(page));
  for (const t of ['substances', 'entries', 'days', 'journal']) expect(after[t]).toEqual(before[t]);
});

test('aktualizácia aplikácie zachová údaje', async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), 'clear-'));
  cpSync('dist', dir, { recursive: true });
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  const server: Server = await new Promise((ok) => {
    const s = createServer((req, res) => {
      const path = decodeURIComponent(req.url!.split('?')[0]!).replace('/clear-app/', '') || 'index.html';
      try {
        const body = readFileSync(join(dir, path));
        res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
      } catch {
        res.writeHead(404).end();
      }
    }).listen(0, () => ok(s));
  });
  const url = `http://localhost:${(server.address() as AddressInfo).port}/clear-app/`;
  try {
    await page.goto(url);
    await ready(page);
    await createSubstance(page, { template: 'Alkohol' });
    await page.goto(`${url}#/latky`);
    await expect(page.getByText('Alkohol')).toBeVisible();
    writeFileSync(join(dir, 'index.html'), readFileSync(join(dir, 'index.html'), 'utf8').replace('<title>CLEAR.</title>', '<title>CLEAR. nová</title>'));
    writeFileSync(join(dir, 'sw.js'), readFileSync(join(dir, 'sw.js'), 'utf8').replace(/clear-static-[0-9a-f]+/, 'clear-static-next'));
    await page.reload();
    await expect(page).toHaveTitle('CLEAR.');
    await button(page, 'Aktualizovať').click();
    await expect(page).toHaveTitle('CLEAR. nová');
    await expect(page.getByText('Alkohol')).toBeVisible();
    expect(await page.evaluate(() => caches.keys())).toEqual(['clear-static-next']);
  } finally {
    server.close();
  }
});
