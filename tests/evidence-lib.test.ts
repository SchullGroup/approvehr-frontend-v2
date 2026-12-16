import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/client";
import {
  ATTACHMENT_TYPE_REFUSAL,
  MAX_DOCUMENT_BYTES,
  UploadRefused,
  attachmentTypeOf,
  fileSizeWords,
  readAsAttachment,
  type InlineFile,
} from "@/lib/api/uploads";
import {
  demoEvidenceFile,
  forgetDemoEvidence,
  hasDemoEvidence,
  keepDemoEvidence,
} from "@/lib/performance/demo-evidence";
import {
  EVIDENCE_ASKING_HELP,
  evidenceOpenFailure,
  keptFileOf,
  sameFile,
} from "@/lib/performance/evidence";

/**
 * A review question that asks for a file (backend #119), as pure rules.
 *
 * Each of these is a case where the wrong answer is silent: a type the API will refuse let through to
 * be refused after a ten second read, a browser that calls a PDF "octet-stream" turned away for
 * nothing, a 404 that claims the file is still there, a file saved a moment ago shown beside an older
 * one the server no longer holds.
 */

const file = (name: string, type: string, size = 10): File =>
  new File([new Uint8Array(size).fill(1)], name, { type });

const inline = (name: string, length: number): InlineFile => ({
  kind: "inline",
  filename: name,
  mimeType: "application/pdf",
  sizeBytes: length,
  contentBase64: "A".repeat(length),
});

describe("which kinds of file the answer takes", () => {
  it("takes the kinds the API takes, by the browser's own type", () => {
    for (const type of [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ]) {
      expect(attachmentTypeOf({ name: "x", type })).toBe(type);
    }
  });

  it("reads the name's ending when the browser says nothing, and sends the type the API knows", () => {
    /* Windows reports no type for a .heic, and some phones report "a file of some kind" for a .docx.
       Sending that on would have the API refuse a perfectly good file. */
    expect(attachmentTypeOf({ name: "photo.HEIC", type: "" })).toBe(
      "image/heic",
    );
    expect(
      attachmentTypeOf({ name: "plan.docx", type: "application/octet-stream" }),
    ).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(attachmentTypeOf({ name: "Q2 report.pdf", type: "" })).toBe(
      "application/pdf",
    );
  });

  it("refuses a kind that is not on the list, and a name that cannot rescue a type that is", () => {
    expect(
      attachmentTypeOf({ name: "notes.txt", type: "text/plain" }),
    ).toBeNull();
    expect(
      attachmentTypeOf({ name: "page.html", type: "text/html" }),
    ).toBeNull();
    expect(attachmentTypeOf({ name: "setup.exe", type: "" })).toBeNull();
    expect(attachmentTypeOf({ name: "no-ending", type: "" })).toBeNull();
    /* A .pdf the browser calls text is not a PDF. */
    expect(
      attachmentTypeOf({ name: "report.pdf", type: "text/plain" }),
    ).toBeNull();
  });

  it("says it in the API's own sentence", () => {
    expect(ATTACHMENT_TYPE_REFUSAL).toBe(
      "That kind of file cannot be attached. PDFs, images and Office documents can be.",
    );
  });
});

describe("how big a file the answer takes", () => {
  it("names the limit where the question is asked", () => {
    expect(EVIDENCE_ASKING_HELP).toContain("up to 10 MB");
    expect(MAX_DOCUMENT_BYTES).toBe(10 * 1024 * 1024);
  });

  it("refuses an empty file and one over the limit before reading either", async () => {
    await expect(
      readAsAttachment(file("a.pdf", "application/pdf", 0)),
    ).rejects.toThrow("That file is empty. Pick it again.");
    const big = file("big.pdf", "application/pdf", 1);
    Object.defineProperty(big, "size", { value: MAX_DOCUMENT_BYTES + 1 });
    const refused = await readAsAttachment(big).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(UploadRefused);
    expect((refused as Error).message).toBe(
      "That file is 11 MB. Keep documents under 10 MB.",
    );
  });

  it("reads a size somebody can read", () => {
    expect(fileSizeWords(900)).toBe("900 bytes");
    expect(fileSizeWords(2048)).toBe("2 KB");
    expect(fileSizeWords(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});

describe("why a file did not open", () => {
  it("says a 404 is not available, and never that the file is still there", () => {
    /* A review the reader may not see and an answer that lost its file are the same 404 on purpose. */
    const failure = evidenceOpenFailure(
      new ApiError(404, "not_found", "A file on that answer was not found."),
    );
    expect(failure.title).toBe("That file is not available");
    expect(failure.detail).toContain("Reload the page");
    expect(failure.detail).not.toContain("still on the answer");
  });

  it("says a 403 plainly", () => {
    expect(
      evidenceOpenFailure(new ApiError(403, "forbidden", "Forbidden.")).title,
    ).toBe("You cannot open that file");
  });

  it("passes on the request's own sentence for a session that ended or a server out of reach", () => {
    expect(
      evidenceOpenFailure(
        new ApiError(
          401,
          "session_expired",
          "Your session has ended. Sign in again, then download the file.",
        ),
      ),
    ).toEqual({
      title: "That file did not open",
      detail: "Your session has ended. Sign in again, then download the file.",
    });
  });

  it("is the same for something that is not an API error", () => {
    expect(evidenceOpenFailure(new Error("boom")).title).toBe(
      "That file did not open",
    );
  });
});

describe("what the server holds for an answer", () => {
  it("is the file saved in this visit over the record the page loaded with", () => {
    /* The record is read once and is stale after a save. */
    expect(
      keptFileOf(inline("new.pdf", 3000), {
        filename: "old.pdf",
        sizeBytes: 1,
      }),
    ).toEqual({ filename: "new.pdf", sizeBytes: 3000 });
    expect(keptFileOf(null, { filename: "old.pdf", sizeBytes: 1 })).toEqual({
      filename: "old.pdf",
      sizeBytes: 1,
    });
    expect(keptFileOf(null, null)).toBeNull();
    expect(keptFileOf(undefined, undefined)).toBeNull();
  });

  it("knows a chosen file is the one that was saved by its name and what was read", () => {
    expect(sameFile(inline("a.pdf", 10), inline("a.pdf", 10))).toBe(true);
    expect(sameFile(inline("a.pdf", 10), inline("b.pdf", 10))).toBe(false);
    expect(sameFile(inline("a.pdf", 10), inline("a.pdf", 11))).toBe(false);
    expect(sameFile(inline("a.pdf", 10), null)).toBe(false);
  });
});

describe("the demo's evidence", () => {
  beforeEach(forgetDemoEvidence);

  it("opens a file attached in this tab, byte for byte", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70, 0, 255, 128]);
    keepDemoEvidence("r-1", "q-1", {
      filename: "Q2 dashboard.pdf",
      contentType: "application/pdf",
      contentBase64: btoa(String.fromCharCode(...bytes)),
    });
    expect(hasDemoEvidence("r-1", "q-1")).toBe(true);
    const opened = demoEvidenceFile("r-1", "q-1");
    expect(opened?.filename).toBe("Q2 dashboard.pdf");
    expect(opened?.blob.type).toBe("application/pdf");
    const read = new Uint8Array(await opened!.blob.arrayBuffer());
    expect([...read]).toEqual([...bytes]);
  });

  it("holds nothing it was not given, and replaces on re-attaching", () => {
    expect(hasDemoEvidence("r-1", "q-1")).toBe(false);
    expect(demoEvidenceFile("r-1", "q-1")).toBeNull();
    keepDemoEvidence("r-1", "q-1", {
      filename: "one.pdf",
      contentType: "application/pdf",
      contentBase64: btoa("one"),
    });
    keepDemoEvidence("r-1", "q-1", {
      filename: "two.pdf",
      contentType: "application/pdf",
      contentBase64: btoa("two"),
    });
    expect(demoEvidenceFile("r-1", "q-1")?.filename).toBe("two.pdf");
    expect(hasDemoEvidence("r-1", "q-2")).toBe(false);
  });
});
