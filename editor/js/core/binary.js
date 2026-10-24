/*
 * Decimal <-> binary conversion used by the state inspector.
 * Pure helpers: no DOM, no app state, no side effects, so they are tested
 * directly by the unit suite instead of through the browser.
 */
export const MIN_BITS = 1;
export const MAX_BITS = 32;

/**
 * Converts a non-negative integer into a binary string.
 * The width grows when the value needs more bits than requested.
 *
 * @returns {{ binary: string, bits: number } | null} null when `value` is
 *   not a non-negative integer.
 */
export function decimalToBinary(value, bits) {
  const decVal = parseInt(value, 10);
  if (Number.isNaN(decVal) || decVal < 0) return null;

  let width = parseInt(bits, 10);
  if (Number.isNaN(width) || width < MIN_BITS) width = MIN_BITS;
  if (width > MAX_BITS) width = MAX_BITS;

  let binary = (decVal >>> 0).toString(2);
  if (binary.length < width) binary = binary.padStart(width, '0');
  else if (binary.length > width) width = binary.length;

  return { binary, bits: width };
}

/**
 * Converts a binary string into its decimal value.
 *
 * @returns {{ decimal: number, bits: number } | null} null when the text is
 *   not a binary string.
 */
export function binaryToDecimal(text) {
  const val = String(text === undefined || text === null ? '' : text).trim();
  if (!/^[01]+$/.test(val)) return null;
  return {
    decimal: parseInt(val, 2),
    bits: Math.max(MIN_BITS, Math.min(MAX_BITS, val.length))
  };
}
