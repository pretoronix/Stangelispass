/**
 * Parses a typed price. Accepts a comma or a dot as decimal separator and
 * returns null for anything else, including empty and negative input.
 */
export function parsePriceInput(input: string): number | null {
  const normalized = input.trim().replace(",", ".");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}
