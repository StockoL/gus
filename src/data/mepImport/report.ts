/**
 * Import reports (GUS_MIGRATION §10): a technical reconciliation, and a review
 * for the chef ordered by urgency. The sections are never shown as equally
 * urgent. Reports may contain restricted information: they stay local (§12).
 * Pure. Built from the mapping's summary (counts, review, restrictions checked
 * as each record was made), never from the records themselves (F2 W2).
 */

/** What the report says about the backup itself. */
export interface ReportSource {
  logicalHash: string;
  schemaVersion: number;
  exportedAt: string | null;
  transformations: string[];
}

import type { MappingResult, MappingSummary } from './map';
import type { Release } from './register';

const RELEASE_ORDER: Release[] = ['F3', 'F4', 'F8', 'FPU', 'after FPU', 'undecided'];
import type { RestrictionCheck } from './restrictions';
import type { CandidateCheck } from './stage';

export interface ImportReport {
  runId: string;
  logicalHash: string;
  schemaVersion: number;
  exportedAt: string | null;
  importedAt: string;
  /** Per Mep table, by category (§7). */
  accounting: MappingResult['accounting'];
  /** Gus records created, by table. */
  created: Record<string, number>;
  media: { records: number; distinctBlobs: number; problems: CandidateCheck['media'] };
  restrictions: RestrictionCheck;
  integrity: CandidateCheck['integrity'];
  transformations: string[];
  /** Tables kept as temporary legacy until their slice: named in every report (§11). */
  temporaryLegacy: { table: string; rows: number }[];
  /** The same rows by the step planned to map them (F2-Q3), in step order. */
  plannedLegacy: { release: string; table: string; rows: number }[];
  /** Unexpected material kept whole, by Mep table: not yet classified, nothing decided about it. */
  unclassifiedLegacy: { table: string; rows: number }[];
  /** Per Mep table and field, how many rows held it, by register treatment (F2 W4.1; §7.1). */
  fields: MappingSummary['fields'];
  review: {
    blocking: string[];
    operational: string[];
    historical: string[];
    corrections: string[];
    informational: string[];
  };
  /** The kitchen Mep was set to, offered as this device's current kitchen. */
  place: string | null;
}

export function buildReport(runId: string, backup: ReportSource, summary: MappingSummary, check: CandidateCheck): ImportReport {
  const created: Record<string, number> = { ...summary.created };
  delete created.importMap;
  const temporary = Object.entries(summary.temporaryLegacy).filter(([, n]) => n > 0);
  const restrictions = summary.restrictions;
  const r = summary.review;
  const blocking = [
    ...restrictions.looser.map((l) => `Would loosen a restriction: ${l.what} (Mep: ${l.mep}, Gus: ${l.gus}).`),
    ...check.integrity.map((p) => `Integrity: ${p.table} ${p.id}: ${p.problem}.`),
    ...check.counts.map((c) => `Count differs for ${c.table}: expected ${c.expected}, found ${c.found}.`),
    ...check.media.map((m) => `Media ${m.id}: ${m.problem}.`),
  ];
  return {
    runId,
    logicalHash: backup.logicalHash,
    schemaVersion: backup.schemaVersion,
    exportedAt: backup.exportedAt,
    importedAt: new Date().toISOString(),
    accounting: summary.accounting,
    created,
    media: { records: summary.media.length, distinctBlobs: new Set(summary.media.map((m) => m.hash)).size, problems: check.media },
    restrictions,
    integrity: check.integrity,
    transformations: backup.transformations,
    temporaryLegacy: temporary.map(([table, rows]) => ({ table, rows })).sort((a, b) => a.table.localeCompare(b.table)),
    unclassifiedLegacy: Object.entries(summary.unclassifiedLegacy ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([table, rows]) => ({ table, rows })),
    plannedLegacy: RELEASE_ORDER.flatMap((release) => Object.entries(summary.plannedLegacy[release] ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([table, rows]) => ({ release, table, rows }))),
    fields: summary.fields,
    review: {
      blocking,
      operational: [
        // One line per kitchen: which formulation is in force needs the chef's choice (Mep's pick is a suggestion).
        ...[...r.choicesToReview.reduce((byKitchen, c) => byKitchen.set(c.kitchenId, [...(byKitchen.get(c.kitchenId) ?? []), c]), new Map<string, typeof r.choicesToReview>())].map(
          ([kitchenId, choices]) => `${choices.length} preparation${choices.length === 1 ? '' : 's'} in kitchen ${kitchenId} need${choices.length === 1 ? 's' : ''} a formulation chosen. Mep’s choice is offered as a suggestion on each; nothing is chosen for you.`,
        ),
        ...r.restrictionFlags.map((f) => `${f.flag}: formulation ${f.formulationId}.`),
      ],
      historical: r.historicalUncertainty,
      corrections: [...r.suggestedCorrections.map((c) => `“${c.name}”: ${c.why}`), ...r.possibleDuplicateSources.map((d) => `Possible duplicate sources: “${d.title}” (${d.sourceIds.length}). Kept apart.`)],
      informational: [
        ...r.informational,
        ...restrictions.tightened.map((t) => `Tightened: ${t.what} (Mep: ${t.mep}, Gus: ${t.gus}).`),
        ...(r.readinessDifferences.length ? [`${r.readinessDifferences.length} recipes were “ready” in Mep; Gus works out suitability with its own rules when Today arrives.`] : []),
        ...RELEASE_ORDER.filter((release) => summary.plannedLegacy[release]).map((release) => {
          const tables = Object.entries(summary.plannedLegacy[release]!).sort(([a], [b]) => a.localeCompare(b)).map(([t, n]) => `${t} (${n})`);
          return `Kept for later, until ${release === 'undecided' ? 'a decision is made' : release}: ${tables.join(', ')}. Gus keeps these as they were until the part of Gus that uses them is built.`;
        }),
        ...(Object.keys(summary.unclassifiedLegacy ?? {}).length
          ? [`Not yet classified: ${Object.entries(summary.unclassifiedLegacy).sort(([a], [b]) => a.localeCompare(b)).map(([t, n]) => `${t} (${n})`).join(', ')}. Gus didn’t expect these; it keeps them whole, and nothing has been decided about them yet.`]
          : []),
      ],
    },
    place: summary.place,
  };
}

/** The report as Markdown, for saving or reading. */
export function reportMarkdown(report: ImportReport): string {
  const section = (title: string, items: string[]) => (items.length ? `## ${title}\n\n${items.map((i) => `- ${i}`).join('\n')}\n` : '');
  return [
    `# Mep import ${report.runId}`,
    '',
    `Backup schema ${report.schemaVersion}, exported ${report.exportedAt ?? 'at an unknown time'}; imported ${report.importedAt}. Logical identity ${report.logicalHash.slice(0, 16)}….`,
    '',
    section('Blocking problems', report.review.blocking),
    section('Decisions to review', report.review.operational),
    section('Historical uncertainty', report.review.historical),
    section('Suggested corrections (optional)', report.review.corrections),
    section('For information', report.review.informational),
    '## Accounting',
    '',
    '| Mep table | Fully mapped | With uncertainty | Legacy | Temporary legacy | Omitted |',
    '| --- | --- | --- | --- | --- | --- |',
    ...Object.entries(report.accounting)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([t, c]) => `| ${t} | ${c['fully-mapped'] ?? 0} | ${c['mapped-with-uncertainty'] ?? 0} | ${c.legacy ?? 0} | ${c['temporary-legacy'] ?? 0} | ${c.omitted ?? 0} |`),
    '',
    '## Fields',
    '',
    'Rows holding each field, by its treatment in the migration register.',
    '',
    '| Mep table | Field | Mapped | Uncertain | Legacy | Relation | Omitted | Unexpected |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...Object.entries(report.fields ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([t, byField]) => Object.entries(byField).sort(([a], [b]) => a.localeCompare(b)).map(([f, c]) => `| ${t} | ${f} | ${c.mapped ?? 0} | ${c.uncertain ?? 0} | ${c.legacy ?? 0} | ${c.relation ?? 0} | ${c.omitted ?? 0} | ${c.unexpected ?? 0} |`)),
    '',
  ].join('\n');
}
