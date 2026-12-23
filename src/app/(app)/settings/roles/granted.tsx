import type { Catalogue } from "@/lib/api/permissions";
import type { PermissionKey } from "@/lib/permissions";

/**
 * What a set of permissions lets somebody do, in words, a line for each area.
 *
 * Where an act has tiers ("their own", "everyone") only the widest that is held
 * is said: somebody who can see all equipment can see their own, and reading the
 * same thing four times hides the one that matters.
 */
export function grantedWords(
  catalogue: Catalogue,
  held: readonly PermissionKey[],
): { title: string; does: string[] }[] {
  const holds = new Set<PermissionKey>(held);
  /* Department and branch do not contain each other, so both are kept; "all"
     contains everything under it, and either of them contains "own" and "team". */
  const implied = new Set<PermissionKey>();
  for (const row of catalogue.matrix.rows ?? []) {
    for (const cell of Object.values(row.cells)) {
      if (cell.kind !== "scoped") continue;
      const got = cell.scopes.filter((scope) => holds.has(scope.permission));
      const all = got.some((scope) => scope.scope === "all");
      const narrow = (scope: string) => scope === "own" || scope === "team";
      const middle = got.some(
        (scope) => scope.scope !== "all" && !narrow(scope.scope),
      );
      for (const scope of got) {
        if (scope.scope === "all") continue;
        if (all || (middle && narrow(scope.scope)))
          implied.add(scope.permission);
      }
    }
  }
  return catalogue.sections
    .map((section) => ({
      title: section.title,
      does: section.permissions
        .filter((entry) => holds.has(entry.key) && !implied.has(entry.key))
        .map((entry) => entry.label),
    }))
    .filter((section) => section.does.length > 0);
}

/** "See salaries", "Prepare payroll" → "See salaries, prepare payroll". */
export const inWords = (does: string[]): string =>
  does
    .map((label, index) =>
      index === 0 ? label : label.charAt(0).toLowerCase() + label.slice(1),
    )
    .join(", ");

export function GrantedWords({
  catalogue,
  held,
}: {
  catalogue: Catalogue;
  held: readonly PermissionKey[];
}) {
  const sections = grantedWords(catalogue, held);
  if (sections.length === 0) {
    return (
      <p className="border-t border-line pt-3 text-body-sm text-muted">
        Their own record, payslips and requests, and nothing else.
      </p>
    );
  }
  return (
    <dl className="divide-y divide-line border-y border-line">
      {sections.map((section) => (
        <div
          key={section.title}
          className="grid gap-x-6 gap-y-0.5 py-3 text-body-sm sm:grid-cols-[10rem_1fr]"
        >
          <dt className="text-muted">{section.title}</dt>
          <dd className="leading-relaxed text-ink">{inWords(section.does)}</dd>
        </div>
      ))}
    </dl>
  );
}
