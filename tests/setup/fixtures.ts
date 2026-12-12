/** Paths of the synthetic fixtures, for tests that hand the storage core a file. */
import { join } from 'node:path';

/** A synthetic Mep fixture's path, e.g. `mepFixture('14')` or `mepFixture('14-showcase')`. */
export function mepFixture(name: string): string {
  return join(__dirname, '..', '..', 'src', 'data', 'mepImport', 'fixtures', `mep-v${name}-synthetic.zip`);
}
