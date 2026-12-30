import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoHired } from "@/lib/hiring/hired/demo-store";
import { book, useBook } from "./hired-helpers";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * What happens when somebody accepts an offer.
 *
 * The person is always added to Hired. Whether their employee record is made in the same
 * moment is the company's choice, and Core HR decides whether that choice is possible.
 */

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({
    isConnected: false,
    isLoading: false,
    user: null,
    organization: undefined,
  }),
  useOrgTimezone: () => "Africa/Lagos",
}));
const permission = vi.hoisted(() => ({ manage: true }));
vi.mock("@/lib/permissions", () => ({
  useCan: () => permission.manage,
  usePermissions: () => ({ can: () => permission.manage, loading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/settings/accepted-offers",
  useSearchParams: () => new URLSearchParams(),
}));

const { AcceptedOffersScreen } =
  await import("@/app/(app)/hiring/settings/accepted-offers/accepted-offers-screen");

beforeEach(() => {
  permission.manage = true;
  useBook(book());
});

const choice = (name: RegExp) =>
  screen.getByRole("radio", { name }) as HTMLInputElement;

const LIST = /^Add them to Hired$/;
const AT_ONCE = /make their employee record at once/;
const save = () => screen.findByRole("button", { name: "Save" });

describe("what happens when an offer is accepted", () => {
  it("offers two choices, each saying what it does, with the default chosen and nothing to save", async () => {
    renderInToasts(<AcceptedOffersScreen />);
    expect(await screen.findByRole("radio", { name: LIST })).toBeChecked();
    expect(choice(AT_ONCE)).not.toBeChecked();
    expect(
      screen.getByText(/You make their employee record from there/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("saves only on Save", async () => {
    const user = userEvent.setup();
    renderInToasts(<AcceptedOffersScreen />);
    await user.click(await screen.findByRole("radio", { name: AT_ONCE }));
    expect(demoHired.current().settings.onOfferAccepted).toBe(
      "HIRED_LIST_ONLY",
    );
    await user.click(await save());
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(demoHired.current().settings.onOfferAccepted).toBe(
      "CREATE_EMPLOYEE",
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Save" })).toBeNull(),
    );
  });

  it("discards a change without saving it", async () => {
    const user = userEvent.setup();
    renderInToasts(<AcceptedOffersScreen />);
    await user.click(await screen.findByRole("radio", { name: AT_ONCE }));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(choice(LIST)).toBeChecked();
    expect(demoHired.current().settings.onOfferAccepted).toBe(
      "HIRED_LIST_ONLY",
    );
  });
});

describe("a company whose accepted offers make the employee record", () => {
  it("sees that chosen, and can switch to Hired alone", async () => {
    const user = userEvent.setup();
    useBook(
      book({ settings: { onOfferAccepted: "CREATE_EMPLOYEE", coreHr: true } }),
    );
    renderInToasts(<AcceptedOffersScreen />);
    expect(await screen.findByRole("radio", { name: AT_ONCE })).toBeChecked();
    await user.click(choice(LIST));
    await user.click(await save());
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(demoHired.current().settings.onOfferAccepted).toBe(
      "HIRED_LIST_ONLY",
    );
  });

  it("is told what really happens when the plan has since lost Core HR", async () => {
    useBook(
      book({ settings: { onOfferAccepted: "CREATE_EMPLOYEE", coreHr: false } }),
    );
    renderInToasts(<AcceptedOffersScreen />);
    expect(
      await screen.findByText(
        "Your plan no longer includes Core HR, so for now people are only added to Hired.",
      ),
    ).toBeInTheDocument();
  });
});

describe("without Core HR", () => {
  it("turns the second choice off, with the reason beside it", async () => {
    useBook(
      book({ settings: { onOfferAccepted: "HIRED_LIST_ONLY", coreHr: false } }),
    );
    renderInToasts(<AcceptedOffersScreen />);
    expect(await screen.findByRole("radio", { name: LIST })).toBeChecked();
    expect(choice(AT_ONCE)).toBeDisabled();
    expect(
      screen.getByText(/Off for your company, because it does not use Core HR/),
    ).toBeInTheDocument();
  });
});

describe("who may change it", () => {
  it("is kept to whoever hires, and says why", async () => {
    permission.manage = false;
    renderInToasts(<AcceptedOffersScreen />);
    expect(
      await screen.findByText("You cannot change these"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});
