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

/**
 * F2 W2.8: the whole app's memory while restoring a large backup and adding files
 * from disk, both read by the core, never passed through the page. The page's
 * own JavaScript heap is sampled too (WebView2's Performance metrics), to show
 * that no backup, JSON text, parsed rows or media is held whole in it. (Until
 * D168 the first journey imported a Mep export; that journey is retired.)
 *
 *   $env:GUS_MEASURE_MEMORY = '1'; $env:GUS_MEASURE_JOURNEY = 'restore-file'; $env:GUS_MEASURE_FILE = '<a Gus backup>'
 *   $env:GUS_MEASURE_MEMORY = '1'; $env:GUS_MEASURE_JOURNEY = 'add-files'; $env:GUS_MEASURE_FILES = '<a folder of files>'
 *
 * With GUS_MEASURE_ROUNDTRIP=1, the files added are then backed up and restored through Settings.
 *
 * Fixtures: tests/fixtures/notebooks/scale.test.ts (GUS_WRITE_LARGE, synthetic, generated; never real data).
 */
test('memory of the whole app while restoring a backup file or adding files from disk', async ({ app, page }, testInfo) => {
  const journey = process.env.GUS_MEASURE_JOURNEY;
  test.skip(!process.env.GUS_MEASURE_MEMORY || !journey || journey === 'backup', 'a measurement: set GUS_MEASURE_MEMORY=1 and GUS_MEASURE_JOURNEY');
  test.skip((page.viewportSize()?.width ?? 0) !== 1400, 'one width');
  test.setTimeout(60 * 60_000);
  const { readdirSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const heap: { at: number; used: number }[] = [];
  let sampling = true;
  const heapLoop = (async () => {
    while (sampling) {
      try {
        const { metrics } = await cdp.send('Performance.getMetrics');
        const used = metrics.find((m) => m.name === 'JSHeapUsedSize')?.value;
        if (used !== undefined) heap.push({ at: Date.now(), used });
      } catch {
        // The page may be reloading; carry on.
      }
      await new Promise((r) => setTimeout(r, 300));
    }
  })();

  await openApp(page, '/settings');
  const build = (await page.getByTestId('build-id').textContent()) ?? '';
  const about = await invoke<{ version: string }>(page, 'about');
  let input = '';
  let inputBytes = 0;
  const s = sampler(app.child.pid!);
  const phases: { phase: string; from: number; to: number }[] = [];
  const phase = async (name: string, work: () => Promise<void>) => {
    await page.waitForTimeout(3000);
    const from = Date.now();
    await work();
    await page.waitForTimeout(1500);
    phases.push({ phase: name, from, to: Date.now() });
  };
  try {
    await phase('idle (Settings open)', async () => void (await page.waitForTimeout(3000)));
    if (journey === 'restore-file') {
      const file = process.env.GUS_MEASURE_FILE;
      test.skip(!file, 'set GUS_MEASURE_FILE to a Gus backup');
      input = file!.split(/[\/]/).pop()!;
      inputBytes = statSync(file!).size;
      await phase('restore the backup (read by the core, staged, deep-checked, switched in)', async () => {
        await page.getByRole('button', { name: 'Restore from a backup' }).click();
        await invoke(page, 'test_choose_next', { path: file });
        await Promise.all([page.waitForEvent('load', { timeout: 25 * 60_000 }), page.getByRole('button', { name: 'Choose backup and restore' }).click()]);
        await expect(page.getByRole('status').filter({ hasText: 'Restored from' })).toBeVisible({ timeout: 60_000 });
      });
    } else if (journey === 'add-files') {
      const folder = process.env.GUS_MEASURE_FILES;
      test.skip(!folder, 'set GUS_MEASURE_FILES to a folder of files');
      const files = readdirSync(folder!).sort().map((f) => join(folder!, f));
      input = `${files.length} files`;
      inputBytes = files.reduce((n, f) => n + statSync(f).size, 0);
      await openApp(page, '/dev/tools');
      await phase(`add ${files.length} files from disk (read by the core)`, async () => {
        for (const f of files) await invoke(page, 'test_choose_next', { path: f });
        await invoke(page, 'test_choose_next', { path: null }); // then cancel
        await page.getByRole('button', { name: 'Add files from disk' }).click();
        await expect(page.getByLabel('Results log')).toContainText(`Add files from disk: ${files.length} added`, { timeout: 45 * 60_000 });
      });
      if (process.env.GUS_MEASURE_ROUNDTRIP) {
        // F2 closure: the media-containing notebook just filled is backed up and restored through the screens.
        const saved = testInfo.outputPath('roundtrip.zip');
        await openApp(page, '/settings');
        await phase('back up the added files', async () => {
          await invoke(page, 'test_choose_next', { path: saved });
          await page.getByRole('button', { name: 'Back up now' }).click();
          await expect(page.getByRole('status').filter({ hasText: /Backup saved as roundtrip\.zip/ })).toBeVisible({ timeout: 20 * 60_000 });
        });
        await phase('restore that backup (deep check, switch, restart)', async () => {
          await page.getByRole('button', { name: 'Restore from a backup' }).click();
          await invoke(page, 'test_choose_next', { path: saved });
          await Promise.all([page.waitForEvent('load', { timeout: 25 * 60_000 }), page.getByRole('button', { name: 'Choose backup and restore' }).click()]);
          await expect(page.getByRole('status').filter({ hasText: new RegExp(`Restored from roundtrip\\.zip: \\d+ records and ${files.length} media files`) })).toBeVisible({ timeout: 60_000 });
        });
      }
    } else {
      throw new Error(`unknown journey ${journey}`);
    }
  } catch (error) {
    // Say what the page showed, so a wait that never ends is diagnosable.
    writeFileSync(testInfo.outputPath('page-at-failure.txt'), await page.locator('main').innerText().catch((e: unknown) => String(e)));
    throw error;
  } finally {
    s.stop();
    sampling = false;
    await heapLoop;
  }

  const report = phases.map(({ phase, from, to }) => {
    const within = s.samples.filter((x) => x.at >= from && x.at <= to);
    const before = s.samples.filter((x) => x.at < from).slice(-4);
    const peak = (k: keyof Sample) => Math.max(0, ...within.map((x) => x[k]));
    const base = before.length ? Math.min(...before.map((x) => x.total)) : NaN;
    const pageHeap = heap.filter((x) => x.at >= from && x.at <= to).map((x) => x.used);
    const heapBefore = heap.filter((x) => x.at < from).slice(-4).map((x) => x.used);
    return {
      phase,
      seconds: (to - from) / 1000,
      samples: within.length,
      baseTotalMb: MB(base),
      peakTotalMb: MB(peak('total')),
      peakCoreMb: MB(peak('core')),
      peakWebviewMb: MB(peak('webview')),
      riseMb: MB(peak('total') - base),
      processes: peak('processes'),
      pageHeapBaseMb: heapBefore.length ? MB(Math.min(...heapBefore)) : null,
      pageHeapPeakMb: pageHeap.length ? MB(Math.max(...pageHeap)) : null,
    };
  });
  const result = { version: about.version, build, journey, input, inputMb: MB(inputBytes), measure: 'private bytes (commit) of gus.exe and every process under it, sampled every ~0.3 s; page JS heap (JSHeapUsedSize) every ~0.3 s', report };
  writeFileSync(testInfo.outputPath('memory.json'), JSON.stringify({ ...result, samples: s.samples, heap }, null, 2));
  console.log(JSON.stringify(result, null, 2));
});
