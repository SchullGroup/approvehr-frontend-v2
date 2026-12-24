import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiTierSplit } from "@/lib/api/appraiser-tiers";
import {
  IDS,
  THIRTY_THIRTY_FORTY,
  splitsView,
} from "./appraiser-tiers-fixtures";

/**
 * How one section's score is split across the tiers: the window it is changed in, opened from a section's menu
 * (what is offered there, and for which sections, is in sections-page.test).
 *
 * What is left to give out is said while somebody types, Save goes to what is wrong, the server's refusal is shown where the choice is made with what was
 * typed still there, and the dialog is a new form every time it opens.
 */

const save =
  vi.fn<(id: string, split: ApiTierSplit | null) => Promise<unknown>>();

import { TierSplitDialog } from "@/components/performance/tier-split-control";

/** A section and the way into its split, as the Sections page has it. */
function Subject({ sectionId, name }: { sectionId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const split =
    splitsView().sections.find((one) => one.sectionId === sectionId)?.split ??
    null;
  return (
    <>
      <button onClick={() => setOpen(true)}>appraiser tiers for {name}</button>
      <TierSplitDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Appraiser tiers for ${name}`}
        description="Each tier's share of this section's score."
        removeLabel="Remove split"
        split={split}
        onSave={async (value) => {
          try {
            await save(sectionId, value);
            setOpen(false);
            return null;
          } catch (reason) {
            return (reason as Error).message;
          }
        }}
      />
    </>
  );
}

const mount = (sectionId = IDS.behaviour, name = "Behavioural competency") =>
  render(<Subject sectionId={sectionId} name={name} />);

const open = async (name: RegExp) => {
  await userEvent.click(screen.getByRole("button", { name }));
  return screen.getByRole("dialog");
};

beforeEach(() => {
  vi.clearAllMocks();
  save.mockResolvedValue({});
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
    /* It adds up, so there is nothing to say. */
    expect(within(dialog).getByRole("status")).toBeEmptyDOMElement();
  });

  it("only closes when it is saved as it was", async () => {
    mount();
    const dialog = await open(/appraiser tiers for Behavioural/);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save split" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(save).not.toHaveBeenCalled();
  });

  it("says what is left to give out while somebody types, once, and Save goes to the shares and sends nothing", async () => {
    mount();
    const dialog = await open(/appraiser tiers for Behavioural/);
    const management = within(dialog).getByRole("spinbutton", {
      name: "Share for Management",
    });
    await userEvent.clear(management);
    await userEvent.type(management, "50");
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "10% too much",
    );
    await userEvent.clear(management);
    await userEvent.type(management, "30");
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "10% left to give out",
    );
    expect(within(dialog).queryByRole("alert")).toBeNull();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save split" }),
    );
    expect(within(dialog).queryByRole("alert")).toBeNull();
    await waitFor(() =>
      expect(
        within(dialog).getByRole("spinbutton", { name: "Share for Manager" }),
      ).toHaveFocus(),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("asks for a tier when none is ticked", async () => {
    mount(IDS.core, "Core competency");
    const dialog = await open(/appraiser tiers for Core/);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save split" }),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Choose at least one tier for the split",
    );
    expect(save).not.toHaveBeenCalled();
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
    expect(within(dialog).getByRole("status")).toBeEmptyDOMElement();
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

  it("will not accept a box that is not a share as a zero: Save marks it, goes to it and sends nothing", async () => {
    mount();
    const dialog = await open(/appraiser tiers for Behavioural/);
    const manager = within(dialog).getByRole("spinbutton", {
      name: "Share for Manager",
    });
    await userEvent.clear(manager);
    expect(manager).not.toBeInvalid();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save split" }),
    );
    expect(manager).toBeInvalid();
    await waitFor(() => expect(manager).toHaveFocus());
    expect(save).not.toHaveBeenCalled();
    expect(within(dialog).queryByText(/The tiers add up to/)).toBeNull();
  });
});
