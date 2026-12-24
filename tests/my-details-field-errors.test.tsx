/**
 * U61 (SELF-14), web part: a refused save on My profile said only "That did
 * not save. Some fields are not valid." in a toast, and the field showed
 * nothing, so a person could not tell which box was wrong. The API's own
 * message now goes under the field it names.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Employee } from "@/lib/types";
import { ApiError } from "@/lib/api/client";
import { renderInToasts } from "./pipeline-workspace-helpers";

const store = vi.hoisted(() => ({ save: vi.fn() }));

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
    required: new Set<string>(),
    missing: [],
    reload: vi.fn(),
  }),
}));

const { MyDetails } = await import("@/app/(app)/profile/my-details");

const me = {
  id: "emp-1",
  firstName: "Chidi",
  lastName: "Nwosu",
  phone: "08030000000",
} as unknown as Employee;

beforeEach(() => {
  store.save.mockReset();
  store.save.mockResolvedValue({
    ok: false,
    error: new ApiError(422, "validation", "Some fields are not valid.", [
      { field: "phone", message: "Enter a Nigerian phone number." },
    ]),
  });
});

describe("a refused save on My profile", () => {
  it("puts the API's message under the field it names", async () => {
    const user = userEvent.setup();
    renderInToasts(<MyDetails me={me} only="immediate" />);
    await user.click(screen.getByRole("button", { name: "Edit contact" }));
    const phone = screen.getByLabelText("Phone");
    await user.clear(phone);
    await user.type(phone, "call me maybe");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Enter a Nigerian phone number."),
    ).toBeInTheDocument();
    expect(phone).toHaveAttribute("aria-invalid", "true");
  });
});

describe("a yearly rent declared on My profile", () => {
  const edit = async () => {
    const user = userEvent.setup();
    renderInToasts(
      <MyDetails
        me={{ ...me, annualRentKobo: 60_000_000 } as unknown as Employee}
        only="approval"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Edit rent relief" }));
    return { user, rent: screen.getByLabelText("Yearly rent") };
  };

  it("is typed in naira and sent in kobo", async () => {
    store.save.mockResolvedValue({
      ok: true,
      outcome: { applied: [], pending: [], refused: [] },
    });
    const { user, rent } = await edit();
    expect(rent).toHaveValue("600000");
    await user.clear(rent);
    await user.type(rent, "₦850,000");
    await user.click(screen.getByRole("button", { name: /^Send|^Save/ }));
    expect(store.save).toHaveBeenCalledWith(
      expect.objectContaining({ annualRentKobo: 85_000_000 }),
    );
  });

  it("says so under the box when it is not an amount, and sends nothing", async () => {
    const { user, rent } = await edit();
    await user.clear(rent);
    await user.type(rent, "about 600k");
    await user.click(screen.getByRole("button", { name: /^Send|^Save/ }));
    expect(
      screen.getByText("Type the amount in naira, like 600,000."),
    ).toBeInTheDocument();
    expect(store.save).not.toHaveBeenCalled();
  });
});

describe("what is already on the record", () => {
  it("shows next of kin that has been saved, from the object the record carries", () => {
    renderInToasts(
      <MyDetails
        me={
          {
            ...me,
            nextOfKin: {
              name: "Ngozi Nwosu",
              relationship: "Sister",
              phone: "08031112222",
            },
          } as unknown as Employee
        }
        only="immediate"
      />,
    );
    expect(screen.getByText("Ngozi Nwosu")).toBeInTheDocument();
    expect(screen.getByText("Sister")).toBeInTheDocument();
    expect(screen.getByText("08031112222")).toBeInTheDocument();
  });
});

describe("a personal email the server will not take", () => {
  it("says why under the box, not somewhere else", async () => {
    store.save.mockResolvedValue({
      ok: true,
      outcome: {
        applied: [],
        pending: [],
        refused: [
          {
            field: "personalEmail",
            reason: "That address is on somebody else's record.",
          },
        ],
      },
    });
    const user = userEvent.setup();
    renderInToasts(<MyDetails me={me} only="immediate" />);
    await user.click(screen.getByRole("button", { name: "Edit contact" }));
    const box = screen.getByLabelText("Personal email");
    await user.type(box, "ada@example.test");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("That address is on somebody else's record."),
    ).toBeInTheDocument();
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveValue("ada@example.test");
  });
});
