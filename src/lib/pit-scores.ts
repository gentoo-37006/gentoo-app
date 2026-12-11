/** A blank estimate is optional. An invalid estimate is a separate result. */
export function parsePieceAverage(input: string): number | null | undefined {
  const value = input.trim();
  if (!value) return null;
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(value)) return undefined;
  const average = Number(value.replace(',', '.'));
  return Number.isFinite(average) ? average : undefined;
}
