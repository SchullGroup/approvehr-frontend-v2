// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Settings, AI. Three switches, each saying what it sends, all as the server has them.
 * The page is found while everything is off, or nobody could turn anything on.
 */

const state = vi.hoisted(() => ({
  status: {
    available: false,
    connected: true,
    uses: { suggestions: false, assistant: false, appraisals: false } as Record<
      string,
      boolean
    > | null,
    loading: false,
    assistant: "Gemini" as string | null,
    reason: null,
  },
  flags: {
    aiSuggestions: false,
    aiAssistant: false,
    aiAppraisals: false,
  } as Record<string, boolean>,
  editable: true,
  setFeature: vi.fn(() => Promise.resolve()),
  refresh: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/lib/store/ai", () => ({
  useAssistantAvailable: () => state.status,
  refreshAssistantStatus: state.refresh,
}));
vi.mock("@/lib/store/ai2-usage", () => ({ useAi2Usage: () => null }));
vi.mock("@/lib/permissions", () => ({ useCan: () => state.editable }));
vi.mock("@/lib/store/features", async (original) => ({
  ...(await original<typeof import("@/lib/store/features")>()),
  useFeatureSettings: () => ({
    flags: state.flags,
    editable: state.editable,
    loading: false,
    saving: null,
    setFeature: state.setFeature,
  }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({
    title,
    subline,
  }: {
    title: string;
    subline?: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {subline}
    </header>
  ),
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));

const { AiScreen } = await import("@/app/(app)/settings/ai/ai-screen");
const { SETTINGS_PAGES } = await import("@/app/(app)/settings/filter");

beforeEach(() => {
  state.editable = true;
  state.status.connected = true;
  state.status.uses = {
    suggestions: false,
    assistant: false,
    appraisals: false,
  };
  state.flags = {
    aiSuggestions: false,
    aiAssistant: false,
    aiAppraisals: false,
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Settings, AI", () => {
  it("offers the three, off, and says what each one sends", () => {
    render(<AiScreen />);
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(3);
    for (const one of switches)
      expect((one as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText(/not names or pay/)).toBeTruthy();
    expect(
      screen.getByText(/Sends the names and pay an answer needs/),
    ).toBeTruthy();
    expect(screen.getByText(/with names hidden/)).toBeTruthy();
    expect(screen.getByText("Off")).toBeTruthy();
  });

  it("saves one switch and asks the server again, so the sidebar follows", async () => {
    render(<AiScreen />);
    fireEvent.click(screen.getByRole("switch", { name: /Assistant/ }));
    await waitFor(() =>
      expect(state.setFeature).toHaveBeenCalledWith("aiAssistant", true),
    );
    await waitFor(() => expect(state.refresh).toHaveBeenCalledTimes(1));
    expect(state.setFeature).toHaveBeenCalledTimes(1);
  });

  it("shows somebody who may not change it the switches, still", () => {
    state.editable = false;
    render(<AiScreen />);
    for (const one of screen.getAllByRole("switch"))
      expect((one as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Change company settings/)).toBeTruthy();
  });

  it("offers no switch on a server that has none", () => {
    state.status.uses = null;
    render(<AiScreen />);
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
  });

  it("is listed under one name", () => {
    expect(
      SETTINGS_PAGES.find((page) => page.href === "/settings/ai")?.title,
    ).toBe("AI");
  });
});
