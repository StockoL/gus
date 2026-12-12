/**
 * The real-backup rehearsal (GUS_MIGRATION §11.2), LOCAL ONLY. Skipped unless
 * MEP_BACKUP points at a Mep backup outside the repository. Writes a REDACTED
 * report to MEP_REPORT (counts, categories, problem kinds; no names, no
 * content) and never anything else. Never run in CI, never committed (§12).
 *
 *   $env:MEP_BACKUP='…\mep-export-….zip'; $env:MEP_REPORT='…\scratch\rehearsal.json'; npx vitest run tests/rehearsal
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formulationAllergens } from '../../src/domain/allergens/recipeAllergens';
import { isAutoEligible, isOperational, mepCompatible, resolveInForce } from '../../src/domain/formulations/inForce';
import { culinaryData, limitations, walkFormulation } from '../../src/domain/formulations/walk';
import { readMepExport } from '../../src/data/mepImport/legacy/readMepExport';
import { mapMep, mapMepV14 } from '../../src/data/mepImport/map';
import { verifyRestrictions } from '../../src/data/mepImport/restrictions';
import { memorySource } from '../../src/data/mepImport/source';
import { beginCandidate, finishCandidate, stageMedia, stagingSink, verifyCandidate } from '../../src/data/mepImport/stage';
import { ensureNotebook } from '../../src/data/records';
import { emptyDatabase, freshDatabase } from '../../src/data/testing';

const backupPath = process.env.MEP_BACKUP;

describe.skipIf(!backupPath)('real-backup rehearsal (local only)', () => {
  it('imports within S1’s scope, and reports only counts', { timeout: 120_000 }, async () => {
    const started = performance.now();
    const backup = await readMepExport(new Uint8Array(readFileSync(backupPath!)));
    const mapping = await mapMepV14(backup);
    const restrictions = verifyRestrictions(backup, mapping);
    const working = await freshDatabase();
    const staging = await emptyDatabase();
    await beginCandidate(staging, await ensureNotebook(working));
    const source = memorySource(backup);
    const staged = await mapMep(source, stagingSink(staging, 'rehearsal'));
    await stageMedia(staging, source.media, staged.media);
    await finishCandidate(staging);
    const check = await verifyCandidate(staging, staged);

    const r = mapping.records;
    const data = culinaryData({ preparations: r.preparations, formulations: r.formulations, revisions: r.formulationRevisions, suggestions: r.formulationChoiceSuggestions, ingredients: r.ingredients, products: r.products });
    const resolution: Record<string, Record<string, number>> = {};
    let limited = 0;
    let complete = 0;
    for (const kitchen of r.kitchens) {
      const tally: Record<string, number> = {};
      for (const p of r.preparations) {
        const status = resolveInForce(p.id, [kitchen.id], data);
        const key = status.status === 'unresolved' ? `unresolved (${status.reason}${status.suggestionId ? ', with suggestion' : ''})` : status.status === 'resolved' ? `resolved (${status.via})` : status.status;
        tally[key] = (tally[key] ?? 0) + 1;
        if (status.status === 'resolved') {
          if (limitations(walkFormulation(status.formulationId, [kitchen.id], data).lines).length) limited++;
          if (formulationAllergens(status.formulationId, kitchen.id, data).complete) complete++;
        }
      }
      resolution[`kitchen ${r.kitchens.indexOf(kitchen) + 1}`] = tally;
    }

    const report = {
      redacted: true,
      schemaVersion: backup.schemaVersion,
      mediaFiles: backup.media.length,
      mediaBytes: backup.media.reduce((s, m) => s + m.size, 0),
      accounting: mapping.accounting,
      created: Object.fromEntries(Object.entries(r).map(([t, rows]) => [t, rows.length])),
      legacy: { total: mapping.legacy.length, temporary: mapping.legacy.filter((l) => l.temporary).length },
      restrictions: { looser: restrictions.looser.length, tightened: restrictions.tightened.length },
      candidate: { integrityProblems: check.integrity.length, countMismatches: check.counts.length, mediaProblems: check.media.length, problemKinds: [...new Set(check.integrity.map((p) => p.problem.replace(/[0-9a-f-]{8,}/g, '…')))] },
      review: Object.fromEntries(Object.entries(mapping.review).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])),
      transformations: backup.transformations.map((t) => t.replace(/“[^”]*”/g, '“…”')),
      resolution,
      eligibility: {
        formulations: r.formulations.length,
        adopted: r.formulations.filter((f) => f.adoptedRevisionId !== null).length,
        operational: r.formulations.filter(isOperational).length,
        autoEligible: r.formulations.filter(isAutoEligible).length,
        viaMepCompatibilityRule: r.formulations.filter((f) => isAutoEligible(f) && mepCompatible(f)).length,
        developmentRecorded: r.formulations.filter((f) => f.development !== null).length,
        ideas: r.formulations.filter((f) => f.legacy?.sourceCategory === 'idea').length,
        restriction: Object.fromEntries(['workplace', 'personal', 'unknown'].map((k) => [k, r.formulations.filter((f) => f.restriction === k).length])),
        // Personal practice by restriction: the two dimensions side by side (D123).
        personalPractice: Object.fromEntries(
          ([['yes', true], ['no', false], ['not recorded', null]] as const).map(([label, value]) => [
            label,
            Object.fromEntries(['workplace', 'personal', 'unknown'].map((k) => [k, r.formulations.filter((f) => f.personalPractice === value && f.restriction === k).length])),
          ]),
        ),
      },
      suggestions: r.formulationChoiceSuggestions.length,
      resolvedWithLimitations: limited,
      resolvedWithCompleteAllergens: complete,
      seconds: Math.round((performance.now() - started) / 100) / 10,
    };
    if (process.env.MEP_REPORT) writeFileSync(process.env.MEP_REPORT, JSON.stringify(report, null, 2));
    await Promise.all([working.delete(), staging.delete()]);
    expect(report.restrictions.looser).toBe(0);
    expect(report.candidate).toMatchObject({ integrityProblems: 0, countMismatches: 0, mediaProblems: 0 });
  });
});
