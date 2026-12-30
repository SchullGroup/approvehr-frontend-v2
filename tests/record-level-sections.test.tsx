import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type {
  ApiCompetency,
  ApiEmployeeCompetencies,
  ApiSection,
  RateBody,
} from "@/lib/api/performance";
import type { SectionRateBody } from "@/lib/api/section-rating";
import { RecordLevelDialog } from "@/app/(app)/performance/rating-dialog";

/**
 * Record a level, now that a section can be rated as a whole (Phase 4c).
 *
 * A section worked out from its own overall rating is offered under its own heading as **Overall
 * rating**, saved through its own call with a level and nothing else (no target, none of the other
 * kinds). What the server says about each item for the period decides what is offered: an item worked
 * out from its questions is not (a rating there would count towards nothing), one the period asks on the
 * review form is greyed and said to be **Answered on the appraisal form**, and a server that says nothing
 * leaves the dialog exactly as it was. The server's refusals are drawn as they come, and a 409 that is
 * not a wait for the person's self review is a refusal, not a wait.
 */

const PEOPLE = [
  {
    id: "e-chidi",
    fullName: "Chidi Nwosu",
    jobTitle: "Engineer",
    department: "Engineering",
    managerId: "me",
  },
];

const subsection = (over: Partial<ApiCompetency>): ApiCompetency => ({
  id: "c",
  name: "Subsection",
  sectionId: "s-core",
  sectionName: "Core competency",
  description: null,
  isCore: false,
  scaleMax: 5,
  active: true,
  archived: false,
  ratingCount: 0,
  ...over,
});

const COMPETENCIES: ApiCompetency[] = [
  subsection({ id: "c-punct", name: "Punctuality" }),
  subsection({ id: "c-safety", name: "Safety" }),
];
const GROUPS = [
  {
    sectionId: "s-core",
    sectionName: "Core competency",
    competencies: COMPETENCIES,
  },
];

const section = (over: Partial<ApiSection> = {}): ApiSection => ({
  id: "s-beh",
  name: "Behavioural competency",
  order: 1,
  competencyCount: 0,
  component: null,
  weightBp: null,
  ...over,
});

let cycles: { id: string; name: string; stage: string }[];
/** What the server says about the period's sections and subsections. `null` is "not said". */
let flaggedSections: ApiSection[] | null;
let flaggedCompetencies: ApiCompetency[] | null;
let recordableLoading = false;
let skills: Partial<ApiEmployeeCompetencies> | null;
const asked: (string | null)[] = [];

vi.mock("@/lib/store/performance", () => ({
  useRatingScale: () => ({ scale: { levels: [] } }),
  useFramework: () => ({
    competencies: COMPETENCIES,
    groups: GROUPS,
    loading: false,
    error: null,
  }),
  useSections: () => ({ sections: [], loading: false, reload: () => {} }),
  useAppraisals: () => ({ cycles, loading: false }),
  useSkills: () => ({
    skills,
    loading: false,
    error: null,
    reload: () => {},
  }),
}));
vi.mock("@/lib/store/item-ratings", () => ({
  useRecordableItems: (cycleId: string | null, open = true) => {
    if (open) asked.push(cycleId);
    return {
      sections: flaggedSections,
      competencies: flaggedCompetencies,
      loading: recordableLoading,
      error: null,
    };
  },
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ people: PEOPLE }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ employeeId: "me" }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));

type Mounted = {
  onSave: ReturnType<
    typeof vi.fn<(id: string, body: RateBody) => Promise<void>>
  >;
  onSaveSection: ReturnType<
    typeof vi.fn<(id: string, body: SectionRateBody) => Promise<void>>
  >;
};

const mount = (withSections = true): Mounted => {
  const onSave = vi.fn<(id: string, body: RateBody) => Promise<void>>();
  onSave.mockResolvedValue(undefined);
  const onSaveSection =
    vi.fn<(id: string, body: SectionRateBody) => Promise<void>>();
  onSaveSection.mockResolvedValue(undefined);
  render(
    <RecordLevelDialog
      open
      onClose={vi.fn()}
      onSave={onSave}
      {...(withSections ? { onSaveSection } : {})}
    />,
  );
  return { onSave, onSaveSection };
};

const pickPerson = () =>
  userEvent.selectOptions(screen.getByLabelText(/Person/), "e-chidi");
const select = () => screen.getByLabelText(/Competency/);
const optionNames = () =>
  within(select())
    .getAllByRole("option")
    .map((one) => one.textContent ?? "");
const choose = (value: string) => userEvent.selectOptions(select(), value);
const save = () =>
  userEvent.click(screen.getByRole("button", { name: "Save" }));
const more = () =>
  userEvent.click(screen.getByRole("button", { name: "More" }));

beforeEach(() => {
  cycles = [];
  flaggedSections = null;
  flaggedCompetencies = null;
  recordableLoading = false;
  skills = null;
  asked.length = 0;
});

describe("a section worked out from its own overall rating", () => {
  beforeEach(() => {
    flaggedSections = [section({ workedOutFrom: "OVERALL_RATING" })];
  });

  it("is offered under its own heading, named in full so a closed list says whose it is", () => {
    mount();
    expect(optionNames()).toContain("Behavioural competency, overall rating");
    const heading = within(select())
      .getAllByRole("group")
      .map((group) => group.getAttribute("label"));
    expect(heading).toContain("Behavioural competency");
  });

  it("is saved through its own call, with a level and nothing else", async () => {
    const { onSave, onSaveSection } = mount();
    await pickPerson();
    await choose("section:s-beh");
    await userEvent.click(screen.getByRole("radio", { name: /^Rating 4,/ }));
    await save();

    await waitFor(() => expect(onSaveSection).toHaveBeenCalledTimes(1));
    expect(onSaveSection).toHaveBeenCalledWith("s-beh", {
      employeeId: "e-chidi",
      level: 4,
    });
    expect(onSave).not.toHaveBeenCalled();
  });

  it("is filed under the open period, and carries a note when there is one", async () => {
    cycles = [{ id: "p-1", name: "H2 2026 Appraisal", stage: "SELF" }];
    const { onSaveSection } = mount();
    await pickPerson();
    await choose("section:s-beh");
    await userEvent.click(screen.getByRole("radio", { name: /^Rating 5,/ }));
    await more();
    await userEvent.type(screen.getByLabelText("Note"), "Strong quarter");
    await save();

    await waitFor(() => expect(onSaveSection).toHaveBeenCalled());
    expect(onSaveSection.mock.calls[0]![1]).toEqual({
      employeeId: "e-chidi",
      level: 5,
      reviewCycleId: "p-1",
      note: "Strong quarter",
    });
  });

  it("has no target, because a section's rating is not measured against one", async () => {
    mount();
    await choose("section:s-beh");
    await more();
    expect(screen.queryByLabelText(/Target/)).toBeNull();
  });

  it("asks for the level before anything is sent, in the sentence it always was", async () => {
    const { onSaveSection } = mount();
    await pickPerson();
    await choose("section:s-beh");
    await save();
    expect(
      await screen.findByText("Pick the level they are at."),
    ).toBeInTheDocument();
    expect(onSaveSection).not.toHaveBeenCalled();
  });

  it("is not offered at all where the screen has no way to save it", () => {
    mount(false);
    expect(optionNames()).not.toContain(
      "Behavioural competency, overall rating",
    );
  });

  it("is read for the period being recorded in", () => {
    cycles = [{ id: "p-1", name: "H2 2026 Appraisal", stage: "SELF" }];
    mount();
    expect(asked).toContain("p-1");
  });

  it("is read for no period at all when there is none to record in", () => {
    mount();
    expect(asked).toEqual(expect.arrayContaining([null]));
    expect(asked).not.toContain("");
  });
});

describe("an item the period asks on its review form", () => {
  it("is listed and greyed, and said to be answered on the appraisal form", () => {
    flaggedSections = [
      section({ workedOutFrom: "OVERALL_RATING", answeredOnForm: true }),
    ];
    flaggedCompetencies = [
      subsection({
        id: "c-punct",
        workedOutFrom: "OVERALL_RATING",
        answeredOnForm: true,
      }),
    ];
    mount();
    const names = optionNames();
    expect(names).toContain(
      "Behavioural competency, overall rating, Answered on the appraisal form",
    );
    expect(names).toContain("Punctuality, Answered on the appraisal form");
    const greyed = within(select()).getByRole("option", {
      name: "Punctuality, Answered on the appraisal form",
    });
    expect(greyed).toBeDisabled();
    expect(
      within(select()).getByRole("option", { name: "Safety" }),
    ).toBeEnabled();
  });

  it("is offered again when the server says the flag is false", () => {
    flaggedCompetencies = [
      subsection({
        id: "c-punct",
        workedOutFrom: "OVERALL_RATING",
        answeredOnForm: false,
      }),
    ];
    mount();
    expect(
      within(select()).getByRole("option", { name: "Punctuality" }),
    ).toBeEnabled();
  });
});

describe("an item worked out from its questions", () => {
  it("is not offered, since a rating recorded for it would count towards nothing", () => {
    flaggedCompetencies = [
      subsection({ id: "c-punct", workedOutFrom: "QUESTIONS" }),
      subsection({ id: "c-safety", workedOutFrom: "OVERALL_RATING" }),
    ];
    mount();
    expect(optionNames()).toEqual(["Pick a competency", "Safety"]);
  });

  it("says why the list is empty, once the server has answered, when every one is", () => {
    flaggedCompetencies = [
      subsection({ id: "c-punct", workedOutFrom: "QUESTIONS" }),
      subsection({ id: "c-safety", workedOutFrom: "QUESTIONS" }),
    ];
    mount();
    expect(
      screen.getByText(/Every score here comes from the questions/),
    ).toBeInTheDocument();
  });

  it("says nothing of it while the server's answer is still on its way", () => {
    flaggedCompetencies = [
      subsection({ id: "c-punct", workedOutFrom: "QUESTIONS" }),
      subsection({ id: "c-safety", workedOutFrom: "QUESTIONS" }),
    ];
    recordableLoading = true;
    mount();
    expect(screen.queryByText(/Nothing here is worked out/)).toBeNull();
  });
});

describe("a server that says nothing", () => {
  it("offers every competency as before, and saves one through the call it always used", async () => {
    const { onSave, onSaveSection } = mount();
    expect(optionNames()).toEqual([
      "Pick a competency",
      "Punctuality",
      "Safety",
    ]);
    await pickPerson();
    await choose("c-punct");
    await userEvent.click(screen.getByRole("radio", { name: /^Rating 3,/ }));
    await save();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith("c-punct", {
      employeeId: "e-chidi",
      level: 3,
    });
    expect(onSaveSection).not.toHaveBeenCalled();
  });

  it("says nothing about a list that is not empty", () => {
    mount();
    expect(screen.queryByText(/Nothing here is worked out/)).toBeNull();
  });
});

describe("what the server refuses", () => {
  beforeEach(() => {
    flaggedSections = [section({ workedOutFrom: "OVERALL_RATING" })];
    cycles = [{ id: "p-1", name: "H2 2026 Appraisal", stage: "SELF" }];
  });

  it("shows a 422 beside the choice, in the server's own words", async () => {
    const { onSaveSection } = mount();
    onSaveSection.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        `"Behavioural competency" is only for people who lead others, and Chidi leads nobody.`,
      ),
    );
    await pickPerson();
    await choose("section:s-beh");
    await userEvent.click(screen.getByRole("radio", { name: /^Rating 4,/ }));
    await save();
    expect(
      await screen.findByText(
        `"Behavioural competency" is only for people who lead others, and Chidi leads nobody.`,
      ),
    ).toBeVisible();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("shows a 409 that is the review form asking it as a refusal, never as a wait for the self review", async () => {
    const words = `"Behavioural competency" is asked on the review form of "H2 2026 Appraisal", so its rating is given there. Recording it here as well would be a second answer to the same question.`;
    const { onSaveSection } = mount();
    onSaveSection.mockRejectedValue(new ApiError(409, "conflict", words));
    await pickPerson();
    await choose("section:s-beh");
    await userEvent.click(screen.getByRole("radio", { name: /^Rating 4,/ }));
    await save();
    expect(await screen.findByText(words)).toBeVisible();
    /* A conflict, not a refusal about this pair: a status, never the alert a 422 is. */
    expect(screen.getByText(words)).toHaveAttribute("role", "status");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/not sent their self review/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Remind them" })).toBeNull();
    expect(screen.getByRole("radio", { name: /^Rating 4,/ })).toBeChecked();
  });

  it("shows a closed period the same way", async () => {
    const { onSave } = mount();
    onSave.mockRejectedValue(
      new ApiError(409, "conflict", `"H2 2026 Appraisal" is closed.`),
    );
    await pickPerson();
    await choose("c-punct");
    await userEvent.click(screen.getByRole("radio", { name: /^Rating 3,/ }));
    await save();
    expect(
      await screen.findByText(`"H2 2026 Appraisal" is closed.`),
    ).toBeVisible();
    expect(screen.queryByText(/not sent their self review/)).toBeNull();
  });

  it("does not take a period named after the self review for a wait", async () => {
    const { onSave } = mount();
    onSave.mockRejectedValue(
      new ApiError(409, "conflict", `"Self review 2026" is closed.`),
    );
    await pickPerson();
    await choose("c-punct");
    await userEvent.click(screen.getByRole("radio", { name: /^Rating 3,/ }));
    await save();
    expect(
      await screen.findByText(`"Self review 2026" is closed.`),
    ).toBeVisible();
    expect(screen.queryByText(/not sent their self review/)).toBeNull();
  });

  it("still waits, with a reminder, where the server says it is waiting for the self review", async () => {
    const { onSave } = mount();
    onSave.mockRejectedValue(
      new ApiError(
        409,
        "conflict",
        "Chidi has not sent their self review yet.",
      ),
    );
    await pickPerson();
    await choose("c-punct");
    await userEvent.click(screen.getByRole("radio", { name: /^Rating 3,/ }));
    await save();
    expect(
      await screen.findByText(/not sent their self review yet\./),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Remind them" })).toBeEnabled();
  });
});

describe("while it is closed", () => {
  it("asks the server for nothing, because nobody is looking", () => {
    render(
      <RecordLevelDialog
        open={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onSaveSection={vi.fn()}
      />,
    );
    expect(asked).toEqual([]);
  });
});

describe("a form for every open", () => {
  it("starts blank each time it is opened, so the last person's entry is never the next one's", async () => {
    flaggedSections = [section({ workedOutFrom: "OVERALL_RATING" })];
    const onSave = vi.fn();
    const props = {
      onClose: vi.fn(),
      onSave,
      onSaveSection: vi.fn(),
    };
    const view = render(<RecordLevelDialog open {...props} />);
    await pickPerson();
    await choose("section:s-beh");
    expect(select()).toHaveValue("section:s-beh");
    view.rerender(<RecordLevelDialog open={false} {...props} />);
    view.rerender(<RecordLevelDialog open {...props} />);
    expect(screen.getByLabelText(/Person/)).toHaveValue("");
    expect(select()).toHaveValue("");
  });
});
