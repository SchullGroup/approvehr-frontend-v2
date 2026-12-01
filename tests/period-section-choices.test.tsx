import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiQuestion, ApiSection } from "@/lib/api/performance";

/**
 * Asking a section's overall rating on a draft period's review form (Phase 4c).
 *
 * A section worked out from its overall rating has one rating of its own, and a period decides
 * whether to ask it on the form: Off, Employee, Manager or Both. Nothing asks it by itself. What is
 * asserted is which sections are listed, which choices each is offered (one a section cannot take is
 * not offered), what is sent, and that the server's refusal is shown as it came.
 */

let sections: ApiSection[];
let loading = false;
let error: ApiError | null = null;
const ask = vi.fn(async () => ({}) as ApiQuestion);
const stop = vi.fn(async () => ({ id: "q", removed: true }));
const reload = vi.fn();

vi.mock("@/lib/store/item-ratings", () => ({
  usePeriodSections: () => ({ sections, loading, error, reload }),
  useSectionAsk: () => ({ editable: true, ask, stop }),
}));

import {
  SectionAskedList,
  SectionChoices,
} from "@/app/(app)/performance/periods/[id]/section-choices";

const section = (over: Partial<ApiSection> = {}): ApiSection => ({
  id: "s-beh",
  name: "Behavioural competency",
  order: 1,
  competencyCount: 0,
  component: null,
  weightBp: null,
  workedOutFrom: "OVERALL_RATING",
  askedOf: ["SELF", "MANAGER"],
  ...over,
});

const question = (over: Partial<ApiQuestion> = {}): ApiQuestion => ({
  id: "q-beh",
  reviewCycleId: "p-1",
  competencyId: null,
  prompt: "Behavioural competency",
  kind: "RATING",
  askedOf: ["MANAGER"],
  required: true,
  options: [],
  allowCustom: false,
  order: 0,
  source: "HR",
  departmentIds: [],
  answersSection: true,
  sectionId: "s-beh",
  sectionName: "Behavioural competency",
  ...over,
});

const onChanged = vi.fn();
const mount = (questions: ApiQuestion[] = []) =>
  render(
    <ToastProvider>
      <SectionChoices
        cycleId="p-1"
        questions={questions}
        onChanged={onChanged}
      />
    </ToastProvider>,
  );
const box = (name = "Behavioural competency") =>
  screen.getByRole("combobox", {
    name: `Who is asked for the overall rating of ${name}`,
  });

beforeEach(() => {
  vi.clearAllMocks();
  sections = [section()];
  loading = false;
  error = null;
});

describe("which sections are listed", () => {
  it("lists a section worked out from its overall rating, off until it is asked", () => {
    mount();
    expect(screen.getByText("Overall ratings")).toBeInTheDocument();
    expect(box()).toHaveValue("none");
  });

  it("does not list one worked out from its questions", () => {
    sections = [section({ workedOutFrom: "QUESTIONS" })];
    mount();
    expect(screen.queryByText("Overall ratings")).toBeNull();
  });

  it("does not list one the server did not say what it is worked out from", () => {
    sections = [section({ workedOutFrom: undefined })];
    mount();
    expect(screen.queryByText("Overall ratings")).toBeNull();
  });

  it("keeps one already asked on the list, whatever it is worked out from now, so it can be taken off", () => {
    sections = [section({ workedOutFrom: "QUESTIONS" })];
    mount([question()]);
    expect(box()).toHaveValue("manager");
  });

  it("draws nothing at all when there is nothing to ask", () => {
    sections = [];
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
  });

  it("says it could not read them, with a way to try again, and never that there are none", async () => {
    sections = [];
    error = new ApiError(500, "server_error", "Something broke");
    mount();
    expect(screen.queryByRole("combobox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(reload).toHaveBeenCalled();
  });
});

describe("who is asked", () => {
  it("offers Off, Employee, Manager and Both for a section asked of both", () => {
    mount();
    expect(
      Array.from(box().querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual(["Off", "Employee", "Manager", "Both"]);
  });

  it("does not offer what the section cannot take: a manager-only one is not asked of the employee", () => {
    sections = [section({ askedOf: ["MANAGER"] })];
    mount();
    expect(
      Array.from(box().querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual(["Off", "Manager"]);
  });

  it("offers everything where the server did not say who the section is asked of", () => {
    sections = [section({ askedOf: undefined })];
    mount();
    expect(box().querySelectorAll("option")).toHaveLength(4);
  });

  it("shows a Save only once a choice has been made", async () => {
    mount();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    await userEvent.selectOptions(box(), "both");
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });
});

describe("what is sent", () => {
  it("asks a section of both, employee first, as the server stores them", async () => {
    mount();
    await userEvent.selectOptions(box(), "both");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    expect(ask).toHaveBeenCalledWith("p-1", "s-beh", ["SELF", "MANAGER"]);
    expect(stop).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
  });

  it("asks it of the manager alone", async () => {
    mount();
    await userEvent.selectOptions(box(), "manager");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(ask).toHaveBeenCalled());
    expect(ask).toHaveBeenCalledWith("p-1", "s-beh", ["MANAGER"]);
  });

  it("takes it off the form with a stop, and never a request with nobody in it", async () => {
    mount([question()]);
    await userEvent.selectOptions(box(), "none");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
    expect(stop).toHaveBeenCalledWith("p-1", "s-beh");
    expect(ask).not.toHaveBeenCalled();
  });

  it("shows the server's refusal as it came, and puts the control back to what is held", async () => {
    ask.mockRejectedValueOnce(
      new ApiError(
        409,
        "conflict",
        `"H2 2026" has started. Adding a question now would leave the reviews people have already sent incomplete.`,
      ),
    );
    mount();
    await userEvent.selectOptions(box(), "both");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText(/has started\. Adding a question now/),
    ).toBeInTheDocument();
    expect(box()).toHaveValue("none");
    expect(onChanged).toHaveBeenCalled();
  });
});

describe("a period that has started", () => {
  it("lists what it asks as plain words, with nothing to press", () => {
    render(<SectionAskedList questions={[question()]} />);
    expect(screen.getByText("Behavioural competency")).toBeInTheDocument();
    expect(screen.getByText("Manager")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("draws nothing when it asks none", () => {
    const { container } = render(<SectionAskedList questions={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
