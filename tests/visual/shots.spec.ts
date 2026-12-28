import { test } from '@playwright/test';
import { button, loadDemo } from '../e2e/helpers';
const out = process.env.SHOTS ?? 'test-results/shots';
test('snímky', async ({ page }, info) => {
  const n = info.project.name;
  await page.goto('');
  await page.screenshot({ path: `${out}/${n}-empty.png` });
  await loadDemo(page);
  for (const [k, p] of [['dash', '/'], ['detail', '/latka/nic'], ['cal', '/kalendar/nic'], ['calall', '/kalendar'], ['calabs', '/kalendar/alk'], ['stats', '/statistiky/nic'], ['form', '/latka/nic/upravit'], ['set', '/nastavenia'], ['journal', '/dennik/nic']] as const) {
    await page.goto(`#${p}`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${n}-${k}.png`, fullPage: true });
  }
  await page.goto('#/latka/nic');
  await button(page, 'Zaznamenať').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${n}-entry.png` });
  await button(page, 'Zavrieť').click();
  await page.locator('.dotrow button').nth(12).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${n}-day.png` });
  await button(page, 'Zavrieť').click();
  await page.goto('#/nastavenia');
  await page.getByLabel('Téma').selectOption('light');
  for (const [k, p] of [['Ldash', '/'], ['Lstats', '/statistiky/nic']] as const) {
    await page.goto(`#${p}`);
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `${out}/${n}-${k}.png`, fullPage: true });
  }
});
