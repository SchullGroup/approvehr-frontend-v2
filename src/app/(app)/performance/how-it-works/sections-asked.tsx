"use client";

import { Card, CardBody, CardHeader } from "@/components/ui";
import {
  sectionSentences,
  type DepartmentChoice,
} from "@/lib/performance/section-audience";
import { useDepartments } from "@/lib/store/departments";
import { useShowsSubsections } from "@/lib/store/features";
import { useFramework, useSections } from "@/lib/store/performance";

/**
 * Who is asked what, section by section: the first block of How appraisals work.
 *
 * Every sentence is built from what the server holds for this company (`sectionSentences`), so this page
 * cannot describe a setting the company has not made, and says nothing for a setting the server did not
 * send. A section with nothing to say is still listed by name, because a list that leaves one out reads as
 * the company not having it. Subsections are listed under their section only while the company uses them,
 * and only where they say something their section does not already say.
 *
 * Nothing is drawn while the sections are on their way, or when there are none: the framework below says
 * what an empty company looks like.
 */
export function SectionsAsked() {
  const { sections, loading: sectionsLoading } = useSections();
  const { competencies } = useFramework();
  const subsections = useShowsSubsections();
  const {
    flat: departmentList,
    loading: departmentsLoading,
    error: departmentsError,
  } = useDepartments();
  const known: readonly DepartmentChoice[] | null =
    departmentsLoading || departmentsError ? null : departmentList;

  if (sectionsLoading || sections.length === 0) return null;

  return (
    <Card>
      <CardHeader title="Who is asked what" level={2} />
      <CardBody>
        <ul className="flex flex-col gap-4">
          {[...sections]
            .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
            .map((section) => {
              const own = sectionSentences(section, known);
              const inside = subsections
                ? competencies
                    .filter(
                      (one) =>
                        one.sectionId === section.id &&
                        one.active &&
                        !one.archived,
                    )
                    .map((one) => ({
                      one,
                      said: sectionSentences(one, known).filter(
                        (sentence) => !own.includes(sentence),
                      ),
                    }))
                    .filter((entry) => entry.said.length > 0)
                : [];
              return (
                <li
                  key={section.id}
                  className="flex max-w-2xl flex-col gap-1 text-body-sm text-body"
                >
                  <p className="font-semibold text-ink">{section.name}</p>
                  {own.length > 0 && <p>{own.join(" ")}</p>}
                  {inside.length > 0 && (
                    <ul className="mt-1 flex flex-col gap-1 border-l border-line pl-3">
                      {inside.map(({ one, said }) => (
                        <li key={one.id}>
                          <span className="font-medium text-ink">
                            {one.name}
                          </span>
                          {": "}
                          {said.join(" ")}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
        </ul>
      </CardBody>
    </Card>
  );
}
