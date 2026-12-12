/**
 * Continuity prototype P1 (feasibility/CONTINUITY.md §8): what the device's
 * WebCrypto can do, with no network and no account. Synthetic only.
 * - PBKDF2-SHA256 at 600,000 iterations: how long unlocking would take here.
 *
 * F1: the stored-key half of the probe (a non-extractable key kept in
 * IndexedDB across restarts) was retired with the browser storage; the
 * notebook keeps JSON, and keys would belong to the OS key store (not built).
 */

export async function timePbkdf2(iterations = 600_000): Promise<number> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode('synthetic passphrase for timing'), 'PBKDF2', false, ['deriveKey']);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const start = performance.now();
  await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-KW', length: 256 }, false, ['wrapKey', 'unwrapKey']);
  return performance.now() - start;
}
