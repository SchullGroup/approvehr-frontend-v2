import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatTurn } from "@/lib/store/ai-chat";

/** What the assistant offers to do, and that nothing happens without a press. */
const chat = vi.hoisted(() => ({
  turns: [] as unknown[],
  live: null,
  sending: false,
  error: null as string | null,
  full: false,
  capped: false,
  capReason: null as string | null,
  confirming: null,
  send: vi.fn(async () => true),
  retry: vi.fn(async () => undefined),
  stop: vi.fn(),
  reset: vi.fn(),
  confirm: vi.fn(async () => undefined),
  discard: vi.fn(),
}));
const usage = vi.hoisted(() => ({ now: null as unknown }));
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ permissions: new Set<string>() }),
}));
vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => ({ available: true, loading: false }),
}));
vi.mock("@/lib/store/ai-chat", () => ({ useAssistantChat: () => chat }));
vi.mock("@/lib/store/ai2-usage", () => ({ useAi2Usage: () => usage.now }));

const { AssistantChat } = await import("@/components/portal/assistant-chat");

const offer = (more: Partial<ChatTurn> = {}) => ({
  id: "t1",
  role: "assistant",
  content: "Approve the leave",
  proposed: {
    action: "approve_leave",
    args: {},
    proposal: {
      summary: "Approve the leave",
      details: ["5 days"],
      irreversible: "They are told straight away.",
    },
  },
  ...more,
});
const spent = (day: number, month: number) => ({
  day: { usedPercent: day },
  month: { usedPercent: month },
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  chat.turns = [];
  chat.error = null;
  usage.now = null;
  vi.clearAllMocks();
});

describe("an offer to change something", () => {
  it("says once what will change, and changes it only on Confirm", async () => {
    chat.turns = [offer()];
    render(<AssistantChat />);
    expect(screen.getAllByText("Approve the leave")).toHaveLength(1);
    expect(screen.getByText("They are told straight away.")).toBeTruthy();
    expect(chat.confirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(chat.confirm).toHaveBeenCalledWith("t1");
  });

  it("can be left, and says nothing changed", async () => {
    chat.turns = [offer()];
    const { rerender } = render(<AssistantChat />);
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(chat.discard).toHaveBeenCalledWith("t1");
    chat.turns = [offer({ discarded: true } as Partial<ChatTurn>)];
    rerender(<AssistantChat />);
    expect(screen.getByText("Not done. Nothing changed.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("offers no second press for a refusal that would be the same again", () => {
    chat.turns = [
      offer({
        actionError: "They have no days left.",
        actionRefused: true,
      } as Partial<ChatTurn>),
    ];
    render(<AssistantChat />);
    expect(screen.getByRole("alert").textContent).toBe(
      "They have no days left.",
    );
    expect(
      screen.queryByRole("button", { name: /confirm|try again/i }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });
});

describe("the box to type in", () => {
  it("sends on Enter, and says why with a way to try again when it fails", async () => {
    chat.turns = [{ id: "u1", role: "user", content: "Hello" }];
    chat.error = "The assistant is busy.";
    render(<AssistantChat />);
    await userEvent.type(screen.getByLabelText("Your message"), "Hi{Enter}");
    expect(chat.send).toHaveBeenCalledWith("Hi");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(chat.retry).toHaveBeenCalled();
  });

  it("mentions the allowance only when little of it is left", () => {
    usage.now = spent(40, 12);
    const { rerender } = render(<AssistantChat />);
    expect(screen.queryByText(/% used/)).toBeNull();
    usage.now = spent(40, 91);
    rerender(<AssistantChat />);
    expect(screen.getByText("91% used this month")).toBeTruthy();
  });
});
