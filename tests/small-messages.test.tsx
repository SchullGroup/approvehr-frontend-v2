import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "@/components/ui";

/** Good news goes by itself, one at a time. A problem stays until it is closed. */
function Buttons() {
  const { push } = useToast();
  return (
    <>
      <button onClick={() => push({ tone: "success", title: "Reminder sent" })}>
        good
      </button>
      <button onClick={() => push({ tone: "success", title: "Link copied" })}>
        better
      </button>
      <button onClick={() => push({ tone: "danger", title: "Not saved" })}>
        bad
      </button>
    </>
  );
}
const press = (name: string) => fireEvent.click(screen.getByText(name));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("the small message", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Buttons />
      </ToastProvider>,
    );
  });
  afterEach(() => vi.useRealTimers());

  it("shows one piece of good news at a time, then goes", () => {
    press("good");
    press("better");
    expect(screen.queryByText("Reminder sent")).toBeNull();
    expect(screen.getByText("Link copied")).toBeInTheDocument();
    wait(4000);
    expect(screen.queryByText("Link copied")).toBeNull();
  });

  it("keeps a problem until it is closed, even when good news follows", () => {
    press("bad");
    press("good");
    wait(60_000);
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss notification" }),
    );
    wait(300);
    expect(screen.queryByText("Not saved")).toBeNull();
  });
});
