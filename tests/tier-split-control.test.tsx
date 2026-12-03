import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiTierSplit, ApiTierSplits } from "@/lib/api/appraiser-tiers";
import {
  IDS,
  THIRTY_THIRTY_FORTY,
  splitsView,
} from "./appraiser-tiers-fixtures";

/**
 * How one section's score is split across the tiers: one button that says it, and a dialog to change it.
 *
 * Nothing is drawn until the company's splits are read, and nothing for a server that has none. The sum is said in
 * the server's own words while somebody types, the server's refusal is shown where the choice is made with what was
 * typed still there, and the dialog is a new form every time it opens.
 */

const save =
  vi.fn<(id: string, split: ApiTierSplit | null) => Promise<unknown>>();
let view: ApiTierSplits | null = splitsView();
vi.mock("@/lib/store/appraiser-tiers", async (original) => ({
  ...(await original<typeof import("@/lib/store/appraiser-tiers")>()),
  useTierSplits: () => ({
    view,
    loading: view === null,
    predates: false,
    error: null,
    connected: true,
    reload: vi.fn(),
    sectionOf: (id: string) =>
      view?.sections.find((one) => one.sectionId === id) ?? null,
    anySplit:
      view === null ? null : view.sections.some((one) => one.split !== null),
    save,
  }),
}));

import {
  TierSplitControl,
  TierSplitRow,
} from "@/components/performance/tier-split-control";

const mount = (sectionId = IDS.behaviour, name = "Behavioural competency") =>
  render(
    <ToastProvider>
      <TierSplitControl sectionId={sectionId} name={name} />
    </ToastProvider>,
  );

/* The help icon beside the button is named "About appraiser tiers for ...", so the button is the one whose name
   begins with the words on it, not with About. */
const open = async (name: RegExp) => {
  const button = screen
    .getAllByRole("button", { name })
    .find((one) => !/^About/.test(one.getAttribute("aria-label") ?? ""));
  if (button === undefined) throw new Error(`no button named ${String(name)}`);
  await userEvent.click(button);
  return screen.getByRole("dialog");
};

beforeEach(() => {
  vi.clearAllMocks();
  view = splitsView();
  save.mockResolvedValue({});
});

describe("what the button says", () => {
  it("says the split in the fixed order, and is named for the section it is on", () => {
    mount();
    expect(
      screen.getByRole("button", {
        name: "Manager 30%, Team lead 30% and Management 40%, appraiser tiers for Behavioural competency",
      }),
    ).toHaveTextContent("Manager 30%, Team lead 30% and Management 40%");
  });

  it("says Not split for a section with none", () => {
    mount(IDS.core, "Core competency");
    expect(
      screen.getByRole("button", {
        name: "Not split, appraiser tiers for Core competency",
      }),
    ).toBeInTheDocument();
  });

  it("explains, behind the info icon, that a tier nobody answered counts for nothing and its share is spread", async () => {
    mount();
    await userEvent.click(
      screen.getByRole("button", {
        name: "About appraiser tiers for Behavioural competency",
      }),
    );
    expect(
      screen.getByText(
        /counts for nothing and its share is spread over the others/,
      ),
    ).toBeInTheDocument();
  });

  it("says a section the manager is not asked about has no tiers, with no button", () => {
    mount(IDS.selfOnly, "Self only");
    expect(
      screen.getByText("Not asked of the manager, so it has no tiers."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is plain words with the reason beside them for somebody who may not change settings", () => {
    view = splitsView({ editable: false });
    mount();
    expect(
      screen.getByText("Manager 30%, Team lead 30% and Management 40%"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Changing it needs permission to manage settings."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /appraiser tiers for/ }),
    ).toBeNull();
  });

  it("draws nothing until the splits have been read, and nothing for a section the server did not list", () => {
    view = null;
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
    view = splitsView();
    const other = mount("00000000-0000-4000-8000-000000000000", "Gone");
    expect(other.container).toBeEmptyDOMElement();
  });

  it("draws a labelled row of a section's settings, and no label at all where it has nothing to say", () => {
    view = null;
    const none = render(
      <TierSplitRow sectionId={IDS.behaviour} name="Behavioural competency" />,
    );
    expect(none.container).toBeEmptyDOMElement();
    view = splitsView();
    render(
      <ToastProvider>
        <TierSplitRow sectionId={IDS.core} name="Core competency" />
      </ToastProvider>,
    );
    expect(screen.getByText("Appraiser tiers")).toBeInTheDocument();
  });
});

describe("the button on a phone", () => {
  it("may wrap and may not be wider than its row, because the words are the split itself", () => {
    mount(IDS.core, "Core competency");
    const button = screen
      .getAllByRole("button", { name: /appraiser tiers for Core/ })
      .find((one) => !/^About/.test(one.getAttribute("aria-label") ?? ""));
    expect(button?.className).toMatch(/\bwhitespace-normal\b/);
    expect(button?.className).toMatch(/\bmax-w-full\b/);
    expect(button?.className).toMatch(/\bh-auto\b/);
  });
});

describe("the dialog", () => {
  it("opens on the split as it is, with each tier's share", async () => {
    mount();
    const dialog = await open(/appraiser tiers for Behavioural/);
    expect(
      within(dialog).getByRole("checkbox", { name: "Manager" }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole("checkbox", { name: "Team lead" }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole("checkbox", { name: "Management" }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole("spinbutton", { name: "Share for Manager" }),
    ).toHaveValue(30);
    expect(
      within(dialog).getByRole("spinbutton", { name: "Share for Management" }),
    ).toHaveValue(40);
    expect(within(dialog).getByText("Total 100%")).toBeInTheDocument();
    /* Nothing has changed, so there is nothing to save. */
    expect(
      within(dialog).getByRole("button", { name: "Save split" }),
    ).toBeDisabled();
  });

  it("says the total in the server's words while somebody types, and keeps Save shut until it makes 100%", async () => {
    mount();
    const dialog = await open(/appraiser tiers for Behavioural/);
    const management = within(dialog).getByRole("spinbutton", {
      name: "Share for Management",
    });
    await userEvent.clear(management);
    await userEvent.type(management, "30");
    expect(within(dialog).getByText("Total 90%")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "The tiers add up to 90%. They have to make 100% exactly, so a score can be explained. Add 10%.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Save split" }),
    ).toBeDisabled();
    await userEvent.clear(management);
    await userEvent.type(management, "50");
    expect(
      within(dialog).getByText(
        "The tiers add up to 110%. They have to make 100% exactly, so a score can be explained. Take off 10%.",
      ),
    ).toBeInTheDocument();
  });

  it("sends the whole split in basis points, and closes when it went in", async () => {
    mount(IDS.core, "Core competency");
    const dialog = await open(/appraiser tiers for Core/);
    await userEvent.click(
      within(dialog).getByRole("checkbox", { name: "Manager" }),
    );
    await userEvent.click(
      within(dialog).getByRole("checkbox", { name: "Management" }),
    );
    await userEvent.type(
      within(dialog).getByRole("spinbutton", { name: "Share for Manager" }),
      "60",
    );
    await userEvent.type(
      within(dialog).getByRole("spinbutton", { name: "Share for Management" }),
      "40",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save split" }),
    );
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(IDS.core, {
        MANAGER: 6000,
        MANAGEMENT: 4000,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("splits the share evenly across the tiers kept, to the last basis point", async () => {
    mount(IDS.core, "Core competency");
    const dialog = await open(/appraiser tiers for Core/);
    for (const name of ["Manager", "Team lead", "Management"]) {
      await userEvent.click(within(dialog).getByRole("checkbox", { name }));
    }
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Split evenly" }),
    );
    expect(within(dialog).getByText("Total 100%")).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save split" }),
    );
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(IDS.core, {
        MANAGER: 3334,
        TEAM_LEAD: 3333,
        MANAGEMENT: 3333,
      }),
    );
  });

  it("shows the server's refusal in the dialog, which stays open with what was typed", async () => {
    save.mockRejectedValue(
      new Error(
        "Core competency is not asked of the manager, so its score has no tiers of appraiser.",
      ),
    );
    mount(IDS.core, "Core competency");
    const dialog = await open(/appraiser tiers for Core/);
    await userEvent.click(
      within(dialog).getByRole("checkbox", { name: "Manager" }),
    );
    await userEvent.type(
      within(dialog).getByRole("spinbutton", { name: "Share for Manager" }),
      "100",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save split" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Core competency is not asked of the manager, so its score has no tiers of appraiser.",
    );
    expect(
      within(dialog).getByRole("spinbutton", { name: "Share for Manager" }),
    ).toHaveValue(100);
  });

  it("removes the split with one press, said as removing it", async () => {
    mount();
    const dialog = await open(/appraiser tiers for Behavioural/);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove split" }),
    );
    await waitFor(() => expect(save).toHaveBeenCalledWith(IDS.behaviour, null));
  });

  it("has no Remove for a section with no split", async () => {
    mount(IDS.core, "Core competency");
    const dialog = await open(/appraiser tiers for Core/);
    expect(
      within(dialog).queryByRole("button", { name: "Remove split" }),
    ).toBeNull();
    expect(
      within(dialog).getByRole("button", { name: "Save split" }),
    ).toBeDisabled();
  });

  it("is a new form every time it opens: what was typed for one opening is gone the next", async () => {
    mount();
    let dialog = await open(/appraiser tiers for Behavioural/);
    const manager = within(dialog).getByRole("spinbutton", {
      name: "Share for Manager",
    });
    await userEvent.clear(manager);
    await userEvent.type(manager, "99");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    dialog = await open(/appraiser tiers for Behavioural/);
    expect(
      within(dialog).getByRole("spinbutton", { name: "Share for Manager" }),
    ).toHaveValue(30);
    expect(THIRTY_THIRTY_FORTY.MANAGER).toBe(3000);
  });

  it("will not accept a box that is not a share as a zero: Save stays shut until it is one", async () => {
    mount();
    const dialog = await open(/appraiser tiers for Behavioural/);
    await userEvent.clear(
      within(dialog).getByRole("spinbutton", { name: "Share for Manager" }),
    );
    expect(
      within(dialog).getByRole("button", { name: "Save split" }),
    ).toBeDisabled();
    expect(within(dialog).queryByText(/The tiers add up to/)).toBeNull();
  });
});
