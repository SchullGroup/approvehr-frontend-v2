import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { HiredSettings } from "@/lib/hiring/hired/model";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * Where the API says whether each of the two choices is available, the screen follows it
 * and gives its reason: the API is the one that knows.
 */

vi.mock("@/lib/permissions", () => ({
  useCan: () => true,
  usePermissions: () => ({ can: () => true, loading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/hiring/settings/accepted-offers",
  useSearchParams: () => new URLSearchParams(),
}));

const current = vi.hoisted(() => ({ settings: null as unknown }));
vi.mock("@/lib/hiring/hired/use-hired", () => ({
  useHiredSettings: () => ({
    settings: current.settings as HiredSettings,
    loading: false,
    error: null,
    reload: () => undefined,
    save: async () => current.settings as HiredSettings,
  }),
}));

const { AcceptedOffersScreen } =
  await import("@/app/(app)/hiring/settings/accepted-offers/accepted-offers-screen");

const settings = (over: Partial<HiredSettings>): HiredSettings => ({
  onOfferAccepted: "HIRED_LIST_ONLY",
  effective: "HIRED_LIST_ONLY",
  coreHr: true,
  coreHrReason: null,
  canChange: true,
  options: [
    {
      value: "HIRED_LIST_ONLY",
      label: "Add them to the Hired list",
      description: "Nobody is made an employee when an offer is accepted.",
      available: true,
      unavailableReason: null,
    },
    {
      value: "CREATE_EMPLOYEE",
      label: "Also make their employee record straight away",
      description: "As accepting an offer always used to work.",
      available: true,
      unavailableReason: null,
    },
  ],
  ...over,
});

const AT_ONCE = /make their employee record at once/;

describe("the API's own choices", () => {
  it("are both open when the API says they are", async () => {
    current.settings = settings({});
    renderInToasts(<AcceptedOffersScreen />);
    for (const name of [/^Add them to Hired$/, AT_ONCE])
      expect(await screen.findByRole("radio", { name })).toBeEnabled();
  });

  it("turn an option off with the API's own reason, not the screen's", async () => {
    current.settings = settings({
      coreHr: false,
      coreHrReason: "Your plan does not include Core HR.",
      options: [
        {
          value: "HIRED_LIST_ONLY",
          label: "Add them to the Hired list",
          description: "Nobody is made an employee.",
          available: true,
          unavailableReason: null,
        },
        {
          value: "CREATE_EMPLOYEE",
          label: "Also make their employee record straight away",
          description: "As it always used to work.",
          available: false,
          unavailableReason:
            "Your plan does not include Core HR, so employee records cannot be made from here.",
        },
      ],
    });
    renderInToasts(<AcceptedOffersScreen />);
    const old = await screen.findByRole("radio", {
      name: AT_ONCE,
    });
    expect(old).toBeDisabled();
    expect(
      within(old.closest("div") as HTMLElement).getByText(
        /Your plan does not include Core HR, so employee records cannot be made from here\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Off for your company/)).not.toBeInTheDocument();
  });

  it("are not required: a server that sends none goes by whether there is Core HR", async () => {
    current.settings = settings({});
    (current.settings as HiredSettings).options = undefined as never;
    delete (current.settings as { options?: unknown }).options;
    renderInToasts(<AcceptedOffersScreen />);
    expect(
      await screen.findByRole("radio", {
        name: AT_ONCE,
      }),
    ).toBeEnabled();
  });
});
