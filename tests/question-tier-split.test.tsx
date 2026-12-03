import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import type { ApiQuestion } from "@/lib/api/performance";
import type { ApiTierSplits } from "@/lib/api/appraiser-tiers";
import { IDS, splitsView } from "./appraiser-tiers-fixtures";

/**
 * A counting question's own split across the tiers: one line under the question, and a dialog to change it.
 *
 * Drawn only where it can be true: the server sends `tierSplit` on a question only where it has tiers, and only a
 * question that counts can have one. The split is the server's and every refusal is shown in its sentence.
 */

const setQuestionSplit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/appraiser-tiers", async (original) => ({
  ...(await original<typeof import("@/lib/api/appraiser-tiers")>()),
  appraiserTiersApi: { setQuestionSplit },
}));
let view: ApiTierSplits | null = splitsView();
vi.mock("@/lib/store/appraiser-tiers", async (original) => ({
  ...(await original<typeof import("@/lib/store/appraiser-tiers")>()),
  useTierSplits: () => ({
    view,
    sectionOf: (id: string) =>
      view?.sections.find((one) => one.sectionId === id) ?? null,
  }),
}));

import { QuestionTierSplit } from "@/components/performance/question-tier-split";

const question = (over: Partial<ApiQuestion> = {}): ApiQuestion =>
  ({
    id: "q1",
    reviewCycleId: IDS.cycle,
    competencyId: null,
    prompt: "Do they communicate clearly?",
    kind: "RATING",
    askedOf: [],
    required: true,
    options: [],
    allowCustom: false,
    order: 0,
    source: "HR",
    departmentIds: [],
    sectionId: IDS.behaviour,
    countsTowardsScore: true,
    tierSplit: null,
    ...over,
  }) as ApiQuestion;

const onChanged = vi.fn();
const mount = (q: ApiQuestion, editable = true) =>
  render(
    <ToastProvider>
      <QuestionTierSplit
        question={q}
        editable={editable}
        onChanged={onChanged}
      />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  view = splitsView();
  setQuestionSplit.mockResolvedValue({ questionId: "q1", split: null });
});

describe("what the line says", () => {
  it("says the section's split where the question has none of its own", () => {
    mount(question());
    expect(
      screen.getByText(
        "Appraiser tiers: The section's split: Manager 30%, Team lead 30% and Management 40%",
      ),
    ).toBeInTheDocument();
  });

  it("says a split of its own in the fixed order", () => {
    mount(question({ tierSplit: { MANAGEMENT: 3000, MANAGER: 7000 } }));
    expect(
      screen.getByText(
        "Appraiser tiers: Its own split: Manager 70% and Management 30%",
      ),
    ).toBeInTheDocument();
  });

  it("says Not split where neither it nor its section has one", () => {
    mount(question({ sectionId: IDS.core }));
    expect(screen.getByText("Appraiser tiers: Not split")).toBeInTheDocument();
  });
});

describe("where it is drawn", () => {
  it("is not drawn for a question that does not count", () => {
    const { container } = mount(question({ countsTowardsScore: false }));
    expect(container).toBeEmptyDOMElement();
  });

  it("is not drawn where the server sent no split field at all, which is not 'uses its section's'", () => {
    const { container } = mount(question({ tierSplit: undefined }));
    expect(container).toBeEmptyDOMElement();
  });

  it("is not drawn until the company's splits have been read", () => {
    view = null;
    const { container } = mount(question());
    expect(container).toBeEmptyDOMElement();
  });

  it("has no Change once the period is not a draft", () => {
    mount(question(), false);
    expect(screen.getByText(/Appraiser tiers:/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Change appraiser tiers/ }),
    ).toBeNull();
  });
});

describe("changing it", () => {
  const openIt = async () => {
    await userEvent.click(
      screen.getByRole("button", {
        name: "Change appraiser tiers, Do they communicate clearly?",
      }),
    );
    return screen.getByRole("dialog");
  };

  it("sends the whole split to the question's own route and reads the list again", async () => {
    mount(question());
    const dialog = await openIt();
    expect(
      within(dialog).getByText("Appraiser tiers for this question"),
    ).toBeInTheDocument();
    for (const tier of ["Manager", "Management"]) {
      await userEvent.click(
        within(dialog).getByRole("checkbox", { name: tier }),
      );
    }
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Split evenly" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save split" }),
    );
    await waitFor(() =>
      expect(setQuestionSplit).toHaveBeenCalledWith("q1", {
        MANAGER: 5000,
        MANAGEMENT: 5000,
      }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it("goes back to the section's split with one press, said as that", async () => {
    mount(question({ tierSplit: { MANAGER: 7000, MANAGEMENT: 3000 } }));
    const dialog = await openIt();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Use the section's split" }),
    );
    await waitFor(() =>
      expect(setQuestionSplit).toHaveBeenCalledWith("q1", null),
    );
  });

  it("shows the server's refusal, and does not read the list again", async () => {
    setQuestionSplit.mockRejectedValue(
      new Error(
        '"H2 2026" has started, so how a question\'s score is split across the tiers of appraiser is fixed. It was copied onto the period when it started.',
      ),
    );
    mount(question({ tierSplit: { MANAGER: 7000, MANAGEMENT: 3000 } }));
    const dialog = await openIt();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Use the section's split" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /has started, so how a question's score is split/,
    );
    expect(onChanged).not.toHaveBeenCalled();
  });
});
