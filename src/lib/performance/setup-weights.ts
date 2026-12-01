/**
 * Generic over what is being shared (the parts of the old score, or the three appraisals), because
 * the arithmetic is the same and a second copy of it is how two wizards come to round differently.
 *
 * 100 shared as evenly as whole numbers allow, the remainder going to the first
 * parts, so the total is always exactly 100.
 */
export function splitEvenly<K extends string>(
  sources: readonly K[],
): Partial<Record<K, number>> {
  if (sources.length === 0) return {};
  const base = Math.floor(100 / sources.length);
  const extra = 100 - base * sources.length;
  const shares: Partial<Record<K, number>> = {};
  sources.forEach((source, index) => {
    shares[source] = base + (index < extra ? 1 : 0);
  });
  return shares;
}

/**
 * The weights as they are shared out when the last one is worked out from the
 * rest, so the total is always exactly 100 and nobody is ever stopped by it.
 *
 * Every part but the last takes what was typed for it, as a whole number, held
 * to what is left (a part cannot take more than the others have not used), and
 * the last takes the remainder. A blank or unreadable box counts as 0. So the
 * parts never add up to more than 100, never to less, and the screen has no
 * state in which Continue is refused.
 */
export function balanceWeights<K extends string>(
  sources: readonly K[],
  typed: Partial<Record<K, string>>,
): Partial<Record<K, number>> {
  const shares: Partial<Record<K, number>> = {};
  let used = 0;
  sources.forEach((source, index) => {
    if (index === sources.length - 1) {
      shares[source] = 100 - used;
      return;
    }
    const wanted = Math.max(0, Math.round(Number(typed[source]) || 0));
    const share = Math.min(wanted, 100 - used);
    shares[source] = share;
    used += share;
  });
  return shares;
}
