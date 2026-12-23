/** What an approval settled along the way, as the API counted it. */
export type SettledCounts = { loans: number; claims: number; overtime: number };

function count(n: number, one: string, many: string): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

/** "A", "A and B", "A, B and C". */
function listed(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1] ?? ""}`;
}

/** What was settled, in one sentence, or null when nothing was. */
export function settledLine(settled: SettledCounts): string | null {
  const parts: string[] = [];
  if (settled.loans > 0) {
    parts.push(count(settled.loans, "loan instalment", "loan instalments"));
  }
  if (settled.claims > 0) {
    parts.push(count(settled.claims, "expense claim", "expense claims"));
  }
  if (settled.overtime > 0) {
    parts.push(count(settled.overtime, "overtime entry", "overtime entries"));
  }
  if (parts.length === 0) return null;

  const many =
    parts.length > 1 ||
    settled.loans > 1 ||
    settled.claims > 1 ||
    settled.overtime > 1;
  return `${listed(parts)} ${many ? "were" : "was"} settled.`;
}
