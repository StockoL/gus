/**
 * Recording a voice note into a capture (F3.3; GUS §37, D114). The recording
 * is kept as audio, as recorded: nothing transcribes it (D107, D154). Words
 * the chef dictates with the keyboard's microphone are text, and go in the
 * words box instead; the two are different things.
 *
 * Other people's voices: the chef is reminded to ask before recording anyone
 * else. The microphone is used only between Record and Stop.
 *
 * The recording itself is app/capture/recording.ts, held by the capture dialog
 * (which outlives its contents), so Keep, Discard and closing each end it
 * properly. This shows it. The bytes reach the notebook in bounded pieces
 * (mediaStore → sendBytes), one recording at a time (D163).
 */

import { useEffect, useState } from 'preact/hooks';
import { EmptyRecordingError, type RecorderLike, type Recording } from '../../app/capture/recording';
import { errorText } from '../../ui/primitives/Actions';
import { Notice } from '../../ui/primitives/Page';
import { lengthText } from '../../ui/words';

/** The audio format this device records in, preferring Opus in WebM, which WebView2 and Android record. */
function recordingType(): string {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) ?? '';
}

export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

export const microphone = () => navigator.mediaDevices.getUserMedia({ audio: true });

export function recorderFor(stream: MediaStream): RecorderLike {
  const type = recordingType();
  return new MediaRecorder(stream, type ? { mimeType: type } : undefined) as RecorderLike;
}

/** Why the microphone can't be used, in words. */
function microphoneProblem(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Gus isn’t allowed to use the microphone. You can type, or dictate with your keyboard, instead.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'There’s no microphone to record with. You can type instead.';
  if (name === 'NotReadableError') return 'The microphone is in use by something else. Try again when it’s free.';
  return `The recording couldn’t start: ${errorText(e)}`;
}

/** Why a recording isn't with the capture, in words. */
export function unkeptText(e: unknown): string {
  return e instanceof EmptyRecordingError ? 'Nothing was picked up, so there’s no recording to keep.' : `The recording couldn’t be kept: ${errorText(e)}`;
}

/** `problem` is the dialog's: it outlives a closing, so a recording that couldn't be kept still says why. */
export function Recorder({ recording, busy, problem, onProblem }: { recording: Recording<MediaStream>; busy: boolean; problem: string | null; onProblem: (text: string | null) => void }) {
  const { state } = recording;
  const [, tick] = useState(0);
  useEffect(() => {
    if (state !== 'recording') return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [state]);

  const start = () => {
    onProblem(null);
    void recording.start().catch((e: unknown) => onProblem(microphoneProblem(e)));
  };
  const finish = () => {
    onProblem(null);
    void recording.finish().catch((e: unknown) => onProblem(unkeptText(e)));
  };

  return (
    <div class="flow recorder">
      {state === 'recording' && (
        <div class="cluster recorder__live" role="status">
          <span class="recorder__dot" aria-hidden="true" />
          <span>Recording {lengthText(Date.now() - recording.startedMs)}</span>
          <button type="button" class="button" data-variant="primary" onClick={finish}>
            Stop
          </button>
        </div>
      )}
      {state !== 'recording' && state !== 'unkept' && (
        <button type="button" class="button" disabled={state !== 'idle' || busy} onClick={start}>
          {state === 'storing' ? 'Keeping the recording…' : 'Record a voice note'}
        </button>
      )}
      {state === 'recording' && <p class="text-muted capture-dialog__hint">Ask before recording anyone else. The recording is kept as it is; nothing listens to it but you.</p>}
      {problem && <Notice tone="warning">{problem}</Notice>}
      {state === 'unkept' && (
        <div class="cluster">
          <button type="button" class="button" disabled={busy} onClick={finish}>
            Try again
          </button>
          <button
            type="button"
            class="button"
            data-variant="ghost"
            disabled={busy}
            onClick={() => {
              onProblem(null);
              recording.cancel();
            }}
          >
            Remove the recording
          </button>
        </div>
      )}
    </div>
  );
}
