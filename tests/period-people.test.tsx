import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: [
      { id: "d1", name: "Engineering" },
      { id: "d2", name: "Finance" },
    ],
  }),
}));

import { PeriodPeople } from "@/app/(app)/performance/periods/[id]/period-people";
import type { ApiParticipant } from "@/lib/api/performance";

/**
 * The People tab lists each person once, with their own review and each reviewer
 * under them, so a name is never repeated down the page.
 */
const row = (
  name: string,
  self: boolean | null,
  managers: [string, boolean][],
): ApiParticipant => ({
  employeeId: name,
  employeeName: name,
  departmentId: name === "Musa Ibrahim" ? "d2" : "d1",
  self: self === null ? null : { reviewId: `self-${name}`, submitted: self },
  managers: managers.map(([managerName, submitted]) => ({
    reviewId: `m-${name}-${managerName}`,
    submitted,
    finalised: false,
    managerName,
    rating: null,
  })),
  peers: { asked: 0, answered: 0 },
});

const ROWS = [
  row("Grace Effiong", false, [
    ["Tunde Bakare", false],
    ["Halima Sani", true],
  ]),
  row("Musa Ibrahim", true, [["Tunde Bakare", true]]),
];

describe("the people tab", () => {
  it("opens on a card for each department that still has people waiting", async () => {
    const user = userEvent.setup();
    render(
      <PeriodPeople
        rows={ROWS}
        cycleId="c1"
        periodName="H2 2026"
        register={null}
        canExport={false}
      />,
    );
    expect(
      screen.getByRole("button", { name: /Engineering/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Finance/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Everyone/ }));
    expect(screen.getByRole("button", { name: /Finance/ })).toBeInTheDocument();
  });

  it("shows a person once, with the reviewers under them once opened", async () => {
    const user = userEvent.setup();
    render(
      <PeriodPeople
        rows={ROWS}
        cycleId="c1"
        periodName="H2 2026"
        register={null}
        canExport={false}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Engineering/ }));
    expect(screen.getAllByText("Grace Effiong")).toHaveLength(1);
    expect(screen.queryByText("Their own review")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Grace Effiong/ }));
    const card = screen
      .getByText("Their own review")
      .closest("li")!
      .closest("ul")!
      .closest("li") as HTMLElement;
    expect(
      within(card).getByText("Review by Tunde Bakare"),
    ).toBeInTheDocument();
    expect(within(card).getByText("Review by Halima Sani")).toBeInTheDocument();
    expect(within(card).getByText("1 of 3 in")).toBeInTheDocument();
    /* A review that is in can still be opened: the second appraiser's has no
       other door on the period page. */
    expect(within(card).getAllByRole("link", { name: "Open" })).toHaveLength(3);
    expect(within(card).getByText("Sent")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /All departments/ }));
    expect(
      screen.getByRole("button", { name: /Engineering/ }),
    ).toBeInTheDocument();
  });

  it("finds a person across departments, and has no reminder button of its own", async () => {
    const user = userEvent.setup();
    render(
      <PeriodPeople
        rows={ROWS}
        cycleId="c1"
        periodName="H2 2026"
        register={null}
        canExport={false}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Send a reminder" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Remind" })).toBeNull();
    await user.type(screen.getByLabelText("Find a person"), "grace");
    expect(screen.getByText("Grace Effiong")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Find a person"));
    await user.type(screen.getByLabelText("Find a person"), "zzz");
    expect(screen.getByText("Nobody matches")).toBeInTheDocument();
  });

  it("has no search and no switch inside an open department, and shows everyone in it", async () => {
    const user = userEvent.setup();
    render(
      <PeriodPeople
        rows={ROWS}
        cycleId="c1"
        periodName="H2 2026"
        register={null}
        canExport={false}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Engineering/ }));
    expect(screen.queryByLabelText("Find a person")).toBeNull();
    expect(screen.queryByRole("group", { name: "Who to show" })).toBeNull();
    expect(screen.getByText("Grace Effiong")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /All departments/ }));
    expect(screen.getByLabelText("Find a person")).toBeInTheDocument();
  });
});

describe("the table view", () => {
  const mount = (rows = ROWS) =>
    render(
      <PeriodPeople
        rows={rows}
        cycleId="c1"
        periodName="H2 2026"
        register={null}
        canExport={false}
      />,
    );

  it("opens on the cards, with a switch to the table", () => {
    mount();
    expect(screen.getByRole("radio", { name: "Cards" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Table" })).not.toBeChecked();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("switches to one table of everybody, and back to the cards", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("radio", { name: "Table" }));
    const table = screen.getByRole("table");
    expect(
      within(table).getByRole("link", { name: "Grace Effiong" }),
    ).toHaveAttribute("href", "/performance/periods/c1/people/Grace Effiong");
    expect(
      within(table).getByRole("link", { name: "Musa Ibrahim" }),
    ).toBeInTheDocument();
    /* Everybody, not only the people still waiting: the table is the whole list. */
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    await user.click(screen.getByRole("radio", { name: "Cards" }));
    expect(screen.queryByRole("table")).toBeNull();
    expect(
      screen.getByRole("button", { name: /Engineering/ }),
    ).toBeInTheDocument();
  });

  it("is not offered for a period with nobody in it", () => {
    mount([]);
    expect(screen.queryByRole("radio", { name: "Table" })).toBeNull();
  });
});
