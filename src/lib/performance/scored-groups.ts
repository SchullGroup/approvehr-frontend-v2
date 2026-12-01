import type { ApiSection } from "@/lib/api/performance";
import type { FrameworkGroup } from "@/lib/store/performance";

/**
 * The competency groups a level can be recorded under, split by whether they
 * count towards the score (UAT 23 Nov, U39).
 *
 * A group is left out when its section is known and is not in the score (its
 * `weightBp`, the server's share of the whole score, is null or nothing): a
 * level recorded there moves nobody's score. Only the weight is read. A
 * section used to be left out for being filed under no old part as well, and a
 * section is no longer filed under one, so that would have hidden every
 * section made since. A group whose section is not in the list, and every
 * group while the sections are not known, is kept: an unknown weight is not a
 * zero.
 */
export function splitScoredGroups(
  groups: FrameworkGroup[],
  sections: ApiSection[],
): { offered: FrameworkGroup[]; hidden: string[] } {
  if (sections.length === 0) return { offered: groups, hidden: [] };
  const byId = new Map(sections.map((one) => [one.id, one]));
  const offered: FrameworkGroup[] = [];
  const hidden: string[] = [];
  for (const group of groups) {
    const known = group.sectionId ? byId.get(group.sectionId) : undefined;
    const countsForNothing =
      known !== undefined && (known.weightBp === null || known.weightBp <= 0);
    if (countsForNothing) hidden.push(group.sectionName);
    else offered.push(group);
  }
  return { offered, hidden };
}

/**
 * One option of a flat list of competencies: its id and the words it reads as.
 *
 * Used while the company does not use subsections, when a picker lists what can be recorded without
 * the section headings. Two competencies of one name (under different sections) would then read as the
 * same choice, so such a name is followed by its section's, and only such a name: a name that is
 * unique stays bare.
 */
export type FlatCompetency = { id: string; label: string };

export function flatCompetencies(groups: FrameworkGroup[]): FlatCompetency[] {
  const counts = new Map<string, number>();
  for (const group of groups)
    for (const one of group.competencies)
      counts.set(one.name, (counts.get(one.name) ?? 0) + 1);
  return groups.flatMap((group) =>
    group.competencies.map((one) => ({
      id: one.id,
      label:
        (counts.get(one.name) ?? 0) > 1 && group.sectionName
          ? `${one.name}, ${group.sectionName}`
          : one.name,
    })),
  );
}

/** "A", "A and B", "A, B and C". */
export function namesInWords(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
