/**
 * The server's sentence about each person on a follow-up list, said once.
 *
 * It arrives per person ("Ada Obi's review has been written but not
 * finalised…"), so a list of ten is one sentence ten times over. Where every
 * row says the same thing apart from the name, this gives it back about "them",
 * and `null` where the rows differ, so each keeps its own.
 */
export function sharedNote(
  rows: readonly { employeeName: string; note: string }[],
): string | null {
  const [first, ...rest] = rows.map((row) =>
    row.note.split(row.employeeName).join(NAME),
  );
  if (first === undefined || rest.some((one) => one !== first)) return null;
  const said = first
    .replaceAll(`${NAME}'s`, "their")
    .replaceAll(`${NAME}’s`, "their")
    .replaceAll(`${NAME} has `, "they have ")
    .replaceAll(NAME, "they");
  return inOurWords(said.charAt(0).toUpperCase() + said.slice(1));
}

const NAME = "\u0000";

/** The words the rest of the module uses for the same things. */
export function inOurWords(note: string): string {
  return note
    .replace(/\bcycle\b/g, "period")
    .replace(/\bmark\b/g, "score")
    .replace(/\breview\b/g, "appraisal");
}
