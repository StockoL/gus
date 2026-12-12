import { render } from 'preact';
import { App } from './App';
import { recoverImportRuns } from './app/migration/importMepBackup';
import { NewerNotebookError, notebook, startNotebook } from './app/notebook';
import { trackInputModality } from './ui/inputModality';
import { installEntrances } from './ui/motion/entrances';
import { installNavigationFocus } from './ui/navigationFocus';
import { installScrollMemory } from './ui/scrollMemory';
import { setChangeSource } from './ui/hooks/useLiveQuery';
import { onAnyChange, setEngine } from './data/store/engine';
import { TauriEngine } from './data/store/tauriEngine';
import { appTransport, inApp } from './platform/ipc';
import { saveEverything } from './app/leaving';
import { onClosing } from './platform/lifecycle';
import { installNewWindowShortcut } from './platform/windows';

// Live queries re-read after every committed change.
setChangeSource((listener) => onAnyChange(() => listener()));
// Vite bundles the stylesheet and adds a <link> to the page.
import './styles/main.css';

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
    await startNotebook();
    // An import interrupted last time is finished or undone before anything else (GUS_MIGRATION §8.4).
    await recoverImportRuns(notebook);
  } catch (error) {
    // Never a blank screen: say what happened and what to do.
    root.innerHTML = '';
    const message = document.createElement('p');
    message.className = 'start-error';
    message.textContent =
      error instanceof NewerNotebookError
        ? 'This notebook was last used by a newer version of Gus, so this older version won’t open it (it could misread it). Install the newer version of Gus to open it; nothing has been changed.'
        : `Gus couldn’t open its notebook on this device (${error instanceof Error ? error.message : 'unknown error'}). Close Gus and open it again.`;
    root.append(message);
    return;
  }
  trackInputModality();
  installScrollMemory();
  installNavigationFocus();
  installEntrances();
  installNewWindowShortcut();
  render(<App />, root);
}

void start();
