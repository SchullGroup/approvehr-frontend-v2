import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiScoreRow } from "@/lib/api/performance";
import type {
  ApiCycleInsights,
  ApiOverview,
  ApiSnapshot,
} from "@/lib/api/performance-insights";
import {
  besideCompany,
  changeWords,
  selfGapWords,
  sinceWords,
} from "@/lib/performance/insights";

/**
 * The results summed up: the words round each figure, the written summary's few states,
 * a department's card and page, and the file of answers.
 *
 * What is written by AI is asserted to say so, to be offered only where it can be made,
 * and to be asked for once.
 */

const overviewCalls: string[] = [];
let overview: ApiOverview;
let writes: () => Promise<ApiOverview>;
let allowed: Set<string>;
let appraisalsOn: boolean;
let insights: ApiCycleInsights | null;
let rows: ApiScoreRow[];
const download = vi.fn((..._: unknown[]) =>
  Promise.resolve({ filename: "a.xlsx", blob: new Blob() }),
);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/performance/results/ops",
  useSearchParams: () => new URLSearchParams("period=c1"),
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (key: string) => allowed.has(key),
  usePermissions: () => ({ loading: false }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => ({
    connected: true,
    uses: { suggestions: false, assistant: false, appraisals: appraisalsOn },
  }),
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/api/exports", () => ({
  appraisalAnswers: (...args: unknown[]) => download(...args),
}));
vi.mock("@/lib/api/download", () => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/api/performance-insights", () => ({
  insightsApi: {
    cycle: () => Promise.resolve(insights),
    overview: () => {
      overviewCalls.push("read");
      return Promise.resolve(overview);
    },
    writeOverview: () => {
      overviewCalls.push("write");
      return writes();
    },
  },
}));
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles: [
      {
        id: "c1",
        name: "H2 2026",
        stage: "PUBLISHED",
        stageLabel: "published",
      },
    ],
    loading: false,
    error: null,
  }),
  useCycleScores: () => ({
    register: { rows },
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

const { OverviewCard } =
  await import("@/components/performance/results/overview-card");
const { DepartmentResultCards } =
  await import("@/components/performance/results/department-results");
const { DownloadAnswers } =
  await import("@/components/performance/results/download-answers");
const { DepartmentResults } =
  await import("@/app/(app)/performance/results/[departmentId]/department-results-screen");
const { ToastProvider } = await import("@/components/ui");

const snapshot = (over: Partial<ApiSnapshot> = {}): ApiSnapshot => ({
  people: 3,
  scored: 3,
  averageBp: 6750,
  bands: [
    { band: "EXCEEDS", label: "Exceeds", people: 2 },
    { band: "MEETS", label: "Meets", people: 1 },
    { band: "BELOW", label: "Below", people: 0 },
  ],
  areas: [
    { key: "t", name: "Teamwork", managerBp: 7500, people: 3, selfBp: null },
  ],
  objectives: null,
  highest: [{ key: "t", name: "Teamwork", bp: 7500 }],
  lowest: [],
  selfAndManager: null,
  before: null,
  ...over,
});
const written = (outOfDate = false): ApiOverview => ({
  canWrite: true,
  reason: null,
  written: {
    parts: [
      { heading: "Overall", text: "A steady half." },
      { heading: "Going well", text: "Work was on time." },
    ],
    writtenAt: "2026-12-30T09:00:00Z",
    outOfDate,
  },
});
const nothingYet: ApiOverview = { canWrite: true, reason: null, written: null };
const card = (settled = true) =>
  render(
    <OverviewCard cycleId="c1" what={{ of: "COMPANY" }} settled={settled} />,
  );

beforeEach(() => {
  overviewCalls.length = 0;
  overview = nothingYet;
  writes = () => Promise.resolve(written());
  allowed = new Set(["EDIT_RECORDS", "EXPORT_DATA", "MANAGE_SETTINGS"]);
  appraisalsOn = true;
  download.mockClear();
  rows = [
    {
      employeeId: "a",
      employeeName: "Ada Obi",
      departmentId: "ops",
      jobTitle: "Lead",
      scoreBp: 7500,
    },
    {
      employeeId: "b",
      employeeName: "Bola Ade",
      departmentId: "sales",
      jobTitle: "Rep",
      scoreBp: 5000,
    },
  ] as unknown as ApiScoreRow[];
  insights = {
    cycleId: "c1",
    cycleName: "H2 2026",
    company: snapshot({ averageBp: 6250 }),
    departments: [
      { ...snapshot(), departmentId: "ops", departmentName: "Operations" },
    ],
    before: { cycleName: "H1 2026", scores: { a: 6250 } },
  };
});

describe("the words round a figure", () => {
  it("says the difference between what is shown, so the two always agree", () => {
    /* 3.7 and 3.5 as shown. The raw gap is 0.16, which would read 0.2 or 0.1 by luck. */
    expect(
      sinceWords({ cycleName: "H1", thenBp: 6349, nowBp: 6750, people: 5 }, 5),
    ).toBe("Up 0.2 since H1");
    expect(
      sinceWords({ cycleName: "H1", thenBp: 5000, nowBp: 5000, people: 5 }, 5),
    ).toBe("Same as H1");
    expect(sinceWords(null, 5)).toBeNull();
  });
  it("says who a comparison is about when it is not everybody", () => {
    expect(
      sinceWords({ cycleName: "H1", thenBp: 7500, nowBp: 5000, people: 4 }, 9),
    ).toBe("Down 1.0 since H1, for the 4 scored in both");
  });
  it("never claims a change for somebody with nothing before", () => {
    expect(changeWords(7500, undefined)).toBeNull();
    expect(changeWords(null, 7500)).toBeNull();
    expect(changeWords(7500, 6250)).toBe("+0.5");
    expect(changeWords(5000, 6250)).toBe("−0.5");
  });
  it("reads the gap from the side of the person rated", () => {
    expect(
      selfGapWords({ selfBp: 7500, managerBp: 5000, people: 1 }, "person"),
    ).toBe("They rate themselves 1.0 higher than their manager does");
    expect(besideCompany(6250, 6250)).toBe("In line with the company");
    expect(besideCompany(null, 6250)).toBeNull();
  });
});

describe("the written summary", () => {
  it("writes itself once for finished results, and says who wrote it", async () => {
    card();
    expect(await screen.findByText("A steady half.")).toBeInTheDocument();
    expect(screen.getByText("Going well")).toBeInTheDocument();
    expect(screen.getByText(/Written by AI, 30 Dec 2026/)).toBeInTheDocument();
    expect(overviewCalls).toEqual(["read", "write"]);
  });

  it("shows the saved one without asking for another", async () => {
    overview = written();
    card();
    await screen.findByText("A steady half.");
    expect(overviewCalls).toEqual(["read"]);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("waits to be asked while the period is still running", async () => {
    card(false);
    fireEvent.click(
      await screen.findByRole("button", { name: "Write a summary" }),
    );
    expect(await screen.findByText("A steady half.")).toBeInTheDocument();
    expect(overviewCalls).toEqual(["read", "write"]);
  });

  it("offers a new one when the appraisals changed after it", async () => {
    overview = written(true);
    card();
    expect(await screen.findByText(/have changed since/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Write it again" }),
    ).toBeInTheDocument();
  });

  it("stops after a failure, and lets them try again", async () => {
    writes = () => Promise.reject(new Error("no"));
    card();
    const again = await screen.findByRole("button", { name: "Try again" });
    expect(overviewCalls).toEqual(["read", "write"]);
    writes = () => Promise.resolve(written());
    fireEvent.click(again);
    expect(await screen.findByText("A steady half.")).toBeInTheDocument();
  });

  it("tells only somebody who can switch it on that it is off", async () => {
    overview = { canWrite: false, reason: "off", written: null };
    appraisalsOn = false;
    const { unmount } = card();
    expect(
      await screen.findByRole("link", { name: "Turn on appraisal help" }),
    ).toHaveAttribute("href", "/settings/ai");
    unmount();
    allowed.delete("MANAGE_SETTINGS");
    const { container } = card();
    await waitFor(() => expect(overviewCalls).toHaveLength(2));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a department", () => {
  it("is a card that opens its own page for the period", () => {
    render(
      <DepartmentResultCards
        cycleId="c1"
        departments={insights!.departments}
        companyBp={6250}
      />,
    );
    const link = screen.getByRole("link", { name: /Operations/ });
    expect(link).toHaveAttribute("href", "/performance/results/ops?period=c1");
    expect(link).toHaveTextContent("3.7");
    expect(link).toHaveTextContent("0.2 above the company");
  });

  it("shows its people only, each with what moved, and opens their summary", async () => {
    overview = written();
    render(
      <ToastProvider>
        <DepartmentResults departmentId="ops" />
      </ToastProvider>,
    );
    expect(await screen.findByText("Department average")).toBeInTheDocument();
    const people = screen.getByRole("table", { name: "Everybody's result" });
    expect(within(people).queryByText("Bola Ade")).not.toBeInTheDocument();
    expect(
      within(people).getByRole("link", { name: "Ada Obi" }),
    ).toHaveAttribute("href", "/performance/periods/c1/people/a");
    expect(within(people).getByText("+0.5")).toBeInTheDocument();
  });

  it("draws nothing of the results for somebody who may not see them", () => {
    allowed.clear();
    render(
      <ToastProvider>
        <DepartmentResults departmentId="ops" />
      </ToastProvider>,
    );
    expect(screen.queryByText("Department average")).not.toBeInTheDocument();
    expect(screen.queryByText("Ada Obi")).not.toBeInTheDocument();
  });
});

describe("downloading the answers", () => {
  it("asks for the department being looked at", async () => {
    render(
      <ToastProvider>
        <DownloadAnswers cycleId="c1" departmentId="ops" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Download answers" }));
    await waitFor(() => expect(download).toHaveBeenCalledWith("c1", "ops"));
  });
  it("is not offered without the permission to take data out", () => {
    allowed.delete("EXPORT_DATA");
    render(
      <ToastProvider>
        <DownloadAnswers cycleId="c1" />
      </ToastProvider>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
