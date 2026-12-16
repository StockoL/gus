/**
 * One voice recording, from Record to stored (F3.3; F10 stage B §5.6). It
 * belongs to the capture being written when it began, and to no other:
 *
 * - `finish` ends it, waits until its bytes are stored and hands it over. Keep,
 *   closing the dialog and closing the window all wait for that. Asking again
 *   while it's under way waits for the same ending; there is never a second copy.
 * - `cancel` (Discard) drops it wherever it has got to: while the microphone is
 *   starting, recording, or being stored.
 * - If it can't be stored, it's held here to try again, or to remove on purpose.
 *
 * No screen and no database here: what it needs is given to it, so every ending
 * can be tested (recording.test.ts).
 */

/** The part of MediaRecorder used. */
export interface RecorderLike {
  readonly state: string;
  readonly mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  start(timeslice: number): void;
  stop(): void;
}

/** The part of MediaStream used: its tracks, stopped when the recording ends. */
export interface StreamLike {
  getTracks(): { stop(): void }[];
}

export interface RecordingPorts<S extends StreamLike> {
  microphone: () => Promise<S>;
  recorder: (stream: S) => RecorderLike;
  /** Stores the bytes and returns the media record's id. */
  store: (recording: Blob, startedAt: string) => Promise<string>;
  /** It's stored: it goes with the capture being written. */
  stored: (id: string, ms: number) => void;
  /** It was stored after the chef had discarded it: take it away again. */
  drop: (id: string) => Promise<void>;
  /** The state changed: show it. */
  changed: () => void;
}

/** `unkept`: recorded, but not stored; held to try again. */
export type RecordingState = 'idle' | 'starting' | 'recording' | 'storing' | 'unkept';

/** Nothing was picked up, so there's nothing to keep. */
export class EmptyRecordingError extends Error {
  constructor() {
    super('nothing was recorded');
    this.name = 'EmptyRecordingError';
  }
}

/** How long to wait for the recorder to say it has stopped, before keeping what it has already given. */
export const STOP_LIMIT_MS = 3_000;

export class Recording<S extends StreamLike> {
  state: RecordingState = 'idle';
  startedMs = 0;
  private startedAt = '';
  private stream: S | null = null;
  private recorder: RecorderLike | null = null;
  private chunks: Blob[] = [];
  private unkept: { blob: Blob; at: string; ms: number } | null = null;
  private ending: Promise<void> | null = null;
  /** Grows with each start and each cancel: work begun under an older number is no longer wanted. */
  private turn = 0;

  constructor(
    private readonly ports: RecordingPorts<S>,
    private readonly stopLimit = STOP_LIMIT_MS,
  ) {}

  /** True while there's sound that a capture being kept must wait for. */
  get outstanding(): boolean {
    return this.state === 'recording' || this.state === 'storing' || this.state === 'unkept';
  }

  /** Begins. Rejects if the microphone can't be used; nothing is left running. */
  async start(): Promise<void> {
    if (this.state !== 'idle') return;
    const turn = ++this.turn;
    this.set('starting');
    let stream: S | null = null;
    try {
      stream = await this.ports.microphone();
      if (turn !== this.turn) {
        // Discarded or closed while the microphone was starting: it must not go on listening.
        release(stream);
        return;
      }
      const recorder = this.ports.recorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      // It stopped by itself (the microphone was unplugged, say): keep what there is.
      recorder.onstop = () => void this.finish().catch(() => undefined);
      recorder.start(1000);
      this.stream = stream;
      this.recorder = recorder;
      this.chunks = chunks;
      this.startedMs = Date.now();
      this.startedAt = new Date(this.startedMs).toISOString();
      this.set('recording');
    } catch (e) {
      if (stream) release(stream);
      if (turn !== this.turn) return;
      this.set('idle');
      throw e;
    }
  }

  /** Ends and stores it. Resolves once nothing is outstanding; rejects if it couldn't be stored (it's held, and this tries again). */
  finish(): Promise<void> {
    if (this.ending) return this.ending;
    if (this.state === 'starting') this.cancel();
    if (this.state === 'idle') return Promise.resolve();
    const ending = this.end(this.turn).finally(() => {
      if (this.ending === ending) this.ending = null;
    });
    this.ending = ending;
    return ending;
  }

  /** Drops it, wherever it has got to. */
  cancel(): void {
    this.turn += 1;
    this.ending = null;
    this.unkept = null;
    const { recorder, stream } = this;
    this.recorder = null;
    this.stream = null;
    this.chunks = [];
    if (recorder) {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // It had stopped already.
      }
    }
    if (stream) release(stream);
    this.set('idle');
  }

  private async end(turn: number): Promise<void> {
    const recorder = this.recorder;
    const stream = this.stream;
    this.set('storing');
    if (!this.unkept && recorder && stream) {
      const { chunks, startedAt: at } = this;
      const ms = Date.now() - this.startedMs;
      await stopped(recorder, this.stopLimit);
      release(stream);
      if (turn !== this.turn) return;
      this.recorder = null;
      this.stream = null;
      this.chunks = [];
      const blob = new Blob(chunks, { type: (recorder.mimeType || 'audio/webm').split(';')[0]! });
      if (!blob.size) {
        this.set('idle');
        throw new EmptyRecordingError();
      }
      this.unkept = { blob, at, ms };
    }
    const recording = this.unkept!;
    let id: string;
    try {
      id = await this.ports.store(recording.blob, recording.at);
    } catch (e) {
      if (turn !== this.turn) return;
      this.set('unkept');
      throw e;
    }
    if (turn !== this.turn) {
      await this.ports.drop(id);
      return;
    }
    this.unkept = null;
    this.ports.stored(id, recording.ms);
    this.set('idle');
  }

  private set(state: RecordingState): void {
    this.state = state;
    this.ports.changed();
  }
}

function release(stream: StreamLike): void {
  for (const track of stream.getTracks()) track.stop();
}

/** Stops the recorder and waits for its last piece; if it never answers, what it gave each second is kept. */
function stopped(recorder: RecorderLike, limit: number): Promise<void> {
  if (recorder.state === 'inactive') return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, limit);
    const done = () => {
      clearTimeout(t);
      resolve();
    };
    recorder.onstop = done;
    try {
      recorder.stop();
    } catch {
      done();
    }
  });
}
