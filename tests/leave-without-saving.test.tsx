import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Drawer, Field, Input, Modal } from "@/components/ui";
import { LeaveQuestionHost } from "@/components/ui/leave-question-host";
import { leaveThen, useUnsavedGuard } from "@/lib/use-unsaved-guard";

/**
 * Half-typed work used to go without a word: Escape, a press outside, another tab
 * (UAT 24 Dec 2026). The shared layers ask now, once, and only when there is
 * something to lose.
 */

const QUESTION = "Leave without saving?";

function Popup({
  layer: Layer = Modal,
  onClose,
  search = false,
  savesItself = false,
}: {
  layer?: typeof Modal | typeof Drawer;
  onClose: () => void;
  search?: boolean;
  savesItself?: boolean;
}) {
  return (
    <Layer open onClose={onClose} title="Add a note">
      <div {...(savesItself ? { "data-saves-itself": "" } : {})}>
        <Field label="Note">
          <Input type={search ? "search" : "text"} defaultValue="Hello" />
        </Field>
      </div>
    </Layer>
  );
}

describe.each([
  ["a pop-up", Modal],
  ["a side panel", Drawer],
])("closing %s", (_name, layer) => {
  it("asks once something is typed, and stays if told to", async () => {
    const onClose = vi.fn();
    render(<Popup layer={layer} onClose={onClose} />);
    await userEvent.type(screen.getByLabelText("Note"), " there");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Note")).toHaveValue("Hello there");
  });

  it("closes when the person says to leave", async () => {
    const onClose = vi.fn();
    render(<Popup layer={layer} onClose={onClose} />);
    await userEvent.type(screen.getByLabelText("Note"), "!");
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    await userEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("asks nothing when nothing was typed", async () => {
    const onClose = vi.fn();
    render(<Popup layer={layer} onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByText(QUESTION)).toBeNull();
  });

  it("asks nothing when what was typed was taken out again", async () => {
    const onClose = vi.fn();
    render(<Popup layer={layer} onClose={onClose} />);
    await userEvent.type(screen.getByLabelText("Note"), "x{Backspace}");
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not count a search, or a field that saves on its own", async () => {
    for (const kind of [{ search: true }, { savesItself: true }]) {
      const onClose = vi.fn();
      const { unmount } = render(
        <Popup layer={layer} onClose={onClose} {...kind} />,
      );
      await userEvent.type(screen.getByLabelText("Note"), "abc");
      await userEvent.keyboard("{Escape}");
      expect(onClose).toHaveBeenCalledOnce();
      unmount();
    }
  });
});

function Page({ onMove }: { onMove: () => void }) {
  const [value, setValue] = useState("");
  useUnsavedGuard(value !== "");
  return (
    <>
      <LeaveQuestionHost />
      <input
        aria-label="Name"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button type="button" onClick={() => leaveThen(onMove)}>
        Other tab
      </button>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the plain anchor every link ends as */}
      <a href="/elsewhere" onClick={(event) => event.preventDefault()}>
        Elsewhere
      </a>
    </>
  );
}

describe("a page being edited", () => {
  it("changes tab straight away with nothing typed", async () => {
    const onMove = vi.fn();
    render(<Page onMove={onMove} />);
    await userEvent.click(screen.getByRole("button", { name: "Other tab" }));
    expect(onMove).toHaveBeenCalledOnce();
  });

  it("asks before changing tab, and does what it is told", async () => {
    const onMove = vi.fn();
    render(<Page onMove={onMove} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ada");
    await userEvent.click(screen.getByRole("button", { name: "Other tab" }));
    expect(onMove).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toHaveValue("Ada");

    await userEvent.click(screen.getByRole("button", { name: "Other tab" }));
    await userEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(onMove).toHaveBeenCalledOnce();
  });

  it("holds back a link until the person says to go", async () => {
    render(<Page onMove={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ada");
    const link = screen.getByRole("link", { name: "Elsewhere" });
    const pressed = vi.fn();
    link.addEventListener("click", pressed);
    fireEvent.click(link);
    expect(pressed).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(pressed).toHaveBeenCalledOnce();
  });
});
