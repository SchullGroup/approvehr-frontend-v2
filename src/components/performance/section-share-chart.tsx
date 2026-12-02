"use client";

import { Card, CardBody, CardHeader } from "@/components/ui";
import { DonutChart } from "@/components/ui/chart";
import { weightLabel } from "@/lib/api/performance";
import { sectionSlices } from "@/lib/performance/section-share";

/**
 * How the score is split between the sections, as a ring.
 *
 * A section's share is the server's figure (`weightBp`, its share of the whole
 * score), so this draws what the cards above already say and works out nothing.
 * A ring is the right chart for it because the shares are parts of one whole.
 *
 * ## What it will not draw
 *
 * - **No slice for a section that is not in the score.** It is named underneath,
 *   because a slice of nought would read as a weight somebody chose.
 * - **No chart at all when nothing is weighted.** A ring with no arcs says nothing
 *   and invites a question the sentence beneath answers: where to give a section a
 *   weight.
 * - **No stretching.** Sections that add up to less than the whole leave the rest
 *   to parts that are not sections, shown as their own slice, so no section looks
 *   bigger than it is.
 *
 * The same data is in a table for a screen reader (`DonutChart` writes one), and
 * each slice is a colour and a name and a figure, so colour is never the only way
 * to read it.
 */
export function SectionShareChart({
  sections,
}: {
  sections: readonly { name: string; weightBp: number | null | undefined }[];
}) {
  if (sections.length === 0) return null;
  const { slices, elsewhereBp, outside, totalBp } = sectionSlices(sections);

  return (
    <Card>
      <CardHeader
        title="How the score is split"
        description="Each section's share of the whole score."
        level={2}
      />
      <CardBody className="flex flex-col gap-4">
        {slices.length === 0 ? (
          <p className="text-body-sm text-muted">
            No section counts towards the score yet. Give one a weight under
            Parts of the score.
          </p>
        ) : (
          <DonutChart
            size={176}
            thickness={22}
            caption={`How the score is split between the sections: ${[
              ...slices.map(
                (slice) => `${slice.label} ${weightLabel(slice.bp)}`,
              ),
              ...(elsewhereBp > 0
                ? [`Other parts of the score ${weightLabel(elsewhereBp)}`]
                : []),
            ].join(", ")}`}
            centre={{ value: weightLabel(totalBp), label: "in sections" }}
            format={(percent) => weightLabel(Math.round(percent * 100))}
            points={[
              ...slices.map((slice) => ({
                label: slice.label,
                value: slice.bp / 100,
              })),
              ...(elsewhereBp > 0
                ? [
                    {
                      label: "Other parts of the score",
                      value: elsewhereBp / 100,
                    },
                  ]
                : []),
            ]}
          />
        )}
        {outside.length > 0 && (
          <p className="text-body-sm text-muted">
            Not in the score: {outside.join(", ")}.
          </p>
        )}
      </CardBody>
    </Card>
  );
}
