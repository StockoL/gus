// e2e failure classification (D165 obligation 5; e2e/classifyingReporter.ts).
import { describe, expect, it } from 'vitest';
import { classify, workerExitCode } from '../../e2e/classifyingReporter';

describe('journey failure classification', () => {
  it('names a terminated worker and its exit code', () => {
    const errors = [{ message: 'Error: Worker process exited unexpectedly (code=3221226505, signal=null)' }];
    expect(classify(errors)).toBe('worker-terminated');
    expect(workerExitCode(errors)).toBe('3221226505 (0xC0000409)');
  });
  it('tells an application failure from an assertion failure', () => {
    expect(classify([{ message: "The test app didn't open its debugging port (gus.exe)" }])).toBe('application-failure');
    expect(classify([{ message: 'Error: page.click: Target page, context or browser has been closed' }])).toBe('application-failure');
    expect(classify([{ message: 'Error: expect(received).toBe(expected)\n\nExpected: 2\nReceived: 3' }])).toBe('assertion-failure');
    expect(classify([{ message: 'Test timeout of 60000ms exceeded.' }])).toBe('other');
  });
});
