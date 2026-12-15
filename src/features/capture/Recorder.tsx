/**
 * Recording a voice note into a capture (F3.3; GUS §37, D114). The recording
 * is kept as audio, as recorded: nothing transcribes it (D107, D154). Words
 * the chef dictates with the keyboard's microphone are text, and go in the
 * words box instead; the two are different things.
 *
 * Other people's voices: the chef is reminded to ask before recording anyone
 * else. The microphone is used only between Record and Stop.
 *
 * The bytes reach the notebook in bounded pieces (mediaStore → sendBytes),
 * one recording at a time (D163).
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { errorText } from '../../ui/primitives/Actions';
import { Notice } from '../../ui/primitives/Page';

/** The audio format this device records in, preferring Opus in WebM, which WebView2 and Android record. */
function recordingType(): string {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) ?? '';
}

export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

function elapsedText(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Why the microphone can't be used, in words. */
function microphoneProblem(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Gus isn’t allowed to use the microphone. You can type, or dictate with your keyboard, instead.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'There’s no microphone to record with. You can type instead.';
  if (name === 'NotReadableError') return 'The microphone is in use by something else. Try again when it’s free.';
  return `The recording couldn’t start: ${errorText(e)}`;
}

export function Recorder({ onRecorded }: { onRecorded: (recording: Blob, startedAt: string) => Promise<void> }) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording' | 'saving'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const started = useRef<{ at: string; ms: number } | null>(null);

  const release = () => {
    for (const track of stream.current?.getTracks() ?? []) track.stop();
    stream.current = null;
    recorder.current = null;
  };

  // Leaving the dialog while recording stops it and keeps what was recorded.
  useEffect(() => () => {
    if (recorder.current && recorder.current.state === 'recording') recorder.current.stop();
    else release();
  }, []);

  useEffect(() => {
    if (state !== 'recording') return;
    const t = setInterval(() => setElapsed(Date.now() - (started.current?.ms ?? Date.now())), 500);
    return () => clearInterval(t);
  }, [state]);

  const start = async () => {
    setProblem(null);
    setState('starting');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const type = recordingType();
      const rec = new MediaRecorder(media, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        const at = started.current?.at ?? new Date().toISOString();
        release();
        setState('saving');
        const blob = new Blob(chunks, { type: (rec.mimeType || type || 'audio/webm').split(';')[0] });
        void onRecorded(blob, at)
          .catch((e: unknown) => setProblem(`The recording couldn’t be kept: ${errorText(e)}`))
          .finally(() => setState('idle'));
      };
      recorder.current = rec;
      started.current = { at: new Date().toISOString(), ms: Date.now() };
      setElapsed(0);
      rec.start(1000);
      setState('recording');
    } catch (e) {
      release();
      setState('idle');
      setProblem(microphoneProblem(e));
    }
  };

  const stop = () => recorder.current?.stop();

  return (
    <div class="flow recorder">
      {state === 'recording' ? (
        <div class="cluster recorder__live" role="status">
          <span class="recorder__dot" aria-hidden="true" />
          <span>Recording {elapsedText(elapsed)}</span>
          <button type="button" class="button" data-variant="primary" onClick={stop}>
            Stop
          </button>
        </div>
      ) : (
        <button type="button" class="button" disabled={state !== 'idle'} onClick={() => void start()}>
          {state === 'saving' ? 'Keeping the recording…' : 'Record a voice note'}
        </button>
      )}
      {state === 'recording' && <p class="text-muted capture-dialog__hint">Ask before recording anyone else. The recording is kept as it is; nothing listens to it but you.</p>}
      {problem && <Notice tone="warning">{problem}</Notice>}
    </div>
  );
}
