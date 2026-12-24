import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiEvidenceCheck,
  ApiFormQuestion,
  ApiWritingCheck,
} from "@/lib/api/performance";

const { evidenceCheck, writingCheck } = vi.hoisted(() => ({
  evidenceCheck: vi.fn<() => Promise<ApiEvidenceCheck>>(),
  writingCheck: vi.fn<() => Promise<ApiWritingCheck>>(),
}));
let aiOn = true;

vi.mock("@/lib/api/performance", async (original) => ({
  ...(await original<object>()),
  performanceApi: { evidenceCheck, writingCheck },
}));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => ({ available: aiOn, loading: false }),
}));

import { BeforeSending } from "@/app/(focus)/performance/reviews/[id]/answer/before-sending";
import { forgetAppraisalCheck } from "@/lib/store/appraisal-check";

const below: ApiEvidenceCheck = {
  state: "below",
  suggests: [4, 5],
  gave: 2,
  averaged: false,
  from: ["2 objectives, 90% achieved", "Feedback from 4 colleagues"],
};
const question = { id: "q1", prompt: "How did they do?" } as ApiFormQuestion;
const onEdit = vi.fn();
const onReason = vi.fn();
const saved = vi.fn(async () => true);

const show = (over: { reason?: string; answers?: string } = {}) =>
  render(
    <BeforeSending
      reviewId="r1"
      rating={2}
      summary="Good year."
      answers={over.answers ?? "[]"}
      questions={[question]}
      saved={saved}
      reason={over.reason ?? ""}
      onReason={onReason}
      onEdit={onEdit}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  forgetAppraisalCheck();
  aiOn = true;
  evidenceCheck.mockResolvedValue({ state: "fits" } as ApiEvidenceCheck);
  writingCheck.mockResolvedValue({ available: true, lines: [] });
});

describe("before a manager sends", () => {
  it("shows nothing at all when there is nothing to say", async () => {
    const { container } = show();
    await waitFor(() => expect(writingCheck).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("says where the evidence points, what it is, and offers the two ways on", async () => {
    evidenceCheck.mockResolvedValue(below);
    show();
    expect(
      await screen.findByRole("heading", {
        name: "The evidence points to 4 or 5 out of 5. You gave 2.",
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "2 objectives, 90% achieved · Feedback from 4 colleagues",
      ),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Change my rating" }),
    );
    expect(onEdit).toHaveBeenCalledWith("mark");
    await userEvent.click(
      screen.getByRole("button", { name: "Keep it and say why" }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Why you are keeping your rating" }),
      "x",
    );
    expect(onReason).toHaveBeenCalledWith("x");
  });

  it("shows a reason already given, without taking the cursor", async () => {
    evidenceCheck.mockResolvedValue(below);
    show({ reason: "Finance closed two of them." });
    expect(
      await screen.findByText("Finance closed two of them."),
    ).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Edit my reason" }),
    ).toBeVisible();
  });

  it("quotes their own line, and opens the answer it is in", async () => {
    writingCheck.mockResolvedValue({
      available: true,
      lines: [
        {
          kind: "personal",
          questionId: "q1",
          quote: "Chidi is lazy",
          says: "This describes them, not their work.",
          ask: "What did they do?",
        },
        {
          kind: "vague",
          questionId: null,
          quote: "Good year",
          says: "Nobody could check this.",
          ask: "What went well?",
        },
      ],
    });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: /Chidi is lazy/ }),
    );
    expect(onEdit).toHaveBeenLastCalledWith(question);
    await userEvent.click(screen.getByRole("button", { name: /Good year/ }));
    expect(onEdit).toHaveBeenLastCalledWith("summary");
  });

  it("checks the saved answers, once until something changes", async () => {
    const first = show();
    await waitFor(() => expect(writingCheck).toHaveBeenCalledTimes(1));
    expect(saved.mock.invocationCallOrder[0]!).toBeLessThan(
      writingCheck.mock.invocationCallOrder[0]!,
    );
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    first.unmount();
    const second = show();
    second.unmount();
    expect(writingCheck).toHaveBeenCalledTimes(1);
    show({ answers: '["changed"]' });
    await waitFor(() => expect(writingCheck).toHaveBeenCalledTimes(2));
  });

  it("never sends the words when the company has AI off, and still weighs the evidence", async () => {
    aiOn = false;
    evidenceCheck.mockResolvedValue(below);
    show();
    expect(await screen.findByText(/The evidence points to/)).toBeVisible();
    expect(writingCheck).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says nothing when a check fails: sending does not depend on it", async () => {
    evidenceCheck.mockRejectedValue(new Error("down"));
    writingCheck.mockRejectedValue(new Error("down"));
    const { container } = show();
    await waitFor(() => expect(writingCheck).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
