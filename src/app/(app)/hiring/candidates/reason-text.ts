/** The picked reason and the note, as the one line the careers API keeps. */
export function reasonText(
  reasons: readonly { id: string; label: string }[],
  choice: { reasonId: string; note: string | null },
): string {
  const label =
    reasons.find((reason) => reason.id === choice.reasonId)?.label ??
    "No reason given";
  return choice.note ? `${label}: ${choice.note}` : label;
}
