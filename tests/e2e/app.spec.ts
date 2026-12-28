import { expect, test } from '@playwright/test';
import { addDays, parts, today } from '../../src/domain/dates';
import { addEntry, button, createSubstance, loadDemo, nav, rawDatabase } from './helpers';

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  (page as unknown as { errors: string[] }).errors = errors;
  await page.goto('');
});
test.afterEach(({ page }) => expect((page as unknown as { errors: string[] }).errors).toEqual([]));

test('prázdny stav vedie k prvej látke', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Začni prvou látkou' })).toBeVisible();
  for (const [link, text] of [['Kalendár', 'Kalendár čaká na prvú látku'], ['Štatistiky', 'Štatistiky čakajú na prvú látku'], ['Látky', 'Žiadna aktívna látka']] as const) {
    await nav(page, link);
    await expect(page.getByRole('heading', { name: text })).toBeVisible();
  }
});

test('množstvo × dávka, viac záznamov a zachovaná história pri zmene sily', async ({ page }) => {
  await createSubstance(page, { template: 'Nikotín', mode: 'Znižovanie', dose: '4', baseline: '60', target: '30' });
  await button(page, 'Zaznamenať').click();
  const dialog = page.getByRole('dialog', { name: 'Zaznamenať spotrebu' });
  await dialog.getByRole('textbox', { name: 'Množstvo' }).fill('10');
  await expect(dialog.locator('output')).toHaveText(/10\s?ks × 4\s?mg = 40\s?mg/);
  await dialog.getByRole('textbox', { name: 'Množstvo' }).fill('5');
  await dialog.getByRole('button', { name: 'Zaznamenať', exact: true }).click();
  await expect(dialog).toBeHidden();
  await addEntry(page, '3');
  await addEntry(page, '2');
  await expect(page.locator('.headline')).toHaveText(/40\s?mg dnes/);

  await page.getByRole('link', { name: 'Upraviť' }).click();
  await page.getByRole('textbox', { name: 'Dávka' }).fill('6');
  await button(page, 'Uložiť zmeny').click();
  await addEntry(page, '1');
  await expect(page.locator('.headline')).toHaveText(/46\s?mg dnes/);
  await expect(page.getByText(/5\s?ks × 4\s?mg = 20\s?mg/)).toBeVisible();
  await expect(page.getByText(/1\s?ks × 6\s?mg = 6\s?mg/)).toBeVisible();

  await page.reload();
  await expect(page.locator('.headline')).toHaveText(/46\s?mg dnes/);
  await page.goto('#/kalendar');
  await button(page, 'Nikotín').click();
  await expect(page.locator('.cell.today')).toHaveClass(/over/);
});

test('abstinencia: látky sú nezávislé, spätná úprava prepočíta sériu', async ({ page }) => {
  const start = addDays(today(), -9);
  await createSubstance(page, { template: 'Alkohol', start });
  await expect(page.getByRole('dialog', { name: 'Doplniť dni bez záznamu' })).toBeVisible();
  await button(page, /Potvrdiť nulu pre 9/).click();
  await button(page, 'Potvrdiť nulu').click();
  await expect(page.locator('.headline')).toHaveText(/10 čistých dní po sebe/);

  await createSubstance(page, { template: 'Vlastná látka', name: 'Sladkosti' });
  await addEntry(page, '2');
  await expect(page.locator('.headline')).toHaveText(/0 čistých dní/);
  await nav(page, 'Dashboard');
  await expect(page.getByRole('article').filter({ hasText: 'Alkohol' }).locator('.headline')).toHaveText(/10 čistých dní/);

  await nav(page, 'Kalendár');
  await button(page, 'Alkohol').click();
  const day = addDays(today(), -4);
  if (parts(day).m !== parts(today()).m) await button(page, 'Predchádzajúci mesiac').click();
  await page.locator('.cell:not(.multi)').filter({ hasText: new RegExp(`^${parts(day).d}(?!\\d)`) }).click();
  await button(page, 'Pridať spotrebu').click();
  const dialog = page.getByRole('dialog', { name: 'Zaznamenať spotrebu' });
  await dialog.getByRole('textbox', { name: 'Množstvo' }).fill('1');
  await dialog.getByRole('button', { name: 'Zaznamenať', exact: true }).click();
  await button(page, 'Pridať spotrebu').last().click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.day-state')).toContainText('Relaps');
  await button(page, 'Zavrieť').click();
  await nav(page, 'Dashboard');
  await expect(page.getByRole('article').filter({ hasText: 'Alkohol' }).locator('.headline')).toHaveText(/4 čisté dni/);
});

test('kalendár: mesiace, roky a budúce dni', async ({ page }) => {
  await createSubstance(page, { template: 'Kofeín', mode: 'Znižovanie', dose: '80' });
  await page.goto('#/kalendar');
  const title = page.locator('.cal-nav h2');
  const now = await title.textContent();
  await button(page, 'Nasledujúci mesiac').click();
  await expect(page.locator('.cell').first()).toBeDisabled();
  await button(page, 'Predchádzajúci mesiac').click();
  await expect(title).toHaveText(now!);
  await button(page, 'Predchádzajúci rok').click();
  await expect(title).toContainText(String(parts(today()).y - 1));
  await button(page, 'Späť na dnešok').click();
  await expect(title).toHaveText(now!);
});

test('štatistiky: obdobia, jednotky a tooltip', async ({ page }) => {
  await loadDemo(page);
  await nav(page, 'Štatistiky');
  for (const label of ['7 dní', '90 dní', '365 dní', 'Všetko', 'Vlastné', '30 dní']) {
    await button(page, label).click();
    await expect(page.locator('.chart svg').first()).toBeVisible();
  }
  const total = page.locator('.table > div', { hasText: 'Celková spotreba' }).locator('dd');
  await expect(total).toContainText('mg');
  await page.getByLabel('Jednotka').selectOption('g');
  await expect(total).toContainText(/\d\s?g$/);
  const box = (await page.locator('.chart-scroll').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + 100);
  await expect(page.locator('.tip')).toContainText('ks × 4');
  await page.getByText('Hodnoty v tabuľke').click();
  await expect(page.locator('details tbody tr').first()).toBeVisible();
});

test('denník, archív, poradie a zmazanie', async ({ page }) => {
  await loadDemo(page);
  await page.goto('#/dennik/alk');
  await button(page, 'Napísať prvý zápis').click();
  await button(page, 'Dobre').click();
  await button(page, '7').click();
  await page.getByLabel('Spúšťače').fill('oslava');
  await button(page, 'Uložiť zápis').click();
  await expect(page.locator('.journal')).toContainText('chuť 7/10');
  await nav(page, 'Dashboard');
  await button(page, 'Zmeniť poradie').click();
  await button(page, 'Posunúť Kofeín vyššie').click();
  await button(page, 'Hotovo').click();
  await expect(page.getByRole('article').nth(1)).toContainText('Kofeín');
  await page.goto('#/latka/alk');
  await button(page, 'Archivovať').click();
  await expect(page.getByRole('heading', { name: 'Archív' })).toBeVisible();
  await button(page, 'Obnoviť').click();
  await page.goto('#/latka/alk');
  await button(page, 'Zmazať látku').click();
  await button(page, 'Zmazať natrvalo').click();
  await expect(page.getByText('Látka zmazaná')).toBeVisible();
  const raw = await rawDatabase(page);
  expect(raw).not.toContain('oslava');
  expect(raw).toContain('Nikotín');
});

test('prepnutie režimu zachová záznamy', async ({ page }) => {
  await loadDemo(page);
  const before = JSON.parse(await rawDatabase(page)).entries.length;
  await page.goto('#/latka/nic/upravit');
  await button(page, 'Abstinencia').click();
  await button(page, 'Uložiť zmeny').click();
  await expect(page.locator('.headline')).toContainText('čistých dní');
  await expect(page.getByRole('heading', { name: 'Míľniky znižovania' })).toBeVisible();
  await page.getByRole('link', { name: 'Upraviť' }).click();
  await button(page, 'Znižovanie').click();
  await expect(page.getByLabel('Východisková spotreba')).toHaveValue('48');
  await button(page, 'Uložiť zmeny').click();
  expect(JSON.parse(await rawDatabase(page)).entries.length).toBe(before);
});

test('formulár odmietne neplatné hodnoty', async ({ page }) => {
  await page.goto('#/latky/nova');
  await button(page, 'Pridať látku').click();
  await expect(page.getByText('Zadaj názov látky.')).toBeVisible();
  await createSubstance(page, { template: 'Nikotín', mode: 'Znižovanie', dose: '4' });
  await button(page, 'Zaznamenať').click();
  const dialog = page.getByRole('dialog', { name: 'Zaznamenať spotrebu' });
  for (const [value, message] of [['', 'Zadaj číslo'], ['abc', 'Zadaj číslo'], ['0', 'väčšie ako nula']] as const) {
    await dialog.getByRole('textbox', { name: 'Množstvo' }).fill(value);
    await dialog.getByRole('button', { name: 'Zaznamenať', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText(message);
  }
});

test('žiadna obrazovka nepretečie do strany', async ({ page }) => {
  await loadDemo(page);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/latky', '/latky/nova', '/latka/nic', '/latka/nic/upravit', '/kalendar', '/kalendar/alk', '/statistiky/nic', '/dennik/nic', '/nastavenia']) {
      await page.goto(`#${path}`);
      await expect(page.locator('h1')).toBeVisible();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `${path} pri ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});
