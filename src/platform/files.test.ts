import { describe, expect, it } from 'vitest';
import { fileNameOf } from './files';

describe('fileNameOf', () => {
  it('takes the last part of Windows and other paths', () => {
    expect(fileNameOf('C:\\Users\\chef\\gus-backup.zip')).toBe('gus-backup.zip');
    expect(fileNameOf('/storage/emulated/0/gus-backup.zip')).toBe('gus-backup.zip');
    expect(fileNameOf('gus-backup.zip')).toBe('gus-backup.zip');
  });
});
