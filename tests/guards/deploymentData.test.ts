/**
 * The deployment check finds notebook data in published assets (a Gus backup,
 * or a backup of Mep, Gus's predecessor, which may still be on the developer's
 * disk), and doesn't mistake code that names the format for data (the S1 false
 * positive, 1 Dec 2026).
 */
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { looksLikeNotebookData } from '../../scripts/deploymentData.ts';

describe('deployment data check', () => {
  it('finds a Mep backup’s data, at any Mep schema version', () => {
    expect(looksLikeNotebookData('{"format":"mep-export","schemaVersion":14,"tables":{}}')).toBe(true);
    expect(looksLikeNotebookData('{ "format" : "mep-export" }')).toBe(true);
    for (const v of [1, 9, 10, 14]) expect(looksLikeNotebookData(`{"schemaVersion": ${v}, "exportedAt": "2026-11-30"}`)).toBe(true);
  });

  it('finds a zip, such as a backup file bundled by mistake', () => {
    const zip = zipSync({ 'data.json': strToU8('{}') });
    expect(looksLikeNotebookData(String.fromCharCode(...zip))).toBe(true);
  });

  it('does not mistake the importer’s code for data', () => {
    expect(looksLikeNotebookData('if(r.format!==`mep-export`)throw new e(`not a Mep backup`)')).toBe(false);
    expect(looksLikeNotebookData("if (raw.format !== 'mep-export') throw new MepImportError('not-mep');")).toBe(false);
    expect(looksLikeNotebookData('const s=t.schemaVersion;if(s>14)throw')).toBe(false);
  });

  it('does not flag Gus schema versions above Mep’s', () => {
    expect(looksLikeNotebookData('{"schemaVersion":15}')).toBe(false);
    expect(looksLikeNotebookData('{"schemaVersion":140}')).toBe(false);
  });
});
