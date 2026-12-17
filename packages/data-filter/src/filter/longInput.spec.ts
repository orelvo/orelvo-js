import { describe, it, expect } from 'vitest';
import { hasWildcardSyntax } from '../path/resolve';
import { typeTransfer } from './matchQuery';

// With the old quadratic patterns these took minutes, far beyond the test timeout.
describe('long input stays linear', () => {
  it('rejects a long non-numeric digit string', () => {
    expect(() => typeTransfer(`${'1'.repeat(500_000)}x`, 'number')).toThrow('cannot cast');
  });

  it('checks a long run of brackets for wildcard syntax', () => {
    expect(hasWildcardSyntax('['.repeat(500_000))).toBe(false);
  });
});
