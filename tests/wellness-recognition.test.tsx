import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiKudosReport } from "@/lib/api/wellness";
import type { PermissionKey } from "@/lib/permission-keys";
import { company, fakeDirectory } from "./employee-directory-fake";
import { kudos, paged } from "./wellness-fixtures";

/**
 * Recognition: thanks as sentences, public or private.
 *
 * The rules to hold are that a private kudos says so, that the person's own
 * lists read as "You thanked" and "thanked you", that Delete is in the menu
 * only where the API said the caller may delete, and that giving one sends the
 * private choice as it was made.
 *
 * Reporting is held to its own rules: the dialog says what happens before it
 * happens, "Reported" is said only once the API has answered, a route that is
 * not there or no connection is said calmly and claims nothing, and the
 * administrators' line about reports is there only for somebody who holds the
 * permission and whose list the API answered.
 */

const api = vi.hoisted(() => ({
  recognitions: vi.fn(),
  myRecognitions: vi.fn(),
  giveRecognition: vi.fn(),
  removeRecognition: vi.fn(),
  reportRecognition: vi.fn(),
  kudosReports: vi.fn(),
  resolveKudosReport: vi.fn(),
}));

vi.mock("@/lib/api/wellness", async (original) => ({
  ...(await original<typeof import("@/lib/api/wellness")>()),
  wellnessApi: api,
}));

vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({ isConnected: true, employeeId: "e-me" }),
  useOrgTimezone: () => "Africa/Lagos",
}));

let held = new Set<PermissionKey>();
vi.mock("@/lib/permissions", async (original) => ({
  ...(await original<typeof import("@/lib/permissions")>()),
  useCan: (permission: PermissionKey) => held.has(permission),
}));

/* The real search hook over a fake directory that answers as the API does, so
   what is pinned is the screen's own wiring: yourself is left out, and the
   person chosen is the one whose id goes to the API. */
const directory = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/api/endpoints", async (original) => ({
  ...(await original<typeof import("@/lib/api/endpoints")>()),
  employees: {
    ...(await original<typeof import("@/lib/api/endpoints")>()).employees,
    list: (...args: unknown[]) => directory.list(...args),
  },
}));

import { RecognitionScreen } from "@/app/(app)/wellness/recognition-screen";

beforeEach(() => {
  vi.resetAllMocks();
  held = new Set<PermissionKey>();
  api.recognitions.mockResolvedValue(paged([kudos()]));
  api.myRecognitions.mockResolvedValue(paged([]));
  api.kudosReports.mockResolvedValue(paged([]));
  directory.list.mockImplementation(
    fakeDirectory([
      { id: "e-me", firstName: "Me", lastName: "Myself", jobTitle: "Engineer" },
      { id: "e-ada", firstName: "Ada", lastName: "Obi", jobTitle: "Designer" },
      {
        id: "e-tunde",
        firstName: "Tunde",
        lastName: "Bello",
        jobTitle: "Analyst",
      },
    ]).list,
  );
});

const DIDNT_SAY = "Thank you for covering the Friday release.";

/** What is in the menu of one kudos, opened. Empty when it has no menu. */
const menuOf = async (message: string): Promise<string[]> => {
  const row = (await screen.findByText(message)).closest("li") as HTMLElement;
  const button = within(row).queryByRole("button", {
    name: /^Actions for the kudos/,
  });
  if (!button) return [];
  await userEvent.click(button);
  return screen.getAllByRole("menuitem").map((item) => item.textContent ?? "");
};
const pick = (item: string) =>
  userEvent.click(screen.getByRole("menuitem", { name: item }));

describe("the company feed", () => {
  it("reads as sentences, with a date", async () => {
    render(<RecognitionScreen />);

    expect(
      await screen.findByText("Thank you for covering the Friday release."),
    ).toBeInTheDocument();
    const row = screen.getByText(/thanked/).closest("li") as HTMLElement;
    expect(within(row).getByText("Ada Obi")).toBeInTheDocument();
    expect(within(row).getByText("Tunde Bello")).toBeInTheDocument();
    expect(within(row).getByText("20 Oct 2026")).toBeInTheDocument();
    expect(within(row).queryByText("Private")).not.toBeInTheDocument();
  });

  it("offers a delete only where the API says the caller may", async () => {
    api.recognitions.mockResolvedValue(
      paged([
        kudos({ id: "k1", canDelete: true, message: "Mine to delete." }),
        kudos({ id: "k2", canDelete: false, message: "Not mine." }),
      ]),
    );
    render(<RecognitionScreen />);

    expect(await menuOf("Mine to delete.")).toContain("Delete");
    await userEvent.keyboard("{Escape}");
    expect(await menuOf("Not mine.")).not.toContain("Delete");
  });

  it("deletes after asking, and takes the row away", async () => {
    api.recognitions.mockResolvedValue(paged([kudos({ canDelete: true })]));
    api.removeRecognition.mockResolvedValue({ id: "k1", deleted: true });
    render(<RecognitionScreen />);

    await menuOf("Thank you for covering the Friday release.");
    await pick("Delete");
    expect(api.removeRecognition).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/comes off the company feed/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(api.removeRecognition).toHaveBeenCalledWith("k1");
    await waitFor(() =>
      expect(
        screen.queryByText("Thank you for covering the Friday release."),
      ).not.toBeInTheDocument(),
    );
  });

  it("keeps the kudos, and says why in the dialog, when it could not be deleted", async () => {
    api.recognitions.mockResolvedValue(paged([kudos({ canDelete: true })]));
    api.removeRecognition.mockRejectedValue(
      new ApiError(403, "forbidden", "You cannot delete this one."),
    );
    render(<RecognitionScreen />);
    await menuOf(DIDNT_SAY);
    await pick("Delete");
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );

    expect(
      await within(dialog).findByText("You cannot delete this one."),
    ).toBeInTheDocument();
    expect(screen.getByText(DIDNT_SAY)).toBeInTheDocument();
  });

  it("says there is none, in a way that invites one, and says it did not load when it did not", async () => {
    api.recognitions.mockResolvedValue(paged([]));
    const { unmount } = render(<RecognitionScreen />);
    expect(await screen.findByText("No kudos yet")).toBeInTheDocument();
    unmount();

    api.recognitions.mockRejectedValue(new ApiError(500, "internal", "Broke."));
    render(<RecognitionScreen />);
    expect(
      await screen.findByText("The kudos did not load"),
    ).toBeInTheDocument();
    expect(screen.queryByText("No kudos yet")).not.toBeInTheDocument();
  });
});

describe("your own", () => {
  it("is one choice, and asks for the right direction", async () => {
    render(<RecognitionScreen />);
    await screen.findByText("Thank you for covering the Friday release.");

    await userEvent.click(screen.getByRole("radio", { name: "From you" }));

    await waitFor(() =>
      expect(api.myRecognitions).toHaveBeenCalledWith(
        expect.objectContaining({ direction: "given" }),
        expect.anything(),
      ),
    );
    expect(screen.getByRole("radio", { name: "From you" })).toBeChecked();
  });

  it("says You and you, and marks the private ones", async () => {
    api.myRecognitions.mockResolvedValue(
      paged([
        kudos({
          id: "k9",
          fromEmployeeId: "e-me",
          fromName: "Me Myself",
          toEmployeeId: "e-ada",
          toName: "Ada Obi",
          shared: false,
          message: "Just between us.",
        }),
        kudos({
          id: "k10",
          fromEmployeeId: "e-tunde",
          fromName: "Tunde Bello",
          toEmployeeId: "e-me",
          toName: "Me Myself",
          message: "Thanks for the review.",
        }),
      ]),
    );
    render(<RecognitionScreen />);
    await screen.findByText("Thank you for covering the Friday release.");
    await userEvent.click(screen.getByRole("radio", { name: "To you" }));

    const mine = (await screen.findByText("Just between us.")).closest(
      "li",
    ) as HTMLElement;
    expect(within(mine).getByText("You")).toBeInTheDocument();
    expect(within(mine).getByText("Private")).toBeInTheDocument();
    const received = screen
      .getByText("Thanks for the review.")
      .closest("li") as HTMLElement;
    expect(within(received).getByText("you")).toBeInTheDocument();
  });

  it("explains an empty list in its own words", async () => {
    render(<RecognitionScreen />);
    await screen.findByText("Thank you for covering the Friday release.");
    await userEvent.click(screen.getByRole("radio", { name: "To you" }));

    expect(
      await screen.findByText("Nobody has thanked you yet"),
    ).toBeInTheDocument();
  });
});

describe("giving kudos", () => {
  const open = async () => {
    render(<RecognitionScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: /Give kudos/ }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("combobox", { name: "Who" }),
    );
    await screen.findAllByRole("option");
    return dialog;
  };

  it("lists colleagues but not yourself", async () => {
    await open();
    const options = screen
      .getAllByRole("option")
      .map((el) => el.textContent ?? "");
    expect(options.some((text) => text.includes("Ada Obi"))).toBe(true);
    expect(options.some((text) => text.includes("Me Myself"))).toBe(false);
  });

  it("shares by default and sends exactly what was chosen", async () => {
    api.giveRecognition.mockResolvedValue(kudos());
    const dialog = await open();

    await userEvent.click(screen.getByRole("option", { name: /Ada Obi/ }));
    await userEvent.type(
      within(dialog).getByLabelText(/What for/),
      "Great demo",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send kudos" }),
    );

    expect(api.giveRecognition).toHaveBeenCalledWith({
      toEmployeeId: "e-ada",
      message: "Great demo",
      shared: true,
    });
  });

  it("sends it as private when the share switch is off, and names who can read it", async () => {
    api.giveRecognition.mockResolvedValue(kudos({ shared: false }));
    const dialog = await open();

    await userEvent.click(screen.getByRole("option", { name: /Tunde Bello/ }));
    /* The words follow the switch (UAT 23 Nov, U108): on to begin with. */
    expect(
      within(dialog).getByText("On: everyone in the company can read it."),
    ).toBeInTheDocument();
    await userEvent.type(
      within(dialog).getByLabelText(/What for/),
      "Quietly, thank you",
    );
    await userEvent.click(
      within(dialog).getByRole("switch", { name: "Share on the company feed" }),
    );
    expect(
      within(dialog).getByText("Off: only you and Tunde Bello can read it."),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send kudos" }),
    );

    expect(api.giveRecognition).toHaveBeenCalledWith({
      toEmployeeId: "e-tunde",
      message: "Quietly, thank you",
      shared: false,
    });
  });

  it("thanks a colleague who is past the first two hundred, found by typing her name", async () => {
    /* Four hundred and fifty people, and number 380 sorts after the page the
       picker used to read. She could not be thanked before. */
    directory.list.mockImplementation(
      fakeDirectory(
        company(450, {
          380: {
            id: "e-zainab",
            firstName: "Zainab",
            lastName: "Okafor",
            jobTitle: "Auditor",
          },
        }),
      ).list,
    );
    api.giveRecognition.mockResolvedValue(kudos());
    render(<RecognitionScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: /Give kudos/ }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(
      within(dialog).getByRole("combobox", { name: "Who" }),
      "Zainab Okafor",
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /Zainab Okafor/ }),
    );

    /* The list has since changed under her; she is still the one chosen. */
    expect(within(dialog).getByRole("combobox", { name: "Who" })).toHaveValue(
      "Zainab Okafor",
    );
    expect(
      within(dialog).getByText("On: everyone in the company can read it."),
    ).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/What for/), "Thanks");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send kudos" }),
    );

    expect(api.giveRecognition).toHaveBeenCalledWith({
      toEmployeeId: "e-zainab",
      message: "Thanks",
      shared: true,
    });
  });

  it("will not send without a person and some words", async () => {
    render(<RecognitionScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: /Give kudos/ }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send kudos" }),
    );
    expect(
      within(dialog).getByText("Choose who to thank."),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Say what for.")).toBeInTheDocument();
    expect(api.giveRecognition).not.toHaveBeenCalled();
  });

  it("shows the API's sentence when the daily limit is reached", async () => {
    api.giveRecognition.mockRejectedValue(
      new ApiError(
        422,
        "unprocessable",
        "You can recognise up to 10 people in a day. Try again tomorrow.",
        {
          reason: "daily_limit",
        },
      ),
    );
    const dialog = await open();
    await userEvent.click(screen.getByRole("option", { name: /Ada Obi/ }));
    await userEvent.type(within(dialog).getByLabelText(/What for/), "Thanks");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Send kudos" }),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /up to 10 people in a day/,
    );
  });
});

/* ------------------------------------------------------------------ report */

const renderWithToasts = () =>
  render(
    <ToastProvider>
      <RecognitionScreen />
    </ToastProvider>,
  );

const openReport = async () => {
  renderWithToasts();
  await menuOf(DIDNT_SAY);
  await pick("Report");
  return screen.findByRole("dialog");
};

describe("reporting a kudos", () => {
  it("is offered on a kudos somebody else gave, and not on one you gave", async () => {
    api.recognitions.mockResolvedValue(
      paged([
        kudos({ id: "k1", message: "From Ada." }),
        kudos({
          id: "k2",
          fromEmployeeId: "e-me",
          fromName: "Me Myself",
          message: "From me.",
          canDelete: true,
        }),
      ]),
    );
    render(<RecognitionScreen />);

    expect(await menuOf("From Ada.")).toEqual(["Report"]);
    await userEvent.keyboard("{Escape}");
    expect(await menuOf("From me.")).toEqual(["Delete"]);
  });

  it("says what it does before it does it, and sends nothing yet", async () => {
    const dialog = await openReport();

    expect(
      within(dialog).getByText(
        /This hides it from you and sends it to your company's administrators\./,
      ),
    ).toBeInTheDocument();
    /* What the administrators will see, in the same words as the policy. */
    expect(
      within(dialog).getByText(
        /what it says, who gave it, who it was for and that you reported it/,
      ),
    ).toBeInTheDocument();
    /* So the person can see which one they are reporting. */
    expect(within(dialog).getByText(DIDNT_SAY)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Why\? \(optional\)/)).toHaveAttribute(
      "maxlength",
      "500",
    );
    expect(api.reportRecognition).not.toHaveBeenCalled();
  });

  it("can be cancelled, and then nothing was sent and the kudos is still there", async () => {
    const dialog = await openReport();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );

    expect(api.reportRecognition).not.toHaveBeenCalled();
    expect(screen.getByText(DIDNT_SAY)).toBeInTheDocument();
  });

  it("sends the reason it was given, or none, and the kudos goes only once the API has answered", async () => {
    let answer!: () => void;
    api.reportRecognition.mockImplementation(
      () => new Promise<void>((resolve) => (answer = resolve)),
    );
    const dialog = await openReport();
    await userEvent.type(
      within(dialog).getByLabelText(/Why\? \(optional\)/),
      "Not kind",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Report" }),
    );

    expect(api.reportRecognition).toHaveBeenCalledWith("k1", "Not kind");
    /* Asked, not answered: nothing is claimed and nothing has gone. */
    expect(screen.queryByText("Reported")).not.toBeInTheDocument();
    expect(screen.getAllByText(DIDNT_SAY)).toHaveLength(2);

    answer();

    expect(await screen.findByText("Reported")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText(DIDNT_SAY)).not.toBeInTheDocument();
    /* Gone from the list, and the list was not asked again to find out. */
    expect(api.recognitions).toHaveBeenCalledTimes(1);
  });

  it("is fine with no reason", async () => {
    api.reportRecognition.mockResolvedValue(undefined);
    const dialog = await openReport();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Report" }),
    );

    await waitFor(() =>
      expect(api.reportRecognition).toHaveBeenCalledWith("k1", ""),
    );
    expect(await screen.findByText("Reported")).toBeInTheDocument();
  });

  it.each([
    ["the route is not there yet (404)", new ApiError(404, "not_found", "No.")],
    [
      "the server is down (502)",
      new ApiError(502, "http_error", "Something went wrong on our side."),
    ],
    [
      "there is no connection",
      new ApiError(0, "network_error", "The app cannot reach the server."),
    ],
  ])(
    "says so calmly when %s, keeps the kudos and claims nothing",
    async (_, error) => {
      api.reportRecognition.mockRejectedValue(error);
      const dialog = await openReport();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Report" }),
      );

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Reporting isn't available right now.",
      );
      expect(screen.queryByText("Reported")).not.toBeInTheDocument();
      expect(
        screen.queryByText(/has been sent|was sent/i),
      ).not.toBeInTheDocument();
      /* Still there to try again, and the kudos has not left the list. */
      expect(
        within(dialog).getByRole("button", { name: "Report" }),
      ).toBeEnabled();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Cancel" }),
      );
      expect(screen.getByText(DIDNT_SAY)).toBeInTheDocument();
    },
  );

  it("shows the API's own sentence when it refused for another reason", async () => {
    api.reportRecognition.mockRejectedValue(
      new ApiError(422, "unprocessable", "You have already reported this."),
    );
    const dialog = await openReport();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Report" }),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "You have already reported this.",
    );
    expect(screen.queryByText("Reported")).not.toBeInTheDocument();
  });

  it("is offered on the lists of your own, and the kudos leaves the one it was reported from", async () => {
    api.myRecognitions.mockResolvedValue(
      paged([
        kudos({ id: "k7", message: "Sent to me.", toEmployeeId: "e-me" }),
      ]),
    );
    api.reportRecognition.mockResolvedValue(undefined);
    renderWithToasts();
    await screen.findByText(DIDNT_SAY);
    await userEvent.click(screen.getByRole("radio", { name: "To you" }));
    await menuOf("Sent to me.");
    await pick("Report");
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Report",
      }),
    );

    await waitFor(() =>
      expect(api.reportRecognition).toHaveBeenCalledWith("k7", ""),
    );
    await waitFor(() =>
      expect(screen.queryByText("Sent to me.")).not.toBeInTheDocument(),
    );
    expect(
      await screen.findByText("Nobody has thanked you yet"),
    ).toBeInTheDocument();
  });
});

/* ----------------------------------------------------------------- reports */

const report = (over: Partial<ApiKudosReport> = {}): ApiKudosReport => ({
  id: "r1",
  createdAt: "2026-11-08T09:00:00.000Z",
  status: "OPEN",
  reason: null,
  recognition: {
    id: "k1",
    message: "A private message that was reported.",
    giver: { name: "Ada Obi" },
    recipient: { name: "Tunde Bello" },
    createdAt: "2026-11-07T09:00:00.000Z",
    removed: false,
  },
  reporter: { name: "Chidi Obi" },
  ...over,
});

/** The line over the list, which is there only while a report is open. */
const LINE = /have been reported|has been reported/;

const openReports = async () => {
  renderWithToasts();
  await userEvent.click(await screen.findByRole("button", { name: "Review" }));
  return screen.findByRole("dialog");
};

describe("the line about reports, for administrators", () => {
  it("is not there for somebody without the permission, who does not even ask", async () => {
    render(<RecognitionScreen />);
    await screen.findByText(DIDNT_SAY);

    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    expect(api.kudosReports).not.toHaveBeenCalled();
  });

  it("is there for somebody who holds it and whose list the API answered, with how many are open", async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    api.kudosReports.mockResolvedValue(paged([report(), report({ id: "r2" })]));
    render(<RecognitionScreen />);

    expect(
      await screen.findByText("2 kudos have been reported"),
    ).toBeInTheDocument();
    expect(api.kudosReports).toHaveBeenCalledWith(
      expect.objectContaining({ status: "OPEN" }),
      expect.anything(),
    );
    /* A count, and not the words: a private kudos is not read in passing. */
    expect(
      screen.queryByText("A private message that was reported."),
    ).not.toBeInTheDocument();
  });

  it("is not there when nothing is open", async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    render(<RecognitionScreen />);

    await screen.findByText(DIDNT_SAY);
    await waitFor(() => expect(api.kudosReports).toHaveBeenCalled());
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Review" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["refuses it", new ApiError(403, "forbidden", "Not yours.")],
    ["has no such route", new ApiError(404, "not_found", "No.")],
  ])(
    "is absent, not disabled, when the API %s even though the permission is held",
    async (_, error) => {
      held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
      api.kudosReports.mockRejectedValue(error);
      render(<RecognitionScreen />);

      await screen.findByText(DIDNT_SAY);
      await waitFor(() => expect(api.kudosReports).toHaveBeenCalled());
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();
      expect(screen.queryByText(/did not load/)).not.toBeInTheDocument();
    },
  );

  it("is not drawn while the answer is still on its way", async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    api.kudosReports.mockImplementation(() => new Promise(() => {}));
    render(<RecognitionScreen />);

    await screen.findByText(DIDNT_SAY);
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
  });

  it("says so when the list failed for some other reason, so it can be tried again", async () => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    api.kudosReports.mockRejectedValueOnce(
      new ApiError(500, "internal", "Broke."),
    );
    api.kudosReports.mockResolvedValue(paged([report()]));
    render(<RecognitionScreen />);

    expect(
      await screen.findByText("The reported kudos did not load"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("1 kudos has been reported"),
    ).toBeInTheDocument();
  });
});

describe("the open reports", () => {
  beforeEach(() => {
    held = new Set<PermissionKey>(["MANAGE_SETTINGS"]);
    api.kudosReports.mockResolvedValue(
      paged([
        report({ reason: "It was not meant kindly." }),
        report({
          id: "r2",
          reporter: { name: "Bola Eze" },
          recognition: {
            ...report().recognition,
            id: "k2",
            message: "The second one.",
          },
        }),
      ]),
    );
  });
  const press = (dialog: HTMLElement, name: string) =>
    userEvent.click(within(dialog).getByRole("button", { name }));

  it("shows one at a time: the words, who gave it, who it was for, who reported it and what they wrote", async () => {
    const dialog = await openReports();

    expect(dialog).toHaveTextContent("A private message that was reported.");
    expect(dialog).toHaveTextContent("Ada Obi thanked Tunde Bello, 7 Nov 2026");
    expect(dialog).toHaveTextContent("Reported by Chidi Obi on 8 Nov 2026");
    expect(dialog).toHaveTextContent("It was not meant kindly.");
    expect(dialog).toHaveTextContent("2 still to look at");
    expect(dialog).not.toHaveTextContent("The second one.");
  });

  it("says what each answer does before either is pressed", async () => {
    const dialog = await openReports();

    expect(dialog).toHaveTextContent(
      "Leave it and the kudos stays as it is, hidden only from the person who reported it.",
    );
    expect(dialog).toHaveTextContent(
      /deleted for everybody, the two people it was between included/,
    );
    expect(dialog).toHaveTextContent("Either way this report is closed.");
    expect(api.resolveKudosReport).not.toHaveBeenCalled();
  });

  it("removes only after asking, takes the kudos off the list behind, and goes on to the next", async () => {
    api.resolveKudosReport.mockResolvedValue(undefined);
    const dialog = await openReports();
    await press(dialog, "Remove it");

    expect(dialog).toHaveTextContent("Remove this kudos?");
    expect(dialog).toHaveTextContent(
      /deleted for everybody, the two people it was between included/,
    );
    expect(api.resolveKudosReport).not.toHaveBeenCalled();

    await press(dialog, "Remove kudos");

    expect(api.resolveKudosReport).toHaveBeenCalledWith("r1", "REMOVE");
    await waitFor(() => expect(dialog).toHaveTextContent("The second one."));
    expect(dialog).toHaveTextContent("Reported kudos");
    /* The feed drops it, and the count over it follows. */
    expect(screen.queryByText(DIDNT_SAY)).not.toBeInTheDocument();
    expect(screen.getByText("1 kudos has been reported")).toBeInTheDocument();
  });

  it("leaves one alone, and the kudos stays on the list", async () => {
    api.resolveKudosReport.mockResolvedValue(undefined);
    const dialog = await openReports();
    await press(dialog, "Leave it");

    expect(api.resolveKudosReport).toHaveBeenCalledWith("r1", "DISMISS");
    await waitFor(() => expect(dialog).toHaveTextContent("The second one."));
    expect(screen.getByText(DIDNT_SAY)).toBeInTheDocument();
    expect(api.recognitions).toHaveBeenCalledTimes(1);
  });

  it("closes by itself after the last one, and the line goes", async () => {
    api.kudosReports.mockResolvedValue(paged([report()]));
    api.resolveKudosReport.mockResolvedValue(undefined);
    const dialog = await openReports();
    await press(dialog, "Leave it");

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
  });

  it("puts one off for later without answering it", async () => {
    const dialog = await openReports();
    await press(dialog, "Later");

    expect(dialog).toHaveTextContent("The second one.");
    expect(dialog).toHaveTextContent("2 still to look at");
    await press(dialog, "Later");
    expect(dialog).toHaveTextContent("A private message that was reported.");
    expect(api.resolveKudosReport).not.toHaveBeenCalled();
  });

  it("does nothing when they go back instead of removing", async () => {
    const dialog = await openReports();
    await press(dialog, "Remove it");
    await press(dialog, "Go back");

    expect(api.resolveKudosReport).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent("A private message that was reported.");
    expect(
      within(dialog).getByRole("button", { name: "Leave it" }),
    ).toBeInTheDocument();
  });

  it("keeps the report, and says the API's sentence, when it did not work", async () => {
    api.resolveKudosReport.mockRejectedValue(
      new ApiError(403, "forbidden", "You cannot change this."),
    );
    const dialog = await openReports();
    await press(dialog, "Leave it");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "You cannot change this.",
    );
    expect(dialog).toHaveTextContent("A private message that was reported.");
    expect(dialog).toHaveTextContent("2 still to look at");
  });

  it("says another administrator may have got there first on a 404, and asks the list again", async () => {
    api.resolveKudosReport.mockRejectedValue(
      new ApiError(404, "not_found", "No."),
    );
    const dialog = await openReports();
    await press(dialog, "Remove it");
    await press(dialog, "Remove kudos");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /Somebody may have dealt with it already/,
    );
    await waitFor(() => expect(api.kudosReports).toHaveBeenCalledTimes(2));
  });

  it("shows the API's sentence and asks the list again when another administrator decided it differently (409)", async () => {
    api.resolveKudosReport.mockRejectedValue(
      new ApiError(409, "conflict", "This report was already decided."),
    );
    const dialog = await openReports();
    await press(dialog, "Remove it");
    await press(dialog, "Remove kudos");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This report was already decided.",
    );
    await waitFor(() => expect(api.kudosReports).toHaveBeenCalledTimes(2));
  });

  it("asks the list again when the kudos it removed was reported twice", async () => {
    api.kudosReports.mockResolvedValue(
      paged([report(), report({ id: "r2", reporter: { name: "Bola Eze" } })]),
    );
    api.resolveKudosReport.mockResolvedValue(undefined);
    const dialog = await openReports();
    await press(dialog, "Remove it");
    await press(dialog, "Remove kudos");

    await waitFor(() => expect(api.kudosReports).toHaveBeenCalledTimes(2));
  });

  it("a removed kudos arrives with its words and names null: it says so and can only be closed", async () => {
    api.kudosReports.mockResolvedValue(
      paged([
        report({
          recognition: {
            id: "k-gone",
            removed: true,
            message: null,
            giver: null,
            recipient: null,
            createdAt: null,
          },
        }),
      ]),
    );
    api.resolveKudosReport.mockResolvedValue(undefined);
    const dialog = await openReports();

    expect(dialog).toHaveTextContent(
      "This kudos was already removed, so its words and names are no longer kept.",
    );
    expect(
      within(dialog).queryByRole("button", { name: "Remove it" }),
    ).not.toBeInTheDocument();
    await press(dialog, "Close report");
    expect(api.resolveKudosReport).toHaveBeenCalledWith("r1", "DISMISS");
  });
});
