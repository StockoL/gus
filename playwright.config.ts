/**
 * App journeys (GUS_ARCHITECTURE §16, F1): integrated journeys in the Windows
 * test build, driven over WebView2's debugging port (e2e/app.ts), at phone and
 * desk widths, with axe. Automation is not device evidence: device checks are
 * in docs/gus/DEVICE_CHECKS.md.
 *
 * Build the app first: `npm run app:build:test`. Windows only.
 */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    // Where Tauri serves the app's pages in WebView2 on Windows.
    baseURL: 'http://tauri.localhost',
    trace: 'retain-on-failure',
    locale: 'en-GB',
  },
  projects: [
    { name: 'phone-390', use: { viewport: { width: 390, height: 844 } } },
    { name: 'phone-320', use: { viewport: { width: 320, height: 640 } } },
    { name: 'desk-1400', use: { viewport: { width: 1400, height: 900 } } },
  ],
});
