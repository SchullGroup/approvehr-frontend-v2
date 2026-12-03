import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiPreviewQuestion,
  ApiScoringPreview,
} from "@/lib/api/performance";

/**
 * What counts towards the score, for a written question that somebody rates and for a question that counts
 * the manager's answer only.
 *
 * Every sentence about how one counts is the server's (`note`) and is drawn as it came, on its own line
 * under the question. A question with nothing to say draws nothing, a note of `null` or one a server that
 * predates it never sent is the same, and a written question says it is rated.
 */

const { ScoringPreviewCard } =
  await import("@/components/performance/scoring-preview");

type Read = Parameters<typeof ScoringPreviewCard>[0]["result"];
const hook = { state: {} as Read };
const Subject = () => <ScoringPreviewCard result={hook.state} />;

const RATED =
  "The manager answers in words and rates it on the five rating names. The words are never scored: the rating is. An answer with no rating is left out, never counted as nought.";
const MANAGER_ONLY =
  "Only the manager's answer counts. The employee is asked it too, and their answer is read and not scored.";

const preview = (questions: ApiPreviewQuestion[]): ApiScoringPreview => ({
  basis: { cycleId: "c1", cycleName: "H2 2026 appraisal", stage: "DRAFT" },
  from: "period",
  problems: [],
  appraisals: [
    {
      appraisal: "MANAGER",
      label: "Manager appraisal",
      weightBp: 4000,
      workedOutFrom: "QUESTIONS",
      counts: true,
      warning: null,
      parts: [],
      overallRating: false,
      sections: [
        {
          sectionId: "s-core",
          name: "Core competencies",
          weightBp: 10000,
          mark: null,
          items: [{ kind: "OTHER_QUESTIONS", weightBp: null, questions }],
        },
      ],
    },
  ],
});

const draw = (questions: ApiPreviewQuestion[]) => {
  hook.state = {
    preview: preview(questions),
    loading: false,
    error: null,
    predates: false,
    reload: vi.fn(),
  };
  render(<Subject />);
  return screen.getByRole("region", { name: "Manager appraisal" });
};

beforeEach(() => {
  hook.state = {} as Read;
});

describe("a written question that is rated", () => {
  it("says it is a written answer that is rated, with the server's words under it", () => {
    const manager = draw([
      {
        questionId: "q1",
        prompt: "Describe what you delivered",
        kind: "TEXT",
        note: RATED,
      },
    ]);
    expect(
      within(manager).getByText("Describe what you delivered"),
    ).toBeInTheDocument();
    expect(
      within(manager).getByText("Written answer, rated"),
    ).toBeInTheDocument();
    expect(within(manager).getByText(RATED)).toBeInTheDocument();
  });
});

describe("a question that counts the manager's answer only", () => {
  it("draws the server's words under it, and keeps the kind it always had", () => {
    const manager = draw([
      {
        questionId: "q2",
        prompt: "How well did they deliver?",
        kind: "RATING",
        note: MANAGER_ONLY,
      },
    ]);
    expect(
      within(manager).getByText("A rating from 1 to 5"),
    ).toBeInTheDocument();
    expect(within(manager).getByText(MANAGER_ONLY)).toBeInTheDocument();
  });
});

describe("a question with nothing to say", () => {
  it("draws no line for a note that is null, or one a server that predates it never sent", () => {
    const manager = draw([
      {
        questionId: "q3",
        prompt: "How was the handover?",
        kind: "CHOICE",
        note: null,
      },
      { questionId: "q4", prompt: "Was the deadline met?", kind: "BOOLEAN" },
    ]);
    expect(within(manager).getByText("Pick from a list")).toBeInTheDocument();
    expect(within(manager).getByText("Yes or no")).toBeInTheDocument();
    expect(within(manager).queryByText(/Only the manager's answer/)).toBeNull();
    expect(within(manager).queryByText(/rated/)).toBeNull();
  });
});
