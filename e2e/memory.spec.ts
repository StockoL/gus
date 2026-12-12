/**
 * End-to-end memory of the whole app (F1 correction, media memory): the
 * native core (gus.exe) and every WebView2 process under it, sampled while
 * the chef backs up, checks and restores a notebook with 1 GB of synthetic
 * media. A measurement, not a routine journey: it runs only when asked.
 *
 *   $env:GUS_MEASURE_MEMORY = '1'; npx playwright test e2e/memory.spec.ts --project=desk-1400
 *
 * GUS_APP chooses the build (a build from before the correction, for
 * comparison). GUS_MEASURE_MEDIA chooses the media: `100mb` (100 × 1 MB),
 * `1gb` (100 × 10 MB, the default) or `1gb-batched` (ten rounds of 100 × 1 MB,
 * starting the app again between rounds). Adding many large files from the page
 * in one session holds their transferred bodies in WebView2's browser process
 * (F1-CORRECTIVE.md §5), so a single 1 GB round can lose the page. The figures go to the console and to memory.json beside the
 * test's results.
 */

import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { expect, invoke, test } from './app';
import { openApp } from './helpers';

type Sample = { at: number; total: number; core: number; webview: number; processes: number };

/** One PowerShell process, hidden, printing the tree's memory every ~300 ms. */
function sampler(root: number) {
  const script = `
$root = ${root}
while ($true) {
  $all = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,PrivatePageCount
  $children = @{}
  foreach ($p in $all) { if (-not $children.ContainsKey([int]$p.ParentProcessId)) { $children[[int]$p.ParentProcessId] = @() }; $children[[int]$p.ParentProcessId] += $p }
  $queue = New-Object System.Collections.Queue
  $core = 0; $web = 0; $n = 0
  foreach ($p in $all) { if ([int]$p.ProcessId -eq $root) { $queue.Enqueue($p) } }
  while ($queue.Count -gt 0) {
    $p = $queue.Dequeue(); $n++
    if ($p.Name -eq 'msedgewebview2.exe') { $web += [int64]$p.PrivatePageCount } else { $core += [int64]$p.PrivatePageCount }
    if ($children.ContainsKey([int]$p.ProcessId)) { foreach ($c in $children[[int]$p.ProcessId]) { $queue.Enqueue($c) } }
  }
  [Console]::Out.WriteLine("$([DateTimeOffset]::Now.ToUnixTimeMilliseconds()) $core $web $n")
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 250
}`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const samples: Sample[] = [];
  let rest = '';
  child.stdout.on('data', (chunk: Buffer) => {
    const lines = (rest + chunk.toString()).split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) {
      const [at, core, webview, processes] = line.trim().split(' ').map(Number);
      if (at && core !== undefined && webview !== undefined) samples.push({ at, core, webview, total: core + webview, processes: processes ?? 0 });
    }
  });
  return { samples, stop: () => child.kill() };
}

const MB = (b: number) => Math.round(b / 1_000_000);
const MEDIA = process.env.GUS_MEASURE_MEDIA ?? '1gb';
const PRESET = MEDIA === '1gb' ? '100 × 10 MB (1 GB)' : '100 × 1 MB';
const ROUNDS = MEDIA === '1gb-batched' ? 10 : 1;

test('memory of the whole app while backing up, checking and restoring 100 media files', async ({ app, page }, testInfo) => {
  test.skip(!process.env.GUS_MEASURE_MEMORY, 'a measurement: set GUS_MEASURE_MEMORY=1');
  test.skip((page.viewportSize()?.width ?? 0) !== 1400, 'one width');
  test.setTimeout(30 * 60_000);

  // Fill the notebook first (creating media is the page's own work), then start again, so the
  // operations below begin from a fresh page.
  for (let round = 0; round < ROUNDS; round++) {
    await openApp(page, '/dev/tools');
    await page.getByRole('button', { name: `Add ${PRESET}` }).click();
    await expect(page.getByLabel('Results log')).toContainText(`Add ${PRESET}: added`, { timeout: 15 * 60_000 });
    page = await app.relaunch();
  }
  const about = await invoke<{ version: string }>(page, 'about');
  let build = '';

  const s = sampler(app.child.pid!);
  const phases: { phase: string; from: number; to: number }[] = [];
  const phase = async (name: string, work: () => Promise<void>) => {
    await page.waitForTimeout(3000); // settle, and a baseline before each
    const from = Date.now();
    await work();
    await page.waitForTimeout(1500);
    phases.push({ phase: name, from, to: Date.now() });
  };
  try {
    await phase('idle (Settings open)', async () => {
      await openApp(page, '/settings');
      build = (await page.getByTestId('build-id').textContent()) ?? '';
      await page.waitForTimeout(3000);
    });
    const saved = testInfo.outputPath('memory.zip');
    await phase('back up', async () => {
      await invoke(page, 'test_choose_next', { path: saved });
      await page.getByRole('button', { name: 'Back up now' }).click();
      await expect(page.getByRole('status').filter({ hasText: /Backup saved as memory\.zip/ })).toBeVisible({ timeout: 10 * 60_000 });
    });
    await phase('check the saved backup (deep)', async () => {
      await invoke(page, 'test_choose_next', { path: saved });
      await page.getByRole('button', { name: 'Check a saved backup' }).click();
      await expect(page.getByRole('status').filter({ hasText: /complete and can be restored/ })).toBeVisible({ timeout: 10 * 60_000 });
    });
    await phase('restore over the notebook (deep check, switch, restart)', async () => {
      await page.getByRole('button', { name: 'Restore from a backup' }).click();
      await invoke(page, 'test_choose_next', { path: saved });
      await Promise.all([page.waitForEvent('load', { timeout: 10 * 60_000 }), page.getByRole('button', { name: 'Choose backup and restore' }).click()]);
      await expect(page.getByRole('status').filter({ hasText: new RegExp(`Restored from memory\\.zip: \\d+ records and ${100 * ROUNDS} media files`) })).toBeVisible({ timeout: 60_000 });
    });
  } finally {
    s.stop();
  }

  const report = phases.map(({ phase, from, to }) => {
    const within = s.samples.filter((x) => x.at >= from && x.at <= to);
    const before = s.samples.filter((x) => x.at < from).slice(-4);
    const peak = (k: keyof Sample) => Math.max(0, ...within.map((x) => x[k]));
    const base = before.length ? Math.min(...before.map((x) => x.total)) : NaN;
    return { phase, seconds: (to - from) / 1000, samples: within.length, baseTotalMb: MB(base), peakTotalMb: MB(peak('total')), peakCoreMb: MB(peak('core')), peakWebviewMb: MB(peak('webview')), riseMb: MB(peak('total') - base), processes: peak('processes') };
  });
  const result = { version: about.version, build, measure: 'private bytes (commit) of gus.exe and every process under it, sampled every ~0.3 s', media: `${ROUNDS > 1 ? `${ROUNDS} rounds of ` : ''}${PRESET} synthetic`, report };
  writeFileSync(testInfo.outputPath('memory.json'), JSON.stringify({ ...result, samples: s.samples }, null, 2));
  console.log(JSON.stringify(result, null, 2));
});
