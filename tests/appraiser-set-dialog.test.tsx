import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/lib/api/client";
import { AppraiserSetDialog } from "@/components/performance/appraiser-set-dialog";

/**
 * One set of appraisers, replaced whole: the dialog a period's row, a person's own setting and a group's
 * rule all use.
 *
 * It was one component for one person in one period, and it is three owners now, so what each has to be able
 * to say about itself is the thing under test: who the set is for (so they are never offered as their own
 * appraiser), who cannot be taken off, what an empty save means, and a reason the caller needs Save shut.
 * The weights rule is the server's and is checked here only so that it lands while the row is on screen.
 */

const people = [
  { id: "ada", firstName: "Ada", lastName: "Test", jobTitle: "Analyst" },
  { id: "ben", firstName: "Ben", lastName: "Test", jobTitle: "Lead" },
  { id: "cleo", firstName: "Cleo", lastName: "Test", jobTitle: "Head" },
];
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ employees: people, people, loading: false }),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({ workInAnswers: false }),
}));
const shared = vi.hoisted(() => ({ calls: [] as (string | null)[] }));
vi.mock("@/lib/store/shared-projects", () => ({
  useSharedProjects: (employeeId: string | null) => {
    shared.calls.push(employeeId);
    return { colleagues: null, loading: false };
  },
}));

const seed = (
  appraiserId: string,
  weightBp = 10_000,
  role = "LINE_MANAGER" as const,
) => ({
  appraiserId,
  role,
  weightBp,
  note: null,
});

let onSave: Mock<(entries: unknown[]) => Promise<unknown>>;
let onSaved: Mock<() => void>;
let onClose: Mock<() => void>;

beforeEach(() => {
  onSave = vi.fn().mockResolvedValue({});
  onSaved = vi.fn();
  onClose = vi.fn();
  shared.calls = [];
});

function open(props: Partial<Parameters<typeof AppraiserSetDialog>[0]> = {}) {
  return render(
    <AppraiserSetDialog
      title="Who appraises Ada"
      description="Everybody who has a say."
      subjectId="ada"
      initial={[seed("ben")]}
      startWith={null}
      emptyNote={{
        title: "Nobody would appraise them",
        body: "Saving removes it.",
      }}
      onSave={onSave}
      onSaved={onSaved}
      onClose={onClose}
      {...props}
    />,
  );
}

const optionsOf = (select: HTMLElement) =>
  within(select)
    .getAllByRole("option")
    .map((option) => option.textContent ?? "");

describe("who can be chosen", () => {
  it("never offers the person the set is for as their own appraiser", () => {
    open();
    const names = optionsOf(
      screen.getByRole("combobox", { name: /Appraiser/ }),
    ).join("|");
    expect(names).not.toContain("Ada Test");
    expect(names).toContain("Ben Test");
    expect(names).toContain("Cleo Test");
  });

  it("offers everybody for a group, where nobody is excluded and no one person is asked about", () => {
    open({ subjectId: null });
    const names = optionsOf(
      screen.getByRole("combobox", { name: /Appraiser/ }),
    ).join("|");
    expect(names).toContain("Ada Test");
    expect(shared.calls.every((one) => one === null)).toBe(true);
  });
});

describe("what is saved", () => {
  it("sends the set as it stands, once, and says it saved", async () => {
    open({ initial: [seed("ben")] });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith([
      { appraiserId: "ben", role: "LINE_MANAGER", weightBp: 10_000 },
    ]);
  });

  it("opens on the obvious first appraiser when nothing is saved", async () => {
    open({ initial: [], startWith: "cleo", subjectId: "ada" });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith([
      { appraiserId: "cleo", role: "LINE_MANAGER", weightBp: 10_000 },
    ]);
  });

  it("uses the caller's words for the button", () => {
    open({ saveLabel: "Save for every period" });
    expect(
      screen.getByRole("button", { name: "Save for every period" }),
    ).toBeTruthy();
  });

  it("saves nothing as an empty set, which is how a setting or a rule is removed", async () => {
    open({ initial: [seed("ben")] });
    await userEvent.click(
      screen.getByRole("button", { name: /Remove this appraiser/ }),
    );
    expect(screen.getByText("Nobody would appraise them")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith([]));
  });

  it("shows the server's own sentence when it refuses, and does not say it saved", async () => {
    onSave.mockRejectedValue(
      new ApiError(403, "forbidden", "You cannot choose your own appraiser."),
    );
    open();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("You cannot choose your own appraiser."),
    ).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe("the rules the server enforces, shown while the row is on screen", () => {
  it("sends nothing and says by how much when the shares do not make 100%", async () => {
    open({
      initial: [
        seed("ben", 6_000),
        seed("cleo", 6_000, "FUNCTIONAL_MANAGER" as never),
      ],
    });
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/These add up to 120%/);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("will not save the same person twice", async () => {
    open({
      initial: [
        seed("ben", 5_000),
        seed("ben", 5_000, "FUNCTIONAL_MANAGER" as never),
      ],
    });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/listed twice/)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("will not take off somebody who has already sent their review, and says so", () => {
    open({
      initial: [
        seed("ben", 5_000),
        seed("cleo", 5_000, "FUNCTIONAL_MANAGER" as never),
      ],
      locked: [{ id: "cleo", name: "Cleo Test" }],
    });
    const removes = screen.getAllByRole("button", {
      name: /Remove this appraiser/,
    });
    expect(removes[1]).toHaveProperty("disabled", true);
    expect(screen.getByText(/Already sent this appraisal/)).toBeTruthy();
  });

  it("gives the caller's reason, and sends nothing, when the caller needs something first", async () => {
    open({ blocked: "Choose the team this rule is for." });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose the team this rule is for.",
    );
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe("what the caller can put above the rows", () => {
  it("draws it, so a rule can ask which group before the appraisers", () => {
    open({ children: <p>Which group</p> });
    expect(screen.getByText("Which group")).toBeTruthy();
  });
});
