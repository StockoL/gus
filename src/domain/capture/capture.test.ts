import { describe, expect, it } from 'vitest';
import { captureLabel, countMedia, isEmptyCapture, mediaSummary } from './capture';
import { refKey, isEvidential } from './types';

const words = (title: string, body = '', description = '') => ({ title, body, description });

describe('capture labels', () => {
  it('uses the title, then the first line of what was written, then the description', () => {
    expect(captureLabel(words('Chef’s beurre blanc', 'reduce shallots'))).toBe('Chef’s beurre blanc');
    expect(captureLabel(words('  ', 'reduce shallots\nthen mount with butter'))).toBe('reduce shallots');
    expect(captureLabel(words('', '', 'Whiteboard by the pass'))).toBe('Whiteboard by the pass');
  });

  it('shortens a long first line at a word', () => {
    const long = 'Sous chef says rest the lamb for twelve minutes before carving or the juices run everywhere';
    const label = captureLabel(words('', long));
    expect(label.endsWith('…')).toBe(true);
    expect(label.length).toBeLessThanOrEqual(61);
    expect(long.startsWith(label.slice(0, -1))).toBe(true);
  });

  it('says what it holds when there are no words', () => {
    expect(captureLabel(words(''), ['image/jpeg'])).toBe('A photo');
    expect(captureLabel(words(''), ['image/jpeg', 'image/png', 'audio/webm'])).toBe('2 photos and a recording');
    expect(captureLabel(words(''), ['image/png', 'audio/mp4', 'application/pdf'])).toBe('A photo, a recording and a file');
    expect(captureLabel(words(''))).toBe('Empty capture');
  });

  it('counts media by kind', () => {
    expect(countMedia(['image/heic', 'audio/wav', 'text/plain', 'application/pdf'])).toEqual({ photos: 1, recordings: 1, files: 2 });
    expect(mediaSummary({ photos: 0, recordings: 0, files: 0 })).toBe('');
  });

  it('knows an empty capture', () => {
    expect(isEmptyCapture({ title: ' ', body: '\n', description: '', mediaRecordIds: [] })).toBe(true);
    expect(isEmptyCapture({ title: '', body: '', description: '', mediaRecordIds: ['m1'] })).toBe(false);
  });
});

describe('references', () => {
  it('keys a reference by kind and id, whatever its revision', () => {
    expect(refKey({ kind: 'formulation', id: 'f1' })).toBe('formulation:f1');
    expect(isEvidential({ kind: 'formulation', id: 'f1', revisionId: 'r1', elementId: null })).toBe(true);
    expect(isEvidential({ kind: 'dish', id: 'd1' })).toBe(false);
  });
});
