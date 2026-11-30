import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiCompetency } from "@/lib/api/performance";
import { RecordLevelDialog } from "@/app/(app)/performance/rating-dialog";

/**
 * Record a level while the company does not use subsections, and when the server refuses a person.
 *
 * Off, the competency picker is one flat list: the section headings (the group split) are not drawn, and
 * nothing is deleted, so every competency can still be recorded against. A name that appears under two
 * sections is followed by its section so the two do not read as one choice. A server that has not said
 * reads as on, with the headings.
 *
 * The server holds the managers-only rule: it refuses a managers-only competency for somebody who leads
 * nobody, in its own sentence. The dialog says that sentence where the choice is made, as it came, keeps
 * what was chosen, and drops it the moment the person or the competency changes.
 */

const comp = (id: string, name: string, sectionId: string): ApiCompetency =>
  ({
    id,
    name,
    sectionId,
    sectionName: sectionId === "s-core" ? "Core" : "Leadership",
    description: null,
    isCore: false,
    scaleMax: 5,
    active: true,
    archived: false,
    ratingCount: 0,
  }) as ApiCompetency;

const A = comp("c1", "Delegation", "s-lead");
const B = comp("c2", "Delegation", "s-core");
const C = comp("c3", "Punctuality", "s-core");
const GROUPS = [
  { sectionId: "s-core", sectionName: "Core", competencies: [B, C] },
  { sectionId: "s-lead", sectionName: "Leadership", competencies: [A] },
];

let subsections = true;

vi.mock("@/lib/store/features", () => ({
  useShowsSubsections: () => subsections,
}));
vi.mock("@/lib/store/performance", () => ({
  useRatingScale: () => ({ scale: { levels: [] } }),
  useFramework: () => ({
    competencies: [A, B, C],
    groups: GROUPS,
    loading: false,
    error: null,
  }),
  useSections: () => ({ sections: [], loading: false, reload: () => {} }),
  useAppraisals: () => ({ cycles: [], loading: false }),
  useSkills: () => ({
    skills: null,
    loading: false,
    error: null,
    reload: () => {},
  }),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({
    employees: [],
    people: [
      {
        id: "me",
        fullName: "Boss",
        jobTitle: "Lead",
        department: "Eng",
        managerId: null,
      },
      {
        id: "e1",
        fullName: "Bola Ade",
        jobTitle: "Engineer",
        department: "Eng",
        managerId: "me",
      },
    ],
  }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ employeeId: "me" }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));

const picker = () => screen.getByLabelText(/Competency/);

beforeEach(() => {
  subsections = true;
});

describe("the competency picker", () => {
  it("is grouped under the sections while the company uses subsections", () => {
    render(<RecordLevelDialog open onClose={vi.fn()} onSave={vi.fn()} />);
    expect(
      Array.from(picker().querySelectorAll("optgroup")).map((g) => g.label),
    ).toEqual(["Core", "Leadership"]);
  });

  it("is one flat list while it does not, with every competency still there and the repeated name told apart", () => {
    subsections = false;
    render(<RecordLevelDialog open onClose={vi.fn()} onSave={vi.fn()} />);
    expect(picker().querySelectorAll("optgroup")).toHaveLength(0);
    expect(
      within(picker())
        .getAllByRole("option")
        .map((o) => o.textContent)
        .filter((t) => t !== "Pick a competency"),
    ).toEqual(["Delegation, Core", "Punctuality", "Delegation, Leadership"]);
  });
});

describe("a refusal for this person on this competency", () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.selectOptions(screen.getByLabelText(/Person/), "e1");
    await user.selectOptions(picker(), "c1");
    await user.click(screen.getByRole("radio", { name: /Rating 3/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));
  };

  it("is the server's own sentence, shown beside the choice, with what was chosen kept", async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          422,
          "unprocessable",
          '"Delegation" is only for people who lead others, and Bola Ade leads nobody.',
        ),
      );
    render(<RecordLevelDialog open onClose={vi.fn()} onSave={onSave} />);
    await fill(user);
    expect(
      await screen.findByText(
        '"Delegation" is only for people who lead others, and Bola Ade leads nobody.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Person/)).toHaveValue("e1");
    expect(picker()).toHaveValue("c1");
  });

  it("goes the moment the competency or the person is changed, because it was about that pair", async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockRejectedValue(
        new ApiError(422, "unprocessable", "Refused for this pair."),
      );
    render(<RecordLevelDialog open onClose={vi.fn()} onSave={onSave} />);
    await fill(user);
    expect(
      await screen.findByText("Refused for this pair."),
    ).toBeInTheDocument();
    await user.selectOptions(picker(), "c3");
    expect(screen.queryByText("Refused for this pair.")).toBeNull();
  });

  it("is not the waiting notice: a 409 stays its own thing", async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockRejectedValue(new ApiError(409, "conflict", "Wait."));
    render(<RecordLevelDialog open onClose={vi.fn()} onSave={onSave} />);
    await user.selectOptions(screen.getByLabelText(/Person/), "e1");
    await user.selectOptions(picker(), "c3");
    await user.click(screen.getByRole("radio", { name: /Rating 3/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
