import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { wireHow } from "./advanced-settings-fixtures";

/**
 * How appraisals work, on its page: the server's own explanation of this company's settings.
 *
 * Every sentence is the server's and is drawn verbatim. Where the server has none, the page keeps what
 * it always had (who is asked what, built from the sections), and a read that merely failed says so
 * with a retry instead of letting the old words stand in for it. Once the server's explanation is in it
 * is the one account, because it already says who is asked and two accounts would disagree.
 */

const how = { state: {} as Record<string, unknown> };

vi.mock("@/lib/store/advanced-settings", () => ({
  useHowItWorks: () => how.state,
}));
vi.mock("@/components/portal/shell", () => ({
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("@/app/(app)/performance/how-it-works", () => ({
  HowItWorksBody: () => <p>The older explanation.</p>,
  FrameworkDisclosure: () => <p>The framework.</p>,
}));
vi.mock("@/app/(app)/performance/how-it-works/sections-asked", () => ({
  SectionsAsked: () => <p>Who is asked what, from the sections.</p>,
}));

const { HowAppraisalsWorkScreen } =
  await import("@/app/(app)/performance/how-it-works/screen");

const state = (over: Record<string, unknown>) => ({
  data: null,
  loading: false,
  error: null,
  absent: false,
  reload: vi.fn(),
  ...over,
});

beforeEach(() => {
  how.state = state({ absent: true });
});

describe("the company's explanation on the how it works page", () => {
  it("draws the server's explanation verbatim and not the sections' own account beside it", () => {
    const data = wireHow({
      scope: "company",
      cycle: null,
      basis: "saved",
      changed: [],
    });
    how.state = state({ data });
    render(<HowAppraisalsWorkScreen />);
    expect(screen.getByText(data.summary)).toBeInTheDocument();
    expect(
      screen.getByText(data.appraisals[1]!.sections[0]!.sentences[0]!),
    ).toBeInTheDocument();
    for (const rule of data.rules)
      expect(screen.getByText(rule)).toBeInTheDocument();
    expect(
      screen.queryByText("Who is asked what, from the sections."),
    ).toBeNull();
    /* What the page already explained stays. */
    expect(screen.getByText("The older explanation.")).toBeInTheDocument();
    expect(screen.getByText("The framework.")).toBeInTheDocument();
  });

  it("keeps what it had where the server has no explanation", () => {
    how.state = state({ absent: true });
    render(<HowAppraisalsWorkScreen />);
    expect(
      screen.getByText("Who is asked what, from the sections."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/The score is made of three appraisals/),
    ).toBeNull();
  });

  it("says it did not load, with a retry, and keeps the old words so the page is never empty", async () => {
    const reload = vi.fn();
    how.state = state({
      error: new ApiError(500, "server_error", "Boom"),
      reload,
    });
    render(<HowAppraisalsWorkScreen />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /try again/i }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText("Who is asked what, from the sections."),
    ).toBeInTheDocument();
  });

  it("shows neither while it is on its way, so the old words do not flash and vanish", () => {
    how.state = state({ loading: true });
    render(<HowAppraisalsWorkScreen />);
    expect(
      screen.queryByText("Who is asked what, from the sections."),
    ).toBeNull();
    expect(
      screen.queryByText(/The score is made of three appraisals/),
    ).toBeNull();
  });

  it("says what a period changed from the company, where the server sent it", () => {
    how.state = state({ data: wireHow() });
    render(<HowAppraisalsWorkScreen />);
    expect(
      screen.getByText(
        "Changed for this period: the weights of the three appraisals.",
      ),
    ).toBeInTheDocument();
    /* The sentences begin with it, so there is no heading saying it again. */
    expect(
      screen.queryByRole("heading", { name: "Changed for this period" }),
    ).toBeNull();
  });
});
