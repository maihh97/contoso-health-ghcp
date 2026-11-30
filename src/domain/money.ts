const poundsAndPence = /^\d+(\.\d{1,2})?$/;

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

/**
 * Turns text such as "45", "45.5" or "45.50" into whole pence (4500, 4550, 4550).
 * Returns null if the text is empty, negative, not a number or has more than two decimal places.
 */
export function parsePoundsToPence(text: string): number | null {
  const trimmed = text.trim();
  if (!poundsAndPence.test(trimmed)) {
    return null;
  }
  const [wholePounds, fraction = ""] = trimmed.split(".");
  const pence = Number(wholePounds) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(pence) ? pence : null;
}

/** Shows whole pence in pounds, for example 4550 becomes "£45.50". */
export function formatPence(pence: number): string {
  return pounds.format(pence / 100);
}
