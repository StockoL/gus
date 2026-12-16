import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { expect, invoke, test, type Page } from './app';
import { expectNoAxeViolations, expectNoHorizontalOverflow, holdStores, internalOverflow, openApp, restoreFixture, setTextSize } from './helpers';
import { RUN_DIR } from './runDir';

/**
 * F3.2: capture and the quiet Inbox, as the chef uses them. Typed words kept
 * in two taps; what's being written survives Escape and closing; the record
 * on screen offered as what it's about, and removable; photos and files kept
 * as originals; links found on the records themselves; set aside, edit,
 * delete with Undo. Synthetic data only (the scaling fixture, a generated
 * image).
 */

const captureButton = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Capture' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Capture' });
const words = (page: Page) => dialog(page).getByRole('textbox', { name: 'What do you want to keep?' });

/** A tiny synthetic PNG (a 2×2 image), written to a temporary file. */
function syntheticPng(): string {
  const dir = mkdtempSync(join(tmpdir(), 'gus-capture-'));
  const path = join(dir, 'board-by-the-pass.png');
  writeFileSync(path, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64'));
  return path;
}

/** A synthetic 1600 × 1200 PNG, written to a temporary file: wider than the dialog. */
function largePng(): string {
  const path = join(mkdtempSync(join(tmpdir(), 'gus-capture-')), 'large-board.png');
  const crc = (b: Buffer) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.from([0, 0, 6, 64, 0, 0, 4, 176, 8, 0, 0, 0, 0]); // 1600 × 1200, 8-bit grey
  const rows = Buffer.alloc(1601 * 1200, 150);
  for (let y = 0; y < 1200; y++) rows[y * 1601] = 0;
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
  return path;
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    for (const a of document.getAnimations()) if (Number.isFinite(Number(a.effect?.getComputedTiming().endTime))) a.finish();
  });
  mkdirSync(join(RUN_DIR, 'f3-shots'), { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, 'f3-shots', `${test.info().project.name}-${name}.png`) });
}

async function openPreparation(page: Page, name: string): Promise<string> {
  await openApp(page, '/library');
  await page.getByRole('list', { name: 'Preparations' }).getByRole('link', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  return new URL(page.url()).pathname;
}

test.describe('F3: capture and the Inbox', () => {
  test('typed words kept in two taps, back where the chef was, waiting in the Inbox', async ({ page }) => {
    await restoreFixture(page, 'scaling');
    const where = await openPreparation(page, 'Velouté');
    await captureButton(page).click();
    await expect(words(page)).toBeFocused();
    // Nothing to classify first; the record on screen is offered, and can be removed.
    await expect(dialog(page)).toContainText('About the preparation Velouté');
    await dialog(page).getByRole('button', { name: 'Not about this' }).click();
    await expect(dialog(page)).not.toContainText('About the preparation');
    await words(page).fill('Chef: rest the lamb twelve minutes before carving\nthen glaze');
    await dialog(page).getByRole('button', { name: 'Keep' }).click();
    await expect(dialog(page)).toBeHidden();
    // Back where they were, with where it went.
    expect(new URL(page.url()).pathname).toBe(where);
    const kept = page.getByRole('status').filter({ hasText: 'Kept in the Inbox' });
    await expect(kept).toContainText('Chef: rest the lamb twelve minutes before carving');
    await shot(page, 'kept');
    await kept.getByRole('link', { name: 'View' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Chef: rest the lamb twelve minutes before carving' })).toBeVisible();
    await expect(page.locator('.capture-page__words')).toHaveText('Chef: rest the lamb twelve minutes before carving\nthen glaze');
    await expect(page.locator('.capture-page')).toContainText('Not linked to anything yet');
    await expectNoAxeViolations(page, 'capture page');
    await expectNoHorizontalOverflow(page, 'capture page');
    await shot(page, 'capture-page');

    // Set aside, then brought back.
    await page.getByRole('button', { name: 'Set aside' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Set aside.' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Waiting to be sorted' })).toHaveCount(0);
    await page.getByRole('checkbox', { name: /Show set aside/ }).check();
    await page.getByRole('link', { name: /Chef: rest the lamb/ }).click();
    await page.getByRole('button', { name: 'Bring back' }).click();
    // Brought back: the chef stays on it, told where it is, and the list reflects it.
    await expect(page.getByRole('status').filter({ hasText: 'Back in the Inbox.' })).toBeVisible();
    await openApp(page, '/inbox');
    // Nothing set aside now: turning the choice off removes it, quietly (no "(0)" to look after).
    await page.getByRole('checkbox', { name: /Show set aside/ }).click();
    await expect(page.getByRole('list', { name: 'Waiting to be sorted' }).getByRole('link', { name: /Chef: rest the lamb/ })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Show set aside/ })).toHaveCount(0);
  });

  test('what’s being written survives Escape and closing; discarding asks', async ({ page, app }, info) => {
    test.skip(info.project.name === 'phone-320', 'phone-390 and desk cover it');
    await openApp(page, '/');
    await captureButton(page).click();
    await words(page).fill('Ask the sous about the pastry order');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(captureButton(page)).toBeFocused();
    await captureButton(page).click();
    await expect(words(page)).toHaveValue('Ask the sous about the pastry order');
    await dialog(page).getByRole('button', { name: 'Close' }).click();

    // Even across closing the app.
    const again = await app.relaunch();
    await openApp(again, '/');
    await captureButton(again).click();
    await expect(words(again)).toHaveValue('Ask the sous about the pastry order');
    await dialog(again).getByRole('button', { name: 'Discard…' }).click();
    await expect(dialog(again)).toContainText('Discard what you’ve written?');
    await dialog(again).getByRole('button', { name: 'Keep writing' }).click();
    await expect(words(again)).toHaveValue('Ask the sous about the pastry order');
    await dialog(again).getByRole('button', { name: 'Discard…' }).click();
    await dialog(again).getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(dialog(again)).toBeHidden();
    await captureButton(again).click();
    await expect(words(again)).toHaveValue('');
    await expect(dialog(again).getByRole('button', { name: 'Keep' })).toBeDisabled();
  });

  test('about the record on screen: found on that record, never only in the Inbox', async ({ page }) => {
    await restoreFixture(page, 'scaling');
    const velouté = await openPreparation(page, 'Velouté');
    await captureButton(page).click();
    await words(page).fill('Thinner for the fish course');
    await dialog(page).getByRole('button', { name: 'Keep' }).click();
    await expect(dialog(page)).toBeHidden();
    await openApp(page, velouté);
    const linked = page.getByRole('region', { name: 'Captures' });
    await expect(linked.getByRole('link', { name: /Thinner for the fish course/ })).toBeVisible();
    await linked.getByRole('link', { name: /Thinner for the fish course/ }).click();
    await expect(page.locator('.capture-links')).toContainText('About Velouté');
    // The recipe is untouched.
    await openApp(page, velouté);
    await expect(page.getByRole('list').filter({ hasText: 'Revision 1' }).getByRole('listitem')).toHaveCount(1);
  });

  test('a photo kept as the original, linked by the chef, tightened, then deleted and undone', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'once is enough; the phone widths check the page');
    await restoreFixture(page, 'scaling');
    await openApp(page, '/');
    await captureButton(page).click();
    await invoke(page, 'test_choose_next', { path: syntheticPng() });
    await dialog(page).getByRole('button', { name: 'Add photo or file…' }).click();
    await expect(dialog(page).getByRole('list', { name: 'Photos and files' })).toContainText('board-by-the-pass.png');
    await dialog(page).getByRole('textbox', { name: /What’s in it\?/ }).fill('Whiteboard: tonight’s garnish changes');
    await dialog(page).getByRole('button', { name: 'Keep' }).click();
    await page.getByRole('status').filter({ hasText: 'Kept in the Inbox' }).getByRole('link', { name: 'View' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Whiteboard: tonight’s garnish changes' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'board-by-the-pass.png' })).toBeVisible();

    // Linked by the chef, through search.
    await page.getByRole('button', { name: 'Link to…' }).click();
    const link = page.getByRole('dialog', { name: 'Link to…' });
    await link.getByRole('searchbox', { name: /Find a recipe/ }).fill('dill oil');
    await link.getByRole('radio', { name: /^Dill oil\s*Preparation$/ }).check();
    await link.getByRole('button', { name: 'Link', exact: true }).click();
    await expect(page.locator('.capture-links')).toContainText('About Dill oil');

    // Workplace status: tightening needs nothing; loosening needs the chef's recorded choice.
    await page.getByRole('button', { name: 'Workplace status…' }).click();
    const status = page.getByRole('dialog', { name: 'Workplace status' });
    await status.getByRole('combobox', { name: 'Workplace status' }).selectOption('workplace');
    await status.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.capture-page__mark')).toHaveText('Workplace material');
    await page.getByRole('button', { name: 'Workplace status…' }).click();
    await status.getByRole('combobox', { name: 'Workplace status' }).selectOption('personal');
    await expect(status.getByRole('button', { name: 'Save' })).toBeDisabled();
    await status.getByRole('checkbox', { name: /I’m recording that this capture/ }).check();
    await status.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.capture-page__mark')).toHaveCount(0);

    // Found by search, by what the chef wrote about it.
    await openApp(page, '/library');
    await page.getByRole('searchbox', { name: 'Search the Library' }).fill('garnish');
    await expect(page.getByRole('link', { name: /Whiteboard: tonight’s garnish changes/ })).toBeVisible();

    // Deleted with its photo and links, and Undo brings it all back.
    await page.getByRole('link', { name: /Whiteboard: tonight’s garnish changes/ }).click();
    await page.getByRole('button', { name: 'Delete…' }).click();
    await page.getByRole('dialog', { name: 'Delete this capture?' }).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Deleted “Whiteboard: tonight’s garnish changes”.')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('link', { name: /Whiteboard: tonight’s garnish changes/ }).click();
    await expect(page.getByRole('img', { name: 'board-by-the-pass.png' })).toBeVisible();
    await expect(page.locator('.capture-links')).toContainText('About Dill oil');
  });

  test('a voice note kept as audio, never transcribed; dictated words are text', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the synthetic microphone once is enough');
    await openApp(page, '/');
    await captureButton(page).click();
    await words(page).fill('Dictated: check the walk-in temperature');
    await dialog(page).getByRole('button', { name: 'Record a voice note' }).click();
    const live = dialog(page).getByRole('status').filter({ hasText: 'Recording' });
    await expect(live).toBeVisible();
    await expect(dialog(page)).toContainText('Ask before recording anyone else');
    await page.waitForTimeout(1500);
    await live.getByRole('button', { name: 'Stop' }).click();
    await expect(dialog(page).getByRole('list', { name: 'Photos and files' })).toContainText('Recording');
    await dialog(page).getByRole('button', { name: 'Keep' }).click();
    await page.getByRole('status').filter({ hasText: 'Kept in the Inbox' }).getByRole('link', { name: 'View' }).click();
    await expect(page.locator('.capture-page__words')).toHaveText('Dictated: check the walk-in temperature');
    const audio = page.locator('audio.capture-media__audio');
    await expect(audio).toHaveCount(1);
    expect(await audio.evaluate((a: HTMLAudioElement) => a.src.startsWith('blob:'))).toBe(true);
    // Kept as recorded, with when it was made; nothing claims to know what was said.
    await expect(page.locator('.capture-media__caption')).toContainText(/Recording · taken \d+ \w+ \d{4}/);
    await expect(page.locator('.capture-page')).not.toContainText('Transcript');
  });

  // F10 stage B §5.6: a recording belongs to the capture it was made for, however that capture ends.
  const record = async (page: Page, ms = 1200) => {
    await dialog(page).getByRole('button', { name: 'Record a voice note' }).click();
    await expect(dialog(page).getByRole('status').filter({ hasText: 'Recording' })).toBeVisible();
    await page.waitForTimeout(ms);
  };
  const files = (page: Page) => dialog(page).getByRole('list', { name: 'Photos and files' });
  const keep = (page: Page) => dialog(page).getByRole('button', { name: /^Keep(ing…)?$/ });
  /** The Inbox's captures, and the sound and words of each. */
  const inbox = async (page: Page, text: string) => {
    await expect(dialog(page)).toBeHidden(); // kept, before this loads the page again
    await openApp(page, '/inbox');
    await page.getByRole('link', { name: new RegExp(text) }).first().click();
    await expect(page.locator('.capture-page')).toBeVisible();
  };

  test('Keep while still recording keeps the recording with its own capture, and successive captures stay apart', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the synthetic microphone once is enough');
    await openApp(page, '/');
    await captureButton(page).click();
    await words(page).fill('First: rest the dough');
    await record(page);
    await keep(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Kept in the Inbox' })).toContainText('First: rest the dough');

    // The next starts with nothing of the first, and its own recording is its own.
    await captureButton(page).click();
    await expect(words(page)).toHaveValue('');
    await expect(files(page)).toHaveCount(0);
    await record(page);
    await page.keyboard.press('Control+Enter');
    await expect(dialog(page)).toBeHidden();
    await captureButton(page).click();
    await expect(files(page)).toHaveCount(0);
    await words(page).fill('Third: words only');
    await keep(page).click();

    await inbox(page, 'First: rest the dough');
    await expect(page.locator('audio.capture-media__audio')).toHaveCount(1);
    await inbox(page, 'A recording');
    await expect(page.locator('audio.capture-media__audio')).toHaveCount(1);
    await inbox(page, 'Third: words only');
    await expect(page.locator('audio.capture-media__audio')).toHaveCount(0);
  });

  test('Keep pressed again and again while the recording is stored keeps one capture', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the synthetic microphone once is enough');
    await openApp(page, '/');
    await captureButton(page).click();
    await words(page).fill('Only once');
    await record(page);
    const release = await holdStores(context, ['mediaRecords']);
    await keep(page).click();
    await expect(keep(page)).toHaveText('Keeping…');
    await expect(keep(page)).toBeDisabled();
    await expect(words(page)).toHaveAttribute('readonly', '');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Enter');
    await release();
    await expect(dialog(page)).toBeHidden();
    await openApp(page, '/inbox');
    await expect(page.getByRole('link', { name: /Only once/ })).toHaveCount(1);
    await inbox(page, 'Only once');
    await expect(page.locator('audio.capture-media__audio')).toHaveCount(1);
  });

  test('a recording that can’t be stored keeps nothing, says so, and is there to try again', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the synthetic microphone once is enough');
    await openApp(page, '/');
    // The device gives its sound, and the store refuses the bytes until told otherwise.
    await page.evaluate(() => {
      const w = window as unknown as { refuseBytes: boolean };
      w.refuseBytes = true;
      const read = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function () {
        return w.refuseBytes ? Promise.reject(new Error('there is no room on this device')) : read.call(this);
      };
    });
    await captureButton(page).click();
    await words(page).fill('Chef’s words about the stock');
    await record(page);
    await keep(page).click();
    await expect(dialog(page)).toContainText('The recording couldn’t be kept: there is no room on this device');
    await expect(dialog(page)).toBeVisible();
    await expect(words(page)).toHaveValue('Chef’s words about the stock');
    // Closing doesn't lose it, and Keep still won't leave it behind.
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await captureButton(page).click();
    await expect(dialog(page).getByRole('button', { name: 'Remove the recording' })).toBeVisible();
    await keep(page).click();
    await expect(dialog(page)).toContainText('The recording couldn’t be kept');
    await expectNoAxeViolations(page, 'a recording that couldn’t be kept');
    await page.evaluate(() => ((window as unknown as { refuseBytes: boolean }).refuseBytes = false));
    await dialog(page).getByRole('button', { name: 'Try again' }).click();
    await expect(files(page).locator('audio')).toHaveCount(1);
    await keep(page).click();
    await expect(dialog(page)).toBeHidden();
    await inbox(page, 'Chef’s words about the stock');
    await expect(page.locator('audio.capture-media__audio')).toHaveCount(1);
  });

  test('Discard while recording drops the recording; closing keeps it for next time', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the synthetic microphone once is enough');
    await openApp(page, '/');
    await captureButton(page).click();
    await record(page);
    await dialog(page).getByRole('button', { name: 'Discard…' }).click();
    await expect(dialog(page)).toContainText('the recording');
    await dialog(page).getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(dialog(page)).toBeHidden();
    await page.waitForTimeout(1000);
    await captureButton(page).click();
    await expect(files(page)).toHaveCount(0);
    await expect(keep(page)).toBeDisabled();
    // Closed while recording: stopped, and waiting here with the words.
    await words(page).fill('To finish later');
    await record(page);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await captureButton(page).click();
    await expect(words(page)).toHaveValue('To finish later');
    await expect(files(page).locator('audio')).toHaveCount(1);
    // Still there after Gus starts again.
    await openApp(page, '/');
    await captureButton(page).click();
    await expect(files(page).locator('audio')).toHaveCount(1);
  });

  test('closing the window while recording waits until the recording is stored, and it is there next time', async ({ app, page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the synthetic microphone once is enough');
    await openApp(page, '/');
    await captureButton(page).click();
    await words(page).fill('Said at the pass');
    await record(page);
    void invoke(page, 'test_close_window', { label: 'main' }).catch(() => undefined);
    await expect.poll(() => app.child.exitCode, { timeout: 6000, intervals: [100] }).not.toBeNull();
    const again = await app.relaunch();
    await openApp(again, '/');
    await captureButton(again).click();
    await expect(words(again)).toHaveValue('Said at the pass');
    await expect(files(again).locator('audio')).toHaveCount(1);
  });

  test('what’s been added is shown before Keep: the picture, and the recording with its length and a player', async ({ page }) => {
    await openApp(page, '/');
    await captureButton(page).click();
    await invoke(page, 'test_choose_next', { path: largePng() });
    await dialog(page).getByRole('button', { name: 'Add photo or file…' }).click();
    const picture = files(page).getByRole('img', { name: 'large-board.png' });
    await expect(picture).toBeVisible();
    expect(await picture.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBe(1600);
    expect((await picture.boundingBox())!.height).toBeLessThan(120);
    await record(page, 2300);
    await dialog(page).getByRole('button', { name: 'Stop' }).click();
    const sound = files(page).locator('audio');
    await expect(sound).toHaveCount(1);
    await expect(files(page)).toContainText(/Recording · 0:0[23]/);
    // It plays (muted here), from the notebook's own copy.
    expect(await sound.evaluate(async (a: HTMLAudioElement) => { a.muted = true; await a.play(); const playing = !a.paused; a.pause(); return playing; })).toBe(true);
    await expectNoAxeViolations(page, 'capture with a picture and a recording');
    expect(await page.evaluate(internalOverflow), 'capture with a picture and a recording').toEqual([]);
    await shot(page, 'capture-review');
    await setTextSize(page, 200);
    await expectNoHorizontalOverflow(page, 'capture review at 200 %');
    // At 320 px with text doubled, Discard… ran past the dialog before this too (F10 stage B §8): only new overflow counts.
    expect((await page.evaluate(internalOverflow)).filter((o) => !o.includes('"Discard…"')), 'capture review at 200 %').toEqual([]);
    await setTextSize(page, 100);
    await dialog(page).getByRole('button', { name: 'Remove large-board.png' }).click();
    await expect(picture).toHaveCount(0);
    await expect(sound).toHaveCount(1);
    await keep(page).click();
    await inbox(page, 'A recording');
    await expect(page.locator('audio.capture-media__audio')).toHaveCount(1);
    await expect(page.locator('.capture-media__photo')).toHaveCount(0);
  });

  test('a capture used as evidence, worked from beside the draft, and a new recipe made from another', async ({ page }, info) => {
    test.skip(info.project.name === 'phone-320', 'phone-390 and desk cover it');
    await restoreFixture(page, 'scaling');
    await openApp(page, '/');
    const keepAndView = async (text: string) => {
      await captureButton(page).click();
      await words(page).fill(text);
      await dialog(page).getByRole('button', { name: 'Keep' }).click();
      await page.getByRole('status').filter({ hasText: 'Kept in the Inbox' }).getByRole('link', { name: 'View' }).click();
      await expect(page.locator('.capture-page__words')).toHaveText(text);
    };

    // Evidence: kept against the recipe's current version and one step, with the part it comes from.
    await keepAndView('Chef: blanch the dill ten seconds, not thirty');
    await page.getByRole('button', { name: 'Use as evidence for…' }).click();
    const ev = page.getByRole('dialog', { name: 'Use as evidence for…' });
    await ev.getByRole('searchbox', { name: 'Find the recipe' }).fill('dill oil');
    await ev.getByRole('radio', { name: 'Dill oil' }).check();
    const element = ev.getByRole('combobox', { name: /About a line or step/ });
    await expect(element.getByRole('option', { name: 'The whole recipe' })).toHaveCount(1);
    const step = (await element.getByRole('option').allTextContents()).find((t) => t.startsWith('Step '))!;
    await element.selectOption({ label: step });
    await ev.getByRole('textbox', { name: /Which part of this capture/ }).fill('the first sentence');
    await ev.getByRole('button', { name: 'Keep as evidence' }).click();
    await expect(page.getByRole('status').filter({ hasText: /Kept as evidence for Dill oil, version \d+\. The recipe hasn’t changed\./ })).toBeVisible();
    await expect(page.locator('.capture-links')).toContainText('Evidence for Dill oil');
    await expect(page.locator('.capture-links')).toContainText('Still the current version.');
    await expect(page.locator('.capture-links')).toContainText('Not yet worked in.');
    await shot(page, 'evidence-kept');

    // Found on the recipe, and worked from beside the draft.
    await page.locator('.capture-links').getByRole('link', { name: 'Dill oil', exact: true }).click();
    const linked = page.getByRole('region', { name: 'Captures' });
    await expect(linked).toContainText('not yet worked in');
    await linked.getByRole('link', { name: /Work from this/ }).click();
    await expect(page).toHaveURL(/\/library\/edit\/[^?]+\?from=/);
    if (info.project.name !== 'desk-1400') await page.getByRole('tab', { name: 'Working from' }).click();
    const from = page.locator('.working-from');
    await expect(from.locator('.capture-page__words')).toHaveText('Chef: blanch the dill ten seconds, not thirty');
    await expect(from).toContainText('this recipe takes the first sentence');
    await expect(from).toContainText(/Evidence kept against version \d+, about “.+”: still the current version\./);
    await expectNoAxeViolations(page, 'working from');
    await expectNoHorizontalOverflow(page, 'working from');
    await shot(page, 'working-from');
    await from.getByRole('button', { name: 'Worked in' }).click();
    await expect(page.getByText(/^Worked in\./)).toBeVisible();
    await expect(from.getByRole('button', { name: 'Worked in' })).toHaveAttribute('aria-pressed', 'true');
    // How the draft reads is one tap away.
    await from.getByRole('button', { name: 'Show how your draft reads' }).click();
    await expect(page.getByRole('button', { name: 'Show what you’re working from' })).toBeVisible();

    // Nothing pending: it has left the Inbox, and says what happened on its page.
    await openApp(page, '/inbox');
    await expect(page.getByRole('link', { name: /blanch the dill/ })).toHaveCount(0);

    // A new recipe from another capture: a probable repeat is pointed out, never merged.
    await keepAndView('Cucumber relish: salt, then vinegar, sugar and dill');
    await page.getByRole('button', { name: 'New recipe from this…' }).click();
    const nr = page.getByRole('dialog', { name: 'New recipe from this' });
    const name = nr.getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveValue('Cucumber relish: salt, then vinegar, sugar and dill');
    await name.fill('Pickled shallots');
    await expect(nr.getByRole('note')).toContainText('Already in the notebook:');
    await expect(nr.getByRole('note').getByRole('link', { name: 'Pickled shallots' })).toBeVisible();
    await name.fill('Cucumber relish');
    await expect(nr.getByRole('note')).toHaveCount(0);
    await expect(nr.getByRole('radio', { name: 'Not workplace material' })).toHaveCount(0);
    await nr.getByRole('textbox', { name: /Which part of this capture/ }).fill('the whole note');
    await nr.getByRole('button', { name: 'Make the recipe' }).click();
    await expect(page).toHaveURL(/\/library\/edit\/[^?]+\?from=/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Cucumber relish');
    if (info.project.name !== 'desk-1400') await page.getByRole('tab', { name: 'Working from' }).click();
    await expect(page.locator('.working-from .capture-page__words')).toHaveText('Cucumber relish: salt, then vinegar, sugar and dill');
    await expect(page.locator('.working-from')).not.toContainText('Evidence kept against');
  });

  test('a folder of notes, photos and files imported as captures, with provenance and unknown dates', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the native folder choice once is enough');
    const root = join(mkdtempSync(join(tmpdir(), 'gus-import-')), 'Old notes');
    mkdirSync(join(root, 'photos'), { recursive: true });
    writeFileSync(join(root, 'beurre blanc.txt'), 'Beurre blanc\nReduce shallots in white wine, mount with cold butter.');
    writeFileSync(join(root, 'photos', 'pass.png'), readFileSync(syntheticPng()));
    writeFileSync(join(root, 'costing.pdf'), '%PDF-1.4 synthetic');
    writeFileSync(join(root, '.DS_Store'), 'hidden');
    const elsewhere = mkdtempSync(join(tmpdir(), 'gus-not-chosen-'));

    await restoreFixture(page, 'scaling');
    await openApp(page, '/inbox');
    // Only a folder the chef chose can be looked in.
    await expect(invoke(page, 'list_folder', { path: elsewhere })).rejects.toThrow(/only look in a folder you chose/);
    await invoke(page, 'test_choose_next', { path: root });
    await page.getByRole('button', { name: 'Import a folder…' }).click();
    const review = page.getByRole('dialog', { name: 'Import “Old notes”?' });
    await expect(review).toContainText('3 files: 1 note, 1 photo, 1 other file kept as they are.');
    await expect(review).toContainText('1 hidden or system file, or link, left out.');
    await expectNoAxeViolations(page, 'import review');
    await shot(page, 'import-review');
    // The chosen folder grants reading inside it only: not a file beside it, not one reached by "..".
    const outside = join(root, '..', 'outside.txt');
    writeFileSync(outside, 'not chosen');
    const addFile = (path: string) =>
      page.evaluate(async (p) => {
        try {
          await (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke('store', { message: { op: 'addFile', path: p } });
          return 'added';
        } catch (e) {
          return (e as { code?: string }).code ?? String(e);
        }
      }, path);
    expect(await addFile(outside)).toBe('not-chosen');
    expect(await addFile(join(root, 'photos', '..', '..', 'outside.txt'))).toBe('not-chosen');
    expect(await addFile(join(root, 'photos'))).toBe('not-chosen');
    await review.getByRole('button', { name: 'Import' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Imported from “Old notes” into the Inbox: 1 note, 1 photo, 1 other file kept as they are.' })).toBeVisible();
    const list = page.getByRole('list', { name: 'Waiting to be sorted' });
    await expect(list.getByRole('link')).toHaveCount(3);
    await list.getByRole('link', { name: /beurre blanc/ }).click();
    await expect(page.locator('.capture-page__words')).toHaveText('Beurre blanc\nReduce shallots in white wine, mount with cold butter.');
    await expect(page.locator('.capture-page__meta')).toContainText('Imported from Old notes/beurre blanc.txt');
    await expect(page.locator('.capture-page__meta')).toContainText('when it was captured isn’t known');
    await expect(page.locator('.capture-page__meta')).toContainText('file last changed');
    await shot(page, 'imported');
    // Usable before it's interpreted: found by its words.
    await openApp(page, '/library');
    await page.getByRole('searchbox', { name: 'Search the Library' }).fill('shallots');
    await expect(page.getByRole('link', { name: /beurre blanc/ })).toBeVisible();
  });

  test('keyboard only: Capture reached by Tab, kept with Enter or Ctrl+Enter, Escape keeps the words, focus comes back', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'a keyboard is the desk’s');
    await restoreFixture(page, 'scaling');
    await openApp(page, '/library');
    const focusedName = () => page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el ? (el.getAttribute('aria-label') ?? el.textContent ?? '').trim() : '';
    });
    const tabTo = async (name: string | RegExp, limit = 60) => {
      for (let i = 0; i < limit; i++) {
        const now = await focusedName();
        if (typeof name === 'string' ? now === name : name.test(now)) return;
        await page.keyboard.press('Tab');
      }
      throw new Error(`Tab never reached ${String(name)}`);
    };
    const capture = page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Capture' });

    // Reached by Tab, opened with Enter, the words box ready to type in.
    await tabTo(/^\+?\s*Capture$/);
    await expect(capture).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(words(page)).toBeFocused();
    await page.keyboard.type('Keyboard: taste the stock before reducing');
    // Kept with the Keep button, reached by Tab.
    await tabTo('Keep');
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeHidden();
    await expect(capture).toBeFocused();

    // Escape closes and keeps what was typed for next time.
    await page.keyboard.press('Enter');
    await expect(words(page)).toBeFocused();
    await page.keyboard.type('Half a thought');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(capture).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(words(page)).toHaveValue('Half a thought');
    await expect(words(page)).toBeFocused();
    // Ctrl+Enter keeps from the words box.
    await page.keyboard.type(', finished');
    await page.keyboard.press('Control+Enter');
    await expect(dialog(page)).toBeHidden();
    await expect(capture).toBeFocused();

    // The notice's View is reachable by Tab, and opens it.
    await tabTo('View');
    await page.keyboard.press('Enter');
    await expect(page.locator('.capture-page__words')).toHaveText('Half a thought, finished');
    await openApp(page, '/inbox');
    await expect(page.getByRole('list', { name: 'Waiting to be sorted' }).getByRole('link')).toHaveCount(2);
  });

  test('evidence set aside, and Undo: on the capture page and beside the draft', async ({ page }, info) => {
    test.skip(info.project.name === 'phone-320', 'phone-390 and desk cover it');
    await restoreFixture(page, 'scaling');
    await openApp(page, '/');
    await captureButton(page).click();
    await words(page).fill('Sous: maybe less oil in the dill oil');
    await dialog(page).getByRole('button', { name: 'Keep' }).click();
    await page.getByRole('status').filter({ hasText: 'Kept in the Inbox' }).getByRole('link', { name: 'View' }).click();
    await page.getByRole('button', { name: 'Use as evidence for…' }).click();
    const ev = page.getByRole('dialog', { name: 'Use as evidence for…' });
    await ev.getByRole('searchbox', { name: 'Find the recipe' }).fill('dill oil');
    await ev.getByRole('radio', { name: 'Dill oil' }).check();
    await ev.getByRole('button', { name: 'Keep as evidence' }).click();
    const links = page.locator('.capture-links');
    await expect(links).toContainText('Not yet worked in.');

    // On the capture page: set aside, it leaves the Inbox; Undo brings both back.
    await page.getByRole('button', { name: /^Outcome…/ }).click();
    const outcome = page.getByRole('dialog', { name: 'What happened with it?' });
    await outcome.getByRole('radio', { name: /^Set aside/ }).check();
    await outcome.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status').filter({ hasText: /^Set aside\./ })).toBeVisible();
    await expect(links).toContainText('Set aside.');
    await page.getByRole('status').filter({ hasText: /^Set aside\./ }).getByRole('button', { name: 'Undo' }).click();
    await expect(links).toContainText('Not yet worked in.');
    await openApp(page, '/inbox');
    await expect(page.getByRole('list', { name: 'Waiting to be sorted' }).getByRole('link', { name: /less oil/ })).toBeVisible();

    // Beside the draft: the same, and the recipe is unchanged throughout.
    await page.getByRole('link', { name: /less oil/ }).click();
    await page.getByRole('link', { name: /Work from this/ }).click();
    if (info.project.name !== 'desk-1400') await page.getByRole('tab', { name: 'Working from' }).click();
    const from = page.locator('.working-from');
    await from.getByRole('button', { name: 'Set aside' }).click();
    await expect(page.getByText(/^Set aside\./)).toBeVisible();
    await expect(from.getByRole('button', { name: 'Set aside' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Undone: the evidence is pending again.')).toBeVisible();
    await expect(from.getByRole('button', { name: 'Set aside' })).toHaveAttribute('aria-pressed', 'false');
    await expect(from).toContainText('Not yet worked in.');
    await expect(page.locator('.editor-bar__status')).toHaveText('No changes yet');
    await openApp(page, '/inbox');
    await expect(page.getByRole('link', { name: /less oil/ })).toBeVisible();
  });

  test('an import carried on only for the same folder: a namesake is a new import, a changed file is imported again', async ({ page }, info) => {
    test.skip(info.project.name !== 'desk-1400', 'the native folder choice once is enough');
    test.setTimeout(240_000);
    const make = (count: number) => {
      const root = join(mkdtempSync(join(tmpdir(), 'gus-import-')), 'Old notes');
      mkdirSync(root, { recursive: true });
      for (let i = 0; i < count; i++) writeFileSync(join(root, `note ${String(i).padStart(3, '0')}.txt`), `Note ${i}`);
      return root;
    };
    const first = make(300);
    const namesake = make(3);
    const importButton = page.getByRole('button', { name: /^(Import a folder…|Import or carry on…)$/ });
    const choose = async (folder: string) => {
      await invoke(page, 'test_choose_next', { path: folder });
      await importButton.click();
    };
    const review = page.getByRole('dialog', { name: /“Old notes”\?$/ });

    await restoreFixture(page, 'scaling');
    await openApp(page, '/inbox');
    // Interrupted part-way.
    await choose(first);
    await review.getByRole('button', { name: 'Import', exact: true }).click();
    await page.locator('.inbox-import__progress').getByRole('button', { name: 'Stop' }).click();
    const stopped = page.getByRole('status').filter({ hasText: /^Stopped after \d+ of 300 files from “Old notes”/ });
    await expect(stopped).toBeVisible();
    const done = Number((await stopped.textContent())!.match(/Stopped after (\d+)/)![1]);
    expect(done).toBeGreaterThan(0);
    expect(done).toBeLessThan(300);
    await expect(page.getByRole('status').filter({ hasText: 'An import from “Old notes” didn’t finish.' })).toBeVisible();

    // Another folder with the same name is never taken for it.
    await choose(namesake);
    await expect(review).toHaveAccessibleName('Import “Old notes”?');
    await expect(review).toContainText('This isn’t the folder of the unfinished import “Old notes”, only one with the same name.');
    await review.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Imported from “Old notes” into the Inbox: 3 notes.' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'An import from “Old notes” didn’t finish.' })).toBeVisible();

    // A file the interrupted import took is changed before carrying on: imported again, and said so.
    writeFileSync(join(first, 'note 000.txt'), 'Note 0, corrected');
    const later = new Date(Date.now() + 60_000);
    utimesSync(join(first, 'note 000.txt'), later, later);
    await choose(first);
    await expect(review).toHaveAccessibleName('Carry on importing “Old notes”?');
    await expect(review).toContainText(`${done - 1} already imported by this import and unchanged`);
    await expect(review).toContainText('1 file has changed since this import first took it: note 000.txt.');
    await expect(review.getByRole('button', { name: 'Start a new import' })).toBeVisible();
    await review.getByRole('button', { name: 'Carry on' }).click();
    // The rest of 300 files takes a while; the namesake's message may still show meanwhile.
    const finished = page.getByRole('status').filter({ hasText: /^Imported from “Old notes” into the Inbox:.*already imported/ });
    await expect(finished).toContainText(`${done - 1} already imported.`, { timeout: 180_000 });
    await expect(finished).toContainText('1 file had changed since it was first imported, so it was imported again as a new capture; the earlier one is as it was: note 000.txt.');
    await expect(page.getByRole('status').filter({ hasText: 'didn’t finish' })).toHaveCount(0);

    // The changed note is there as a new capture (that the earlier one is kept as it was is unit-tested).
    await openApp(page, '/library');
    const search = page.getByRole('searchbox', { name: 'Search the Library' });
    await search.fill('corrected');
    await expect(page.getByRole('link', { name: /note 000/ })).toHaveCount(1);
    // Choosing it again now is a new import, not a resumption.
    await openApp(page, '/inbox');
    await choose(first);
    await expect(review).toHaveAccessibleName('Import “Old notes”?');
    await review.getByRole('button', { name: 'Cancel' }).click();
  });

  test('evidence that disagrees: shown together, neither taken as right, settled by context, the originals kept', async ({ page }, info) => {
    test.skip(info.project.name === 'phone-320', 'phone-390 and desk cover it');
    await restoreFixture(page, 'scaling');
    await openApp(page, '/');
    const keepAsEvidence = async (text: string) => {
      await captureButton(page).click();
      await words(page).fill(text);
      await dialog(page).getByRole('button', { name: 'Keep' }).click();
      await page.getByRole('status').filter({ hasText: 'Kept in the Inbox' }).getByRole('link', { name: 'View' }).click();
      await page.getByRole('button', { name: 'Use as evidence for…' }).click();
      const ev = page.getByRole('dialog', { name: 'Use as evidence for…' });
      await ev.getByRole('searchbox', { name: 'Find the recipe' }).fill('dill oil');
      await ev.getByRole('radio', { name: 'Dill oil' }).check();
      await ev.getByRole('button', { name: 'Keep as evidence' }).click();
      await expect(page.locator('.capture-links')).toContainText('Not yet worked in.');
    };
    await keepAsEvidence('Head chef: blanch the dill 10 s');
    await keepAsEvidence('Old card: blanch the dill 30 s');

    // The chef says they disagree; nothing was detected.
    await expect(page.getByRole('region', { name: 'Uncertain' })).toHaveCount(0);
    await page.getByRole('button', { name: /^Disagrees with…/ }).click();
    const disagree = page.getByRole('dialog', { name: 'Disagrees with…' });
    await disagree.getByRole('checkbox', { name: /^Head chef: blanch the dill 10 s/ }).check();
    await disagree.getByRole('textbox', { name: /What differs/ }).fill('10 s or 30 s?');
    await disagree.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Recorded: the evidence disagrees.' })).toBeVisible();
    const here = page.getByRole('region', { name: 'Uncertain' });
    await expect(here).toContainText('Evidence disagrees');
    await expect(here).toContainText('not settled');
    await expect(here).toContainText('10 s or 30 s?');
    await expect(here).toContainText('About Dill oil');

    // On the recipe: both pieces together, in the order captured, neither marked right.
    await page.locator('.capture-links').getByRole('link', { name: 'Dill oil', exact: true }).click();
    const recipe = page.getByRole('region', { name: 'Uncertain' });
    const pieces = recipe.getByRole('list', { name: /Evidence that disagrees: 2 pieces/ }).getByRole('link');
    await expect(pieces).toHaveCount(2);
    await expect(pieces.nth(0)).toContainText('Head chef: blanch the dill 10 s');
    await expect(pieces.nth(1)).toContainText('Old card: blanch the dill 30 s');
    await expect(recipe).toContainText(/version \d+/);
    await expectNoAxeViolations(page, 'recipe uncertain');
    await expectNoHorizontalOverflow(page, 'recipe uncertain');
    await shot(page, 'disagreement');

    // Settled by context: the contexts are required, and recorded.
    await recipe.getByRole('button', { name: /^Resolve…/ }).click();
    const resolve = page.getByRole('dialog', { name: 'How was it settled?' });
    await resolve.getByRole('radio', { name: /^Both hold, in different contexts/ }).check();
    await expect(resolve.getByRole('button', { name: 'Save' })).toBeDisabled();
    await resolve.getByRole('textbox', { name: /When each one holds/ }).fill('10 s for the oil, 30 s for the purée');
    await resolve.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Settled: both hold, in different contexts. The evidence is kept as it was.' })).toBeVisible();
    await expect(recipe).toContainText('Both hold, in different contexts. 10 s for the oil, 30 s for the purée');
    await expect(recipe).toContainText('settled');
    await shot(page, 'disagreement-settled');

    // The originals and their evidence are as they were.
    await pieces.nth(0).click();
    await expect(page.locator('.capture-page__words')).toHaveText('Head chef: blanch the dill 10 s');
    await expect(page.locator('.capture-links')).toContainText('Not yet worked in.');
    await expect(page.getByRole('region', { name: 'Uncertain' })).toContainText('Both hold, in different contexts');

    // Reopened: the earlier resolution is kept.
    await page.getByRole('region', { name: 'Uncertain' }).getByRole('button', { name: /^Reopen/ }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Reopened. The earlier resolution is kept.' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Uncertain' })).toContainText('not settled');
    await expect(page.getByRole('region', { name: 'Uncertain' })).toContainText('Settled before, then reopened: Both hold, in different contexts (10 s for the oil, 30 s for the purée)');
  });

  test('uncertainty noted by hand: on a capture, and on a line of a recipe version, with Undo', async ({ page }, info) => {
    test.skip(info.project.name === 'phone-320', 'phone-390 and desk cover it');
    await restoreFixture(page, 'scaling');
    await openApp(page, '/');
    await captureButton(page).click();
    await words(page).fill('Brine: salt 1? 7? g per litre');
    await dialog(page).getByRole('button', { name: 'Keep' }).click();
    await page.getByRole('status').filter({ hasText: 'Kept in the Inbox' }).getByRole('link', { name: 'View' }).click();

    // Optional and light: a kind and a note, nothing else asked.
    await page.getByRole('button', { name: 'Not sure about…', exact: true }).click();
    const note = page.getByRole('dialog', { name: 'What isn’t certain?' });
    await expect(note.getByRole('radio')).toHaveCount(8);
    await note.getByRole('radio', { name: /^Unclear handwriting/ }).check();
    await note.getByRole('textbox', { name: /Note/ }).fill('1 or 7?');
    await note.getByRole('button', { name: 'Save' }).click();
    const noted = page.getByRole('status').filter({ hasText: 'Noted as uncertain. The capture is as it was.' });
    await expect(noted).toBeVisible();
    const here = page.getByRole('region', { name: 'Uncertain' });
    await expect(here).toContainText('Unclear handwriting');
    await expect(here).toContainText('1 or 7?');
    await expect(page.locator('.capture-page__words')).toHaveText('Brine: salt 1? 7? g per litre');
    // Undo takes it away; Delete then Undo brings it back.
    await noted.getByRole('button', { name: 'Undo' }).click();
    await expect(here).toHaveCount(0);
    await page.getByRole('button', { name: 'Not sure about…', exact: true }).click();
    await note.getByRole('radio', { name: /^Unclear handwriting/ }).check();
    await note.getByRole('button', { name: 'Save' }).click();
    await here.getByRole('button', { name: /^Delete/ }).click();
    await expect(here).toHaveCount(0);
    await page.getByRole('status').filter({ hasText: 'Deleted. Nothing it was about has changed.' }).getByRole('button', { name: 'Undo' }).click();
    await expect(here).toContainText('Unclear handwriting');
    // It's still in the Inbox: noting an uncertainty doesn't organise anything.
    await openApp(page, '/inbox');
    await expect(page.getByRole('list', { name: 'Waiting to be sorted' }).getByRole('link', { name: /Brine: salt/ })).toBeVisible();

    // On a recipe: against a line of the current version. What the recipe already shows isn't offered.
    await openPreparation(page, 'Dill oil');
    await page.getByRole('button', { name: 'Not sure about… this recipe' }).click();
    await expect(note.getByRole('radio', { name: /^Missing quantity/ })).toHaveCount(0);
    await expect(note.getByRole('radio', { name: /^Yield not known/ })).toHaveCount(0);
    await note.getByRole('radio', { name: /^Storage not known/ }).check();
    const element = note.getByRole('combobox', { name: /Which line or step of version \d+/ });
    const line = (await element.getByRole('option').allTextContents()).find((t) => t !== 'The whole recipe' && !/^\d+\. /.test(t))!;
    await element.selectOption({ label: line });
    await note.getByRole('textbox', { name: /Note/ }).fill('Keeps how long once made?');
    await note.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status').filter({ hasText: /Noted as uncertain, against version \d+\. The recipe is as it was\./ })).toBeVisible();
    const recipe = page.getByRole('region', { name: 'Uncertain' });
    await expect(recipe).toContainText('Storage not known');
    await expect(recipe).toContainText(`“${line}”`);
    await expect(recipe).toContainText('still the current version');
    await shot(page, 'uncertain-line');
    await expectNoAxeViolations(page, 'recipe uncertainty');
  });

  test('the Inbox and a capture read well: axe light and dark, 200 % text, 48 px controls, no overflow', async ({ page }) => {
    await restoreFixture(page, 'scaling');
    await openApp(page, '/');
    for (const text of ['Sous: more acid in the beurre blanc', 'Supplier: wild garlic in from Thursday']) {
      await captureButton(page).click();
      await words(page).fill(text);
      // Kept while the last one's notice still shows: the notice never stands in the way, and
      // what was typed straight after opening is what's kept.
      await expect(words(page)).toHaveValue(text, { timeout: 5000 });
      await expect(dialog(page).getByRole('button', { name: 'Keep' })).toBeEnabled({ timeout: 5000 });
      await dialog(page).getByRole('button', { name: 'Keep' }).click({ timeout: 10_000 });
      await expect(dialog(page)).toBeHidden();
    }
    await openApp(page, '/inbox');
    await expect(page.getByRole('list', { name: 'Waiting to be sorted' }).getByRole('listitem')).toHaveCount(2);
    await expectNoAxeViolations(page, 'inbox');
    await expectNoHorizontalOverflow(page, 'inbox');
    await shot(page, 'inbox');
    await page.getByRole('link', { name: /Sous: more acid/ }).click();
    for (const scheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await expectNoAxeViolations(page, `capture ${scheme}`);
    }
    await setTextSize(page, 200);
    await expectNoHorizontalOverflow(page, 'capture at 200 % text');
    await setTextSize(page, 100);
    for (const name of ['Link to…', 'Edit…', 'Workplace status…', 'Set aside', 'Delete…']) {
      const box = await page.getByRole('button', { name }).boundingBox();
      expect(box!.height, name).toBeGreaterThanOrEqual(47.5);
    }
    await captureButton(page).click();
    await expectNoAxeViolations(page, 'capture dialog');
    await shot(page, 'capture-dialog');
    for (const name of ['Add photo or file…', 'Close']) {
      const box = await dialog(page).getByRole('button', { name }).boundingBox();
      expect(box!.height, name).toBeGreaterThanOrEqual(47.5);
    }
  });
});
