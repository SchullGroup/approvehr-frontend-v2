import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { PipelineTemplate } from "@/lib/hiring/pipeline/model";

/**
 * A new job, on one page: it saves the job, then a draft of its advert, then opens it.
 *
 * A confidential job is confidential in the request that makes it. A company with no
 * departments and no staff on file can still finish the form. And when the advert fails
 * after the job was saved, the job opens: staying would make a second one.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/hiring/requisitions/new",
  useSearchParams: () => new URLSearchParams(),
}));
let allowed = true;
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => allowed, loading: false }),
  useCan: () => allowed,
}));
let isConnected = true;
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected, isLoading: false }),
  useOrgTimezone: () => "Africa/Lagos",
}));

const company = {
  departments: [] as { id: string; name: string }[],
  staff: [] as object[],
  sites: [] as { id: string; name: string }[],
  templates: [] as PipelineTemplate[],
};
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({
    flat: company.departments,
    loading: false,
    error: null,
  }),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ employees: company.staff, loading: false }),
}));
vi.mock("@/lib/store/work-locations", () => ({
  useWorkLocations: () => ({
    locations: company.sites,
    loading: false,
    error: null,
  }),
}));
vi.mock("@/lib/hiring/pipeline/use-pipeline", async (original) => ({
  ...(await original<typeof import("@/lib/hiring/pipeline/use-pipeline")>()),
  useTemplates: () => ({
    items: company.templates,
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

/** Every write, in the order it was made. */
const calls: string[] = [];
const createJob = vi.fn();
const createStage = vi.fn();
const createAdvert = vi.fn();
vi.mock("@/lib/store/recruitment", () => ({
  useRequisitionMutations: () => ({ create: createJob }),
  useStageMutations: () => ({ create: createStage }),
}));
vi.mock("@/lib/store/hiring", () => ({
  useAdvertCreation: () => ({ editable: true, create: createAdvert }),
}));

const { NewJobScreen } =
  await import("@/app/(app)/hiring/requisitions/new/new-job-screen");

const ABOUT = "Runs the monthly payroll and answers staff questions about pay.";

const stage = (id: string, name: string, type: string) =>
  ({ id, name, type, requiresScorecards: false }) as never;
const TEMPLATES = [
  {
    id: "t-camp",
    name: "Boot camp intake",
    isDefault: false,
    stages: [stage("4", "Online assessment", "TEST")],
  },
  {
    id: "t-std",
    name: "Standard hiring",
    isDefault: true,
    stages: [stage("1", "Applied", "APPLIED")],
  },
] as PipelineTemplate[];

beforeEach(() => {
  allowed = true;
  isConnected = true;
  company.departments = [{ id: "dept-1", name: "Finance" }];
  company.staff = [
    { id: "emp-1", firstName: "Ada", lastName: "Obi", jobTitle: "Lead" },
  ];
  company.sites = [
    { id: "loc-hq", name: "Lagos HQ" },
    { id: "loc-abk", name: "Abeokuta site" },
    { id: "loc-hq-2", name: "Lagos HQ" },
  ];
  company.templates = TEMPLATES;
  calls.length = 0;
  push.mockReset();
  createJob.mockReset().mockImplementation(async () => {
    calls.push("job");
    return { id: "req-9" };
  });
  createStage.mockReset().mockImplementation(async () => {
    calls.push("stage");
    return {};
  });
  createAdvert.mockReset().mockImplementation(async () => {
    calls.push("advert");
    return { id: "advert-9", title: "Payroll Analyst" };
  });
});

const mount = () => {
  render(
    <ToastProvider>
      <NewJobScreen />
    </ToastProvider>,
  );
  return userEvent.setup();
};
type User = ReturnType<typeof userEvent.setup>;
const box = (name: RegExp) => screen.getByRole("textbox", { name });
const pick = async (user: User, name: RegExp, option: RegExp) => {
  await user.click(screen.getByRole("combobox", { name }));
  await user.click(await screen.findByRole("option", { name: option }));
};
const create = (user: User) =>
  user.click(screen.getByRole("button", { name: "Create job" }));
/** The least that makes a job. */
async function fill(user: User) {
  await user.type(box(/Job title/), "Payroll Analyst");
  await pick(user, /Department/, /Finance/);
  await pick(user, /Location/, /Lagos HQ/);
  await pick(user, /Hiring manager/, /Ada Obi/);
  await user.type(box(/About the job/), ABOUT);
}
const more = (user: User) =>
  user.click(screen.getByRole("button", { name: "More options" }));

describe("saving", () => {
  it("makes the job, then its advert on that job, then opens the job", async () => {
    const user = mount();
    await fill(user);
    await user.type(box(/^From/), "650,000");
    await user.type(box(/^To/), "900000");
    await create(user);

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/hiring/requisitions/req-9"),
    );
    expect(calls).toEqual(["job", "advert"]);
    expect(createJob.mock.calls[0]?.[0]).toEqual({
      jobTitle: "Payroll Analyst",
      employmentType: "FULL_TIME",
      headcount: 1,
      location: "Lagos HQ",
      description: ABOUT,
      /* Kobo. */
      bandMinKobo: 65_000_000,
      bandMaxKobo: 90_000_000,
      departmentId: "dept-1",
      hiringManagerId: "emp-1",
      pipelineTemplateId: "t-std",
    });
    expect(createAdvert.mock.calls[0]?.[0]).toEqual({
      title: "Payroll Analyst",
      summary: "Payroll Analyst in Finance · Lagos HQ",
      description: ABOUT,
      employmentType: "FULL_TIME",
      location: "Lagos HQ",
      showSalary: true,
      salaryMin: 650_000,
      salaryMax: 900_000,
      requisitionId: "req-9",
    });
  });

  it("needs no pay, and can keep it off the advert", async () => {
    const user = mount();
    await fill(user);
    expect(screen.queryByRole("switch", { name: /Show the pay/ })).toBeNull();
    await user.type(box(/^To/), "900000");
    await user.click(screen.getByRole("switch", { name: /Show the pay/ }));
    await create(user);
    await waitFor(() => expect(createAdvert).toHaveBeenCalled());
    expect(createAdvert.mock.calls[0]?.[0]).toMatchObject({
      showSalary: false,
      salaryMax: 900_000,
    });
    expect(createJob.mock.calls[0]?.[0]).not.toHaveProperty("bandMinKobo");
  });

  it("opens the job when only its advert failed, and does not make a second", async () => {
    createAdvert.mockRejectedValue(
      new ApiError(422, "unprocessable", "That summary is too long."),
    );
    const user = mount();
    await fill(user);
    await create(user);
    expect(
      await screen.findByText("The job is saved, but not all of its advert"),
    ).toBeInTheDocument();
    expect(screen.getByText("That summary is too long.")).toBeInTheDocument();
    expect(push).toHaveBeenCalledWith("/hiring/requisitions/req-9");
    expect(createJob).toHaveBeenCalledTimes(1);
    /* The button stays busy while the job opens, so a second press does nothing. */
    expect(screen.getByRole("button", { name: /Create job/ })).toBeDisabled();
  });

  it("stays and says why when the job itself was refused, with everything still typed", async () => {
    createJob.mockRejectedValue(
      new ApiError(403, "forbidden", "Ask an administrator to add you."),
    );
    const user = mount();
    await fill(user);
    await create(user);
    expect(
      await screen.findByText("Ask an administrator to add you."),
    ).toHaveAttribute("role", "alert");
    expect(createAdvert).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(box(/About the job/)).toHaveValue(ABOUT);
    expect(screen.getByRole("button", { name: "Create job" })).toBeEnabled();
  });

  it("makes the advert alone in the demo, which holds no jobs of its own", async () => {
    isConnected = false;
    const user = mount();
    await fill(user);
    await more(user);
    expect(screen.queryByRole("switch", { name: /confidential/ })).toBeNull();
    await create(user);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/hiring"));
    expect(calls).toEqual(["advert"]);
  });
});

describe("a confidential job", () => {
  const toggle = () =>
    screen.getByRole("switch", { name: /Keep this job confidential/ });

  it("is confidential in the same request that makes it, never a moment later", async () => {
    const user = mount();
    await fill(user);
    await more(user);
    expect(toggle()).not.toBeChecked();
    expect(
      screen.getByText(
        "Only you, the hiring manager and people you add can see it.",
      ),
    ).toBeInTheDocument();
    await user.click(toggle());
    await create(user);
    await waitFor(() => expect(createJob).toHaveBeenCalledTimes(1));
    expect(createJob.mock.calls[0]?.[0]).toMatchObject({ restricted: true });
  });

  it("is not mentioned when it was left off", async () => {
    const user = mount();
    await fill(user);
    await create(user);
    await waitFor(() => expect(createJob).toHaveBeenCalledTimes(1));
    expect(createJob.mock.calls[0]?.[0]).not.toHaveProperty("restricted");
  });
});

describe("what it asks", () => {
  it("saves nothing until it is answered, and puts the keyboard on the first gap", async () => {
    const user = mount();
    expect(screen.queryByText("Give the job a title.")).toBeNull();
    await create(user);
    expect(screen.getByText("Give the job a title.")).toBeInTheDocument();
    expect(
      screen.getByText("Choose who makes the final decision."),
    ).toBeInTheDocument();
    await waitFor(() => expect(box(/Job title/)).toHaveFocus());
    expect(calls).toEqual([]);

    await fill(user);
    expect(screen.queryByText("Give the job a title.")).toBeNull();
    await create(user);
    await waitFor(() => expect(calls).toEqual(["job", "advert"]));
  });

  it("can be finished by a company with no departments, no staff and no sites on file", async () => {
    company.departments = [];
    company.staff = [];
    company.sites = [];
    const user = mount();
    expect(screen.queryByRole("combobox", { name: /Department/ })).toBeNull();
    expect(
      screen.queryByRole("combobox", { name: /Hiring manager/ }),
    ).toBeNull();
    await user.type(box(/Job title/), "Payroll Analyst");
    await user.type(box(/Location/), "Ibadan");
    await user.type(box(/About the job/), ABOUT);
    await create(user);
    await waitFor(() => expect(createJob).toHaveBeenCalledTimes(1));
    const body = createJob.mock.calls[0]?.[0] as object;
    expect(body).toMatchObject({ location: "Ibadan" });
    expect(body).not.toHaveProperty("departmentId");
    expect(body).not.toHaveProperty("hiringManagerId");
  });

  it("offers the company's own sites once each, or somewhere typed", async () => {
    const user = mount();
    await user.click(screen.getByRole("combobox", { name: /Location/ }));
    const list = await screen.findByRole("listbox");
    expect(
      within(list)
        .getAllByRole("option")
        .map((one) => one.textContent),
    ).toEqual(["Lagos HQ", "Abeokuta site"]);
    await user.click(screen.getByRole("button", { name: "Somewhere else" }));
    await user.type(box(/Location/), "Remote");
    expect(box(/Location/)).toHaveValue("Remote");
  });

  it("is not a form at all for somebody who may not hire", () => {
    allowed = false;
    mount();
    expect(screen.getByText("You cannot open a job")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("the stages it starts with", () => {
  it("are the template somebody chose, copied by the API and not made here", async () => {
    const user = mount();
    await fill(user);
    await more(user);
    const choice = screen.getByRole("combobox", { name: /Hiring stages/ });
    expect(choice).toHaveDisplayValue("Standard hiring");
    await user.selectOptions(choice, "Boot camp intake");
    expect(screen.getByText("Online assessment")).toBeInTheDocument();
    await create(user);
    await waitFor(() => expect(createAdvert).toHaveBeenCalled());
    expect(createJob.mock.calls[0]?.[0]).toMatchObject({
      pipelineTemplateId: "t-camp",
    });
    expect(createStage).not.toHaveBeenCalled();
  });

  it("are the five usual ones, in order, for a company with no template", async () => {
    company.templates = [];
    const user = mount();
    await fill(user);
    await create(user);
    await waitFor(() => expect(createAdvert).toHaveBeenCalled());
    expect(createJob.mock.calls[0]?.[0]).not.toHaveProperty(
      "pipelineTemplateId",
    );
    expect(calls).toEqual(["job", ...Array(5).fill("stage"), "advert"]);
    expect(createStage.mock.calls.map(([, body]) => body.order)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    /* Only an interview needs a scorecard. */
    expect(
      createStage.mock.calls.filter(([, body]) => body.requiresScorecards),
    ).toHaveLength(1);
  });
});
