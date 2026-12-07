/**
 * The app root: the shell, the routes (one per feature screen), Capture as
 * the central action, and resuming where the chef left off (§11.1). The root
 * is the one place that may import every layer.
 */

import { LocationProvider, Route, Router, useLocation } from 'preact-iso';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { DEPLOYMENT, DEPLOYMENT_NOTICE } from './config/deployment';
import { CaptureDialog } from './features/capture/CaptureDialog';
import { JournalScreen, KitchenScreen, NotFoundScreen, TodayScreen } from './features/destinations/Destinations';
import { CompareScreen } from './features/library/CompareScreen';
import { FormulationEditorScreen } from './features/library/FormulationEditor';
import { LibraryScreen } from './features/library/LibraryScreen';
import { FromMepScreen } from './features/settings/FromMepScreen';
import { CompositionsScreen } from './features/dev/CompositionsScreen';
import { ToolsScreen } from './features/dev/ToolsScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { readStored, writeStored } from './platform/storage';
import { navigationStarted } from './ui/navigationFocus';
import { rememberScroll, restoreScroll } from './ui/scrollMemory';
import { AppShell, type Destination } from './ui/shell/AppShell';

const DESTINATIONS: Destination[] = [
  { href: '/', label: 'Today', icon: 'today' },
  { href: '/library', label: 'Library', icon: 'library' },
  { href: '/journal', label: 'Journal', icon: 'journal' },
  { href: '/kitchen', label: 'Kitchen', icon: 'kitchen' },
];

/** Paths worth reopening at start-up. Dialogs and the camera are never restored. */
const RESUMABLE = new Set(['/', '/library', '/journal', '/kitchen', '/settings']);
// The editor is resumable, so unfinished work reopens after a restart (S2).
const resumable = (path: string) => RESUMABLE.has(path) || /^\/library\/(preparation|dish|ingredient|edit)\/[^/]+$/.test(path);
const RESUME_KEY = 'resume';

function Shell() {
  const location = useLocation();
  const [capturing, setCapturing] = useState(false);
  const first = useRef(true);

  // Resume: on the first load of "/", go back to where the chef was.
  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    const last = readStored<string | null>(RESUME_KEY, null);
    if (location.path === '/' && last && last !== '/' && resumable(last)) location.route(last, true);
  }, []);

  // Mark in-app navigation before the new screen renders, so its heading can take focus
  // (children's effects run before this component's).
  // Leaving a screen: remember where it was scrolled to (the DOM still shows it during this render).
  const previousPath = useRef(location.path);
  if (previousPath.current !== location.path) {
    const main = document.getElementById('main');
    if (main) rememberScroll(previousPath.current, main.scrollTop);
    previousPath.current = location.path;
    navigationStarted();
  }

  // A new screen starts at its top; a return (history, or "Back to …") comes back where it was.
  // A layout effect, so the position is right before the browser paints: no jump to the top first.
  // Query changes on the same screen (×2, another formulation) keep the position.
  useLayoutEffect(() => {
    const main = document.getElementById('main');
    if (main) restoreScroll(main, location.path);
  }, [location.path]);

  // Remember where the chef is, to resume there.
  useEffect(() => {
    if (resumable(location.path)) writeStored(RESUME_KEY, location.path);
  }, [location.path]);

  return (
    <AppShell destinations={DESTINATIONS} path={location.path} onCapture={() => setCapturing(true)} notice={DEPLOYMENT_NOTICE[DEPLOYMENT]}>
      <Router>
        <Route path="/" component={TodayScreen} />
        <Route path="/library" component={LibraryScreen} />
        <Route path="/library/edit/:id" component={FormulationEditorScreen} />
        <Route path="/library/compare" component={CompareScreen} />
        <Route path="/library/:kind/:id" component={LibraryScreen} />
        <Route path="/journal" component={JournalScreen} />
        <Route path="/kitchen" component={KitchenScreen} />
        <Route path="/settings" component={SettingsScreen} />
        <Route path="/settings/from-mep" component={FromMepScreen} />
        {/* The layout check never exists in production builds. */}
        <Route path="/dev/compositions" component={DEPLOYMENT === 'production' ? NotFoundScreen : CompositionsScreen} />
        <Route path="/dev/tools" component={DEPLOYMENT === 'production' ? NotFoundScreen : ToolsScreen} />
        <Route default component={NotFoundScreen} />
      </Router>
      <CaptureDialog open={capturing} onClose={() => setCapturing(false)} />
    </AppShell>
  );
}

export function App() {
  return (
    <LocationProvider>
      <Shell />
    </LocationProvider>
  );
}
