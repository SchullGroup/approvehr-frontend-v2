import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, FileField } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiFormQuestion } from "@/lib/api/performance";
import { ATTACHMENT_TYPE_REFUSAL, type InlineFile } from "@/lib/api/uploads";

/**
 * A question that asks for a file, as a person answers it and as somebody else reads it.
 *
 * What is proved: the picker refuses a kind of file the API would refuse, in the API's sentence, and a
 * file whose type the browser did not name is sent under the one the API knows; a chosen file shows its
 * name and size and can be taken back until it is saved; a saved file shows its name, size and an Open
 * and can be replaced but offers no Remove (nothing on the API takes one off); a file saved in this
 * visit wins over the stale record; Open is refused in plain words and never offered where it cannot
 * work; and the read-only record shows the same file with the same Open.
 */

const state = vi.hoisted(() => ({
  open: vi.fn(),
  canOpen: true,
}));

vi.mock("@/lib/store/performance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store/performance")>()),
  useEvidenceFile: () => ({
    open: state.open,
    canOpen: () => state.canOpen,
  }),
  useRatingScale: () => ({
    scale: { levels: [], source: "default", max: 5 },
    editable: true,
  }),
}));

const { EvidenceAnswer } =
  await import("@/app/(focus)/performance/reviews/[id]/answer/focus-question");
const { ReadAnswerBody, draftFrom } =
  await import("@/app/(app)/performance/review-parts");

const question = (attachment: ApiFormQuestion["answer"] = null) =>
  ({
    id: "q-1",
    competencyId: null,
    prompt: "Attach any supporting evidence.",
    kind: "FILE",
    required: true,
    options: [],
    allowCustom: false,
    order: 0,
    answer: attachment,
  }) as ApiFormQuestion;

const answerWith = (filename: string, sizeBytes: number) =>
  ({
    ratingValue: null,
    textValue: null,
    choiceValue: null,
    boolValue: null,
    attachment: {
      id: "a-1",
      filename,
      contentType: "application/pdf",
      sizeBytes,
    },
  }) as ApiFormQuestion["answer"];

const read = (name: string, size: number): InlineFile => ({
  kind: "inline",
  filename: name,
  mimeType: "application/pdf",
  sizeBytes: size,
  contentBase64: "A".repeat(size),
});

const drawn = (
  props: Partial<React.ComponentProps<typeof EvidenceAnswer>> = {},
) =>
  render(
    <ToastProvider>
      <EvidenceAnswer
        question={question()}
        picked={null}
        savedFile={null}
        reviewId="r-1"
        onAttached={vi.fn()}
        onBusyChange={vi.fn()}
        {...props}
      />
    </ToastProvider>,
  );

beforeEach(() => {
  state.open = vi.fn().mockResolvedValue(undefined);
  state.canOpen = true;
});

describe("the picker", () => {
  it("refuses a kind of file the API would refuse, in the API's sentence, and sends nothing", async () => {
    /* `applyAccept: false`: every picker has an "all files" choice, and the accept list alone is not a
       check. */
    const user = userEvent.setup({ applyAccept: false });
    const onAttached = vi.fn();
    const { container } = drawn({ onAttached });
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    await user.upload(
      input,
      new File(["hello"], "notes.txt", { type: "text/plain" }),
    );
    expect(await screen.findByText(ATTACHMENT_TYPE_REFUSAL)).toBeVisible();
    expect(onAttached).toHaveBeenLastCalledWith(null);
    expect(onAttached).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: "inline" }),
    );
  });

  it("sends a PDF the browser gave no type under the type the API knows, and shows its name and size", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const onAttached = vi.fn();
    const { container } = drawn({ onAttached });
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    await user.upload(
      input,
      new File([new Uint8Array(2048)], "Q2 report.pdf", { type: "" }),
    );
    await waitFor(() =>
      expect(onAttached).toHaveBeenCalledWith(
        expect.objectContaining({
          filename: "Q2 report.pdf",
          mimeType: "application/pdf",
          sizeBytes: 2048,
        }),
      ),
    );
  });

  it("says how big and what kind where the question is asked, and that a saved file is replaced", () => {
    const { unmount } = drawn();
    expect(screen.getByText(/up to 10 MB/)).toBeVisible();
    unmount();
    drawn({ question: question(answerWith("Q2 report.pdf", 4096)) });
    expect(screen.getByText(/replaces the one on this answer/)).toBeVisible();
    expect(screen.getByText(/replaced but not taken off/)).toBeVisible();
  });
});

describe("a file chosen and not saved yet", () => {
  it("shows its name and size and can be taken back", async () => {
    const user = userEvent.setup();
    const onAttached = vi.fn();
    drawn({ picked: read("Q2 report.pdf", 3000), onAttached });
    expect(screen.getByText("Q2 report.pdf")).toBeVisible();
    expect(screen.getByText("3 KB")).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Remove Q2 report.pdf" }),
    );
    expect(onAttached).toHaveBeenCalledWith(null);
  });
});

describe("a file that is saved", () => {
  it("shows what is on the record with an Open and no Remove, and offers another file", () => {
    drawn({ question: question(answerWith("Q2 report.pdf", 4096)) });
    expect(screen.getByText("Q2 report.pdf")).toBeVisible();
    expect(screen.getByText("4 KB")).toBeVisible();
    expect(screen.getByRole("button", { name: "Open" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Choose a different file" }),
    ).toBeVisible();
    /* Nothing on the API takes a saved file off an answer, so a button that only cleared the screen
       would tell the person otherwise. */
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("is the file saved in this visit, not the older one on the record the page loaded with", () => {
    const saved = read("New report.pdf", 5000);
    drawn({
      question: question(answerWith("Old report.pdf", 1024)),
      picked: saved,
      savedFile: saved,
    });
    expect(screen.getByText("New report.pdf")).toBeVisible();
    expect(screen.queryByText("Old report.pdf")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("opens with the review and the question, under the name the answer carries", async () => {
    const user = userEvent.setup();
    drawn({ question: question(answerWith("Q2 report.pdf", 4096)) });
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(state.open).toHaveBeenCalledWith("r-1", "q-1", "Q2 report.pdf");
  });

  it("says a file that is gone is not available, and does not claim it is still there", async () => {
    const user = userEvent.setup();
    state.open = vi
      .fn()
      .mockRejectedValue(
        new ApiError(404, "not_found", "A file on that answer was not found."),
      );
    drawn({ question: question(answerWith("Q2 report.pdf", 4096)) });
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByText("That file is not available")).toBeVisible();
    expect(screen.getByText(/Reload the page/)).toBeVisible();
  });

  it("says a refused read is refused", async () => {
    const user = userEvent.setup();
    state.open = vi
      .fn()
      .mockRejectedValue(new ApiError(403, "forbidden", "Forbidden."));
    drawn({ question: question(answerWith("Q2 report.pdf", 4096)) });
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByText("You cannot open that file")).toBeVisible();
  });

  it("draws no Open where the file cannot be opened, and still says what is attached", () => {
    /* The demo after a reload: the name and size were kept and the bytes were not. */
    state.canOpen = false;
    drawn({ question: question(answerWith("Q2 report.pdf", 4096)) });
    expect(screen.getByText("Q2 report.pdf")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
  });
});

describe("the record, read only", () => {
  const body = (q: ApiFormQuestion, reviewId?: string) =>
    render(
      <ToastProvider>
        <ReadAnswerBody
          question={q}
          held={draftFrom(q)}
          {...(reviewId ? { reviewId } : {})}
        />
      </ToastProvider>,
    );

  it("shows the file with its size and an Open, and no controls to change it", async () => {
    const user = userEvent.setup();
    body(question(answerWith("Q2 report.pdf", 4096)), "r-9");
    const row = screen.getByText("Q2 report.pdf").closest("div") as HTMLElement;
    expect(within(row).getByText("4 KB")).toBeVisible();
    expect(screen.queryByLabelText("Attach a file")).toBeNull();
    expect(screen.queryByRole("button", { name: /Choose/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(state.open).toHaveBeenCalledWith("r-9", "q-1", "Q2 report.pdf");
  });

  it("says nothing is attached when nothing is, and is not a blank", () => {
    body(question(), "r-9");
    expect(screen.getByText("Nothing attached")).toBeVisible();
  });

  it("names the file and offers no Open where there is no review to open it from", () => {
    body(question(answerWith("Q2 report.pdf", 4096)));
    expect(screen.getByText("Q2 report.pdf")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
  });
});

describe("FileField held from outside", () => {
  it("shows the file the form holds even when it was chosen before the field was mounted", () => {
    render(
      <FileField
        label="Attach a file"
        held={read("Kept.pdf", 2048)}
        onAttached={vi.fn()}
      />,
    );
    expect(screen.getByText("Kept.pdf")).toBeVisible();
    expect(screen.getByText("2 KB")).toBeVisible();
  });

  it("can take the remove button away", () => {
    render(
      <FileField
        label="Attach a file"
        held={read("Kept.pdf", 2048)}
        canRemove={false}
        onAttached={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });
});
