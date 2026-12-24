import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Parts } from "@/app/(app)/performance/periods/[id]/report/report-screen";
import type {
  ApiCycleReport,
  ApiReportComponent,
  ApiReportSectionPart,
} from "@/lib/api/performance";

/**
 * The report's parts table lists a section that reads as none of the old parts, by its own name.
 *
 * Such a section carries a share of the score like any part. Without its row the weights the table listed
 * added up to less than the whole, and for a company whose sections are all its own the table showed no
 * part of Manager appraisal at all. The rows are the API's (`report.sectionParts`); an API that sends none
 * draws none.
 */

const old = (
  component: ApiReportComponent["component"],
  label: string,
  weightBp: number,
): ApiReportComponent => ({
  component,
  label,
  weightBp,
  includedPeople: weightBp > 0 ? 4 : 0,
  meanBp: weightBp > 0 ? 6000 : null,
  excluded: [],
});

const own = (over: Partial<ApiReportSectionPart>): ApiReportSectionPart => ({
  sectionId: "s-craft",
  appraisal: "MANAGER",
  label: "Craft",
  weightBp: 3000,
  includedPeople: 3,
  meanBp: 8750,
  excluded: [
    {
      reason: "NO_DATA",
      note: "Nothing has been recorded for this yet.",
      people: 2,
    },
  ],
  ...over,
});

const report = (
  components: ApiReportComponent[],
  sectionParts?: ApiReportSectionPart[],
) =>
  ({
    marks: { people: 5 },
    components,
    ...(sectionParts ? { sectionParts } : {}),
  }) as unknown as ApiCycleReport;

const table = () => within(screen.getByRole("table"));
/* The part's name leads its cell; who it was left out for is under it. */
const nameOf = (row: HTMLElement) =>
  /^(Delivery|Craft|Conduct|Core|Self-assessment)/.exec(
    within(row).getByRole("rowheader").textContent ?? "",
  )?.[0];

describe("the report's parts", () => {
  it("has a row for a section of the company's own, with its weight, who it counted for and their average", () => {
    render(
      <Parts
        report={report(
          [
            old("OBJECTIVES", "Delivery", 5000),
            old("CORE_COMPETENCY", "Core", 0),
          ],
          [
            own({}),
            own({ sectionId: "s-conduct", label: "Conduct", weightBp: 2000 }),
          ],
        )}
      />,
    );
    const names = table().getAllByRole("row").slice(1).map(nameOf);
    /* The old part weighted at nothing is not listed, as before; the sections follow the old parts. */
    expect(names).toEqual(["Delivery", "Craft", "Conduct"]);

    const craft = within(
      table().getByText("Craft").closest("tr") as HTMLElement,
    );
    expect(craft.getByText("30%")).toBeInTheDocument();
    expect(craft.getByText("3 of 5")).toBeInTheDocument();
    expect(
      craft.getByText(/Nothing has been recorded for this yet\./),
    ).toBeInTheDocument();
    expect(craft.getByText(/^Left out for 2:/)).toBeInTheDocument();
  });

  it("sits with the manager's parts, before Self-assessment, where the API says which appraisal each row is under", () => {
    render(
      <Parts
        report={
          {
            marks: { people: 5 },
            weights: [
              {
                component: "OBJECTIVES",
                appraisal: "RESULTS",
                label: "Delivery",
                weightBp: 4000,
              },
              {
                component: "CORE_COMPETENCY",
                appraisal: "MANAGER",
                label: "Core",
                weightBp: 2000,
              },
              {
                component: "SELF_ASSESSMENT",
                appraisal: "SELF",
                label: "Self-assessment",
                weightBp: 2000,
              },
            ],
            components: [
              old("OBJECTIVES", "Delivery", 4000),
              old("CORE_COMPETENCY", "Core", 2000),
              old("SELF_ASSESSMENT", "Self-assessment", 2000),
            ],
            sectionParts: [own({ weightBp: 2000 })],
          } as unknown as ApiCycleReport
        }
      />,
    );
    expect(table().getAllByRole("row").slice(1).map(nameOf)).toEqual([
      "Delivery",
      "Core",
      "Craft",
      "Self-assessment",
    ]);
  });

  it("says there is no average for one that counted for nobody, never 0", () => {
    render(
      <Parts
        report={report(
          [old("OBJECTIVES", "Delivery", 5000)],
          [own({ includedPeople: 0, meanBp: null })],
        )}
      />,
    );
    const craft = within(
      table().getByText("Craft").closest("tr") as HTMLElement,
    );
    expect(craft.getByText("No average")).toBeInTheDocument();
    expect(craft.getByText("0 of 5")).toBeInTheDocument();
  });

  it("does not list one the period weights at nothing", () => {
    render(
      <Parts
        report={report(
          [old("OBJECTIVES", "Delivery", 10000)],
          [own({ weightBp: 0, includedPeople: 0, meanBp: null })],
        )}
      />,
    );
    expect(table().queryByText("Craft")).not.toBeInTheDocument();
  });

  it("draws none from an API that sends none", () => {
    render(<Parts report={report([old("OBJECTIVES", "Delivery", 10000)])} />);
    expect(table().getAllByRole("row")).toHaveLength(2);
  });
});
