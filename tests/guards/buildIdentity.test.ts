import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isBuildOf, waitForBuild } from '../../scripts/buildIdentity';

const FULL = '9ef9e8c0123456789abcdef0123456789abcdef0';
const shown = (id: string) => `${id} 2026-12-05 09:06 UTC`;
const limits = (attempts: number) => ({ attempts, pause: async () => undefined });

describe('deployed build identity', () => {
  it('accepts the intended commit, full or short', () => {
    expect([isBuildOf(shown('9ef9e8c'), FULL), isBuildOf(shown('9ef9e8c'), '9ef9e8c')]).toEqual([true, true]);
  });

  it('rejects another commit, an uncommitted build, an unknown build and a missing commit', () => {
    for (const id of ['e84e318', '9ef9e8c+changes', 'unknown']) expect(isBuildOf(shown(id), FULL), id).toBe(false);
    for (const commit of ['', '9ef', 'gus']) expect(isBuildOf(shown('9ef9e8c'), commit), commit).toBe(false);
  });

  it('waits through normal propagation, including a failed read', async () => {
    const answers = [shown('e84e318'), new Error('not yet'), shown('9ef9e8c')];
    const read = async () => {
      const next = answers.shift()!;
      if (next instanceof Error) throw next;
      return next;
    };
    expect(await waitForBuild(read, FULL, limits(5))).toMatchObject({ ok: true, attempts: 3 });
  });

  it('gives up after its attempts on a site that works but is the wrong build, saying what it saw', async () => {
    let reads = 0;
    const result = await waitForBuild(async () => (reads++, shown('e84e318')), FULL, limits(4));
    expect([result.ok, result.shown, reads]).toEqual([false, shown('e84e318'), 4]);
  });

  it('the deploy workflow passes the commit, and a failed verification fails the run', () => {
    const step = readFileSync('.github/workflows/gus-deploy.yml', 'utf8').split('- name: Verify the testing origin')[1]!;
    expect(step).toContain('node scripts/verify-deployment.mjs "${ORIGIN}" "${GITHUB_SHA}"');
    // The output is piped to a file: without pipefail, the pipe would hide the failure.
    expect(step.indexOf('set -o pipefail')).toBeGreaterThan(-1);
    expect(step.indexOf('set -o pipefail')).toBeLessThan(step.indexOf('verify-deployment.mjs'));
  });
});
