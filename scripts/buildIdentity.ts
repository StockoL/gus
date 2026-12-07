/**
 * Which build a deployed site is really running, against the commit it should be.
 * A site that works but is the wrong build isn't a verified deployment (on
 * 5 Dec 2026 a successful deployment of cb2e000 was never served, and nothing noticed).
 */

/** Settings shows "9ef9e8c 2026-12-05 09:06 UTC": is that a clean build of `commit` (full or short)? */
export function isBuildOf(shown: string, commit: string): boolean {
  if (!/^[0-9a-f]{7,40}$/i.test(commit)) return false;
  return shown.trim().split(/\s+/)[0] === commit.slice(0, 7).toLowerCase();
}

/**
 * Reads the running build until it's the one expected, up to `attempts` times:
 * a new deployment takes a little while to reach the public address. Returns what
 * was last seen either way; a read that fails counts as an attempt.
 */
export async function waitForBuild(read: () => Promise<string>, commit: string, limits: { attempts: number; pause: () => Promise<unknown> }): Promise<{ ok: boolean; shown: string; attempts: number }> {
  let shown = 'nothing';
  for (let attempt = 1; attempt <= limits.attempts; attempt++) {
    try {
      shown = await read();
      if (isBuildOf(shown, commit)) return { ok: true, shown, attempts: attempt };
    } catch (error) {
      shown = `unreadable: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`;
    }
    if (attempt < limits.attempts) await limits.pause();
  }
  return { ok: false, shown, attempts: limits.attempts };
}
