import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiCompetency, ApiSection } from "@/lib/api/performance";

/**
 * Each row of the framework editor: who is asked, Managers only, and the departments it is asked of.
 *
 * The controls come from what the server sent and no more. A server that sent no departments has no
 * Departments control (it would look saved and change nothing), a child is offered only its section's
 * departments with the reason beside them, and a refusal is the server's own sentence, said in the dialog
 * where the choice was made, which stays open with what was ticked.
 */

let sections: ApiSection[];
let competencies: ApiCompetency[];
let updateSection: Mock<(...args: unknown[]) => Promise<unknown>>;
let updateCompetency: Mock<(...args: unknown[]) => Promise<unknown>>;
let departments: {
  flat: { id: string; name: string }[];
  loading: boolean;
  error: unknown;
};

vi.mock("@/lib/store/performance", () => ({
  useScoringWeights: () => ({ weights: null, loading: true }),
  useSections: () => ({ sections, loading: false, reload: vi.fn() }),
  useFramework: () => ({
    competencies,
    groups: [],
    loading: false,
    error: null,
    source: "api",
    reload: vi.fn(),
  }),
  useFrameworkActions: () => ({
    editable: true,
    createSection: vi.fn().mockResolvedValue({}),
    createCompetency: vi.fn().mockResolvedValue({}),
    updateSection: (...args: unknown[]) => updateSection(...args),
    deleteSection: vi.fn(),
    updateCompetency: (...args: unknown[]) => updateCompetency(...args),
    archiveCompetency: vi.fn(),
    setChoiceOptions: vi.fn(),
  }),
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => departments,
}));

const { SectionsDialog } =
  await import("@/app/(app)/performance/sections-dialog");

const section = (over: Partial<ApiSection>): ApiSection =>
  ({
    id: "s-core",
    name: "Core competency",
    order: 0,
    competencyCount: 0,
    component: "CORE_COMPETENCY",
    weightBp: 4000,
    ...over,
  }) as ApiSection;

const competency = (over: Partial<ApiCompetency>): ApiCompetency =>
  ({
    id: "c1",
    name: "Punctuality",
    sectionId: "s-core",
    sectionName: "Core competency",
    description: null,
    isCore: false,
    scaleMax: 5,
    active: true,
    archived: false,
    ratingCount: 0,
    ...over,
  }) as ApiCompetency;

const show = () =>
  render(
    <ToastProvider>
      <SectionsDialog open onClose={() => {}} />
    </ToastProvider>,
  );

beforeEach(() => {
  departments = {
    flat: [
      { id: "d-sales", name: "Sales" },
      { id: "d-support", name: "Support" },
      { id: "d-eng", name: "Engineering" },
    ],
    loading: false,
    error: null,
  };
  sections = [
    section({
      askedOf: ["SELF", "MANAGER"],
      managersOnly: false,
      departmentIds: ["d-sales", "d-support"],
    }),
  ];
  competencies = [
    competency({
      askedOf: ["SELF", "MANAGER"],
      managersOnly: false,
      departmentIds: [],
    }),
  ];
  updateSection = vi.fn().mockResolvedValue({});
  updateCompetency = vi.fn().mockResolvedValue({});
});

describe("the Departments control", () => {
  it("says where a section is asked, from the company's own list", () => {
    show();
    expect(
      screen.getByRole("button", {
        name: "Sales and Support, departments for Core competency",
      }),
    ).toHaveTextContent("Sales and Support");
  });

  it("reads 'All departments' for an empty list, and draws no control at all where the server sent none", () => {
    show();
    expect(
      screen.getByRole("button", {
        name: "All departments, departments for Punctuality",
      }),
    ).toBeInTheDocument();
  });

  it("is not drawn on a server that sends no departments, though the other controls are", () => {
    sections = [section({ askedOf: ["SELF", "MANAGER"], managersOnly: false })];
    competencies = [
      competency({ askedOf: ["SELF", "MANAGER"], managersOnly: false }),
    ];
    show();
    expect(screen.queryByText("Departments")).toBeNull();
    expect(screen.getAllByText("Who is asked").length).toBeGreaterThan(0);
  });

  it("offers a subsection only its section's departments, and says why beside the button", async () => {
    const user = userEvent.setup();
    show();
    expect(
      screen.getByText("Core competency is asked of Sales and Support only."),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "All departments, departments for Punctuality",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Departments for Punctuality",
    });
    expect(within(dialog).getByLabelText("Sales")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Support")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Engineering")).toBeNull();
  });

  it("offers a section every department, and writes the departments chosen and only that", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      screen.getByRole("button", {
        name: "Sales and Support, departments for Core competency",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Departments for Core competency",
    });
    expect(within(dialog).getByLabelText("Engineering")).toBeInTheDocument();
    await user.click(within(dialog).getByLabelText("Engineering"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(updateSection).toHaveBeenCalledWith("s-core", {
        departmentIds: ["d-sales", "d-support", "d-eng"],
      }),
    );
  });

  it("sends an empty list to put a section back to every department", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      screen.getByRole("button", {
        name: "Sales and Support, departments for Core competency",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Departments for Core competency",
    });
    await user.click(within(dialog).getByLabelText("All departments"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(updateSection).toHaveBeenCalledWith("s-core", {
        departmentIds: [],
      }),
    );
  });

  it("keeps Save shut until the choice differs from what is saved", async () => {
    const user = userEvent.setup();
    show();
    await user.click(
      screen.getByRole("button", {
        name: "Sales and Support, departments for Core competency",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Departments for Core competency",
    });
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("shows the server's own sentence in the dialog when it refuses, and keeps what was ticked", async () => {
    const user = userEvent.setup();
    updateSection = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          422,
          "unprocessable",
          '"Core competency" cannot be asked in Engineering while "Punctuality" is asked in fewer.',
        ),
      );
    show();
    await user.click(
      screen.getByRole("button", {
        name: "Sales and Support, departments for Core competency",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Departments for Core competency",
    });
    await user.click(within(dialog).getByLabelText("Engineering"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText(/cannot be asked in Engineering/),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Engineering")).toBeChecked();
  });

  it("names a department the list does not hold, and never leaves it out or blank", () => {
    sections = [
      section({
        askedOf: ["SELF", "MANAGER"],
        managersOnly: false,
        departmentIds: ["d-sales", "d-gone"],
      }),
    ];
    competencies = [];
    show();
    expect(
      screen.getByRole("button", {
        name: "Sales and a department that is not listed, departments for Core competency",
      }),
    ).toBeInTheDocument();
  });

  it("is shut while the company's departments are not in, and reads a count, never 'all'", () => {
    departments = { flat: [], loading: true, error: null };
    show();
    const control = screen.getByRole("button", {
      name: "2 departments, departments for Core competency",
    });
    expect(control).toBeDisabled();
  });
});

describe("Who is asked, in the owner's word for the audience", () => {
  it("offers Employee, Manager and Both, and never Person", () => {
    show();
    const group = screen.getByRole("radiogroup", {
      name: "Who is asked about Core competency",
    });
    expect(
      within(group)
        .getAllByRole("radio")
        .map((option) => option.textContent),
    ).toEqual(["Employee", "Manager", "Both"]);
    expect(within(group).queryByText("Person")).toBeNull();
  });

  it("says why a choice is greyed in the same word", () => {
    sections = [section({ askedOf: ["SELF"], managersOnly: false })];
    competencies = [competency({ askedOf: ["SELF"], managersOnly: false })];
    show();
    expect(
      screen.getByText("Core competency is asked of the employee only."),
    ).toBeInTheDocument();
  });
});
