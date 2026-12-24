import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiForm, ApiFormQuestion } from "@/lib/api/careers";

/**
 * An advert with no job, by its own address, against the API: the form it reads, the
 * body it writes, and what it does with a refusal. The API is the only fake; the screen
 * is real. An advert that has a job goes to the job's page.
 */

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/hiring/postings/post-1",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/api/client", async (original) => {
  const real = await original<typeof import("@/lib/api/client")>();
  return { ...real, tokens: { ...real.tokens, has: () => true } };
});

let canManage = true;
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => canManage, loading: false }),
  useCan: () => canManage,
}));

const getPosting = vi.fn();
const getForm = vi.fn();
const putForm = vi.fn();
const getSettings = vi.fn();
const shareLinks = vi.fn();

vi.mock("@/lib/api/careers", async (original) => {
  const real = await original<typeof import("@/lib/api/careers")>();
  return {
    ...real,
    careersApi: {
      ...real.careersApi,
      getPosting: (...a: unknown[]) => getPosting(...a),
      getForm: (...a: unknown[]) => getForm(...a),
      putForm: (...a: unknown[]) => putForm(...a),
      getSettings: (...a: unknown[]) => getSettings(...a),
      shareLinks: (...a: unknown[]) => shareLinks(...a),
    },
  };
});

const { PostingScreen } =
  await import("@/app/(app)/hiring/postings/[id]/posting-screen");

const Q1 = "0198c0de-0000-7000-8000-000000000001";
const Q2 = "0198c0de-0000-7000-8000-000000000002";
const NEW = "0198c0de-0000-7000-8000-000000000003";

const apiQ = (over: Partial<ApiFormQuestion> = {}): ApiFormQuestion => ({
  id: Q1,
  order: 0,
  kind: "YES_NO",
  label: "Right to work in Nigeria?",
  helpText: null,
  required: true,
  maxWords: null,
  minValue: null,
  maxValue: null,
  choices: null,
  knockout: { flagWhen: false },
  origin: null,
  answerCount: 7,
  ...over,
});

const form = (
  questions: ApiFormQuestion[] = [
    apiQ(),
    apiQ({
      id: Q2,
      kind: "SHORT_TEXT",
      label: "Job title",
      required: false,
      knockout: null,
      answerCount: 0,
    }),
  ],
): ApiForm => ({
  postingId: "post-1",
  formVersion: 4,
  applications: 7,
  settings: {
    phoneMode: "OPTIONAL",
    cvMode: "OPTIONAL",
    coverNoteMode: "OPTIONAL",
  },
  questions,
  limits: {
    maxQuestions: 20,
    maxFileQuestions: 3,
    maxChoices: 30,
    labelChars: 300,
    helpTextChars: 500,
    choiceLabelChars: 120,
    longTextMaxWords: 1000,
  },
  kinds: [],
});

const settings = (over: Record<string, unknown> = {}) => ({
  branding: {
    displayName: null,
    name: "Acme Ltd",
    companyName: "Acme Ltd",
    description: null,
    websiteUrl: null,
    accentColor: null,
    logoUrl: null,
  },
  contact: { replyToEmail: null },
  consent: {
    required: true,
    text: "We keep it.",
    customText: null,
    url: null,
    version: "default-1",
    isDefault: true,
    needsReview: true,
    reviewNote: null,
    standardText: "",
  },
  acknowledgement: { enabled: true, willSend: false, blockedBy: [] },
  search: { indexable: true },
  deployment: { fileUploads: true },
  ...over,
});

const posting = (over: Record<string, unknown> = {}) => ({
  id: "post-1",
  slug: "payroll-analyst",
  title: "Payroll Analyst",
  summary: "Run payroll.",
  description: "Run payroll for four hundred people every month.",
  descriptionHtml: null,
  location: "Lagos",
  employmentType: "FULL_TIME",
  showSalary: false,
  salaryMinKobo: null,
  salaryMaxKobo: null,
  status: "PUBLISHED",
  publishedAt: "2026-10-01T09:00:00.000Z",
  closesOn: null,
  acceptingApplications: true,
  requisitionId: null,
  requisitionReference: null,
  requisitionStatus: null,
  applicationCount: 7,
  publicPath: "/acme/payroll-analyst",
  createdAt: "2026-10-01T09:00:00.000Z",
  applications: { waiting: 1, advanced: 0, declined: 0, withdrawn: 0 },
  ...over,
});

const links = (live = true) => ({
  postingId: "post-1",
  live,
  page: "https://approvehr.io/careers/acme/payroll-analyst",
  links: [
    {
      channel: "careers-page",
      label: "Your careers page",
      url: "https://approvehr.io/careers/acme/payroll-analyst?src=careers-page",
      shareUrl: null,
    },
    {
      channel: "linkedin",
      label: "LinkedIn",
      url: "https://approvehr.io/careers/acme/payroll-analyst?src=linkedin",
      shareUrl: "https://www.linkedin.com/sharing/share-offsite/?url=x",
    },
  ],
});

const mount = (part: "form" | "screening" | null = "form") =>
  render(
    <ToastProvider>
      <PostingScreen id="post-1" initialPart={part} />
    </ToastProvider>,
  );

const cards = () => screen.getAllByTestId("form-question");
const save = () => screen.queryByRole("button", { name: "Save" });

type User = ReturnType<typeof userEvent.setup>;

async function open(user: User, position: number) {
  await user.click(within(cards()[position - 1]!).getAllByRole("button")[1]!);
  return within(screen.getByRole("dialog"));
}

async function add(user: User, kind: string, label: string) {
  await user.click(screen.getByRole("button", { name: "Add a question" }));
  const pop = within(screen.getByRole("dialog"));
  await user.click(pop.getByRole("button", { name: new RegExp(`^${kind}`) }));
  await user.type(pop.getByLabelText(/^Question/), label);
  await user.click(pop.getByRole("button", { name: "Add question" }));
}

async function moveUp(user: User, position: number) {
  await user.click(
    within(cards()[position - 1]!).getByRole("button", {
      name: /^Actions for/,
    }),
  );
  await user.click(screen.getByRole("menuitem", { name: "Move up" }));
}

beforeEach(() => {
  for (const fn of [getPosting, getForm, putForm, getSettings, shareLinks])
    fn.mockReset();
  router.replace.mockReset();
  canManage = true;
  getPosting.mockResolvedValue(posting());
  getForm.mockResolvedValue(form());
  getSettings.mockResolvedValue(settings());
  shareLinks.mockResolvedValue(links());
});

describe("where an advert is worked on", () => {
  it.each([
    [null, "/hiring/requisitions/req-9?tab=advert"],
    ["form", "/hiring/requisitions/req-9?tab=advert&part=form"],
    ["screening", "/hiring/requisitions/req-9?tab=advert&part=screening"],
  ] as const)(
    "is its job's page, on the same part (%s)",
    async (part, address) => {
      getPosting.mockResolvedValue(posting({ requisitionId: "req-9" }));
      mount(part);
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith(address));
      expect(screen.queryByText("Payroll Analyst")).not.toBeInTheDocument();
    },
  );

  it("is here when it was never tied to a job", async () => {
    mount(null);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Payroll Analyst" }),
    ).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("is kept to whoever runs hiring", () => {
    canManage = false;
    mount();
    expect(screen.getByText("You cannot open this advert")).toBeInTheDocument();
    expect(getPosting).not.toHaveBeenCalled();
  });

  it("tells a failure from an advert that is not there", async () => {
    getPosting.mockRejectedValue(new ApiError(500, "internal", "Try later."));
    const first = mount(null);
    expect(
      await screen.findByText("This advert did not load"),
    ).toBeInTheDocument();
    first.unmount();
    getPosting.mockRejectedValue(new ApiError(404, "not_found", "No."));
    mount(null);
    expect(
      await screen.findByText("That advert is not here"),
    ).toBeInTheDocument();
  });
});

describe("reading the form", () => {
  it("shows the API's questions in their order, a line each", async () => {
    mount();
    await screen.findAllByTestId("form-question");
    expect(cards()).toHaveLength(2);
    expect(cards()[0]).toHaveTextContent(
      "Right to work in Nigeria?Yes or no · Required · Flags No",
    );
    expect(cards()[1]).toHaveTextContent("Job titleShort answer · Optional");
  });

  it("fixes the kind of a question people have answered, and explains it there", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    let pop = await open(user, 1);
    const answered = pop.getByLabelText("Kind of answer");
    expect(answered).toBeDisabled();
    expect(answered).toHaveAccessibleDescription(
      /7 applications have answered this, so its kind cannot change/,
    );
    /* What an edit does to answers already given, said where one is made. */
    expect(answered).toHaveAccessibleDescription(
      /keep the question as it was asked/,
    );
    await user.click(pop.getByRole("button", { name: "Cancel" }));
    pop = await open(user, 2);
    expect(pop.getByLabelText("Kind of answer")).toBeEnabled();
  });

  it("reads a knockout that flags a No as 'flag when the answer is No'", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    const pop = await open(user, 1);
    expect(
      within(
        pop.getByRole("radiogroup", { name: "Flag it when the answer is" }),
      ).getByRole("radio", { name: "No" }),
    ).toBeChecked();
  });

  it("shows the API's links, and an Open link only where the site has a share page", async () => {
    const user = userEvent.setup();
    mount(null);
    await user.click(
      await screen.findByRole("button", { name: "Share advert" }),
    );
    const rows = await screen.findAllByTestId("share-link");
    expect(rows).toHaveLength(2);
    expect(
      within(rows[0]!).queryByRole("link", { name: /Open/ }),
    ).not.toBeInTheDocument();
    expect(
      within(rows[1]!).getByRole("link", { name: /Open/ }),
    ).toHaveAttribute(
      "href",
      "https://www.linkedin.com/sharing/share-offsite/?url=x",
    );
    expect(
      within(rows[1]!).getByRole("link", { name: /Open/ }),
    ).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("offers the spreadsheet of applicants once there are any", async () => {
    const user = userEvent.setup();
    const open = async () => {
      const page = mount(null);
      await user.click(
        await screen.findByRole("button", { name: "More for this advert" }),
      );
      const items = screen
        .getAllByRole("menuitem")
        .map((item) => item.textContent);
      page.unmount();
      return items;
    };
    expect(await open()).toContain("Download applicants");
    getPosting.mockResolvedValue(posting({ applicationCount: 0 }));
    expect(await open()).not.toContain("Download applicants");
  });

  it("says the links open to nothing until the advert is published", async () => {
    shareLinks.mockResolvedValue(links(false));
    const user = userEvent.setup();
    mount(null);
    await user.click(
      await screen.findByRole("button", { name: "Share advert" }),
    );
    expect(
      await screen.findByText("These open once Payroll Analyst is published."),
    ).toBeInTheDocument();
  });

  it("says a refused read was refused, in the API's own sentence", async () => {
    getForm.mockRejectedValueOnce(
      new ApiError(
        403,
        "forbidden",
        "You need the following to do that: Manage hiring.",
      ),
    );
    mount();
    expect(
      await screen.findByText(
        /You need the following to do that: Manage hiring\./,
      ),
    ).toBeInTheDocument();
  });
});

describe("saving the form", () => {
  it("sends the whole list in order, with the ids it knows and none for what is new", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    putForm.mockResolvedValue(
      form([
        apiQ(),
        apiQ({
          id: Q2,
          kind: "SHORT_TEXT",
          label: "Job title",
          required: false,
          knockout: null,
          answerCount: 0,
        }),
        apiQ({
          id: NEW,
          kind: "LONG_TEXT",
          label: "Why us?",
          required: false,
          knockout: null,
          maxWords: 150,
          answerCount: 0,
        }),
      ]),
    );

    await add(user, "Long answer", "Why us?");
    await user.click(save()!);

    await waitFor(() => expect(putForm).toHaveBeenCalledTimes(1));
    const [postingId, body] = putForm.mock.calls[0] as [
      string,
      { settings: unknown; questions: Record<string, unknown>[] },
    ];
    expect(postingId).toBe("post-1");
    expect(body.settings).toEqual({
      phoneMode: "OPTIONAL",
      cvMode: "OPTIONAL",
      coverNoteMode: "OPTIONAL",
    });
    expect(body.questions.map((x) => x["label"])).toEqual([
      "Right to work in Nigeria?",
      "Job title",
      "Why us?",
    ]);
    expect(body.questions[0]).toMatchObject({
      id: Q1,
      kind: "YES_NO",
      required: true,
      knockout: { flagWhen: false },
    });
    expect(body.questions[1]).toMatchObject({ id: Q2, kind: "SHORT_TEXT" });
    expect(body.questions[2]).not.toHaveProperty("id");
    expect(body.questions[2]).toMatchObject({
      kind: "LONG_TEXT",
      maxWords: 150,
    });
  });

  it("shows the form as the API now holds it, new ids and all, and is not left looking unsaved", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    const after = form([
      apiQ(),
      apiQ({
        id: Q2,
        kind: "SHORT_TEXT",
        label: "Job title",
        required: false,
        knockout: null,
        answerCount: 0,
      }),
      apiQ({
        id: NEW,
        kind: "URL",
        label: "Portfolio",
        required: false,
        knockout: null,
        answerCount: 0,
      }),
    ]);
    putForm.mockResolvedValue(after);
    /* What a read after the write returns: the form as it now stands. */
    getForm.mockResolvedValue(after);
    await add(user, "Web link", "Portfolio");
    await user.click(save()!);

    await waitFor(() => expect(save()).not.toBeInTheDocument());
    expect(cards()).toHaveLength(3);
  });

  it("keeps showing what was just saved while the re-read is still on its way", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    const after = form([
      apiQ(),
      apiQ({
        id: Q2,
        kind: "SHORT_TEXT",
        label: "Job title",
        required: false,
        knockout: null,
        answerCount: 0,
      }),
      apiQ({
        id: NEW,
        kind: "URL",
        label: "Portfolio",
        required: false,
        knockout: null,
        answerCount: 0,
      }),
    ]);
    putForm.mockResolvedValue(after);
    let answer: (value: ApiForm) => void = () => {};
    getForm.mockImplementation(
      () =>
        new Promise<ApiForm>((resolve) => {
          answer = resolve;
        }),
    );
    await add(user, "Web link", "Portfolio");
    await user.click(save()!);

    /* The old two-question form is what the API would still say if asked this
       instant; the screen must not fall back to it. */
    await waitFor(() => expect(getForm).toHaveBeenCalledTimes(2));
    expect(cards()).toHaveLength(3);
    expect(save()).not.toBeInTheDocument();
    answer(after);
    await waitFor(() => expect(cards()).toHaveLength(3));
    expect(save()).not.toBeInTheDocument();
  });

  it("sends nothing when a saved question is not finished, and opens it", async () => {
    const user = userEvent.setup();
    getForm.mockResolvedValue(
      form([
        apiQ({ label: "" }),
        apiQ({
          id: Q2,
          kind: "SHORT_TEXT",
          label: "Job title",
          required: false,
          knockout: null,
          answerCount: 0,
        }),
      ]),
    );
    mount();
    await screen.findAllByTestId("form-question");
    await moveUp(user, 2);
    await user.click(save()!);
    const pop = within(await screen.findByRole("dialog"));
    expect(pop.getByLabelText(/^Question/)).toHaveAccessibleDescription(
      "Write the question.",
    );
    expect(putForm).not.toHaveBeenCalled();
    expect(cards()[1]).toHaveTextContent("Write the question.");
  });

  it("puts the API's refusal on the question it names, opens it and keeps the work", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    putForm.mockRejectedValueOnce(
      new ApiError(400, "validation_failed", "Check the form.", [
        {
          field: "questions.1.label",
          message: "Keep the question under 300 characters.",
        },
      ]),
    );
    await moveUp(user, 2);
    await user.click(save()!);

    /* After the move the refused question (index 1) is the original first one. */
    const pop = within(await screen.findByRole("dialog"));
    expect(pop.getByLabelText(/^Question/)).toHaveValue(
      "Right to work in Nigeria?",
    );
    expect(pop.getByLabelText(/^Question/)).toHaveAccessibleDescription(
      "Keep the question under 300 characters.",
    );
    await user.click(pop.getByRole("button", { name: "Cancel" }));
    expect(cards()[1]).toHaveTextContent(
      "Keep the question under 300 characters.",
    );
    expect(
      screen.getByText("Not saved. One of your questions needs fixing."),
    ).toBeInTheDocument();
    expect(save()).toBeInTheDocument();
    expect(cards()).toHaveLength(2);
  });

  it("says why beside Save when the API refuses the whole thing, and keeps what was changed", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findAllByTestId("form-question");
    putForm.mockRejectedValueOnce(
      new ApiError(
        403,
        "forbidden",
        "You need the following to do that: Manage hiring.",
      ),
    );
    await moveUp(user, 2);
    await user.click(save()!);
    expect(
      await screen.findByText(
        "You need the following to do that: Manage hiring.",
      ),
    ).toHaveAttribute("role", "alert");
    expect(save()).toBeInTheDocument();
    expect(cards()[0]).toHaveTextContent("Job title");
  });
});
