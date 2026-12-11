/**
 * Does a built asset contain notebook data? (Kept from the web deployment's
 * check 7, for what the app bundles.) It looks for the *shape of data*, not for names: the importer's
 * code legitimately mentions the `mep-export` format in its checks, but a
 * backup carries it as a JSON field, carries a Mep schema version (1–14) as a
 * JSON field, or is a zip (its local-file header, PK\x03\x04).
 *
 * Regression tests: tests/guards/deploymentData.test.ts.
 */
const NOTEBOOK_DATA = /"format"\s*:\s*"mep-export"|"schemaVersion"\s*:\s*([1-9]|1[0-4])\b|PK\u0003\u0004/;

export function looksLikeNotebookData(text: string): boolean {
  return NOTEBOOK_DATA.test(text);
}
