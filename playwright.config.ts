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
  // Never retried: a retry could turn a worker termination into a pass (D165 obligation 5).
  retries: 0,
  // Every failure classified: worker terminated, application, assertion (e2e/classifyingReporter.ts).
  reporter: [['list'], ['./e2e/classifyingReporter.ts'], ...(process.env.CI ? [['html', { open: 'never' }] as const] : [])],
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
