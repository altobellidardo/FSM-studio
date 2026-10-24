import { describe, expect, test } from 'bun:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { MAX_BITS, MIN_BITS, binaryToDecimal, decimalToBinary } = require('../js/core/binary.js');

describe('decimalToBinary', () => {
  test('pads to the requested width', () => {
    expect(decimalToBinary(5, 4)).toEqual({ binary: '0101', bits: 4 });
    expect(decimalToBinary(0, 1)).toEqual({ binary: '0', bits: 1 });
    expect(decimalToBinary(255, 8)).toEqual({ binary: '11111111', bits: 8 });
  });

  test('grows the width when the value needs more bits', () => {
    expect(decimalToBinary(13, 2)).toEqual({ binary: '1101', bits: 4 });
    expect(decimalToBinary(5, 1)).toEqual({ binary: '101', bits: 3 });
  });

  test('clamps the requested width to the supported range', () => {
    expect(decimalToBinary(5, 0)).toEqual({ binary: '101', bits: 3 });
    expect(decimalToBinary(5, -3)).toEqual({ binary: '101', bits: 3 });
    expect(decimalToBinary(5, 99)).toEqual({ binary: '101'.padStart(MAX_BITS, '0'), bits: MAX_BITS });
    expect(MIN_BITS).toBe(1);
  });

  test('rejects values that are not non-negative integers', () => {
    expect(decimalToBinary(-1, 4)).toBeNull();
    expect(decimalToBinary('', 4)).toBeNull();
    expect(decimalToBinary('abc', 4)).toBeNull();
    expect(decimalToBinary(undefined, 4)).toBeNull();
  });

  test('accepts numeric strings as the inspector inputs do', () => {
    expect(decimalToBinary(' 42 ', 8)).toEqual({ binary: '00101010', bits: 8 });
  });
});

describe('binaryToDecimal', () => {
  test('converts a binary string and keeps its width', () => {
    expect(binaryToDecimal('0101')).toEqual({ decimal: 5, bits: 4 });
    expect(binaryToDecimal('1')).toEqual({ decimal: 1, bits: 1 });
  });

  test('trims surrounding whitespace', () => {
    expect(binaryToDecimal('  101  ')).toEqual({ decimal: 5, bits: 3 });
  });

  test('clamps the reported width to the supported range', () => {
    expect(binaryToDecimal('1'.repeat(40)).bits).toBe(MAX_BITS);
  });

  test('returns null for anything that is not binary', () => {
    expect(binaryToDecimal('2')).toBeNull();
    expect(binaryToDecimal('10a')).toBeNull();
    expect(binaryToDecimal('')).toBeNull();
    expect(binaryToDecimal(null)).toBeNull();
  });
});

describe('round trip', () => {
  test('decimal -> binary -> decimal preserves the value and width', () => {
    for (const [value, bits] of [[0, 4], [1, 8], [13, 4], [255, 8], [1023, 10]]) {
      const encoded = decimalToBinary(value, bits);
      const decoded = binaryToDecimal(encoded.binary);
      expect(decoded.decimal).toBe(value);
      expect(decoded.bits).toBe(encoded.bits);
    }
  });
});
