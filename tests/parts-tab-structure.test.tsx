import * as React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type {
  ApiScoringParts,
  ApiScoringStructure,
  ApiStructureBody,
  ApiStructureCheck,
} from "@/lib/api/performance";
import { fromWire, type Structure } from "@/lib/performance/structure";
import { wireStructure } from "./structure-fixtures";

/**
 * The Parts of the score tab chooses what to show by what the server has.
 *
 * - A scoring structure: the editor.
 * - A server that predates it (its read is a 404), and no server at all (demo): the parts list, which
 *   says what it always said.
 * - The read on its way, or failed: that is said, and **no weight is drawn**, because a weight that is
 *   not there is not 0.
 *
 * After a save the save's own answer is shown until the fresh read arrives, so the editor is not
 * swapped for a loading screen under somebody who has just pressed Save.
 */

type Hook = {
  structure: Structure | null;
  loading: boolean;
  error: ApiError | null;
  predates: boolean;
  source: "api" | "demo";
  editable: boolean;
  refusal: string;
  check: Mock<
    (body: ApiStructureBody, signal?: AbortSignal) => Promise<ApiStructureCheck>
  >;
  save: Mock<(body: ApiStructureBody) => Promise<ApiScoringStructure>>;
  reload: Mock<() => void>;
};

const can = vi.hoisted(() => ({ manage: true }));
/* What the scoring preview beside the editor was asked for, and what it answers. */
const preview = vi.hoisted(() => ({
  asked: [] as boolean[],
  reload: vi.fn(),
  data: null as unknown,
}));
vi.mock("@/lib/permissions", () => ({
  useCan: () => can.manage,
}));
vi.mock("@/lib/demo", () => ({ sourceNote: () => null }));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

let hook: Hook;
/* A hook that re-renders its screen when it changes, as the real one does: a save blanks the
   structure while it reads again and then hands over the fresh one. */
let after:
  | ((fake: { blank: () => void; deliver: (next: Structure) => void }) => void)
  | null = null;
function useFakeHook(): ReturnType<
  typeof import("@/lib/store/performance").useScoringStructure
> {
  const [override, setOverride] = React.useState<Partial<Hook> | null>(null);
  const control = {
    blank: () => setOverride({ structure: null, loading: true }),
    deliver: (next: Structure) =>
      setOverride({ structure: next, loading: false }),
  };
  return {
    ...hook,
    ...(override ?? {}),
    save: async (body: ApiStructureBody) => {
      const answer = await hook.save(body);
      after?.(control);
      return answer;
    },
  };
}
const parts: ApiScoringParts = {
  parts: [],
  totalBp: 0,
  sources: [],
  selfAssessmentNote: "",
};
vi.mock("@/lib/store/performance", async (original) => ({
  ...(await original<typeof import("@/lib/store/performance")>()),
  useScoringStructure: () => useFakeHook(),
  useScoringPreview: (enabled: boolean) => {
    preview.asked.push(enabled);
    return {
      preview: enabled ? preview.data : null,
      loading: false,
      error: null,
      predates: false,
      reload: preview.reload,
    };
  },
  useScoringParts: () => ({
    parts,
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    add: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    reload: scoringReload,
  }),
  useScoringWeights: () => ({
    weights: null,
    loading: false,
    error: null,
    source: "api",
    editable: true,
    refusal: "",
    save: vi.fn(),
    reload: vi.fn(),
  }),
}));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({
    overallMark: false,
    useSubsections: true,
    weightSubsections: false,
    editable: true,
    loading: false,
    saving: null,
    error: null,
    setOverallMark: vi.fn(),
    workInAnswers: null,
    flags: { projects: true },
  }),
}));
const scoringReload = vi.fn();

import { ScoringWeightsForm } from "@/app/(app)/settings/performance/weights-form";

const mount = () =>
  render(
    <ToastProvider>
      <ScoringWeightsForm scale={<p>THE SCALE FORM</p>} initialTab="weights" />
    </ToastProvider>,
  );

const loaded = (over: Partial<Hook> = {}): Hook => ({
  structure: fromWire(wireStructure()),
  loading: false,
  error: null,
  predates: false,
  source: "api",
  editable: true,
  refusal: "needs the API",
  check: vi.fn().mockResolvedValue({ ok: true, problems: [] }),
  save: vi.fn(),
  reload: vi.fn(),
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  after = null;
  preview.asked.length = 0;
  preview.data = {
    basis: null,
    from: "saved",
    problems: [],
    appraisals: [
      {
        appraisal: "MANAGER",
        label: "Manager appraisal",
        weightBp: 4000,
        workedOutFrom: "QUESTIONS",
        counts: false,
        warning:
          "Manager appraisal is 40% of the score and nothing counts towards it.",
        parts: [],
        sections: [],
        overallRating: false,
      },
    ],
  };
  can.manage = true;
  window.history.replaceState(null, "", "/settings/performance");
  hook = loaded();
});

describe("what the tab shows", () => {
  it("shows the structure editor where the server has one", () => {
    mount();
    /* The editor's own heading: what counts, below it, names the appraisals too, one level down. */
    expect(
      screen.getByRole("heading", { level: 3, name: "Manager appraisal" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("spinbutton", { name: "Self appraisal, weight" }),
    ).toHaveValue(20);
    /* Not the parts list. */
    expect(screen.queryByText("No parts yet")).toBeNull();
  });

  it("shows the parts list on a server that predates the structure", () => {
    hook = loaded({ structure: null, predates: true });
    mount();
    expect(
      screen.queryByRole("spinbutton", { name: "Self appraisal, weight" }),
    ).toBeNull();
    expect(screen.getByText("No parts yet")).toBeInTheDocument();
  });

  it("shows the parts list where there is no server (the demo)", () => {
    hook = loaded({ structure: null, source: "demo" });
    mount();
    expect(screen.getByText("No parts yet")).toBeInTheDocument();
  });

  it("says nothing about weights while the read is on its way", () => {
    hook = loaded({ structure: null, loading: true });
    mount();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByText("No parts yet")).toBeNull();
  });

  it("says the read failed, offers to try again, and draws no weight and no parts list", async () => {
    const user = userEvent.setup();
    hook = loaded({
      structure: null,
      error: new ApiError(500, "server", "Something broke."),
    });
    mount();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByText("No parts yet")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(hook.reload).toHaveBeenCalled();
  });
});

describe("who may change it", () => {
  it("shows the values and no boxes to somebody without the permission", () => {
    can.manage = false;
    mount();
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
    expect(
      screen.getByText("Only people who manage settings can change these."),
    ).toBeInTheDocument();
  });

  it("shows the values and no boxes when the server says the reader may not change it", () => {
    hook = loaded({ structure: fromWire(wireStructure({ editable: false })) });
    mount();
    expect(screen.queryAllByRole("spinbutton")).toHaveLength(0);
  });
});

describe("after a save", () => {
  const typeAndSave = async (user: ReturnType<typeof userEvent.setup>) => {
    const self = screen.getByRole("spinbutton", {
      name: "Self appraisal, weight",
    });
    await user.clear(self);
    await user.type(self, "30");
    const manager = screen.getByRole("spinbutton", {
      name: "Manager appraisal, weight",
    });
    await user.clear(manager);
    await user.type(manager, "30");
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      {
        timeout: 4000,
      },
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
  };

  it("shows what the save answered while the fresh read is on its way, not a loading screen or the old weights", async () => {
    const user = userEvent.setup();
    const answered: ApiScoringStructure = wireStructure({
      origin: "edited",
      weights: { RESULTS: 4000, MANAGER: 3000, SELF: 3000 },
    });
    hook = loaded();
    hook.save.mockResolvedValue(answered);
    after = (fake) => fake.blank();
    mount();
    await typeAndSave(user);
    expect(await screen.findByText("Scoring saved")).toBeInTheDocument();
    expect(
      screen.getByRole("spinbutton", { name: "Self appraisal, weight" }),
    ).toHaveValue(30);
    expect(
      screen.getByRole("spinbutton", { name: "Manager appraisal, weight" }),
    ).toHaveValue(30);
    expect(screen.queryByText(/didn't load|Loading/)).toBeNull();
    expect(scoringReload).toHaveBeenCalled();
  });

  it("lets a fresh read supersede that answer the moment it arrives", async () => {
    const user = userEvent.setup();
    hook = loaded();
    hook.save.mockResolvedValue(
      wireStructure({
        origin: "edited",
        weights: { RESULTS: 4000, MANAGER: 3000, SELF: 3000 },
      }),
    );
    let deliver!: (next: Structure) => void;
    after = (fake) => {
      fake.blank();
      deliver = fake.deliver;
    };
    mount();
    await typeAndSave(user);
    await screen.findByText("Scoring saved");
    React.act(() =>
      deliver(
        fromWire(
          wireStructure({
            origin: "edited",
            weights: { RESULTS: 3900, MANAGER: 3000, SELF: 3100 },
          }),
        ),
      ),
    );
    expect(
      screen.getByRole("spinbutton", { name: "Self appraisal, weight" }),
    ).toHaveValue(31);
    expect(
      screen.getByRole("spinbutton", { name: "Results, weight" }),
    ).toHaveValue(39);
  });

  it("does not let an older answer cover a later read after a further blank", async () => {
    const user = userEvent.setup();
    hook = loaded();
    hook.save.mockResolvedValue(
      wireStructure({
        origin: "edited",
        weights: { RESULTS: 4000, MANAGER: 3000, SELF: 3000 },
      }),
    );
    let control!: { blank: () => void; deliver: (next: Structure) => void };
    after = (fake) => {
      fake.blank();
      control = fake;
    };
    mount();
    await typeAndSave(user);
    await screen.findByText("Scoring saved");
    /* A fresh read lands (somebody else changed a switch), and then another read begins. */
    React.act(() =>
      control.deliver(
        fromWire(
          wireStructure({
            origin: "edited",
            weights: { RESULTS: 3800, MANAGER: 3200, SELF: 3000 },
          }),
        ),
      ),
    );
    React.act(() => control.blank());
    /* The newest read held is the one shown, not the answer of the earlier save. */
    expect(
      screen.getByRole("spinbutton", { name: "Results, weight" }),
    ).toHaveValue(38);
  });
});

describe("what counts, beside the weights", () => {
  it("is drawn under the editor for somebody who may manage settings, with the server's warning", () => {
    mount();
    expect(preview.asked.at(-1)).toBe(true);
    expect(
      screen.getByText("What counts towards the score"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Manager appraisal is 40% of the score and nothing counts towards it.",
      ),
    ).toBeInTheDocument();
  });

  it("is not asked for, and not drawn, for somebody who may not", () => {
    can.manage = false;
    mount();
    expect(preview.asked.every((asked) => asked === false)).toBe(true);
    expect(screen.queryByText("What counts towards the score")).toBeNull();
  });

  it("is not drawn on a server that has no structure to preview", () => {
    hook = loaded({ structure: null, predates: true });
    mount();
    expect(screen.queryByText("What counts towards the score")).toBeNull();
  });

  it("is read again after a save, because a save moves what counts", async () => {
    const user = userEvent.setup();
    hook = loaded();
    hook.save.mockResolvedValue(
      wireStructure({
        origin: "edited",
        weights: { RESULTS: 4000, MANAGER: 3000, SELF: 3000 },
      }),
    );
    mount();
    expect(preview.reload).not.toHaveBeenCalled();
    const self = screen.getByRole("spinbutton", {
      name: "Self appraisal, weight",
    });
    await user.clear(self);
    await user.type(self, "30");
    const manager = screen.getByRole("spinbutton", {
      name: "Manager appraisal, weight",
    });
    await user.clear(manager);
    await user.type(manager, "30");
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
      { timeout: 4000 },
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(preview.reload).toHaveBeenCalledTimes(1));
  });
});

describe("the same sentence is not said twice", () => {
  const SENTENCE =
    "Manager appraisal is 40% of the score and nothing counts towards it.";

  it("says a saved warning once, in the card below, while the card is showing it", () => {
    hook = loaded({
      structure: fromWire(
        wireStructure({
          problems: [
            {
              code: "NOTHING_COUNTS",
              severity: "WARNING",
              message: SENTENCE,
              appraisal: "MANAGER",
            },
          ],
        }),
      ),
    });
    mount();
    expect(screen.getAllByText(SENTENCE)).toHaveLength(1);
  });

  it("still says it under the row when the card cannot (no preview read)", () => {
    preview.data = null;
    hook = loaded({
      structure: fromWire(
        wireStructure({
          problems: [
            {
              code: "NOTHING_COUNTS",
              severity: "WARNING",
              message: SENTENCE,
              appraisal: "MANAGER",
            },
          ],
        }),
      ),
    });
    mount();
    expect(screen.getAllByText(SENTENCE)).toHaveLength(1);
  });

  it("always says a blocker under its row, even with the card showing", () => {
    const BLOCKER = "The three appraisals add up to 110%.";
    hook = loaded({
      structure: fromWire(
        wireStructure({
          problems: [
            {
              code: "TOTAL",
              severity: "BLOCKER",
              message: BLOCKER,
              appraisal: "MANAGER",
            },
          ],
        }),
      ),
    });
    mount();
    expect(screen.getByText(BLOCKER)).toBeInTheDocument();
  });
});
