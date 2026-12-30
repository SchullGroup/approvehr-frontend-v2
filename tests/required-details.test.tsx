import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Employee } from "@/lib/types";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * My profile with details HR requires.
 *
 * Pinned here: religion is a choice on My profile; a section missing a required
 * detail offers "Fill in" and says which one; saving it blank is stopped under
 * the field; and saving takes the person on to the next section that needs them.
 */

const store = vi.hoisted(() => ({
  required: new Set<string>(),
  save: vi.fn(),
}));

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, isLoading: false }),
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/store/my-record", () => ({
  SELF_SERVICE_OFFLINE: "Offline.",
  useMyPendingChanges: () => ({
    changes: [],
    loading: false,
    error: null,
    editable: true,
    reload: vi.fn(),
  }),
  useMyRecordMutations: () => ({ save: store.save, editable: true }),
  useMyRequiredDetails: () => ({
    required: store.required,
    missing: [],
    reload: vi.fn(),
  }),
}));

const { MyDetails } = await import("@/app/(app)/profile/my-details");

const me = {
  id: "emp-1",
  firstName: "Ngozi",
  lastName: "Eze",
  phone: "08030000000",
  religion: null,
} as unknown as Employee;

beforeEach(() => {
  store.required = new Set<string>();
  store.save.mockReset();
  store.save.mockResolvedValue({
    ok: true,
    outcome: { applied: ["religion"], pending: [], refused: [] },
  });
});

const religionSelect = () => screen.getByRole("combobox", { name: /Religion/ });
const press = (name: string) =>
  userEvent.setup().click(screen.getByRole("button", { name }));

describe("religion and required details on My profile", () => {
  it("shows what is on the record without opening anything", () => {
    renderInToasts(<MyDetails me={me} only="immediate" />);
    expect(screen.getByText("08030000000")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("offers religion as a choice and sends only that", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyDetails me={me} only="immediate" />);
    await press("Edit about you");
    await user.selectOptions(religionSelect(), "Islam");
    await press("Save");
    expect(store.save).toHaveBeenCalledWith({ religion: "Islam" });
    /* Back to reading, with the new answer on the page. */
    expect(await screen.findByText("Islam")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("names a required detail that is blank, and will not save without it", async () => {
    store.required = new Set(["religion"]);
    const user = userEvent.setup();
    renderInToasts(<MyDetails me={me} only="immediate" />);

    expect(screen.getByText("Your company needs this")).toBeInTheDocument();
    /* Another section is not held up by it. */
    expect(screen.getByRole("button", { name: "Edit contact" })).toBeEnabled();

    await press("Fill in about you");
    await press("Save");
    expect(store.save).not.toHaveBeenCalled();
    expect(religionSelect()).toHaveAttribute("aria-invalid", "true");

    await user.selectOptions(religionSelect(), "Christianity");
    await press("Save");
    expect(store.save).toHaveBeenCalledWith({ religion: "Christianity" });
  });

  it("goes on to the next section the company is waiting for", async () => {
    store.required = new Set(["religion", "nextOfKinName"]);
    const user = userEvent.setup();
    renderInToasts(<MyDetails me={me} only="immediate" />);
    await press("Fill in about you");
    await user.selectOptions(religionSelect(), "Islam");
    await press("Save");
    expect(
      await screen.findByRole("textbox", { name: /Name/ }),
    ).toBeInTheDocument();
  });
});
