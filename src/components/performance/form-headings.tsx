import type { Headed } from "@/lib/performance/form-groups";

/**
 * The headings above a question on a form: its section's name, and under it its subsection's.
 *
 * Which to draw is decided by `withHeadings` in `lib/performance/form-groups.ts`, which says null
 * where a heading is the same as the one before, so this draws only what it is given and never an
 * empty one. The levels are the caller's, because the same headings sit under a page title on the
 * preview and under a card on the record.
 *
 * Plain text in the type scale's floor and above: a heading here is a landmark to read by, not a
 * banner, and a section with no questions has none because nothing hands it one.
 */
export function FormHeadings({
  section,
  subsection,
  sectionLevel = 2,
  subsectionLevel = 3,
}: Pick<Headed<unknown>, "section" | "subsection"> & {
  sectionLevel?: 2 | 3 | 4;
  subsectionLevel?: 3 | 4 | 5;
}) {
  if (section === null && subsection === null) return null;
  const Section = `h${String(sectionLevel)}` as "h2" | "h3" | "h4";
  const Subsection = `h${String(subsectionLevel)}` as "h3" | "h4" | "h5";
  return (
    <div className="flex flex-col gap-0.5">
      {section !== null && (
        <Section className="text-body-sm font-semibold text-ink">
          {section}
        </Section>
      )}
      {subsection !== null && (
        <Subsection className="text-meta font-medium text-muted">
          {subsection}
        </Subsection>
      )}
    </div>
  );
}
