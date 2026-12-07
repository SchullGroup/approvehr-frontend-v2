import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BarChart, Stat } from "@/components/ui";

/**
 * The performance screens fit the device they are opened on.
 *
 * Found by opening every performance route at 320, 375, 412, 768, 1024, 1366
 * and 1920px against a seeded company and measuring what the page did, rather
 * than looking at it: text drawn over other text, text cut off with an
 * ellipsis, a sentence broken into columns, a child sticking out of its card,
 * a grid wider than the screen. Five of those were real, and each is a
 * structural fact that jsdom can hold even though it cannot lay a page out.
 */

const classes = (node: Element) => Array.from(node.classList);
const source = (relative: string) =>
  readFileSync(path.join(process.cwd(), relative), "utf8");

describe("Stat", () => {
  it("wraps its value and its hint instead of cutting them off with an ellipsis", () => {
    /* The hint is a full clause on these screens ("Across the 9 marks given.
       People with no mark are not counted."), and the half that `truncate`
       removed was the caveat. The value is worse: an employee reading their
       own rating on a 320px phone was shown "Exceeds Expect…". A `title`
       tooltip is no answer on a phone, where nothing hovers. */
    render(
      <Stat
        label="Overall mark"
        value="Exceeds Expectations"
        hint="Across the 9 marks given. People with no mark are not counted."
      />,
    );
    const value = screen.getByText("Exceeds Expectations");
    const hint = screen.getByText(/People with no mark are not counted/);
    for (const element of [value, hint]) {
      expect(classes(element)).toContain("break-words");
      expect(classes(element)).not.toContain("truncate");
    }
  });

  it("still holds a long filename inside the card, because break-words breaks a word that cannot fit", () => {
    /* The reason `truncate` was there in the first place. */
    render(
      <Stat
        label="File"
        value="1"
        hint="ApproveHR_employees_reformatted_final_v2.xlsx"
      />,
    );
    const hint = screen.getByText(/ApproveHR_employees_reformatted/);
    expect(classes(hint)).toContain("break-words");
  });

  it("keeps the whole hint available to hover as well", () => {
    render(<Stat label="Marks" value="9" hint="Everybody has one" />);
    expect(screen.getByText("Everybody has one")).toHaveAttribute(
      "title",
      "Everybody has one",
    );
  });
});

describe("BarChart", () => {
  it("colours each bar by its own tone when given tones, which is what lets it stand in for a column chart on a phone", () => {
    /* The report draws a score distribution as five columns from `sm` up, and
       as five bars below it: at a phone's width each column is about 55px and
       "Outstanding" does not fit in 55px. The bars have to keep the band
       colours, or the phone would be the one place the bands lose them. */
    const { container } = render(
      <BarChart
        points={[
          { label: "Outstanding", value: 0 },
          { label: "Exceeds expectations", value: 9 },
        ]}
        tones={["rgb(1, 2, 3)", "rgb(4, 5, 6)"]}
        caption="Two bands"
      />,
    );
    const filled = container.querySelectorAll<HTMLElement>(
      "[style*='background-color']",
    );
    /* A band with nobody in it is a bar of no width, in its own colour. */
    expect(filled).toHaveLength(2);
    expect(filled[0]?.style.backgroundColor).toBe("rgb(1, 2, 3)");
    expect(filled[0]?.style.width).toBe("0%");
    expect(filled[1]?.style.backgroundColor).toBe("rgb(4, 5, 6)");
  });
});

describe("BarChart labels", () => {
  it("wrap instead of ending in an ellipsis, because a label carries the basis of its figure", () => {
    /* "Core competencies (0 of 9)" is a part and how many people it counted
       for. On a phone `truncate` cut it to "Core competencies (…" and the
       figure beside it had no stated basis. */
    const { container } = render(
      <BarChart
        points={[{ label: "Behavioural competencies (0 of 9)", value: 4000 }]}
        caption="One part"
      />,
    );
    /* The chart's data table repeats the label for a screen reader; the one
       that can be cut off is the drawn one, in the list hidden from it. */
    const label = container.querySelector<HTMLElement>(
      "ul[aria-hidden='true'] li span",
    );
    expect(label?.textContent).toBe("Behavioural competencies (0 of 9)");
    if (!label) return;
    expect(classes(label)).not.toContain("truncate");
    expect(classes(label)).toContain("break-words");
    expect(classes(label)).toContain("min-w-0");
  });
});

describe("the talent map", () => {
  const map = source(
    "src/app/(app)/performance/periods/[id]/nine-box/nine-box-screen.tsx",
  );

  it("fits the width it is given, so nothing is cut off and nothing scrolls sideways", () => {
    /* Three columns share the row, and the row labels are part of the same grid,
       so there is no wide inner box to scroll and no label to lose. */
    expect(map).not.toMatch(/min-w-\[\d/);
    expect(map).not.toMatch(/overflow-x-auto/);
    expect(map).toMatch(/grid-cols-\[auto_repeat\(3,minmax\(0,1fr\)\)\]/);
  });
});

describe("the report's spread of marks", () => {
  const report = source(
    "src/app/(app)/performance/periods/[id]/report/report-screen.tsx",
  );

  it("is columns from sm up and bars below it, and never both in the page", () => {
    /* `hidden` is display: none, which also takes the one out of the
       accessibility tree: a screen reader meets one data table, not two. */
    expect(report).toMatch(/<ColumnChart[^>]*className="hidden sm:block"/);
    expect(report).toMatch(/<BarChart[^>]*className="sm:hidden"/);
  });
});

describe("the scoring settings page", () => {
  const form = source("src/app/(app)/settings/performance/weights-form.tsx");

  it("no longer carries the frozen-period sentence that used to sit in a flex row", () => {
    /* The paragraph was simplified away (31364ceb); with it went the loose
       text beside a link that rendered as three columns. */
    expect(form).not.toContain(
      "A period screen says whether its weights are frozen",
    );
  });

  it("lets the save bar's buttons wrap on a 320px phone instead of running out of the card", () => {
    expect(form).not.toMatch(/className="flex shrink-0 flex-wrap gap-2"/);
  });
});
