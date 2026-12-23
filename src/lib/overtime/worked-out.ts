/** One name, "Ada and Musa", or "Ada, Musa and 3 others". */
function names(list: readonly string[]): string {
  if (list.length <= 1) return list[0] ?? "";
  if (list.length <= 3)
    return `${list.slice(0, -1).join(", ")} and ${list.at(-1) ?? ""}`;
  return `${list.slice(0, 2).join(", ")} and ${String(list.length - 2)} others`;
}

/**
 * What working a month of overtime out had to leave alone, in a line, or null
 * when the list on the page already says everything.
 */
export function workedOutLine(
  result: {
    found: number;
    skippedPaid: number;
    noPay?: readonly string[] | undefined;
  },
  { month, graceMinutes }: { month: string; graceMinutes: number },
): string | null {
  const noPay = result.noPay ?? [];
  const lines: string[] = [];
  if (result.found === 0 && noPay.length === 0)
    return `Nobody clocked out more than ${String(graceMinutes)} minutes past their shift in ${month}.`;
  if (result.skippedPaid > 0)
    lines.push(
      `${String(result.skippedPaid)} already on a payslip, left as ${result.skippedPaid === 1 ? "it is" : "they are"}.`,
    );
  if (noPay.length > 0)
    lines.push(
      `${names(noPay)} stayed late but ${noPay.length === 1 ? "has" : "have"} no pay set. Set it, then work this out again.`,
    );
  return lines.length > 0 ? lines.join(" ") : null;
}
