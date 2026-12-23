/**
 * An amount as somebody types it, tidied when they leave the field:
 * "300000" becomes "300,000", so ₦300,000 and ₦3,000,000 cannot be mistaken for
 * each other. Not done while typing, where it would move the cursor. Anything
 * that is not an amount is left exactly as it was written.
 */
export function groupAmount(text: string): string {
  const cleaned = text.replace(/[₦,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return text;
  const [whole = "", kobo] = cleaned.split(".");
  const grouped = whole
    .replace(/^0+(?=\d)/, "")
    .replace(/\B(?=(\d{3})+$)/g, ",");
  return kobo ? `${grouped}.${kobo}` : grouped;
}

/**
 * What was typed in a naira box, as a number. Keeps the kobo: dropping every
 * character that is not a digit turned "1,500,000.50" into 150,000,050.
 */
export const nairaTyped = (text: string): number =>
  Number(text.replace(/[^\d.]/g, "")) || 0;
