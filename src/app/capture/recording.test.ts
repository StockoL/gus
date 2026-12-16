import { describe, expect, it } from 'vitest';
import { EmptyRecordingError, Recording, type RecorderLike } from './recording';

/** A synthetic microphone and recorder: gives what it's told to, and stops when asked (or never says so). */
function device(options: { gives?: string; answersStop?: boolean } = {}) {
  const tracks: { stopped: boolean }[] = [];
  const recorders: (RecorderLike & { give: (text: string) => void })[] = [];
  return {
    recorders,
    listening: () => tracks.filter((t) => !t.stopped).length,
    microphone: async () => {
      const track = { stopped: false };
      tracks.push(track);
      return { getTracks: () => [{ stop: () => void (track.stopped = true) }] };
    },
    recorder: () => {
      const r = {
        state: 'inactive',
        mimeType: 'audio/webm;codecs=opus',
        ondataavailable: null as RecorderLike['ondataavailable'],
        onstop: null as RecorderLike['onstop'],
        give: (text: string) => r.ondataavailable?.({ data: new Blob([text]) }),
        start: () => void (r.state = 'recording'),
        stop: () => {
          r.state = 'inactive';
          if (options.answersStop === false) return;
          queueMicrotask(() => {
            r.give(options.gives ?? 'sound');
            r.onstop?.();
          });
        },
      };
      recorders.push(r);
      return r;
    },
  };
}

/** A recording wired to a capture being written, whose media are `kept`. */
function setUp(d = device(), before: () => Promise<void> = async () => undefined) {
  const kept: { id: string; text: string }[] = [];
  const dropped: string[] = [];
  const texts = new Map<string, string>();
  const recording = new Recording(
    {
      microphone: d.microphone,
      recorder: d.recorder,
      store: async (blob) => {
        await before();
        const id = `m${texts.size + 1}`;
        texts.set(id, await blob.text());
        return id;
      },
      stored: (id) => void kept.push({ id, text: texts.get(id)! }),
      drop: async (id) => void dropped.push(id),
      changed: () => undefined,
    },
    30,
  );
  return { recording, kept, dropped, texts, d };
}

const moment = () => new Promise((r) => setTimeout(r, 5));

describe('a voice recording belongs to the capture it was made for (F10 stage B §5.6)', () => {
  it('finishing waits until it is stored, then hands it over once, with the microphone released', async () => {
    const t = setUp();
    await t.recording.start();
    expect(t.recording.state).toBe('recording');
    await t.recording.finish();
    expect(t.kept).toEqual([{ id: 'm1', text: 'sound' }]);
    expect(t.recording.state).toBe('idle');
    expect(t.d.listening()).toBe(0);
  });

  it('asking to finish again, at any point, waits for the same ending and never stores twice', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const t = setUp(device(), () => gate);
    await t.recording.start();
    const all = [t.recording.finish(), t.recording.finish()];
    await moment();
    expect(t.recording.state).toBe('storing');
    expect(t.recording.outstanding).toBe(true);
    expect(t.kept).toEqual([]);
    all.push(t.recording.finish());
    open();
    await Promise.all(all);
    await t.recording.finish();
    expect(t.texts.size).toBe(1);
    expect(t.kept).toHaveLength(1);
  });

  it('a recording that can’t be stored is held, not handed over, and trying again keeps the same sound', async () => {
    let failing = true;
    const t = setUp(device({ gives: 'the only take' }), async () => {
      if (failing) throw new Error('no room');
    });
    await t.recording.start();
    await expect(t.recording.finish()).rejects.toThrow('no room');
    expect(t.recording.state).toBe('unkept');
    expect(t.recording.outstanding).toBe(true);
    expect(t.kept).toEqual([]);
    await t.recording.start(); // can't record over it
    expect(t.d.recorders).toHaveLength(1);
    await expect(t.recording.finish()).rejects.toThrow('no room');
    failing = false;
    await t.recording.finish();
    expect(t.kept).toEqual([{ id: 'm1', text: 'the only take' }]);
  });

  it('a recorder that never says it has stopped: what it already gave is kept', async () => {
    const t = setUp(device({ answersStop: false }));
    await t.recording.start();
    t.d.recorders[0]!.give('first second, ');
    t.d.recorders[0]!.give('second second');
    await t.recording.finish();
    expect(t.kept).toEqual([{ id: 'm1', text: 'first second, second second' }]);
    expect(t.d.listening()).toBe(0);
  });

  it('a recording with nothing in it says so and leaves nothing outstanding', async () => {
    const t = setUp(device({ gives: '' }));
    await t.recording.start();
    await expect(t.recording.finish()).rejects.toBeInstanceOf(EmptyRecordingError);
    expect(t.recording.state).toBe('idle');
    expect(t.texts.size).toBe(0);
    await t.recording.finish();
  });

  it('a microphone that stops by itself: what was recorded is kept', async () => {
    const t = setUp();
    await t.recording.start();
    t.d.recorders[0]!.stop();
    await moment();
    expect(t.kept).toHaveLength(1);
    expect(t.recording.state).toBe('idle');
  });

  it('discarding while recording drops it: nothing is stored and the microphone is released', async () => {
    const t = setUp();
    await t.recording.start();
    t.recording.cancel();
    await moment();
    expect(t.texts.size).toBe(0);
    expect(t.kept).toEqual([]);
    expect(t.d.listening()).toBe(0);
  });

  it.each(['cancel', 'finish'] as const)('%s while the microphone is starting never leaves it listening', async (how) => {
    const t = setUp();
    const starting = t.recording.start();
    await t.recording[how]();
    await starting;
    expect(t.recording.state).toBe('idle');
    expect(t.d.recorders).toEqual([]);
    expect(t.d.listening()).toBe(0);
  });

  it('discarding while it is stored takes the stored copy away, and the next recording is unaffected', async () => {
    let open!: () => void;
    let wait: Promise<void> = new Promise<void>((r) => (open = r));
    const t = setUp(device(), () => wait);
    await t.recording.start();
    const ending = t.recording.finish();
    await moment();
    t.recording.cancel();
    wait = Promise.resolve();
    await t.recording.start(); // the next capture's recording
    open();
    await ending;
    expect(t.dropped).toEqual(['m1']);
    expect(t.kept).toEqual([]);
    expect(t.recording.state).toBe('recording');
    await t.recording.finish();
    expect(t.kept.map((k) => k.id)).toEqual(['m2']);
  });

  it('discarding one that couldn’t be stored lets the next begin', async () => {
    let failing = true;
    const t = setUp(device(), async () => {
      if (failing) throw new Error('no room');
    });
    await t.recording.start();
    await expect(t.recording.finish()).rejects.toThrow();
    t.recording.cancel();
    expect(t.recording.outstanding).toBe(false);
    failing = false;
    await t.recording.start();
    await t.recording.finish();
    expect(t.kept).toHaveLength(1);
  });

  it('a refused microphone leaves nothing behind', async () => {
    const d = device();
    d.microphone = async () => {
      throw new DOMException('no', 'NotAllowedError');
    };
    const t = setUp(d);
    await expect(t.recording.start()).rejects.toThrow('no');
    expect(t.recording.state).toBe('idle');
    expect(t.recording.outstanding).toBe(false);
  });
});
