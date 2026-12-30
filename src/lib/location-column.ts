/**
 * Whether the directory's Location column tells anybody anything.
 *
 * It does not when the company has one location, or when everybody listed is at
 * the same one. A single row is not "everybody at the same one": in a company
 * with branches, where the person you searched for works is worth showing.
 */
export function locationColumnUseful(
  rows: readonly { location: string }[],
  companyLocations: number,
): boolean {
  if (companyLocations === 1) return false;
  return (
    rows.length < 2 || rows.some((row) => row.location !== rows[0]?.location)
  );
}
