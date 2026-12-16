import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import {
  forgetDemoEvidence,
  hasDemoEvidence,
} from "@/lib/performance/demo-evidence";

/**
 * Opening the evidence on an answer, against the API and in the demo.
 *
 * What is proved: the API wrapper asks the review-and-question route and saves under the name the
 * answer carries (the API's `Content-Disposition` has an ASCII stand-in first, which would rename a
 * Yoruba file); the demo keeps the bytes of a file attached in this tab only, opens it, and has no Open
 * for one attached before a reload; and an answer carrying a file is saved in the demo without the
 * bytes ever reaching the stored state.
 */

const state = vi.hoisted(() => ({
  connected: false,
  fetchBinary: vi.fn(),
  downloadBlob: vi.fn(),
}));

vi.mock("@/lib/api/download", () => ({
  fetchBinary: (...args: unknown[]) => state.fetchBinary(...args),
  fetchFile: vi.fn(),
  downloadBlob: (...args: unknown[]) => state.downloadBlob(...args),
  filenameFrom: vi.fn(),
}));
vi.mock("@/lib/store/session", async (original) => ({
  ...(await original<typeof import("@/lib/store/session")>()),
  useSession: () => ({
    isConnected: state.connected,
    isLoading: false,
    actingId: "p-03",
    employeeId: "p-03",
    isSignedIn: true,
    organization: null,
    user: null,
  }),
}));

const { performanceApi } = await import("@/lib/api/performance");
const { useEvidenceFile, useReviewMutations } =
  await import("@/lib/store/performance");

/** jsdom's own storage has no methods in this environment: see `appearance-hide-amounts.test.tsx`. */
let held: Record<string, string> = {};

beforeEach(() => {
  held = {};
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => held[k] ?? null,
      setItem: (k: string, v: string) => {
        held[k] = v;
      },
      removeItem: (k: string) => {
        delete held[k];
      },
      clear: () => {
        held = {};
      },
    },
  });
  forgetDemoEvidence();
  state.connected = false;
  state.fetchBinary.mockReset();
  state.downloadBlob.mockReset();
});

describe("the API wrapper", () => {
  it("asks for the file by review and question, and saves it under the name the answer carries", async () => {
    const blob = new Blob(["%PDF"]);
    state.fetchBinary.mockResolvedValue({
      filename: "Ola's report.pdf",
      blob,
    });
    await performanceApi.saveEvidence("r-1", "q-1", "Ọlá's report.pdf");
    expect(state.fetchBinary).toHaveBeenCalledWith(
      "/performance/reviews/r-1/questions/q-1/attachment",
      "Ọlá's report.pdf",
      "",
    );
    expect(state.downloadBlob).toHaveBeenCalledWith("Ọlá's report.pdf", blob);
  });

  it("falls back to the name the server sent when the answer carries none", async () => {
    const blob = new Blob(["x"]);
    state.fetchBinary.mockResolvedValue({ filename: "from-server.pdf", blob });
    await performanceApi.saveEvidence("r-1", "q-1", " ");
    expect(state.downloadBlob).toHaveBeenCalledWith("from-server.pdf", blob);
  });

  it("lets a refusal through as it came, and downloads nothing", async () => {
    state.fetchBinary.mockRejectedValue(
      new ApiError(404, "not_found", "That review was not found."),
    );
    await expect(
      performanceApi.saveEvidence("r-1", "q-1", "a.pdf"),
    ).rejects.toMatchObject({ status: 404 });
    expect(state.downloadBlob).not.toHaveBeenCalled();
  });
});

describe("connected", () => {
  it("can open any answer that has a review, and goes to the API", async () => {
    state.connected = true;
    state.fetchBinary.mockResolvedValue({
      filename: "x.pdf",
      blob: new Blob(["x"]),
    });
    const { result } = renderHook(() => useEvidenceFile());
    expect(result.current.canOpen("r-1", "q-1")).toBe(true);
    expect(result.current.canOpen("", "q-1")).toBe(false);
    await act(() => result.current.open("r-1", "q-1", "x.pdf"));
    expect(state.fetchBinary).toHaveBeenCalled();
    expect(state.downloadBlob).toHaveBeenCalledWith("x.pdf", expect.any(Blob));
  });
});

describe("in the demo", () => {
  const attach = async (filename = "Q2 dashboard.pdf") => {
    const mutations = renderHook(() => useReviewMutations());
    await act(() =>
      mutations.result.current.save("demo-review-1", [
        {
          questionId: "demo-q-self-evidence",
          file: {
            filename,
            contentType: "application/pdf",
            contentBase64: btoa("%PDF-1.4 demo"),
          },
        },
      ]),
    );
  };

  it("opens a file attached in this tab, from memory", async () => {
    await attach();
    const { result } = renderHook(() => useEvidenceFile());
    expect(
      result.current.canOpen("demo-review-1", "demo-q-self-evidence"),
    ).toBe(true);
    await act(() =>
      result.current.open(
        "demo-review-1",
        "demo-q-self-evidence",
        "Q2 dashboard.pdf",
      ),
    );
    expect(state.downloadBlob).toHaveBeenCalledWith(
      "Q2 dashboard.pdf",
      expect.any(Blob),
    );
  });

  it("never writes the bytes into the stored demo state", async () => {
    await attach();
    const stored = JSON.stringify(held);
    expect(stored).toContain("Q2 dashboard.pdf");
    expect(stored).not.toContain(btoa("%PDF-1.4 demo"));
  });

  it("has no Open for a file attached before a reload, and refuses in a sentence if asked anyway", async () => {
    await attach();
    forgetDemoEvidence();
    expect(hasDemoEvidence("demo-review-1", "demo-q-self-evidence")).toBe(
      false,
    );
    const { result } = renderHook(() => useEvidenceFile());
    expect(
      result.current.canOpen("demo-review-1", "demo-q-self-evidence"),
    ).toBe(false);
    await expect(
      result.current.open("demo-review-1", "demo-q-self-evidence", "x.pdf"),
    ).rejects.toThrow("only kept while this tab was open");
    expect(state.downloadBlob).not.toHaveBeenCalled();
  });
});
