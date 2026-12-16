import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiCycle,
  ApiCycleReport,
  ApiScoreRegister,
  ApiScoreRow,
} from "@/lib/api/performance";

/**
 * The Results page: the company's average, each part and each department, on one screen.
 *
 * The risk in it is not a layout. It is a figure that reads as a result when it is an absence: a
 * department with nobody scored drawn as a low bar, a part that counted for nobody drawn as 0, a
 * company average of "0" for a period nobody has a score in. Each is satisfied by a number, so none
 * is visible to `tsc`.
 */

let cycles: ApiCycle[];
let canSeeCompany: boolean;
let report: ApiCycleReport | null;
let register: ApiScoreRegister | null;
let scoresError: { message: string } | null;
const reportCalls: [string | null, boolean][] = [];
const scoresCalls: [string | null, boolean][] = [];

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/results",
  useSearchParams: () => new URLSearchParams(search),
}));
let search = "";
vi.mock("@/lib/permissions", () => ({
  useCan: () => canSeeCompany,
  usePermissions: () => ({ loading: false }),
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles,
    loading: false,
    error: null,
    mine: null,
    mineError: null,
    source: "api",
    reload: vi.fn(),
  }),
  useCycleReport: (id: string | null, enabled: boolean) => {
    reportCalls.push([id, enabled]);
    return {
      report: enabled ? report : null,
      cycle: cycles.find((one) => one.id === id) ?? null,
      loading: false,
      error: null,
      available: enabled,
      refusal: "",
      reload: vi.fn(),
    };
  },
  useCycleScores: (id: string | null, enabled: boolean) => {
    scoresCalls.push([id, enabled]);
    return {
      register: enabled ? register : null,
      loading: false,
      error: enabled ? scoresError : null,
      reload: vi.fn(),
    };
  },
}));

const { ResultsHome } =
  await import("@/app/(app)/performance/results/results-screen");

const period = (id: string, stage: ApiCycle["stage"], stageLabel: string) =>
  ({ id, name: `Period ${id}`, stage, stageLabel }) as ApiCycle;

const row = (
  name: string,
  department: string | null,
  scoreBp: number | null,
  objectives: number | null,
): ApiScoreRow =>
  ({
    employeeId: name,
    employeeName: name,
    jobTitle: "Analyst",
    departmentId: department,
    departmentName: department,
    scoreBp,
    components: [
      {
        component: "OBJECTIVES",
        label: "Delivery",
        scoreBp: objectives,
        included: objectives !== null,
      },
    ],
    sectionParts: [],
  }) as unknown as ApiScoreRow;

const makeReport = (over: Partial<ApiCycleReport> = {}): ApiCycleReport =>
  ({
    cycleId: "p2",
    cycleName: "Period p2",
    stage: "PUBLISHED",
    published: true,
    weights: [
      {
        component: "OBJECTIVES",
        label: "Delivery",
        weightBp: 6000,
        appraisal: "RESULTS",
      },
      {
        component: "SELF_ASSESSMENT",
        label: "Self assessment",
        weightBp: 4000,
        appraisal: "SELF",
      },
    ],
    marks: { people: 4, scored: 3, unscored: 1 },
    distribution: {
      bands: [],
      scored: 3,
      unscored: 1,
      meanBp: 6667,
      meanOutOf5: 3.7,
    },
    components: [
      {
        component: "OBJECTIVES",
        label: "Delivery",
        weightBp: 6000,
        includedPeople: 3,
        meanBp: 6667,
        excluded: [],
      },
      {
        component: "SELF_ASSESSMENT",
        label: "Self assessment",
        weightBp: 4000,
        includedPeople: 0,
        meanBp: null,
        excluded: [],
      },
    ],
    ...over,
  }) as unknown as ApiCycleReport;

const makeRegister = (rows: ApiScoreRow[]): ApiScoreRegister =>
  ({ rows }) as unknown as ApiScoreRegister;

/* A headline figure, by its label: the card it sits in. */
const stat = (label: string) =>
  screen.getByText(label).closest("div.rounded-lg") as HTMLElement;

/* A chart's table, which is what a screen reader gets and has each label once. */
const chartTable = (caption: RegExp) =>
  screen.getByRole("table", { name: caption });
const partsTable = () => chartTable(/average of each part of the score/i);
const departmentsTable = () => chartTable(/average score of each department/i);
const rowOf = (table: HTMLElement, label: RegExp) =>
  within(table).getByRole("row", { name: label });

beforeEach(() => {
  cycles = [
    period("p3", "SELF", "self-review"),
    period("p2", "PUBLISHED", "published"),
    period("p1", "PUBLISHED", "published"),
    period("d", "DRAFT", "draft"),
  ];
  canSeeCompany = true;
  report = makeReport();
  register = makeRegister([
    row("Ada", "Finance", 6000, 6000),
    row("Bola", "Finance", 8000, 8000),
    row("Chi", "Finance", null, null),
    row("Dayo", "Engineering", 5000, 5000),
  ]);
  scoresError = null;
  reportCalls.length = 0;
  scoresCalls.length = 0;
  search = "";
});

describe("the headline", () => {
  it("shows the company average out of 5, and the people it rests on", () => {
    render(<ResultsHome />);
    const average = stat("Company average");
    expect(within(average).getByText("3.7")).toBeInTheDocument();
    expect(
      within(average).getByText(/across 3 people with a score/),
    ).toBeInTheDocument();
    const people = stat("People with a score");
    expect(within(people).getByText("3 of 4")).toBeInTheDocument();
    expect(within(people).getByText("1 has no score.")).toBeInTheDocument();
  });

  it("says nobody has a score rather than showing an average of nothing", () => {
    report = makeReport({
      marks: { people: 2, scored: 0, unscored: 2 },
      distribution: {
        bands: [],
        scored: 0,
        unscored: 2,
        meanBp: null,
        meanOutOf5: null,
      },
    } as unknown as Partial<ApiCycleReport>);
    render(<ResultsHome />);
    expect(screen.getByText("No score yet")).toBeInTheDocument();
    expect(
      screen.queryByText(/Nobody has a score in this period yet/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("0.0")).not.toBeInTheDocument();
    expect(screen.queryByText("1.0")).not.toBeInTheDocument();
  });

  it("says where the period stands, in the product's words", () => {
    render(<ResultsHome />);
    expect(screen.getByText("Where the period stands")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(
      screen.queryByText("The results have been shared."),
    ).not.toBeInTheDocument();
  });

  it("says a running period is provisional, and a published one nothing of the kind", () => {
    search = "period=p3";
    report = makeReport({ stage: "SELF", published: false });
    const running = render(<ResultsHome />);
    expect(screen.getByText(/still running/)).toBeInTheDocument();
    running.unmount();

    search = "";
    report = makeReport();
    render(<ResultsHome />);
    expect(screen.queryByText(/still running/)).not.toBeInTheDocument();
  });
});

describe("by part", () => {
  it("lists each weighted part with how many people it counted for, and its average", () => {
    render(<ResultsHome />);
    const table = partsTable();
    expect(
      within(rowOf(table, /Delivery \(3 of 4\)/)).getByText("3.7"),
    ).toBeInTheDocument();
    expect(rowOf(table, /Self assessment \(0 of 4\)/)).toBeInTheDocument();
  });

  it("draws a part that counted for nobody as nothing recorded, never as a bar at 0", () => {
    render(<ResultsHome />);
    const row = rowOf(partsTable(), /Self assessment \(0 of 4\)/);
    expect(within(row).getByText("Nothing recorded")).toBeInTheDocument();
    expect(row.textContent).not.toMatch(/\b1\.0\b/);
  });

  it("does not list a part the company weights at nothing", () => {
    report = makeReport({
      components: [
        {
          component: "OBJECTIVES",
          label: "Delivery",
          weightBp: 6000,
          includedPeople: 3,
          meanBp: 6667,
          excluded: [],
        },
        {
          component: "TASKS",
          label: "Tasks done",
          weightBp: 0,
          includedPeople: 0,
          meanBp: null,
          excluded: [],
        },
      ],
    } as unknown as Partial<ApiCycleReport>);
    render(<ResultsHome />);
    expect(screen.queryByText(/Tasks done/)).not.toBeInTheDocument();
  });
});

describe("the bars", () => {
  const widths = (figure: Element) =>
    [...figure.querySelectorAll<HTMLElement>("span[style]")].map((bar) =>
      Number.parseFloat(bar.style.width),
    );

  it("are drawn against the whole scale, not against the largest bar: a 3.7 is not a full bar", () => {
    const { container } = render(<ResultsHome />);
    const [parts, departments] = [...container.querySelectorAll("figure")];
    /* Delivery's average is 6667 of 10000. A scale that followed the largest bar would fill it. */
    expect(widths(parts!)[0]).toBeCloseTo(66.67, 1);
    /* Engineering 5000, Finance 7000. */
    expect(widths(departments!)).toEqual([50, 70]);
  });

  it("stay short when every result is low: the largest bar is not stretched to fill the track", () => {
    /*
     * The case above cannot tell the two scales apart: a scale that follows the largest bar rounds
     * 6667 and 7000 up to 10000, which is the whole scale already. Here the largest part is 3000
     * and the largest department 2500, so a scale that followed the bars would draw 60%, 50% and
     * 20% and read as a strong result.
     */
    report = makeReport({
      components: [
        {
          component: "OBJECTIVES",
          label: "Delivery",
          weightBp: 6000,
          includedPeople: 3,
          meanBp: 3000,
          excluded: [],
        },
      ],
    } as unknown as Partial<ApiCycleReport>);
    register = makeRegister([
      row("Ada", "Finance", 3000, 3000),
      row("Bola", "Finance", 2000, 2000),
      row("Dayo", "Engineering", 1000, 1000),
    ]);
    const { container } = render(<ResultsHome />);
    const [parts, departments] = [...container.querySelectorAll("figure")];
    expect(widths(parts!)).toEqual([30]);
    expect(widths(departments!)).toEqual([10, 25]);
  });

  it("draw no bar at all where there is nothing recorded", () => {
    const { container } = render(<ResultsHome />);
    const [parts] = [...container.querySelectorAll("figure")];
    /* Two parts, one with no figure: one filled bar, not two. */
    expect(widths(parts!)).toHaveLength(1);
  });
});

describe("by department", () => {
  it("lists each department with how many of its people have a score, and its average", () => {
    render(<ResultsHome />);
    const table = departmentsTable();
    expect(
      within(rowOf(table, /Finance \(2 of 3\)/)).getByText("3.8"),
    ).toBeInTheDocument();
    expect(
      within(rowOf(table, /Engineering \(1 of 1\)/)).getByText("3.0"),
    ).toBeInTheDocument();
  });

  it("lists them A to Z, ranking none above another", () => {
    render(<ResultsHome />);
    const labels = within(departmentsTable())
      .getAllByRole("rowheader")
      .map((cell) => cell.textContent);
    expect(labels).toEqual(["Engineering (1 of 1)", "Finance (2 of 3)"]);
  });

  it("draws a department where nobody has a score as having none: not a low bar", () => {
    register = makeRegister([
      row("Ada", "Finance", 8000, 8000),
      row("Fola", "Legal", null, null),
    ]);
    render(<ResultsHome />);
    const legal = rowOf(departmentsTable(), /Legal \(0 of 1\)/);
    expect(within(legal).getByText("Nothing recorded")).toBeInTheDocument();
    expect(legal.textContent).not.toMatch(/\b1\.0\b/);
  });

  it("groups the people with no department under the words for it, last", () => {
    register = makeRegister([
      row("Ada", "Finance", 8000, 8000),
      row("Gina", null, 6000, 6000),
    ]);
    render(<ResultsHome />);
    const labels = within(departmentsTable())
      .getAllByRole("rowheader")
      .map((cell) => cell.textContent);
    expect(labels).toEqual(["Finance (1 of 1)", "No department (1 of 1)"]);
  });

  it("puts every part by department behind a closed disclosure, with a dash and not a zero where there is nothing", async () => {
    const user = userEvent.setup();
    render(<ResultsHome />);
    const button = screen.getByRole("button", {
      name: /Each part of the score, by department/,
    });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.click(button);
    const table = screen.getByRole("table", {
      name: /average of each part of the score for each department/i,
    });
    /* Finance's Self assessment counted for nobody. */
    const finance = within(table).getByText("Finance").closest("tr")!;
    expect(
      within(finance).getAllByText("Nothing recorded").length,
    ).toBeGreaterThan(0);
    expect(finance.textContent).not.toMatch(/\b0\.0\b/);
  });

  it("draws the server's own sentence where departments are on different weights, and none otherwise", () => {
    render(<ResultsHome />);
    expect(screen.queryByText(/less comparable/)).not.toBeInTheDocument();
  });

  it("keeps the headline when the departments could not be read, and says so", () => {
    register = null;
    scoresError = { message: "boom" };
    render(<ResultsHome />);
    expect(
      within(stat("Company average")).getByText("3.7"),
    ).toBeInTheDocument();
    expect(screen.queryByText("By department")).not.toBeInTheDocument();
    expect(
      screen.getAllByText(/the departments' scores/i).length,
    ).toBeGreaterThan(0);
  });
});

describe("who may see it", () => {
  it("shows a reader without the records permission nothing of the company", () => {
    canSeeCompany = false;
    render(<ResultsHome />);
    expect(
      screen.getByText("This page covers the whole company"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Company average")).not.toBeInTheDocument();
    expect(screen.queryByText("Full report")).not.toBeInTheDocument();
  });

  it("asks the server for nothing without that permission", () => {
    canSeeCompany = false;
    render(<ResultsHome />);
    expect(reportCalls.every(([, enabled]) => enabled === false)).toBe(true);
    expect(scoresCalls.every(([, enabled]) => enabled === false)).toBe(true);
  });
});

describe("which period", () => {
  it("opens on the latest published one, not a draft and not the one in play", () => {
    render(<ResultsHome />);
    expect(reportCalls[0]?.[0]).toBe("p2");
    expect(scoresCalls[0]?.[0]).toBe("p2");
  });

  it("opens on the one a link names", () => {
    search = "period=p1";
    render(<ResultsHome />);
    expect(reportCalls[0]?.[0]).toBe("p1");
  });

  it("offers every period but a draft, and reads the one picked", async () => {
    const user = userEvent.setup();
    render(<ResultsHome />);
    const picker = screen.getByRole("combobox", { name: "Appraisal period" });
    const options = within(picker)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toEqual(["Period p3", "Period p2", "Period p1"]);
    await user.selectOptions(picker, "p1");
    expect(reportCalls[reportCalls.length - 1]?.[0]).toBe("p1");
    expect(scoresCalls[scoresCalls.length - 1]?.[0]).toBe("p1");
  });

  it("draws no picker when there is only one to choose", () => {
    cycles = [period("only", "PUBLISHED", "published")];
    render(<ResultsHome />);
    expect(
      screen.queryByRole("combobox", { name: "Appraisal period" }),
    ).not.toBeInTheDocument();
  });

  it("links to the period's full report", () => {
    render(<ResultsHome />);
    expect(screen.getByRole("link", { name: "Full report" })).toHaveAttribute(
      "href",
      "/performance/periods/p2/report",
    );
  });

  it("says there is nothing to show when no period has started", () => {
    cycles = [period("d", "DRAFT", "draft")];
    render(<ResultsHome />);
    expect(screen.getByText("No results yet")).toBeInTheDocument();
    expect(screen.queryByText("Company average")).not.toBeInTheDocument();
  });

  it("says nobody is in a period with nobody in it, and shows no figure", () => {
    report = makeReport({
      marks: { people: 0, scored: 0, unscored: 0 },
    } as unknown as Partial<ApiCycleReport>);
    render(<ResultsHome />);
    expect(screen.getByText("Nobody is in this period")).toBeInTheDocument();
    expect(screen.queryByText("Company average")).not.toBeInTheDocument();
  });
});
