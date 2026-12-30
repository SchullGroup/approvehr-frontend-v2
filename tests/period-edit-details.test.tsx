import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiCycle } from "@/lib/api/performance";
import {
  datesProblem,
  guideLinkProblem,
  messageProblem,
  reminderWords,
  STAFF_MESSAGE_WHERE,
} from "@/lib/performance/period-details";

/**
 * What can be changed about a period after it was made: its name, its dates, the
 * reminder and the message to staff. Only what changed is sent, because the API
 * writes every field it is given.
 */

let updateCycle: Mock<(...args: unknown[]) => Promise<unknown>>;

vi.mock("@/lib/store/performance", () => ({
  useCycleMutations: () => ({
    updateCycle: (...args: unknown[]) => updateCycle(...args),
  }),
}));

const { EditPeriodDialog } =
  await import("@/app/(app)/performance/periods/[id]/edit-period");
const { ToastProvider } = await import("@/components/ui");

const period = (over: Partial<ApiCycle> = {}): ApiCycle =>
  ({
    id: "p-1",
    name: "H2 2026",
    stage: "SELF",
    dueDate: "2027-01-14",
    dueTime: "17:00",
    periodStart: "2026-07-01",
    periodEnd: "2026-12-31",
    instructions: "Be honest.",
    guideUrl: null,
    remindDaysBefore: 3,
    departmentIds: [],
    ...over,
  }) as unknown as ApiCycle;

const show = (over: Partial<ApiCycle> = {}) => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(
    <ToastProvider>
      <EditPeriodDialog
        period={period(over)}
        open
        onClose={onClose}
        onSaved={onSaved}
      />
    </ToastProvider>,
  );
  return { user: userEvent.setup(), onSaved, onClose };
};
const save = () =>
  userEvent.click(screen.getByRole("button", { name: "Save" }));
const box = (label: string | RegExp) => screen.getByLabelText(label);
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(box(label), { target: { value } });

beforeEach(() => {
  updateCycle = vi.fn().mockResolvedValue({});
});

describe("the rules", () => {
  it("refuses half of a range and a range that ends first, in the API's words", () => {
    expect(datesProblem("2026-07-01", "")).toBe(
      "A period needs a start and an end. Set both, or clear both.",
    );
    expect(datesProblem("", "2026-12-31")).toBe(
      "A period needs a start and an end. Set both, or clear both.",
    );
    expect(datesProblem("2026-12-31", "2026-07-01")).toBe(
      "The period would end before it starts.",
    );
    expect(datesProblem("", "")).toBeNull();
    expect(datesProblem("2026-07-01", "2026-07-01")).toBeNull();
  });

  it("refuses a message over the API's limit and a guide that is not a link", () => {
    expect(messageProblem("x".repeat(4000))).toBeNull();
    expect(messageProblem("x".repeat(4001))).toMatch(/Keep the introduction/);
    expect(guideLinkProblem("")).toBeNull();
    expect(guideLinkProblem("https://example.com/a")).toBeNull();
    expect(guideLinkProblem("javascript:alert(1)")).toMatch(/not a link/);
    expect(guideLinkProblem("example.com")).toMatch(/not a link/);
  });

  it("says who reads the message, and that it is not on a manager's form", () => {
    expect(STAFF_MESSAGE_WHERE).toMatch(/each person's own form/);
    expect(STAFF_MESSAGE_WHERE).toMatch(/not shown on a manager/);
  });

  it("says what a reminder is in words", () => {
    expect(reminderWords(null)).toBe("No reminder is sent.");
    expect(reminderWords(1)).toBe("1 day before the due date");
    expect(reminderWords(7)).toBe("7 days before the due date");
  });
});

describe("the pop-up", () => {
  it("opens on what the period holds", () => {
    show();
    expect(box("Name")).toHaveValue("H2 2026");
    expect(box("Answers due")).toHaveValue("2027-01-14");
    expect(box("At (company time)")).toHaveValue("17:00");
    expect(box("Reminder")).toHaveValue("3");
    expect(box("Period starts")).toHaveValue("2026-07-01");
    expect(box("Period ends")).toHaveValue("2026-12-31");
    expect(box("Message")).toHaveValue("Be honest.");
  });

  it("sends only what changed, then says so to the page and closes", async () => {
    const { onSaved, onClose } = show();
    type("Answers due", "2027-02-01");
    await save();
    expect(updateCycle).toHaveBeenCalledWith("p-1", { dueDate: "2027-02-01" });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalled();
  });

  it("sends nothing when nothing changed", async () => {
    const { onClose } = show();
    await save();
    expect(updateCycle).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the server's refusal in the pop-up, in its own words", async () => {
    updateCycle.mockRejectedValue(
      new ApiError(409, "conflict", '"H1 Appraisal" already exists.'),
    );
    const { onSaved, onClose } = show();
    type("Name", "H1 Appraisal");
    await save();
    expect(
      await screen.findByText('"H1 Appraisal" already exists.'),
    ).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("the name", () => {
  it("is sent trimmed", async () => {
    show();
    type("Name", "  H2 2026 Appraisal  ");
    await save();
    expect(updateCycle).toHaveBeenCalledWith("p-1", {
      name: "H2 2026 Appraisal",
    });
  });

  it("is refused when too short to mean anything, without asking the API", async () => {
    show();
    type("Name", "Q1");
    await save();
    expect(updateCycle).not.toHaveBeenCalled();
    expect(screen.getByText("Use at least 3 characters.")).toBeInTheDocument();
  });
});

describe("the dates", () => {
  it("clears a date by sending null, and no time with it", async () => {
    show();
    type("At (company time)", "09:30");
    type("Answers due", "");
    expect(screen.queryByLabelText("At (company time)")).toBeNull();
    /* A reminder counts back from a date, so there is none to set. */
    expect(screen.queryByLabelText("Reminder")).toBeNull();
    await save();
    expect(updateCycle).toHaveBeenCalledWith("p-1", { dueDate: null });
  });

  it("will not send half of a range, and says why", async () => {
    show();
    type("Period ends", "");
    await save();
    expect(screen.getByText(/Set both, or clear both/)).toBeInTheDocument();
    expect(updateCycle).not.toHaveBeenCalled();
  });

  it("sends the time alone when only the time changed", async () => {
    show();
    type("At (company time)", "09:30");
    await save();
    expect(updateCycle).toHaveBeenCalledWith("p-1", { dueTime: "09:30" });
  });

  it("sends null for an emptied time, which puts it back to the end of the day", async () => {
    show();
    type("At (company time)", "");
    await save();
    expect(updateCycle).toHaveBeenCalledWith("p-1", { dueTime: null });
  });

  it("offers no time to a server that does not send one", async () => {
    show({ dueTime: undefined } as unknown as Partial<ApiCycle>);
    expect(screen.queryByLabelText("At (company time)")).toBeNull();
    type("Answers due", "2027-02-01");
    await save();
    expect(updateCycle).toHaveBeenCalledWith("p-1", { dueDate: "2027-02-01" });
  });

  it("starts at the end of the day when a date is set on a period that had none", () => {
    show({ dueDate: null, dueTime: null });
    type("Answers due", "2027-02-01");
    expect(box("At (company time)")).toHaveValue("23:59");
  });
});

describe("the reminder", () => {
  it("is changed, and switched off by sending null", async () => {
    const { user } = show();
    await user.selectOptions(box("Reminder"), "7");
    await save();
    expect(updateCycle).toHaveBeenLastCalledWith("p-1", {
      remindDaysBefore: 7,
    });
    await user.selectOptions(box("Reminder"), "0");
    await save();
    expect(updateCycle).toHaveBeenLastCalledWith("p-1", {
      remindDaysBefore: null,
    });
  });

  it("keeps a value the list does not offer, so it is not lost on screen", () => {
    show({ remindDaysBefore: 4 });
    expect(box("Reminder")).toHaveValue("4");
  });
});

describe("the message to staff", () => {
  it("is sent trimmed, and null when it is emptied", async () => {
    show();
    type("Message", "  Add evidence.  ");
    await save();
    expect(updateCycle).toHaveBeenLastCalledWith("p-1", {
      instructions: "Add evidence.",
    });
    type("Message", "");
    await save();
    expect(updateCycle).toHaveBeenLastCalledWith("p-1", {
      instructions: null,
    });
  });

  it("refuses a guide that is not a link before it sends anything", async () => {
    show();
    type("Link to the company's guide", "javascript:alert(1)");
    await save();
    expect(screen.getByText(/not a link/)).toBeInTheDocument();
    expect(updateCycle).not.toHaveBeenCalled();
  });
});
