import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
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
 * The structure editor, as a department's weights use it.
 *
 * Four things it does for a department that it does not for the company, each one optional so the
 * company's editor is exactly what it was: rows the department is never asked are greyed with the
 * server's sentence and have no box while a set is written; what a row is worked out from is shown and
 * not chosen; a set may be saved as it stands when starting one is the choice; and the toast names the
 * department. Every assertion about the company's editor is in `structure-editor.test.tsx`; this file
 * only says what the new props change, and that leaving them out changes nothing.
 */

const check =
  vi.fn<
    (body: ApiStructureBody, signal: AbortSignal) => Promise<ApiStructureCheck>
  >();
const save = vi.fn<(body: ApiStructureBody) => Promise<unknown>>();
const ok: ApiStructureCheck = { ok: true, problems: [] };
const settle = { timeout: 4000 };

type Props = Partial<Parameters<typeof StructureEditor>[0]>;

const mount = (
  props: Props = {},
  wire = wireStructure({ weightSubsections: true }),
) =>
  render(
    <ToastProvider>
      <StructureEditor
        structure={fromWire(wire)}
        editable
        readOnlyReason="Only people who manage settings can change these."
        checkBody={check}
        saveBody={save}
        {...props}
      />
    </ToastProvider>,
  );

const LEAD =
  "Leadership is only asked of Sales, so it cannot have a weight in Operations.";
const CRAFT = "Technical craft is not asked of Operations.";
const never = new Map([
  [sectionKey(SECTION_IDS.leadership), LEAD],
  [subsectionKey(SUB_IDS.craft), CRAFT],
]);

beforeEach(() => {
  vi.resetAllMocks();
  check.mockResolvedValue(ok);
  save.mockResolvedValue({});
});

describe("rows the department is never asked, while a set is written", () => {
  it("have no weight box, say Not asked here, and carry the server's sentence", () => {
    mount({ unavailable: never });
    expect(
      screen.queryByRole("spinbutton", {
        name: "Leadership, weight under Manager appraisal",
      }),
    ).toBeNull();
    expect(screen.getByText(LEAD)).toBeInTheDocument();
    expect(screen.getAllByText("Not asked here").length).toBeGreaterThan(0);
  });

  it("do this for a subsection too, and leave its section's own box alone", () => {
    mount({ unavailable: never });
    /* Core is asked under both appraisals, so the subsection is listed, and greyed, under both. */
    expect(screen.getAllByText(CRAFT)).toHaveLength(2);
    expect(
      screen.queryByRole("spinbutton", {
        name: "Technical craft, weight under Manager appraisal",
      }),
    ).toBeNull();
    expect(
      screen.getByRole("spinbutton", {
        name: "Core competencies, weight under Manager appraisal",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("spinbutton", {
        name: "Problem solving, weight under Manager appraisal",
      }),
    ).toBeInTheDocument();
  });

  it("list no subsections for a section that is never asked", () => {
    const wire = wireStructure({ weightSubsections: true });
    mount(
      {
        unavailable: new Map([
          [sectionKey(SECTION_IDS.behavioural), "Not asked."],
        ]),
      },
      wire,
    );
    expect(screen.queryByText("Collaboration")).toBeNull();
    expect(screen.queryByText("Inside Behavioural competencies")).toBeNull();
  });
});

describe("rows the department is never asked, read only", () => {
  it("are drawn as they are, with the company's weight, and the server's sentence under them", () => {
    mount({ unavailable: never, editable: false });
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(screen.getByText(LEAD)).toBeInTheDocument();
    expect(screen.queryByText("Not asked here")).toBeNull();
  });
});

describe("what a row is worked out from", () => {
  it("is shown as text and not chosen, while the weights are typed", () => {
    mount({ workedLocked: true });
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    expect(screen.getAllByText("Its questions").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("spinbutton", { name: "Results, weight" }),
    ).toBeInTheDocument();
  });

  it("is a picker for the company, as it always was", () => {
    mount();
    expect(
      screen.getByRole("combobox", {
        name: "Manager appraisal, worked out from",
      }),
    ).toBeInTheDocument();
  });
});

describe("saving what is on the page as it stands", () => {
  it("is not possible by default: nothing has changed", () => {
    mount();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText("Nothing has changed yet.")).toBeInTheDocument();
    expect(check).not.toHaveBeenCalled();
  });

  it("is possible once the server's check passes, when starting a set is the choice", async () => {
    mount({ allowUnchanged: true });
    expect(screen.queryByText("Nothing has changed yet.")).toBeNull();
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("stays shut on a blocker even then", async () => {
    check.mockResolvedValue({
      ok: false,
      problems: [
        {
          code: "SECTION_TOTAL",
          severity: "BLOCKER",
          message: "The sections under Manager appraisal add up to 70%.",
          appraisal: "MANAGER",
        },
      ],
    });
    mount({ allowUnchanged: true });
    expect(
      await screen.findByText(
        "The sections under Manager appraisal add up to 70%.",
        undefined,
        settle,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("sends the set once, and tells the person under the title it was given", async () => {
    mount({ allowUnchanged: true, savedTitle: "Weights saved for Operations" });
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText("Weights saved for Operations"),
    ).toBeInTheDocument();
  });

  it("says Scoring saved where no title was given, as it always did", async () => {
    mount();
    const box = screen.getByRole("spinbutton", { name: "Results, weight" });
    await userEvent.clear(box);
    await userEvent.type(box, "45");
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      settle,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Scoring saved")).toBeInTheDocument();
  });
});
