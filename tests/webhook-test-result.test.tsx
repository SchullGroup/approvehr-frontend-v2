import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * Reading an endpoint again must not blank the page.
 *
 * Sending a test writes a delivery, so the page reads the endpoint again. It used to
 * go back to a skeleton while it did, which threw away the answer to the test: the
 * one thing somebody had pressed the button to see.
 */
const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: true, isLoading: false }),
}));
vi.mock("@/lib/api/webhooks", async (actual) => ({
  ...(await actual<typeof import("@/lib/api/webhooks")>()),
  webhooksApi: api,
}));
const { useWebhook } = await import("@/lib/store/webhooks");

describe("reading an endpoint again", () => {
  it("keeps the last answer until the next one lands", async () => {
    api.get.mockResolvedValueOnce({ id: "w1", url: "https://a.test/first" });
    const { result } = renderHook(() => useWebhook("w1"));
    await waitFor(() =>
      expect(result.current.detail?.url).toBe("https://a.test/first"),
    );
    let land: (value: unknown) => void = () => undefined;
    api.get.mockImplementationOnce(
      () => new Promise((resolve) => (land = resolve)),
    );
    act(() => result.current.reload());
    expect(result.current.loading).toBe(false);
    expect(result.current.detail?.url).toBe("https://a.test/first");
    await act(async () => land({ id: "w1", url: "https://a.test/second" }));
    expect(result.current.detail?.url).toBe("https://a.test/second");
  });

  it("never shows one endpoint under another's address", async () => {
    api.get.mockResolvedValueOnce({ id: "w1", url: "https://a.test/first" });
    const { result, rerender } = renderHook(({ id }) => useWebhook(id), {
      initialProps: { id: "w1" },
    });
    await waitFor(() => expect(result.current.detail).not.toBeNull());
    api.get.mockImplementationOnce(() => new Promise(() => undefined));
    rerender({ id: "w2" });
    expect(result.current.loading).toBe(true);
    expect(result.current.detail).toBeNull();
  });
});
