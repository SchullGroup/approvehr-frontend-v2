import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiStructureBody,
  ApiStructureCheck,
} from "@/lib/api/performance";
import { StructureEditor } from "@/components/performance/structure-editor";
import { fromWire } from "@/lib/performance/structure";
import {
  sectionKey,
  subsectionKey,
} from "@/lib/performance/department-weights";
import { SECTION_IDS, SUB_IDS, wireStructure } from "./structure-fixtures";

/**
 * The weights table, as a department's weights use it: lines the department is never asked carry the
 * server's sentence and have no box while a set is written, and a set may be saved as it stands when
 * starting one is the choice. (What a line is worked out from is the company's: `section-worked-out-from`.)
 */

const check =
  vi.fn<
    (body: ApiStructureBody, signal: AbortSignal) => Promise<ApiStructureCheck>
  >();
const save = vi.fn<(body: ApiStructureBody) => Promise<unknown>>();
const settle = { timeout: 4000 };

const mount = (props: Partial<Parameters<typeof StructureEditor>[0]> = {}) =>
  render(
    <StructureEditor
      structure={fromWire(wireStructure({ weightSubsections: true }))}
      editable
      readOnlyReason={null}
      checkBody={check}
      saveBody={save}
      {...props}
    />,
  );
const box = (name: string) => screen.queryByRole("spinbutton", { name });

const LEAD =
  "Leadership is only asked of Sales, so it cannot have a weight in Operations.";
const CRAFT = "Technical craft is not asked of Operations.";
const never = new Map([
  [sectionKey(SECTION_IDS.leadership), LEAD],
  [subsectionKey(SUB_IDS.craft), CRAFT],
]);

beforeEach(() => {
  vi.resetAllMocks();
  check.mockResolvedValue({ ok: true, problems: [] });
  save.mockResolvedValue({});
});

describe("lines the department is never asked", () => {
  it("have no box while a set is written, say so, and carry the server's sentence", () => {
    mount({ unavailable: never });
    expect(box("Leadership, weight under Manager appraisal")).toBeNull();
    expect(screen.getByText(LEAD).closest("tr")).toHaveTextContent(
      "Not asked here",
    );
    /* Core is asked under both parts, so the subsection is listed under both. */
    expect(screen.getAllByText(CRAFT)).toHaveLength(2);
    expect(box("Technical craft, weight under Manager appraisal")).toBeNull();
    expect(
      box("Core competencies, weight under Manager appraisal"),
    ).toBeInTheDocument();
    expect(
      box("Problem solving, weight under Manager appraisal"),
    ).toBeInTheDocument();
  });

  it("list nothing under a section that is never asked", () => {
    mount({
      unavailable: new Map([
        [sectionKey(SECTION_IDS.behavioural), "Not asked."],
      ]),
    });
    expect(screen.queryByText("Collaboration")).toBeNull();
  });

  it("are read with the weight they have, and the server's sentence", () => {
    mount({ unavailable: never, editable: false });
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(screen.getByText(LEAD).closest("tr")).toHaveTextContent("20%");
    expect(screen.queryByText("Not asked here")).toBeNull();
  });
});

describe("saving what is on the page as it stands", () => {
  it("is offered at once when starting a set is the choice, and sends the set once", async () => {
    mount({ allowUnchanged: true });
    /* Nothing typed, so there is nothing to discard. */
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), settle);
  });

  it("sends nothing over a blocker even then", async () => {
    check.mockResolvedValue({
      ok: false,
      problems: [
        {
          code: "SECTION_NOT_ASKED",
          severity: "BLOCKER",
          message: LEAD,
          appraisal: "MANAGER",
          sectionId: SECTION_IDS.leadership,
        },
      ],
    });
    mount({ allowUnchanged: true });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const said = await screen.findByText(LEAD, undefined, settle);
    expect(said.closest("tr")).toHaveTextContent("Leadership");
    expect(save).not.toHaveBeenCalled();
  });
});
