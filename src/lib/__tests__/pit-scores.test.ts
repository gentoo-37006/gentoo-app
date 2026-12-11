import { describe, expect, it } from 'vitest';
import { parsePieceAverage } from '../pit-scores';

describe('parsePieceAverage', () => {
  it('distinguishes missing estimates from an observed zero', () => {
    expect(parsePieceAverage('  ')).toBeNull();
    expect(parsePieceAverage('0')).toBe(0);
  });

  it('accepts decimal averages, including a decimal comma', () => {
    expect(parsePieceAverage(' 8.5 ')).toBe(8.5);
    expect(parsePieceAverage('12,25')).toBe(12.25);
  });

  it.each(['-2', '8 pieces', '1e3', 'Infinity', '1,2.3'])('rejects %s', (value) => {
    expect(parsePieceAverage(value)).toBeUndefined();
  });
});
