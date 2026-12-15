import { describe, expect, it } from 'vitest';
import { covers, joinVersions } from '../versions/versionVector';
import { classifyReceipt, recordStep, type PackageFacts, type ReceiverFacts } from './receipt';

const receiver = (vector: Record<string, number>, over: Partial<ReceiverFacts> = {}): ReceiverFacts => ({ notebookId: 'n', epoch: 'e', vector, empty: false, ...over });
const pkg = (head: Record<string, number>, base: Record<string, number> | null, over: Partial<PackageFacts> = {}): PackageFacts => ({ notebookId: 'n', epoch: 'e', head, base, ...over });

describe('vectors', () => {
  it('covers when every counter is at least as large, absent counting as zero', () => {
    expect(covers({ a: 2, b: 1 }, { a: 2 })).toBe(true);
    expect(covers({ a: 2 }, { a: 2, b: 1 })).toBe(false);
    expect(covers({}, {})).toBe(true);
  });
  it('joins to the largest counter per device', () => {
    expect(joinVersions([{ a: 1, b: 4 }, { a: 3 }, {}])).toEqual({ a: 3, b: 4 });
  });
});

describe('classifyReceipt', () => {
  it('lets an empty notebook take a complete package, and only a complete one', () => {
    expect(classifyReceipt(pkg({ a: 5 }, null, { notebookId: 'other' }), receiver({}, { empty: true, notebookId: 'mine' }))).toBe('adopt');
    expect(classifyReceipt(pkg({ a: 5 }, { a: 2 }), receiver({}, { empty: true }))).toBe('needs-complete');
  });
  it('refuses another notebook, or the same one after a whole replacement', () => {
    expect(classifyReceipt(pkg({ a: 5 }, null, { notebookId: 'x' }), receiver({ a: 1 }))).toBe('other-notebook');
    expect(classifyReceipt(pkg({ a: 5 }, null, { epoch: 'x' }), receiver({ a: 1 }))).toBe('other-epoch');
  });
  it('ignores a package already received, and refuses an older one', () => {
    expect(classifyReceipt(pkg({ a: 5, b: 2 }, { a: 3 }), receiver({ a: 5, b: 2 }))).toBe('duplicate');
    expect(classifyReceipt(pkg({ a: 5 }, { a: 3 }), receiver({ a: 5, b: 2 }))).toBe('stale');
  });
  it('applies a package that is ahead when this notebook has its base', () => {
    expect(classifyReceipt(pkg({ a: 5, b: 2 }, { a: 3, b: 2 }), receiver({ a: 3, b: 2 }))).toBe('apply');
    expect(classifyReceipt(pkg({ a: 5, b: 2 }, { a: 3, b: 2 }), receiver({ a: 4, b: 2 }))).toBe('apply');
    expect(classifyReceipt(pkg({ a: 5, b: 2 }, null), receiver({ a: 1 }))).toBe('apply');
  });
  it('refuses a changes-only package whose base this notebook lacks', () => {
    expect(classifyReceipt(pkg({ a: 5, b: 2 }, { a: 3, b: 2 }), receiver({ a: 3, b: 1 }))).toBe('needs-complete');
  });
  it('detects two writers by concurrent vectors, whatever their turns or times', () => {
    expect(classifyReceipt(pkg({ a: 5, b: 2 }, { a: 3, b: 2 }), receiver({ a: 3, b: 3 }))).toBe('diverged');
    expect(classifyReceipt(pkg({ a: 5 }, null), receiver({ a: 3, b: 1 }))).toBe('diverged');
    expect(classifyReceipt({ ...pkg({ a: 5 }, null), turn: 1 }, { ...receiver({ a: 3, b: 1 }), turn: 7 })).toBe('diverged');
  });
  it('needs a complete package to know what differs when two writers’ package leaves out changes this notebook lacks', () => {
    expect(classifyReceipt(pkg({ a: 5, b: 2 }, { a: 4, b: 2 }), receiver({ a: 3, b: 3 }))).toBe('needs-complete');
  });
  it('judges replay by handover turn: a later handover moves authority even with nothing new; an earlier one is ignored', () => {
    expect(classifyReceipt({ ...pkg({ a: 5 }, { a: 5 }), turn: 2 }, { ...receiver({ a: 5 }), turn: 1 })).toBe('apply');
    expect(classifyReceipt({ ...pkg({ a: 5 }, { a: 5 }), turn: 2 }, { ...receiver({ a: 5 }), turn: 2 })).toBe('duplicate');
    expect(classifyReceipt({ ...pkg({ a: 6 }, { a: 5 }), turn: 1 }, { ...receiver({ a: 5 }), turn: 3 })).toBe('duplicate');
    expect(classifyReceipt({ ...pkg({ a: 6 }, { a: 5 }), turn: 4 }, { ...receiver({ a: 5 }), turn: 3 })).toBe('apply');
  });
});

describe('recordStep', () => {
  it('adds, replaces, keeps or reports a conflict by the record’s own vector', () => {
    expect(recordStep({ a: 1 }, undefined)).toBe('add');
    expect(recordStep({ a: 2 }, { a: 1 })).toBe('replace');
    expect(recordStep({ a: 2 }, { a: 2 })).toBe('keep');
    expect(recordStep({ a: 1 }, { a: 2 })).toBe('keep');
    expect(recordStep({ a: 2 }, { a: 1, b: 1 })).toBe('conflict');
  });
});
