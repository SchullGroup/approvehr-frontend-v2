/**
 * U16 (HR-2, HR-19): the Onboarding page listed people whose status was
 * Onboarding, and the add form saves people as Active, so new starters never
 * appeared, Home counted 5 and the page showed 2, and the ticks lived in one
 * browser. Connected, the page now lists the open checklists the server keeps
 * (GET /onboarding?state=open), ticks through the API, and closes a checklist
 * through the API, which says what is still in the way.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiOnboardingRow } from "@/lib/api/onboarding";

const list = vi.fn();
const updateTask = vi.fn();
const complete = vi.fn();
const sendBack = vi.fn();
let canEdit = true;
vi.mock("@/lib/api/onboarding", async (original) => ({
  ...(await original<typeof import("@/lib/api/onboarding")>()),
  onboardingApi: {
    list: (...a: unknown[]) => list(...a),
    updateTask: (...a: unknown[]) => updateTask(...a),
    complete: (...a: unknown[]) => complete(...a),
    sendBack: (...a: unknown[]) => sendBack(...a),
  },
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: () => canEdit,
}));

import { ServerOnboarding } from "@/app/(app)/people/onboarding/server-onboarding";

const row = (over: Partial<ApiOnboardingRow> = {}): ApiOnboardingRow => ({
  id: "ob1",
  employee: {
    id: "e1",
    name: "Tobi Adeyemi",
    employeeNo: "AHR-0012",
    jobTitle: "Accountant",
    departmentName: "Finance",
    startDate: "2026-11-20",
  },
  status: "IN_PROGRESS",
  statusLabel: "Working through the checklist",
  progress: { total: 2, done: 1, mandatory: 2, mandatoryDone: 1, percent: 50 },
  completedAt: null,
  tasks: [
    {
      id: "t1",
      label: "Laptop handed over",
      owner: "it",
      order: 1,
      dueOffsetDays: 0,
      mandatory: true,
      derivedFrom: "NONE",
      derived: false,
      completed: false,
      completedAt: null,
      completedByName: null,
      note: null,
    },
    {
      id: "t2",
      label: "Bank details on file",
      owner: "hr",
      order: 2,
      dueOffsetDays: 0,
      mandatory: true,
      derivedFrom: "BANK_AND_PENSION",
      derived: true,
      completed: true,
      completedAt: "2026-11-20T09:00:00Z",
      completedByName: null,
      note: null,
    },
  ],
  ...over,
});

beforeEach(() => {
  canEdit = true;
  list.mockReset();
  list.mockResolvedValue({ data: [row()], meta: { total: 1 } });
  updateTask.mockReset().mockResolvedValue({});
  complete.mockReset();
  sendBack.mockReset().mockResolvedValue({});
});

const view = () =>
  render(
    <ToastProvider>
      <ServerOnboarding />
    </ToastProvider>,
  );

/** Somebody's checklist, in the panel their name opens. */
const openChecklist = async () => {
  await userEvent.click(
    await screen.findByRole("button", { name: "Tobi Adeyemi" }),
  );
  return within(await screen.findByRole("dialog", { name: "Tobi Adeyemi" }));
};

describe("onboarding, from the open checklists", () => {
  it("lists open checklists, whatever the person's status", async () => {
    view();
    expect(await screen.findByText("Tobi Adeyemi")).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ state: "open" }),
      expect.anything(),
    );
    const row = screen.getByRole("row", { name: /Tobi Adeyemi/ });
    expect(row).toHaveTextContent("Accountant · Finance");
    expect(row).toHaveTextContent("20 November 2026");
    expect(row).toHaveTextContent("1 of 2");
    /* What is next, without opening it. */
    expect(row).toHaveTextContent("Laptop handed over");
  });

  it("ticks a task through the server, and not one the record answers", async () => {
    view();
    const panel = await openChecklist();
    const laptop = panel.getByRole("checkbox", { name: /Laptop handed over/ });
    expect(
      panel.getByRole("checkbox", { name: /Bank details on file/ }),
    ).toBeDisabled();
    await userEvent.click(laptop);
    expect(updateTask).toHaveBeenCalledWith("t1", { completed: true });
  });

  it("keeps the panel open after a tick, so the next one is a click away", async () => {
    view();
    const panel = await openChecklist();
    /* The list being read again is slow, as it is on a real connection. */
    list.mockImplementation(() => new Promise(() => {}));
    await userEvent.click(
      panel.getByRole("checkbox", { name: /Laptop handed over/ }),
    );
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(
      screen.getByRole("dialog", { name: "Tobi Adeyemi" }),
    ).toBeInTheDocument();
  });

  it("closes a checklist through the server and says what is in the way", async () => {
    complete.mockRejectedValue(
      new ApiError(422, "unprocessable", "Laptop handed over is still to do."),
    );
    view();
    const panel = await openChecklist();
    await userEvent.click(
      panel.getByRole("button", { name: "Finish onboarding" }),
    );
    expect(complete).toHaveBeenCalledWith("ob1");
    await waitFor(() =>
      expect(panel.getByRole("alert")).toHaveTextContent(
        "Laptop handed over is still to do.",
      ),
    );
  });

  it("shows the checklist to somebody who cannot edit records, with nothing to press", async () => {
    canEdit = false;
    view();
    const panel = await openChecklist();
    expect(
      panel.getByRole("checkbox", { name: /Laptop handed over/ }),
    ).toBeDisabled();
    expect(
      panel.queryByRole("button", { name: "Finish onboarding" }),
    ).toBeNull();
  });

  it("finishes somebody with nothing left to do from their row", async () => {
    const steps = row().tasks.map((task) => ({ ...task, completed: true }));
    list.mockResolvedValue({
      data: [row({ tasks: steps })],
      meta: { total: 1 },
    });
    complete.mockResolvedValue({});
    view();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Finish Tobi Adeyemi's onboarding",
      }),
    );
    expect(complete).toHaveBeenCalledWith("ob1");
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    /* The row's button does its own job; it does not open the panel too. */
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says on the row why it could not be finished", async () => {
    list.mockResolvedValue({
      data: [row({ tasks: [] })],
      meta: { total: 1 },
    });
    complete.mockRejectedValue(
      new ApiError(409, "conflict", "That onboarding is already complete."),
    );
    view();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Finish Tobi Adeyemi's onboarding",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That onboarding is already complete.",
    );
  });

  it("says there is no checklist, and never NaN, for one with no steps", async () => {
    list.mockResolvedValue({
      data: [
        row({
          progress: {
            total: 0,
            done: 0,
            mandatory: 0,
            mandatoryDone: 0,
            percent: 0,
          },
          tasks: [],
        }),
      ],
      meta: { total: 1 },
    });
    const { container } = view();
    expect(await screen.findByText("Tobi Adeyemi")).toBeInTheDocument();
    /* 0 of 0 is nothing to measure: no "0 of 0", no bar, no percentage. */
    expect(screen.queryByText(/0 of 0/)).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(container.textContent).not.toMatch(/NaN/);
    expect(screen.getByRole("row", { name: /Tobi Adeyemi/ })).toHaveTextContent(
      "No checklist",
    );
    /* The way to close it is still there. */
    const panel = await openChecklist();
    expect(
      panel.getByRole("button", { name: "Finish onboarding" }),
    ).toBeInTheDocument();
  });

  it("says nobody is onboarding when no checklist is open", async () => {
    list.mockResolvedValue({ data: [], meta: { total: 0 } });
    view();
    expect(
      await screen.findByText("Nobody is onboarding right now"),
    ).toBeInTheDocument();
    /* Nothing to summarise, so no strip of zero and "None yet", and no line
       explaining how the list fills. */
    expect(screen.queryByText("In onboarding")).toBeNull();
    expect(screen.queryByText("Steps complete")).toBeNull();
    expect(screen.queryByText(/A checklist opens for everybody/)).toBeNull();
  });
});

describe("the new starter's own profile, on HR's checklist", () => {
  const profile = (over: object = {}) => ({
    ...row().tasks[0]!,
    id: "t9",
    label: "Complete your profile",
    owner: "employee",
    derivedFrom: "PROFILE_COMPLETE" as const,
    derived: true,
    missing: [
      { field: "phone", label: "Phone number" },
      { field: "addressLine", label: "Address" },
    ],
    ...over,
  });
  const withProfile = (over: object = {}) =>
    list.mockResolvedValue({
      data: [row({ tasks: [profile(over)] })],
      meta: { total: 1 },
    });

  it("says what is left, and is not HR's to tick", async () => {
    withProfile();
    view();
    const panel = await openChecklist();
    expect(
      panel.getByText("Still to add: Phone number, Address"),
    ).toBeInTheDocument();
    expect(
      panel.getByRole("checkbox", { name: /Complete your profile/ }),
    ).toBeDisabled();
  });

  it("goes back to them with HR's note", async () => {
    withProfile({ completed: true, missing: [] });
    view();
    const panel = await openChecklist();
    await userEvent.click(
      panel.getByRole("button", { name: "Send Tobi Adeyemi's profile back" }),
    );
    const ask = within(
      await screen.findByRole("dialog", { name: "Send Tobi's profile back?" }),
    );
    await userEvent.type(
      ask.getByRole("textbox"),
      "Your phone number is one digit short",
    );
    await userEvent.click(ask.getByRole("button", { name: "Send back" }));
    expect(sendBack).toHaveBeenCalledWith(
      "t9",
      "Your phone number is one digit short",
    );
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it("shows the note while they have it, and does not send it twice", async () => {
    withProfile({
      sentBackAt: "2026-12-01T09:00:00Z",
      sentBackNote: "Check your phone number.",
    });
    view();
    const panel = await openChecklist();
    expect(
      panel.getByText("Sent back: Check your phone number."),
    ).toBeInTheDocument();
    expect(panel.queryByRole("button", { name: /profile back/ })).toBeNull();
  });

  it("keeps the note and says why when it is refused", async () => {
    sendBack.mockRejectedValue(
      new ApiError(409, "conflict", "Their onboarding is already finished."),
    );
    withProfile();
    view();
    const panel = await openChecklist();
    await userEvent.click(panel.getByRole("button", { name: /profile back/ }));
    const ask = within(
      await screen.findByRole("dialog", { name: /profile back/ }),
    );
    await userEvent.type(ask.getByRole("textbox"), "One more look");
    await userEvent.click(ask.getByRole("button", { name: "Send back" }));
    expect(
      await ask.findByText("Their onboarding is already finished."),
    ).toBeInTheDocument();
    expect(ask.getByRole("textbox")).toHaveValue("One more look");
  });

  it("is not offered to somebody who cannot change records", async () => {
    canEdit = false;
    withProfile();
    view();
    const panel = await openChecklist();
    expect(panel.queryByRole("button", { name: /profile back/ })).toBeNull();
  });
});
