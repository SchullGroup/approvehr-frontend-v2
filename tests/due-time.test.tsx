import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ApiCycle } from "@/lib/api/performance";
import {
  DEFAULT_DUE_TIME,
  dueLabel,
  isDueTime,
  timeLabel,
} from "@/lib/performance/due-time";
import { recordLine } from "@/app/(app)/performance/reviews/[id]/record-words";

/**
 * A period is due at a time of day, not only on a day (owner, 14 Dec 2026: "when the end date is
 * displayed, can it also display the time").
 *
 * The time is on `dueDate` in the company's own timezone and the server owns the default (11:59 pm).
 * What is proved here: it is said wherever the date is, as "14 Jan 2027, 5:00 pm"; a server that sends no
 * time is read as having none (never as 11:59 pm); the Dates card shows it, is off without a date, and
 * sends it alone, or `null` for an emptied box, and never with a cleared date; and the dialog that makes a
 * period sends it only with a date and only when it is not the default.
 */

let updateCycle: Mock<(...args: unknown[]) => Promise<unknown>>;
const createCycle = vi.fn<(...args: unknown[]) => Promise<unknown>>(
  async () => ({ id: "new", name: "Q1 2027" }),
);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/features", () => ({
  useFeatures: () => ({ loading: false, appraisals: true }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => ({ available: false, loading: false }),
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [], loading: false, error: null }),
}));
vi.mock("@/lib/store/job-roles", () => ({
  useJobRoles: () => ({ roles: [] }),
}));
vi.mock("@/lib/store/teams", () => ({ useTeams: () => ({ teams: [] }) }));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({ cycles: [] }),
  useCycleReport: () => ({ report: null, loading: false }),
  useAppraiserMap: () => ({ map: null, loading: false }),
  useAppraisalProgress: () => ({ progress: null }),
  useCycleMutations: () => ({
    updateCycle: (...args: unknown[]) => updateCycle(...args),
    createCycle,
    copyQuestions: vi.fn(),
    addStandardQuestions: vi.fn(),
  }),
}));

const { PeriodDatesCard } =
  await import("@/app/(app)/performance/periods/[id]/period-details");
const { StartPeriodDialog } =
  await import("@/app/(app)/performance/start-period");
const { PeriodStatus } = await import("@/app/(app)/performance/period-status");
const { ToastProvider } = await import("@/components/ui");

const period = (over: Partial<ApiCycle> = {}): ApiCycle =>
  ({
    id: "p-1",
    name: "H2 2026",
    stage: "SELF",
    stageLabel: "self-review",
    dueDate: "2027-01-14",
    dueTime: "17:00",
    periodStart: "2026-07-01",
    periodEnd: "2026-12-31",
    instructions: null,
    guideUrl: null,
    remindDaysBefore: null,
    departmentIds: [],
    ...over,
  }) as unknown as ApiCycle;

beforeEach(() => {
  updateCycle = vi.fn().mockResolvedValue({});
  createCycle.mockClear();
});

describe("the words", () => {
  it("reads a time as a person does, midnight and noon the right way round", () => {
    expect(timeLabel("23:59")).toBe("11:59 pm");
    expect(timeLabel("17:00")).toBe("5:00 pm");
    expect(timeLabel("12:00")).toBe("12:00 pm");
    expect(timeLabel("00:00")).toBe("12:00 am");
    expect(timeLabel("09:05")).toBe("9:05 am");
  });

  it("says the day and the time together", () => {
    expect(dueLabel({ dueDate: "2027-01-14", dueTime: "17:00" })).toBe(
      "14 Jan 2027, 5:00 pm",
    );
    expect(dueLabel({ dueDate: "2027-01-14", dueTime: "23:59" })).toBe(
      "14 Jan 2027, 11:59 pm",
    );
  });

  it("claims no time for a server that sent none, and none for a period with no date", () => {
    expect(dueLabel({ dueDate: "2027-01-14" })).toBe("14 Jan 2027");
    expect(dueLabel({ dueDate: "2027-01-14", dueTime: null })).toBe(
      "14 Jan 2027",
    );
    expect(dueLabel({ dueDate: null, dueTime: null })).toBeNull();
    expect(dueLabel({})).toBeNull();
  });

  it("accepts only a 24-hour HH:mm, as the server does", () => {
    for (const good of ["00:00", "09:30", "17:00", "23:59"]) {
      expect(isDueTime(good)).toBe(true);
    }
    for (const bad of ["24:00", "9:00", "12:60", "noon", "17:00:00", ""]) {
      expect(isDueTime(bad)).toBe(false);
    }
  });
});

describe("where it is shown", () => {
  it("is on the period card of a reader who is not shown figures", () => {
    render(<PeriodStatus cycle={period()} canSeeCompany={false} />);
    expect(screen.getByText("Answers due 14 Jan 2027, 5:00 pm")).toBeVisible();
  });

  it("is the date alone where the server sent no time", () => {
    const older = period({
      dueTime: undefined,
    } as unknown as Partial<ApiCycle>);
    render(<PeriodStatus cycle={older} canSeeCompany={false} />);
    expect(screen.getByText("Answers due 14 Jan 2027")).toBeVisible();
  });

  it("is in the line under a review on the record", () => {
    const line = recordLine({
      anonymous: false,
      authorName: "Ada Obi",
      submitted: false,
      submittedAt: null,
      dueDate: "2027-01-14",
      dueTime: "09:30",
      finalisedAt: null,
      acknowledged: false,
      acknowledgedAt: null,
      disputed: false,
      disputedAt: null,
    } as never);
    expect(line).toContain("due 14 Jan 2027, 9:30 am");
  });
});

describe("the Dates card", () => {
  const show = (over: Partial<ApiCycle> = {}) => {
    render(
      <ToastProvider>
        <PeriodDatesCard period={period(over)} onChanged={vi.fn()} />
      </ToastProvider>,
    );
  };
  const time = () => screen.getByLabelText("Answers due at (company time)");

  it("shows the time the server holds, beside the date", () => {
    show();
    expect(screen.getByLabelText("Answers due")).toHaveValue("2027-01-14");
    expect(time()).toHaveValue("17:00");
  });

  it("is off for a period with no due date", () => {
    show({ dueDate: null, dueTime: null });
    expect(time()).toBeDisabled();
    expect(time()).toHaveValue("");
  });

  it("is not offered by a server that does not send one", () => {
    show({ dueTime: undefined } as unknown as Partial<ApiCycle>);
    expect(
      screen.queryByLabelText("Answers due at (company time)"),
    ).not.toBeInTheDocument();
  });

  it("sends the time alone when only the time changed", async () => {
    show();
    fireEvent.change(time(), { target: { value: "09:30" } });
    await userEvent.click(screen.getByRole("button", { name: "Save dates" }));
    await waitFor(() => expect(updateCycle).toHaveBeenCalledTimes(1));
    expect(updateCycle).toHaveBeenCalledWith("p-1", { dueTime: "09:30" });
  });

  it("sends null for an emptied box, which puts it back to the end of the day", async () => {
    show();
    fireEvent.change(time(), { target: { value: "" } });
    await userEvent.click(screen.getByRole("button", { name: "Save dates" }));
    await waitFor(() => expect(updateCycle).toHaveBeenCalledTimes(1));
    expect(updateCycle).toHaveBeenCalledWith("p-1", { dueTime: null });
  });

  it("sends no time with a cleared date, because the server clears it with the date", async () => {
    show();
    fireEvent.change(time(), { target: { value: "09:30" } });
    fireEvent.change(screen.getByLabelText("Answers due"), {
      target: { value: "" },
    });
    expect(time()).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Save dates" }));
    await waitFor(() => expect(updateCycle).toHaveBeenCalledTimes(1));
    expect(updateCycle).toHaveBeenCalledWith("p-1", { dueDate: null });
  });

  it("shows the end of the day when a date is set on a period that had none", () => {
    show({ dueDate: null, dueTime: null });
    fireEvent.change(screen.getByLabelText("Answers due"), {
      target: { value: "2027-02-01" },
    });
    expect(time()).toBeEnabled();
    expect(time()).toHaveValue(DEFAULT_DUE_TIME);
  });

  it("says the day and the time once the period is published, and cannot be changed", () => {
    show({ stage: "PUBLISHED" });
    expect(screen.getByText("14 Jan 2027, 5:00 pm")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Answers due at (company time)"),
    ).not.toBeInTheDocument();
  });
});

describe("making a period", () => {
  const press = (name: string | RegExp) =>
    userEvent.click(screen.getByRole("button", { name }));

  const toTheDueStep = async () => {
    render(<StartPeriodDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    await press("Q1");
    await press("Continue");
  };
  const finish = async () => {
    await press("Continue"); // to the scope
    await press("Yes"); // the whole company
    await press("No"); // remind
    await press("No"); // managers add questions
    await press("Continue");
    await press("Create period");
    await waitFor(() => expect(createCycle).toHaveBeenCalledTimes(1));
    return (createCycle.mock.calls[0] as unknown[])[2] as Record<
      string,
      unknown
    >;
  };
  const timeBox = () => screen.getByLabelText("Due time (company time)");

  it("has the time off until there is a date", async () => {
    await toTheDueStep();
    fireEvent.change(screen.getByLabelText("Due date"), {
      target: { value: "" },
    });
    expect(timeBox()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Due date"), {
      target: { value: "2027-01-14" },
    });
    expect(timeBox()).toBeEnabled();
    expect(timeBox()).toHaveValue(DEFAULT_DUE_TIME);
  });

  it("sends a chosen time with the date", async () => {
    await toTheDueStep();
    fireEvent.change(screen.getByLabelText("Due date"), {
      target: { value: "2027-01-14" },
    });
    fireEvent.change(timeBox(), { target: { value: "17:00" } });
    const options = await finish();
    expect(createCycle.mock.calls[0]?.[1]).toBe("2027-01-14");
    expect(options["dueTime"]).toBe("17:00");
  });

  it("sends nothing for the end of the day, which is the server's own default", async () => {
    await toTheDueStep();
    fireEvent.change(screen.getByLabelText("Due date"), {
      target: { value: "2027-01-14" },
    });
    const options = await finish();
    expect(options).not.toHaveProperty("dueTime");
  });

  it("sends no time for a period with no due date, whatever the box held", async () => {
    await toTheDueStep();
    fireEvent.change(screen.getByLabelText("Due date"), {
      target: { value: "2027-01-14" },
    });
    fireEvent.change(timeBox(), { target: { value: "17:00" } });
    fireEvent.change(screen.getByLabelText("Due date"), {
      target: { value: "" },
    });
    const options = await finish();
    expect(createCycle.mock.calls[0]?.[1]).toBeUndefined();
    expect(options).not.toHaveProperty("dueTime");
  });
});
