/**
 * App journeys (GUS_ARCHITECTURE §16, F1): integrated journeys in the Windows
 * test build, driven over WebView2's debugging port (e2e/app.ts), at phone and
 * desk widths, with axe. Automation is not device evidence: device checks are
 * in docs/gus/DEVICE_CHECKS.md.
 *
 * Build the app first: `npm run app:build:test`. Windows only.
 */
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { RUN_DIR } from './e2e/runDir';

// A V8 fatal error (out of memory, say) leaves a diagnostic report in the run's folder
// before the worker ends. It doesn't catch a native fail-fast (0xC0000409 without a message).
process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, '--report-on-fatalerror', `--report-directory=${join(RUN_DIR, 'node-reports')}`].filter(Boolean).join(' ');

export default defineConfig({
  testDir: './e2e',
  // Traces and attachments of this run only (e2e/runDir.ts): never cleared by a later run.
  outputDir: join(RUN_DIR, 'results'),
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
