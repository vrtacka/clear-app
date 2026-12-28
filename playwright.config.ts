import { defineConfig, devices } from '@playwright/test';

const executablePath = process.env.CHROMIUM_PATH || undefined;
const launchOptions = { executablePath };
/** WebKit je najbližšie k Safari. Zapni ho: npx playwright install webkit && WEBKIT=1 (pozri README). */
const webkit = process.env.WEBKIT ? [{ name: 'iphone-webkit', use: { ...devices['iPhone 15'] } }] : [];

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173/clear-app/', locale: 'sk-SK', timezoneId: 'Europe/Bratislava', trace: 'retain-on-failure' },
  projects: [
    { name: 'iphone-size', use: { ...devices['iPhone 15'], defaultBrowserType: 'chromium', userAgent: undefined, launchOptions } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], launchOptions } },
    ...webkit,
  ],
  webServer: { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/clear-app/', reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
