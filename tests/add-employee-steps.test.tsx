import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

/**
 * Adding an employee: three short steps and a check.
 *
 * What it must not do is what these hold: hide an error where nobody is looking,
 * lose what was typed when the server says no, invite somebody without saying so,
 * or say an invitation went when it did not.
 */

const state = vi.hoisted(() => ({
  can: new Set<string>(),
  create: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/people/new",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: string) => state.can.has(permission),
}));
vi.mock("@/lib/store/employees-api", () => ({
  useEmployeeDirectory: () => ({ employees: [], loading: false, error: null }),
  useEmployeeMutations: () => ({ connected: true, create: state.create }),
}));
vi.mock("@/lib/store/departments", () => ({
  useDepartments: () => ({ flat: [], loading: false, error: null }),
}));
vi.mock("@/lib/store/job-roles", () => ({
  useJobRoles: () => ({ roles: [] }),
}));
vi.mock("@/lib/store/permissions", () => ({
  useRoles: () => ({
    loading: false,
    roles: [
      { id: "r-emp", name: "Employee" },
      { id: "r-hr", name: "HR manager" },
    ],
  }),
}));
vi.mock("@/lib/store/attendance", () => ({
  useWorkLocations: () => ({ locations: [], loading: false, error: null }),
}));
vi.mock("@/lib/store/company", () => ({
  useOrgTaxState: () => ({
    loading: false,
    taxState: "Lagos",
    setTaxState: vi.fn(),
  }),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatures: () => ({
    taxSetup: true,
    pensionSetup: true,
    bankDetails: true,
  }),
}));
vi.mock("@/components/payments/account-verification", () => ({
  AccountVerificationHint: () => null,
}));
vi.mock("@/app/(app)/people/new/first-payslip", () => ({
  FirstPayslip: () => null,
}));

const { NewEmployeeForm } = await import("@/app/(app)/people/new/form");

const NOBODY = { sent: 0, noEmail: 0, alreadyHadLogin: 0, failed: [] };

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = vi.fn();
  state.can = new Set(["EDIT_RECORDS"]);
  state.push.mockReset();
  state.create.mockReset().mockResolvedValue({ id: "e-new" });
});

const mount = () =>
  render(
    <ToastProvider>
      <NewEmployeeForm />
    </ToastProvider>,
  );

const go = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const field = (name: RegExp | string) => screen.getByLabelText(name);

const who = async (over: { email?: string } = {}) => {
  await userEvent.type(field(/^First name/), "Tobi");
  await userEvent.type(field(/^Last name/), "Adeyemi");
  if (over.email) await userEvent.type(field(/^Work email/), over.email);
};
const job = async (over: { pay?: string } = {}) => {
  await userEvent.type(field(/^Job title/), "Accountant");
  await userEvent.type(field(/^Start date/), "2026-12-01");
  if (over.pay) await userEvent.type(field(/^Gross pay a month/), over.pay);
};
/** Everything up to the check, with only what has to be given. */
const toCheck = async (over: { email?: string; pay?: string } = {}) => {
  await who(over);
  await go("Continue");
  await job(over);
  await go("Continue");
  await go("Skip for now");
};
const factsUnder = (title: string) =>
  within(
    screen
      .getByRole("heading", { name: title })
      .closest("section") as HTMLElement,
  );

describe("the steps", () => {
  it("are who they are, the job, what can wait, and a check", async () => {
    mount();
    expect(field(/^First name/)).toBeInTheDocument();
    await who();
    await go("Continue");
    expect(field(/^Job title/)).toBeInTheDocument();
    await job();
    await go("Continue");
    expect(field(/^Account number/)).toBeInTheDocument();
    await go("Skip for now");
    expect(
      screen.getByRole("button", { name: "Add employee" }),
    ).toBeInTheDocument();
    expect(state.create).not.toHaveBeenCalled();
  });

  it("say what is missing on the step that asks for it, and stay there", async () => {
    mount();
    await go("Continue");
    expect(screen.getByText("First name is required.")).toBeInTheDocument();
    expect(screen.getByText("Last name is required.")).toBeInTheDocument();
    /* Nothing about a job they have not been shown yet. */
    expect(screen.queryByText("Job title is required.")).toBeNull();
    await waitFor(() => expect(field(/^First name/)).toHaveFocus());
  });

  it("open More about them when that is where the error is, and go to the field", async () => {
    mount();
    await who();
    const more = screen.getByRole("button", { name: "More about them" });
    await userEvent.click(more);
    await userEvent.type(field(/^Date of birth/), "2020-01-01");
    await userEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "false");

    await go("Continue");
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText("Employee would be under 15. Check the date."),
    ).toBeInTheDocument();
    await waitFor(() => expect(field(/^Date of birth/)).toHaveFocus());
  });

  it("offer to skip bank, tax and pension only while all of it is blank", async () => {
    mount();
    await who();
    await go("Continue");
    await job();
    await go("Continue");
    expect(
      screen.getByRole("button", { name: "Skip for now" }),
    ).toBeInTheDocument();
    await userEvent.type(field(/^Account number/), "0123456789");
    expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Continue" }),
    ).toBeInTheDocument();
  });

  it("are not offered to somebody who cannot add an employee", () => {
    state.can = new Set();
    mount();
    expect(screen.getByText("You cannot add an employee")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^First name/)).toBeNull();
  });
});

describe("the check", () => {
  it("lists what was filled in and nothing that was left blank", async () => {
    mount();
    await toCheck();
    const them = factsUnder("Who they are");
    expect(them.getByText("Tobi Adeyemi")).toBeInTheDocument();
    /* Said either way: whether they can sign in is a decision. */
    expect(them.getByText("Sign-in")).toBeInTheDocument();
    expect(them.getByText("None")).toBeInTheDocument();
    for (const left of ["Work email", "Phone", "Date of birth"])
      expect(them.queryByText(left)).toBeNull();

    const theJob = factsUnder("Job and pay");
    expect(theJob.getByText("Accountant")).toBeInTheDocument();
    expect(theJob.getByText("1 Dec 2026")).toBeInTheDocument();
    for (const left of ["Gross pay a month", "Department", "Reports to"])
      expect(theJob.queryByText(left)).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Bank, tax and pension" }),
    ).toBeNull();
  });

  it("shows the pay as it was typed", async () => {
    mount();
    await toCheck({ pay: "850,000" });
    expect(
      factsUnder("Job and pay").getByText("Gross pay a month").parentElement,
    ).toHaveTextContent("₦850,000");
  });

  it("goes back to the step it is asked to, with everything still there", async () => {
    mount();
    await toCheck();
    await go("Edit who they are");
    expect(field(/^First name/)).toHaveValue("Tobi");
    expect(field(/^Last name/)).toHaveValue("Adeyemi");
  });
});

describe("the button", () => {
  it("says it will invite them only when there is an address to invite", async () => {
    mount();
    await toCheck();
    await go("Add employee");
    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    const sent = state.create.mock.calls[0]![0];
    expect(sent).toMatchObject({
      firstName: "Tobi",
      lastName: "Adeyemi",
      jobTitle: "Accountant",
      startDate: "2026-12-01",
      invite: false,
      canLogin: false,
    });
    /* No agreed pay is left out. Zero would be a salary of nothing. */
    expect(sent).not.toHaveProperty("grossMonthly");
    expect(sent).not.toHaveProperty("email");
  });

  it("says so beforehand when there is, and asks for the invitation", async () => {
    mount();
    await who({ email: "tobi@example.com" });
    expect(
      screen.getByText(/We will email them an invitation to sign in/),
    ).toBeInTheDocument();
    await go("Continue");
    await job({ pay: "850,000" });
    await go("Continue");
    await go("Skip for now");
    expect(
      factsUnder("Who they are").getByText("Invited as Employee"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add employee" })).toBeNull();
    await go("Add and invite");
    await waitFor(() =>
      expect(state.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "tobi@example.com",
          invite: true,
          canLogin: true,
          grossMonthly: 850000,
        }),
      ),
    );
  });
});

describe("a refusal", () => {
  it("is said beside the button in the server's words, and nothing is lost", async () => {
    state.create.mockRejectedValueOnce(
      new ApiError(409, "conflict", "Your plan covers 25 people."),
    );
    mount();
    await toCheck();
    await go("Add employee");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your plan covers 25 people.",
    );
    expect(screen.getByText("Tobi Adeyemi")).toBeInTheDocument();

    /* And the same press again sends the same person. */
    await go("Add employee");
    expect(
      await screen.findByRole("heading", { name: "Tobi Adeyemi is added" }),
    ).toBeInTheDocument();
    expect(state.create.mock.calls[1]).toEqual(state.create.mock.calls[0]);
  });

  it("about one field goes to that field, wherever it is", async () => {
    state.create.mockRejectedValueOnce(
      new ApiError(422, "unprocessable", "Some details were not accepted.", [
        { field: "nin", message: "Somebody else has that NIN." },
      ]),
    );
    mount();
    await toCheck();
    await go("Add employee");
    expect(
      await screen.findByText("Somebody else has that NIN."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "More about them" }),
    ).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(field(/^NIN/)).toHaveFocus());
    expect(field(/^First name/)).toHaveValue("Tobi");
  });

  it("about something with no field here is still said", async () => {
    state.create.mockRejectedValueOnce(
      new ApiError(422, "unprocessable", "Some details were not accepted.", [
        { field: "managerId", message: "That manager has left the company." },
      ]),
    );
    mount();
    await toCheck();
    await go("Add employee");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That manager has left the company.",
    );
    expect(
      screen.getByRole("button", { name: "Add employee" }),
    ).toBeInTheDocument();
  });
});

describe("once they are added", () => {
  it("offers their bank account first when there is none", async () => {
    mount();
    await toCheck();
    await go("Add employee");
    expect(
      await screen.findByRole("link", { name: "Add their bank account" }),
    ).toHaveAttribute("href", "/people/e-new?tab=pay&field=bankAccount");
    expect(screen.queryByRole("link", { name: /record/ })).toBeNull();
    /* No address, so not a word about an invitation. */
    expect(screen.queryByText(/invit/i)).toBeNull();
  });

  it("offers their record when payroll has what it needs", async () => {
    mount();
    await who();
    await go("Continue");
    await job();
    await go("Continue");
    await userEvent.type(field(/^Account number/), "0123456789");
    await go("Continue");
    await go("Add employee");
    expect(
      await screen.findByRole("link", { name: "Open Tobi’s record" }),
    ).toHaveAttribute("href", "/people/e-new");
    expect(
      screen.queryByRole("link", { name: "Add their bank account" }),
    ).toBeNull();
  });

  it("says where the invitation went when the server sent it", async () => {
    state.create.mockResolvedValue({
      id: "e-new",
      invited: { ...NOBODY, sent: 1 },
    });
    mount();
    await toCheck({ email: "tobi@example.com" });
    await go("Add and invite");
    expect(
      await screen.findByText(
        "Their invitation is on its way to tobi@example.com.",
      ),
    ).toBeInTheDocument();
  });

  it("says in the server's words when it was not sent", async () => {
    const why = "Nobody was emailed an invitation: this account cannot.";
    state.create.mockResolvedValue({
      id: "e-new",
      invited: { ...NOBODY, skippedEntirely: why },
    });
    mount();
    await toCheck({ email: "tobi@example.com" });
    await go("Add and invite");
    expect(await screen.findByText(why)).toBeInTheDocument();
    expect(screen.queryByText(/on its way/)).toBeNull();
  });

  it("does not say it went when the server did not say", async () => {
    mount();
    await toCheck({ email: "tobi@example.com" });
    await go("Add and invite");
    await screen.findByRole("heading", { name: "Tobi Adeyemi is added" });
    expect(screen.queryByText(/on its way/)).toBeNull();
  });

  it("starts the next one from a blank first step", async () => {
    mount();
    await toCheck();
    await go("Add employee");
    await userEvent.click(
      await screen.findByRole("button", { name: "Add another" }),
    );
    expect(field(/^First name/)).toHaveValue("");
    expect(field(/^Last name/)).toHaveValue("");
  });
});
