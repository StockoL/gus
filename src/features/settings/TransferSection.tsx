/**
 * Transfer between the chef's own devices (F9 checkpoint 2; D177, D178).
 * Checked transfer, not sync: one device edits at a time; a package carries
 * the notebook (or what changed) and editing authority with it.
 *
 * Tap counts (common paths):
 *   Hand over: Settings → Hand over editing → Save in the dialog = 3 taps
 *     (the first time on a device, 1 more to confirm the private-transfer notice)
 *   Receive: Settings → Receive a package → choose the file = 3 taps; Gus starts again and shows the code
 *   Confirm on the sender: type the code → Confirm = 1 tap and 6 characters
 *   Send captures from a read-only device: Settings → Send captures → Save = 3 taps
 */

import { useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import {
  capturesWaiting,
  confirmTransfer,
  handOver,
  lastIncorporation,
  receivedCode,
  receiveHandover,
  revokeTransferConfirmation,
  saveAgain,
  sendCapturesOnly,
  transferConfirmed,
} from '../../app/transfer/handover';
import { cancelHandover, confirmHandover, holdsAuthority, readAuthority, takeAuthorityHere } from '../../data/transfer/authority';
import { outstandingCount } from '../../data/transfer/reconcile';
import { TransferError } from '../../data/transfer/package';
import { chooseFile, fileNameOf } from '../../platform/files';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { errorText } from '../../ui/primitives/Actions';
import { Notice } from '../../ui/primitives/Page';

type Status = { tone: 'success' | 'danger' | 'info' | 'warning'; text: string } | null;

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'not yet');

function packageName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `gus-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.gus-transfer`;
}

export function TransferSection() {
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(transferConfirmed);
  const [code, setCode] = useState('');
  const [replacing, setReplacing] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);

  const state = useLiveQuery(async () => {
    const authority = await readAuthority(notebook);
    return { authority, holds: await holdsAuthority(notebook), code: await receivedCode(notebook), waiting: await capturesWaiting(notebook), outstanding: await outstandingCount(notebook) };
  }, []);
  const incorporated = lastIncorporation();

  const run = async (work: () => Promise<Status | void>) => {
    setBusy(true);
    try {
      const next = await work();
      if (next !== undefined) setStatus(next);
    } catch (error) {
      setStatus({ tone: 'danger', text: errorText(error) });
    } finally {
      setBusy(false);
    }
  };

  const giveConfirmation = () => {
    confirmTransfer();
    setConfirmed(true);
  };
  const withdrawConfirmation = () => {
    revokeTransferConfirmation();
    setConfirmed(false);
  };

  const hand = () =>
    run(async () => {
      const path = await chooseFile('saveTransfer', packageName());
      if (!path) return null;
      const { manifest } = await handOver(notebook, path, __APP_VERSION__);
      return {
        tone: 'success',
        text: `Saved ${fileNameOf(path)} (${manifest.kind === 'complete' ? 'the whole notebook' : 'what changed'}). This device is read-only now. Receive the package on your other device, then type the code it shows here.`,
      };
    });

  const again = (complete: boolean) =>
    run(async () => {
      const path = await chooseFile('saveTransfer', packageName());
      if (!path) return null;
      await saveAgain(notebook, path, __APP_VERSION__, { complete });
      return { tone: 'success', text: `Saved the same handover again as ${fileNameOf(path)}${complete ? ', with the whole notebook' : ''}. It is safe to receive more than once.` };
    });

  const receive = (path?: string, replace = false) =>
    run(async () => {
      const chosen = path ?? (await chooseFile('openTransfer'));
      if (!chosen) return null;
      setReplacing(null);
      try {
        const receipt = await receiveHandover(notebook, chosen, { replace });
        if (receipt.kind === 'captures') {
          const { added, keptBack } = receipt.incorporation;
          return {
            tone: 'success',
            text: `Added ${added.captures} ${added.captures === 1 ? 'capture' : 'captures'} from ${fileNameOf(chosen)} to the Inbox.${keptBack ? ` ${keptBack} of their links point at something no longer here; they are kept, for you to look at.` : ''}`,
          };
        }
        // Gus starts again on the received notebook, which says what was received (from its authority, durably).
        return { tone: 'success', text: `Received ${fileNameOf(chosen)}. Starting again…` };
      } catch (error) {
        if (error instanceof TransferError && error.replaceable) {
          setReplacing(chosen);
          return { tone: 'warning', text: error.message };
        }
        throw error;
      }
    });

  const confirmCode = () =>
    run(async () => {
      await confirmHandover(notebook, code);
      setCode('');
      return { tone: 'success', text: 'Confirmed: the other device has the notebook and edits it now.' };
    });

  const cancel = () =>
    run(async () => {
      await cancelHandover(notebook);
      return { tone: 'success', text: 'Handover cancelled: no package was saved, and this device edits again.' };
    });

  const recover = () =>
    run(async () => {
      await takeAuthorityHere(notebook);
      setRecovering(false);
      return { tone: 'success', text: 'Editing authority taken here. If the other device is edited too, there will be two versions; neither will be lost, and you’ll choose between them when its package arrives.' };
    });

  const sendCaptures = () =>
    run(async () => {
      const path = await chooseFile('saveTransfer', packageName().replace('gus-', 'gus-captures-'));
      if (!path) return null;
      await sendCapturesOnly(notebook, path, __APP_VERSION__);
      return { tone: 'success', text: `Saved the waiting captures as ${fileNameOf(path)}. Receive it on the device that edits; editing stays where it is. They stay here too until editing returns.` };
    });

  if (!state) return null;
  const { authority, holds, waiting } = state;
  const handed = authority.state === 'relinquished' ? authority.handed : undefined;
  const justReceived = holds && authority.received && authority.since === authority.received.at;

  return (
    <section class="flow settings-section" aria-labelledby="transfer">
      <h2 id="transfer" class="section-label">Transfer between your devices</h2>
      <p>
        One device edits the notebook at a time. Handing over saves a package to carry to your other device (by cable or a memory stick); that device then
        edits, and this one is read-only until a package comes back. This isn’t sync: nothing goes over the internet.
      </p>

      <Notice tone={holds ? 'success' : 'warning'}>
        {holds
          ? authority.recovered
            ? `This device edits the notebook. Editing authority was taken here on ${when(authority.recovered.at)}; the last confirmed transfer was ${when(authority.lastConfirmed)}.`
            : 'This device edits the notebook.'
          : handed
            ? `Read-only: editing was handed over on ${when(handed.at)}${handed.confirmed ? ' and confirmed' : ', waiting for the other device’s code'}. You can still read, search and capture.`
            : 'Read-only: editing authority is on another device, or hasn’t been taken here. You can still read, search and capture.'}
      </Notice>

      {justReceived && state.code && (
        <Notice tone="success">
          Received on {when(authority.received!.at)}: editing is on this device now. Type this code on the other device to confirm:{' '}
          <strong data-testid="transfer-code">{state.code}</strong>. The notebook as it was is kept under Recovery copies.
        </Notice>
      )}

      {state.outstanding > 0 && (
        <Notice tone="warning">
          Both devices were edited before a package arrived, so {state.outstanding} {state.outstanding === 1 ? 'thing differs' : 'things differ'}. This notebook is
          as it was here; the other device’s versions are kept beside it until you choose. <a href="/reconcile">Settle the versions</a>
        </Notice>
      )}

      {!confirmed ? (
        <div class="flow">
          <h3 class="section-label">Before the first handover on this device</h3>
          <p>
            A package holds your notebook as it is, including workplace material and original photos and files. It is for carrying between your own devices
            only. It isn’t encrypted, and Gus can’t check whose device receives it: keep it to yourself, and delete it once received.
          </p>
          <p>This doesn’t change what may be shared or published, or what may ever go to AI. You can withdraw it here at any time.</p>
          <p>
            <button type="button" class="button" onClick={giveConfirmation} disabled={busy}>
              I understand: packages are for my own devices
            </button>
          </p>
        </div>
      ) : (
        <p>
          Packages from this device may carry workplace material to your own devices.{' '}
          <button type="button" class="button" data-variant="ghost" onClick={withdrawConfirmation} disabled={busy}>
            Withdraw
          </button>
        </p>
      )}

      <div class="cluster">
        {holds && (
          <button type="button" class="button" data-variant="primary" onClick={() => void hand()} disabled={busy || !confirmed}>
            Hand over editing
          </button>
        )}
        <button type="button" class="button" onClick={() => void receive()} disabled={busy}>
          Receive a package
        </button>
      </div>

      {handed && (
        <div class="flow">
          {!handed.confirmed && handed.written && (
            <form
              class="cluster"
              onSubmit={(e) => {
                e.preventDefault();
                void confirmCode();
              }}
            >
              <label class="flow">
                <span>Code shown on the other device</span>
                <input class="input" value={code} onInput={(e) => setCode(e.currentTarget.value)} autoComplete="off" autoCapitalize="characters" spellcheck={false} />
              </label>
              <button type="submit" class="button" disabled={busy || code.trim().length < 6}>
                Confirm
              </button>
            </form>
          )}
          <div class="cluster">
            <button type="button" class="button" onClick={() => void again(false)} disabled={busy}>
              Save the package again
            </button>
            <button type="button" class="button" onClick={() => void again(true)} disabled={busy}>
              Save it with the whole notebook
            </button>
            {handed.writeFailed && !handed.written && (
              <button type="button" class="button" onClick={() => void cancel()} disabled={busy}>
                Cancel the handover
              </button>
            )}
          </div>
        </div>
      )}

      {replacing && (
        <div class="flow">
          <div class="cluster">
            <button type="button" class="button" onClick={() => void receive(replacing, true)} disabled={busy}>
              Replace the notebook here
            </button>
            <button type="button" class="button" onClick={() => (setReplacing(null), setStatus(null))} disabled={busy}>
              Keep it as it is
            </button>
          </div>
        </div>
      )}

      {!holds && waiting > 0 && (
        <div class="flow">
          <p>
            {waiting} {waiting === 1 ? 'capture is' : 'captures are'} waiting on this device. They join the notebook when editing returns here, or you can send
            them to the device that edits now.
          </p>
          <p>
            <button type="button" class="button" onClick={() => void sendCaptures()} disabled={busy || !confirmed}>
              Send captures
            </button>
          </p>
        </div>
      )}

      {incorporated && (
        <p>
          On {when(incorporated.at)}, {incorporated.added.captures} {incorporated.added.captures === 1 ? 'capture' : 'captures'} made without editing joined the
          notebook.{incorporated.keptBack ? ` ${incorporated.keptBack} of their links point at something no longer here; they are kept, for you to look at.` : ''}
        </p>
      )}

      {!holds && (
        <div class="flow">
          {recovering ? (
            <>
              <p>
                The other device may still have, or receive, the authority you handed over. If it does and is edited, there will be two versions of your notebook.
                Neither will be lost, and you’ll be able to bring the changes together.
              </p>
              <div class="cluster">
                <button type="button" class="button" onClick={() => void recover()} disabled={busy}>
                  Take editing authority here
                </button>
                <button type="button" class="button" onClick={() => setRecovering(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <p>
              If the other device is lost or out of reach:{' '}
              <button type="button" class="button" data-variant="ghost" onClick={() => setRecovering(true)} disabled={busy}>
                Take editing authority here…
              </button>
            </p>
          )}
        </div>
      )}

      <div aria-live="polite" class="flow">
        {status && <Notice tone={status.tone}>{status.text}</Notice>}
      </div>
    </section>
  );
}
