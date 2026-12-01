import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SectionBody } from "@/lib/api/performance";

/**
 * Add a section: a name, and nothing else.
 *
 * A section used to be asked what it "counts towards" here. That setting is gone: a section's weight is
 * set under Parts of the score, and the dialog says so in one sentence. It shows the server's refusal
 * under the name with what was typed, and starts blank every time it opens.
 */

const { AddSectionDialog } =
  await import("@/components/performance/add-section-dialog");

let onAdd: ReturnType<
  typeof vi.fn<(body: SectionBody & { name: string }) => Promise<string | null>>
>;
const onClose = vi.fn();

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
  it("asks for the name, and for nothing else", () => {
    render(<Harness />);
    expect(within(dialog()).getByLabelText("Name")).toBeInTheDocument();
    /* One text box, and no list to choose from: where a section sits in the score is not asked here. */
    expect(within(dialog()).getAllByRole("textbox")).toHaveLength(1);
    expect(within(dialog()).queryByRole("combobox")).not.toBeInTheDocument();
    expect(
      within(dialog()).queryByText(/counts towards/i),
    ).not.toBeInTheDocument();
    expect(within(dialog()).queryByText("Not scored")).not.toBeInTheDocument();
  });

  it("says where the new section's weight is set, since it starts with none", () => {
    render(<Harness />);
    expect(
      within(dialog()).getByText(
        "It starts outside the score. Give it a weight under Parts of the score.",
      ),
    ).toBeInTheDocument();
  });

  it("sends the trimmed name and nothing else, and closes when it went in", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "  Our values  ");
    await user.click(
      within(dialog()).getByRole("button", { name: "Add section" }),
    );
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    /* The whole body, key for key: no `component`, no part of the score, nothing a server would file it under. */
    expect(onAdd.mock.calls[0]?.[0]).toStrictEqual({ name: "Our values" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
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

describe("opening it again", () => {
  it("is a blank form: what was typed for the last opening is gone", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(within(dialog()).getByLabelText("Name"), "Half typed");
    await user.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: "Open it" }));
    expect(within(dialog()).getByLabelText("Name")).toHaveValue("");
  });
});
