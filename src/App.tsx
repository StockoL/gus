/**
 * The app root: the shell, the routes (one per feature screen), Capture as
 * the central action, and resuming where the chef left off (§11.1). The root
 * is the one place that may import every layer.
 */

import { LocationProvider, Route, Router, useLocation } from 'preact-iso';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { DEPLOYMENT, DEPLOYMENT_NOTICE } from './config/deployment';
import { CaptureDialog, KeptNotice, type Kept } from './features/capture/CaptureDialog';
import { InboxScreen } from './features/capture/InboxScreen';
import { JournalScreen, KitchenScreen, NotFoundScreen, TodayScreen } from './features/destinations/Destinations';
import { CompareScreen } from './features/library/CompareScreen';
import { FormulationEditorScreen } from './features/library/FormulationEditor';
import { LibraryScreen } from './features/library/LibraryScreen';
import { CompositionsScreen } from './features/dev/CompositionsScreen';
import { ToolsScreen } from './features/dev/ToolsScreen';
import { ReconcileScreen } from './features/settings/ReconcileScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { readStored, writeStored } from './platform/storage';
import { navigationStarted } from './ui/navigationFocus';
import { rememberScroll, restoreScroll } from './ui/scrollMemory';
import { AppShell, type Destination } from './ui/shell/AppShell';
import { notebook } from './app/notebook';
import { holdsAuthority } from './data/transfer/authority';
import { outstandingCount } from './data/transfer/reconcile';
import { useLiveQuery } from './ui/hooks/useLiveQuery';
import { Notice } from './ui/primitives/Page';
import { setReadOnly } from './ui/readOnly';

const DESTINATIONS: Destination[] = [
  { href: '/', label: 'Today', icon: 'today' },
  { href: '/library', label: 'Library', icon: 'library' },
  { href: '/journal', label: 'Journal', icon: 'journal' },
  { href: '/kitchen', label: 'Kitchen', icon: 'kitchen' },
];

/** Paths worth reopening at start-up. Dialogs and the camera are never restored. */
const RESUMABLE = new Set(['/', '/library', '/journal', '/kitchen', '/settings', '/inbox', '/reconcile']);
// The editor is resumable, so unfinished work reopens after a restart (S2).
const resumable = (path: string) => RESUMABLE.has(path) || /^\/library\/(preparation|dish|ingredient|menu|supplier|edit)\/[^/]+$/.test(path) || /^\/inbox\/[^/]+$/.test(path);
const RESUME_KEY = 'resume';

/** On a device without editing authority (F9): said once, at the top of every screen, with the way back. */
function ReadOnlyNotice({ path }: { path: string }) {
  const holds = useLiveQuery(() => holdsAuthority(notebook), []);
  useEffect(() => setReadOnly(holds === false), [holds]);
  if (holds !== false || path === '/settings') return null;
  return (
    <Notice tone="warning">
      Read-only on this device: editing is on your other device. You can read, search and capture; captures join the notebook when editing returns.{' '}
      <a href="/settings#transfer">Transfer</a>
    </Notice>
  );
}

/** Versions from another device still to settle (F9 checkpoint 3): said at the top of every screen until settled. */
function ReconcileNotice({ path }: { path: string }) {
  const outstanding = useLiveQuery(() => outstandingCount(notebook), []);
  if (!outstanding || path === '/reconcile') return null;
  return (
    <Notice tone="warning">
      Reconciliation outstanding: {outstanding} {outstanding === 1 ? 'thing differs' : 'things differ'} between your devices. Both versions are kept until you
      choose. <a href="/reconcile">Settle…</a>
    </Notice>
  );
}

function Shell() {
  const location = useLocation();
  const [capturing, setCapturing] = useState(false);
  const [kept, setKept] = useState<Kept | null>(null);
  const first = useRef(true);

  // Where the chef was when Gus last ran, read once before anything below remembers this start's screen.
  const resumeTo = useRef<string | null | undefined>(undefined);
  if (resumeTo.current === undefined) resumeTo.current = readStored<string | null>(RESUME_KEY, null);

  // Resume: on the first load of "/", go back to where the chef was.
  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    const last = resumeTo.current;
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

  // Remember where the chef is, to resume there. A layout effect, so it is written before the screen is
  // shown: an effect after paint could be lost if the window closed or reloaded within that frame
  // (up to 100 ms in a window that isn't painting), which is what the intermittent resume journey hit.
  useLayoutEffect(() => {
    if (resumable(location.path)) writeStored(RESUME_KEY, location.path);
  }, [location.path]);

  return (
    <AppShell destinations={DESTINATIONS} path={location.path} onCapture={() => setCapturing(true)} notice={DEPLOYMENT_NOTICE[DEPLOYMENT]}>
      <ReadOnlyNotice path={location.path} />
      <ReconcileNotice path={location.path} />
      <Router>
        <Route path="/" component={TodayScreen} />
        <Route path="/library" component={LibraryScreen} />
        <Route path="/library/edit/:id" component={FormulationEditorScreen} />
        <Route path="/library/compare" component={CompareScreen} />
        <Route path="/library/:kind/:id" component={LibraryScreen} />
        <Route path="/inbox" component={InboxScreen} />
        <Route path="/inbox/waiting/:id" component={InboxScreen} />
        <Route path="/inbox/:id" component={InboxScreen} />
        <Route path="/journal" component={JournalScreen} />
        <Route path="/kitchen" component={KitchenScreen} />
        <Route path="/settings" component={SettingsScreen} />
        <Route path="/reconcile" component={ReconcileScreen} />
        {/* The layout check never exists in production builds. */}
        <Route path="/dev/compositions" component={DEPLOYMENT === 'production' ? NotFoundScreen : CompositionsScreen} />
        <Route path="/dev/tools" component={DEPLOYMENT === 'production' ? NotFoundScreen : ToolsScreen} />
        <Route default component={NotFoundScreen} />
      </Router>
      <CaptureDialog open={capturing} path={location.path} onClose={() => setCapturing(false)} onKept={setKept} />
      <KeptNotice kept={kept} onDone={() => setKept(null)} />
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
