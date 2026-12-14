import { render } from 'preact';
import { App } from './App';
import { NewerNotebookError, notebook, startNotebook } from './app/notebook';
import { UnfinishedImportError } from './app/recovery/unfinishedImport';
import { trackInputModality } from './ui/inputModality';
import { installEntrances } from './ui/motion/entrances';
import { installKeepFocus } from './ui/keepFocus';
import { installNavigationFocus } from './ui/navigationFocus';
import { installScrollMemory } from './ui/scrollMemory';
import { setChangeSource } from './ui/hooks/useLiveQuery';
import { engine as storeEngine, onAnyChange, setEngine } from './data/store/engine';
import { TauriEngine } from './data/store/tauriEngine';
import { appTransport, inApp } from './platform/ipc';
import { saveEverything } from './app/leaving';
import { onClosing } from './platform/lifecycle';
import { installNewWindowShortcut } from './platform/windows';

// Live queries re-read after every committed change.
setChangeSource((listener) => onAnyChange(() => listener()));
// Vite bundles the stylesheet and adds a <link> to the page.
import './styles/main.css';

/** Says what happened, in place of the app. */
function startMessage(root: HTMLElement, text: string): void {
  root.innerHTML = '';
  const message = document.createElement('p');
  message.className = 'start-error';
  message.textContent = text;
  root.append(message);
}

/**
 * An import from Mep, by an earlier version of Gus, switched this notebook in and
 * never verified it (app/recovery/unfinishedImport.ts). The chef decides; nothing
 * has been written. Two taps at most: choose, then (for keeping) wait for the check.
 */
function unfinishedImportScreen(root: HTMLElement, error: UnfinishedImportError): void {
  root.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'start-error flow';
  const para = (text: string) => {
    const p = document.createElement('p');
    p.textContent = text;
    box.append(p);
  };
  const heading = document.createElement('h1');
  heading.textContent = 'This notebook needs a decision before Gus opens it';
  box.append(heading);
  para('An earlier version of Gus was importing from Mep when it stopped. It had put the imported notebook in place of yours, but never finished checking it. Nothing has been changed since.');
  if (error.checkFailed) para(`Gus checked the imported notebook and found something wrong (${error.checkFailed}), so it won’t keep it.`);
  const button = (label: string, variant: 'primary' | 'ghost', act: () => Promise<void>) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'button';
    b.dataset.variant = variant;
    b.textContent = label;
    b.onclick = () => {
      for (const other of box.querySelectorAll('button')) other.disabled = true;
      act().catch((e: unknown) => startMessage(root, `That didn’t work (${e instanceof Error ? e.message : 'unknown error'}). Close Gus and open it again: nothing more has been changed.`));
    };
    box.append(b);
  };
  if (error.recovery) {
    para('Putting back your notebook from before the import is the safe choice. The imported one is kept as a recovery copy.');
    button('Put back my notebook from before the import', 'primary', async () => {
      await notebook.close(); // open only if a check to keep it failed
      await storeEngine().putBack(error.recovery!);
      window.location.reload();
    });
  } else {
    para('The copy of your notebook from before the import can’t be found, so it can’t be put back from here.');
  }
  if (!error.checkFailed) {
    para('Or keep the imported notebook: Gus checks every record and file first, and keeps it only if nothing is wrong.');
    button('Check and keep the imported notebook', error.recovery ? 'ghost' : 'primary', () => openApp(root, { keepImportRun: error.run.id }));
  }
  root.append(box);
}

async function openApp(root: HTMLElement, options: { keepImportRun?: string } = {}): Promise<void> {
  try {
    await startNotebook(options);
  } catch (error) {
    if (error instanceof UnfinishedImportError) return unfinishedImportScreen(root, error);
    startMessage(
      root,
      error instanceof NewerNotebookError
        ? 'This notebook was last used by a newer version of Gus, so this older version won’t open it (it could misread it). Install the newer version of Gus to open it; nothing has been changed.'
        : `Gus couldn’t open its notebook on this device (${error instanceof Error ? error.message : 'unknown error'}). Close Gus and open it again.`,
    );
    return;
  }
  trackInputModality();
  installScrollMemory();
  installNavigationFocus();
  installKeepFocus();
  installEntrances();
  installNewWindowShortcut();
  render(<App />, root);
}

async function start() {
  const root = document.getElementById('app')!;
  try {
    // The notebook lives in the app's storage core (F1); a plain browser has none.
    if (!inApp()) throw new Error('Gus runs as an installed app; open it from the Start menu or the app drawer');
    const engine = new TauriEngine(appTransport);
    setEngine(engine);
    await engine.listenForChanges();
    // A restore replaced the notebook: every window starts again on the new one.
    await appTransport.listen('gus:replaced', () => window.location.reload());
    // Closing a window waits for what it holds to be saved.
    await onClosing(saveEverything);
  } catch (error) {
    // Never a blank screen: say what happened and what to do.
    startMessage(root, `Gus couldn’t open its notebook on this device (${error instanceof Error ? error.message : 'unknown error'}). Close Gus and open it again.`);
    return;
  }
  // Opens the notebook (an import an earlier build left unfinished is ended, or the chef decides), then the app.
  await openApp(root);
}

void start();
