import { render } from 'preact';
import { App } from './App';
import { recoverImportRuns } from './app/migration/importMepBackup';
import { NewerNotebookError, notebook, startNotebook } from './app/notebook';
import { setUpServiceWorker } from './platform/serviceWorker';
import { trackInputModality } from './ui/inputModality';
import { installEntrances } from './ui/motion/entrances';
import { installNavigationFocus } from './ui/navigationFocus';
import { installScrollMemory } from './ui/scrollMemory';
import { setChangeSource } from './ui/hooks/useLiveQuery';
import { onAnyChange } from './data/store/engine';

// Live queries re-read after every committed change.
setChangeSource((listener) => onAnyChange(() => listener()));
// Vite bundles the stylesheet and adds a <link> to the page.
import './styles/main.css';

async function start() {
  const root = document.getElementById('app')!;
  // Storage changes (D136): said plainly, in a notice that replaces nothing until it must.
  const notice = (text: string, reload: boolean) => {
    let el = document.getElementById('storage-notice');
    if (!el) {
      el = document.createElement('div');
      el.id = 'storage-notice';
      el.className = 'storage-notice';
      el.setAttribute('role', 'alert');
      document.body.prepend(el);
    }
    el.textContent = text;
    if (reload) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button';
      button.dataset.variant = 'primary';
      button.textContent = 'Reload Gus';
      button.addEventListener('click', () => location.reload());
      el.append(' ', button);
    }
  };
  try {
    await startNotebook((event) => {
      if (event === 'blocked') notice('Gus is updating how it stores your notebook. Close Gus in your other windows or tabs to finish; nothing is changed until then.', false);
      else {
        notice('Gus was updated in another window. Reload this window to carry on: what was saved is safe, and this window has stopped so it can’t misread the newer notebook.', true);
        root.setAttribute('inert', '');
      }
    });
    document.getElementById('storage-notice')?.remove();
    // An import interrupted last time is finished or undone before anything else (GUS_MIGRATION §8.4).
    await recoverImportRuns(notebook);
  } catch (error) {
    // Never a blank screen: say what happened and what to do.
    root.innerHTML = '';
    const message = document.createElement('p');
    message.className = 'start-error';
    message.textContent =
      error instanceof NewerNotebookError
        ? 'This notebook was last used by a newer version of Gus, so this older version won’t open it (it could misread it). Reload Gus to get the newer version; nothing has been changed.'
        : `Gus couldn’t open its notebook on this device (${error instanceof Error ? error.message : 'unknown error'}). Close other Gus tabs and try again.`;
    root.append(message);
    return;
  }
  trackInputModality();
  installScrollMemory();
  installNavigationFocus();
  installEntrances();
  render(<App />, root);
  setUpServiceWorker();
}

void start();
