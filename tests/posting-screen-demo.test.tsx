import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";

/**
 * An advert in a demo workspace: no API, so the form lives in this browser, and says
 * so. It is worked on from its job's page. The share links, the builder, the preview
 * and the guard against leaving with unsaved work all work against the seeded adverts.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/hiring/requisitions/req-01",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => true, loading: false }),
  useCan: () => true,
}));

const ID = "demo-advert-req-01";

const { JobScreen } =
  await import("@/app/(app)/hiring/requisitions/[id]/job-screen");
const { PostingScreen } =
  await import("@/app/(app)/hiring/postings/[id]/posting-screen");

const mount = (job = "req-01", search = "?tab=advert&part=form") => {
  window.history.replaceState(null, "", `/hiring/requisitions/${job}${search}`);
  return render(
    <ToastProvider>
      <JobScreen id={job} />
    </ToastProvider>,
  );
};

afterEach(() => window.history.replaceState(null, "", "/"));

const rows = () => screen.getAllByTestId("form-question");
const words = () =>
  rows().map(
    (row) => within(row).getAllByRole("button")[1]?.firstChild?.textContent,
  );
const save = () => screen.queryByRole("button", { name: "Save" });

type User = ReturnType<typeof userEvent.setup>;

async function menu(user: User, position: number, item: string) {
  await user.click(
    within(rows()[position - 1]!).getByRole("button", { name: /^Actions for/ }),
  );
  await user.click(screen.getByRole("menuitem", { name: item }));
}

async function open(user: User, position: number) {
  await user.click(within(rows()[position - 1]!).getAllByRole("button")[1]!);
  return within(screen.getByRole("dialog"));
}

describe("the advert", () => {
  it("says it is demo data, and keeps the form in this browser", async () => {
    mount();
    expect(
      screen.getByRole("heading", {
        name: "Senior Backend Engineer",
        level: 1,
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Demo data, this browser only. Nothing here is published.",
      ),
    ).toBeInTheDocument();
  });

  it("says an advert that is not there is not there", async () => {
    render(
      <ToastProvider>
        <PostingScreen id="no-such-advert" initialPart={null} />
      </ToastProvider>,
    );
    expect(
      await screen.findByText("That advert is not here"),
    ).toBeInTheDocument();
  });

  it("has a preview as an applicant", async () => {
    const user = userEvent.setup();
    mount("req-01", "?tab=advert");
    await user.click(
      await screen.findByRole("button", { name: "More for this advert" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Preview as an applicant" }),
    ).toHaveAttribute("href", `/hiring/postings/${ID}/preview`);
  });
});

describe("the links to share", () => {
  const share = async () => {
    const user = userEvent.setup();
    mount("req-01", "");
    await user.click(await screen.findByRole("button", { name: "Share job" }));
    await screen.findByRole("dialog", { name: "Share this job" });
    return user;
  };
  it("copies a tagged link for every place, each ending ?src=<place>, and says it has", async () => {
    const user = await share();
    const rows = await screen.findAllByTestId("share-link");
    const tagged = [
      "careers-page",
      "linkedin",
      "x",
      "whatsapp",
      "facebook",
      "email",
    ];
    expect(rows).toHaveLength(tagged.length);
    for (const [i, channel] of tagged.entries()) {
      const copy = within(rows[i]!).getByRole("button", { name: /^Copy the/ });
      await user.click(copy);
      const copied = await navigator.clipboard.readText();
      expect(rows[i]?.querySelector("p.tabular")).toHaveTextContent(copied);
      expect(copied).toMatch(
        new RegExp(
          `/careers/schull-technologies/senior-backend-engineer\\?src=${channel}$`,
        ),
      );
      expect(copy).toHaveTextContent("Copied");
    }
  });

  it("shows the link to select when the browser will not let the page copy", async () => {
    const user = await share();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
    });
    await user.click(
      screen.getByRole("button", { name: "Copy the LinkedIn link" }),
    );
    expect(
      await screen.findByText(/Your browser would not copy it/),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/\?src=linkedin$/);
  });

  it("adds a link for another place by name, tidied, and refuses a blank one", async () => {
    const user = await share();
    await user.type(screen.getByLabelText("Another place"), "Campus Group!");
    await user.click(screen.getByRole("button", { name: "Add a link" }));
    const links = screen.getAllByTestId("share-link");
    expect(links).toHaveLength(7);
    expect(links[6]?.textContent).toMatch(/campus-group/);
    expect(links[6]?.querySelector("p.tabular")?.textContent).toMatch(
      /\?src=campus-group$/,
    );

    await user.type(screen.getByLabelText("Another place"), "   ");
    await user.click(screen.getByRole("button", { name: "Add a link" }));
    expect(
      screen.getByText("Name the place, like jobberman or campus."),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId("share-link")).toHaveLength(7);
  });
});

describe("the form, edited and saved in this browser", () => {
  it("loads the seeded questions in order", async () => {
    mount();
    await screen.findAllByTestId("form-question");
    expect(words()).toEqual([
      "Do you have the right to work in Nigeria?",
      "How many years have you worked in this field?",
      "How soon could you start?",
      "Why do you want this job?",
      "A link to your work or your LinkedIn profile",
    ]);
  });

  it("offers Save and Discard only once something has changed, and Save clears them", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    expect(save()).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Discard" }),
    ).not.toBeInTheDocument();

    await menu(user, 2, "Move up");
    await user.click(save()!);
    await waitFor(() => expect(save()).not.toBeInTheDocument());
    expect(words()[0]).toBe("How many years have you worked in this field?");
    expect(
      await screen.findByText("Form saved in this browser"),
    ).toBeInTheDocument();
  });

  it("will not put an unfinished question on the form, and marks its box", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    const before = words()[0];
    const pop = await open(user, 1);
    const box = pop.getByLabelText(/^Question/);
    await user.clear(box);
    await user.click(pop.getByRole("button", { name: "Done" }));
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription("Write the question.");
    await user.click(pop.getByRole("button", { name: "Cancel" }));
    expect(words()[0]).toBe(before);
    expect(save()).not.toBeInTheDocument();
  });

  it("throws changes away on Discard, after asking, and leaves no Undo behind", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    await menu(user, 1, "Delete question");
    expect(rows()).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Discard" }));
    await user.click(
      await screen.findByRole("button", { name: "Discard changes" }),
    );
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(save()).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Undo" }),
    ).not.toBeInTheDocument();
  });

  it("shows an applicant's view beside the editor that changes as the editor does", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    const preview = within(screen.getByTestId("form-preview"));
    expect(preview.getByText("Why do you want this job?")).toBeInTheDocument();
    expect(preview.getByTestId("q-demo-q-why-count")).toHaveTextContent(
      "0 of 120 words",
    );

    const pop = await open(user, 4);
    const limit = pop.getByLabelText(/^Word limit/);
    await user.clear(limit);
    await user.type(limit, "60");
    await user.click(pop.getByRole("button", { name: "Done" }));
    expect(preview.getByTestId("q-demo-q-why-count")).toHaveTextContent(
      "0 of 60 words",
    );
  });
});

describe("leaving with unsaved work", () => {
  const leave = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("asks the browser to confirm only while there is something to lose", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    expect(leave()).toBe(false);

    await menu(user, 2, "Move up");
    expect(leave()).toBe(true);

    await user.click(save()!);
    await waitFor(() => expect(leave()).toBe(false));
  });

  it("stops a click on a link inside the app unless the person confirms", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm");
    mount();
    await screen.findAllByTestId("form-question");
    await menu(user, 2, "Move up");

    const link = screen.getByRole("link", { name: "Back to Jobs" });
    let navigated = 0;
    link.addEventListener("click", (event) => {
      if (!event.defaultPrevented) navigated += 1;
      event.preventDefault();
    });

    confirm.mockReturnValueOnce(false);
    await user.click(link);
    expect(confirm).toHaveBeenCalledWith(
      "You have unsaved changes. Leave without saving them?",
    );
    expect(navigated).toBe(0);

    confirm.mockReturnValueOnce(true);
    await user.click(link);
    expect(navigated).toBe(1);
    confirm.mockRestore();
  });

  it.each([
    ["the way back to the advert", "button", "Advert"],
    ["another tab of the job", "tab", "Candidates"],
  ])("asks before %s too, which is no link", async (_door, role, name) => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm");
    mount();
    await screen.findAllByTestId("form-question");
    await menu(user, 2, "Move up");

    confirm.mockReturnValueOnce(false);
    await user.click(screen.getByRole(role, { name }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(save()).toBeInTheDocument();

    confirm.mockReturnValueOnce(true);
    await user.click(screen.getByRole(role, { name }));
    expect(screen.queryAllByTestId("form-question")).toHaveLength(0);

    /* Nothing is held any more, so nothing asks again. */
    await user.click(screen.getByRole("tab", { name: "Settings" }));
    expect(confirm).toHaveBeenCalledTimes(2);
    confirm.mockRestore();
  });

  it("does not stop a click on a link when nothing is unsaved", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm");
    mount();
    await screen.findAllByTestId("form-question");
    const link = screen.getByRole("link", { name: "Back to Jobs" });
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
    await act(async () => {});
  });
});
