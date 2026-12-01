import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SectionBody } from "@/lib/api/performance";

/**
 * Add a section: a name, and which part of the score its ratings feed.
 *
 * It asks for the one thing that matters while the name is being chosen, shows the server's refusal under
 * the name with what was typed, starts blank every time it opens, and treats a suggestion as a place to
 * start, never as a send.
 */

const rows = [
  { component: "CORE_COMPETENCY", label: "Core", weightBp: 3000, isPart: true },
  {
    component: "BEHAVIOURAL_COMPETENCY",
    label: "Values",
    weightBp: 3000,
    isPart: true,
  },
];
vi.mock("@/lib/store/performance", () => ({
  useScoringWeights: () => ({
    weights: { source: "saved", rows, totalBp: 10000 },
    loading: false,
  }),
}));

const { AddSectionDialog } =
  await import("@/components/performance/add-section-dialog");

let onAdd: ReturnType<
  typeof vi.fn<(body: SectionBody & { name: string }) => Promise<string | null>>
>;
const onClose = vi.fn();

const suggestions = [
  { component: "CORE_COMPETENCY", label: "Core" },
  { component: "BEHAVIOURAL_COMPETENCY", label: "Values" },
] as const;

/** A parent that opens and closes it, as the editor does. */
function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      <AddSectionDialog
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        onAdd={onAdd}
        suggestions={suggestions}
      />
    </>
  );
}

const dialog = () => screen.getByRole("dialog", { name: "Add a section" });

beforeEach(() => {
  onAdd = vi.fn().mockResolvedValue(null);
  onClose.mockClear();
});

describe("the form", () => {
  it("asks for the name and what it counts towards", () => {
    render(<Harness />);
    expect(within(dialog()).getByLabelText("Name")).toBeInTheDocument();
    const select = within(dialog()).getByLabelText("Counts towards");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Not scored", "Core", "Values"]);
  });

  it("sends the trimmed name and the part, and closes when it went in", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "  Our values  ");
    await user.selectOptions(
      within(dialog()).getByLabelText("Counts towards"),
      "BEHAVIOURAL_COMPETENCY",
    );
    await user.click(
      within(dialog()).getByRole("button", { name: "Add section" }),
    );
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith({
        name: "Our values",
        component: "BEHAVIOURAL_COMPETENCY",
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("sends no component at all when it is left at Not scored", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "Our values");
    await user.click(
      within(dialog()).getByRole("button", { name: "Add section" }),
    );
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith({ name: "Our values" }),
    );
  });

  it("submits on Enter in the name", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(
      within(dialog()).getByLabelText("Name"),
      "Our values{Enter}",
    );
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
  });
});

describe("what is refused", () => {
  it("a name too short is said under the name, and nothing is sent", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "A");
    await user.click(
      within(dialog()).getByRole("button", { name: "Add section" }),
    );
    expect(
      within(dialog()).getByText("Give the section a name."),
    ).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("the server's own sentence stays under the name, with what was typed, and the dialog stays open", async () => {
    const user = userEvent.setup();
    onAdd = vi
      .fn()
      .mockResolvedValue("There is already a section called that.");
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "Core");
    await user.click(
      within(dialog()).getByRole("button", { name: "Add section" }),
    );
    expect(
      await within(dialog()).findByText(
        "There is already a section called that.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog()).getByLabelText("Name")).toHaveValue("Core");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("typing again drops the sentence that was about the old name", async () => {
    const user = userEvent.setup();
    onAdd = vi
      .fn()
      .mockResolvedValue("There is already a section called that.");
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "Core");
    await user.click(
      within(dialog()).getByRole("button", { name: "Add section" }),
    );
    await within(dialog()).findByText(
      "There is already a section called that.",
    );
    await user.type(within(dialog()).getByLabelText("Name"), " two");
    expect(
      within(dialog()).queryByText("There is already a section called that."),
    ).not.toBeInTheDocument();
  });
});

describe("while the request is out", () => {
  it("cannot be closed, so the answer is never lost behind a dialog that has gone, and closes when it went in", async () => {
    const user = userEvent.setup();
    let finish: (answer: string | null) => void = () => {};
    onAdd = vi.fn().mockReturnValue(
      new Promise<string | null>((resolve) => {
        finish = resolve;
      }),
    );
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "Our values");
    await user.click(
      within(dialog()).getByRole("button", { name: "Add section" }),
    );
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    /* Neither the cancel button nor Escape closes it while the server has not answered. */
    expect(
      within(dialog()).getByRole("button", { name: "Cancel" }),
    ).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog()).toBeInTheDocument();
    finish(null);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("stays open with the server's sentence when the answer is a refusal", async () => {
    const user = userEvent.setup();
    let finish: (answer: string | null) => void = () => {};
    onAdd = vi.fn().mockReturnValue(
      new Promise<string | null>((resolve) => {
        finish = resolve;
      }),
    );
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "Core");
    await user.click(
      within(dialog()).getByRole("button", { name: "Add section" }),
    );
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    finish("There is already a section called that.");
    expect(
      await within(dialog()).findByText(
        "There is already a section called that.",
      ),
    ).toBeInTheDocument();
    /* It can be closed again now that nothing is out. */
    expect(
      within(dialog()).getByRole("button", { name: "Cancel" }),
    ).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("the suggestions", () => {
  it("fill the form and send nothing", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(within(dialog()).getByRole("button", { name: "Values" }));
    expect(within(dialog()).getByLabelText("Name")).toHaveValue("Values");
    expect(within(dialog()).getByLabelText("Counts towards")).toHaveValue(
      "BEHAVIOURAL_COMPETENCY",
    );
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("are not drawn when every part already has a section", () => {
    render(
      <AddSectionDialog
        open
        onClose={() => {}}
        onAdd={onAdd}
        suggestions={[]}
      />,
    );
    expect(
      screen.queryByText("Start from a part of the score"),
    ).not.toBeInTheDocument();
  });
});

describe("opening it again", () => {
  it("is a blank form: what was typed for the last opening is gone", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "Half typed");
    await user.selectOptions(
      within(dialog()).getByLabelText("Counts towards"),
      "CORE_COMPETENCY",
    );
    await user.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: "Open it" }));
    expect(within(dialog()).getByLabelText("Name")).toHaveValue("");
    expect(within(dialog()).getByLabelText("Counts towards")).toHaveValue("");
  });
});
