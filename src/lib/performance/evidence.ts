import { ApiError } from "@/lib/api/client";
import { MAX_DOCUMENT_BYTES, type InlineFile } from "@/lib/api/uploads";

/**
 * A review question that asks for a file: what it says, and what can go wrong with one.
 *
 * ## What the API keeps (backend #119)
 *
 * One file for each answer, any PDF, image or Office document up to 10 MB, held on its own table and
 * read by whoever may read the review (the person, their manager, an appraiser, HR). It is asked of the
 * person or their manager and **never of colleagues**: a peer's answer carries no author by design and a
 * file carries one in its metadata. Re-answering replaces the file. **Nothing takes a saved file away**:
 * there is no delete, so a file can be replaced and not removed, and the form says so rather than offer
 * a button that would only clear the screen.
 *
 * The size and the type are checked in the browser (`FileField`) so a refusal arrives before the read;
 * the API checks them again and its sentence is the one that counts.
 */

const MEGABYTES = String(Math.floor(MAX_DOCUMENT_BYTES / 1024 / 1024));

/** Under the picker, while nothing is attached yet. */
export const EVIDENCE_ASKING_HELP = `A report, a dashboard, a screenshot. PDFs, images and Office documents, up to ${MEGABYTES} MB.`;

/** Under the picker, when there is already a file on the answer. */
export const EVIDENCE_REPLACING_HELP =
  "Choosing another file replaces the one on this answer. A saved file can be replaced but not taken off.";

/** In the question builder, beside the choice of a file as the answer. */
export const EVIDENCE_BUILDER_NOTE = `They attach one PDF, image or Office document, up to ${MEGABYTES} MB. Colleagues are never asked for a file, because their feedback is anonymous.`;

/** What an answer to a file question reads as when there is nothing on it. */
export const NOTHING_ATTACHED = "Nothing attached";

/** What a person was told when a file would not open, as a toast. */
export type EvidenceOpenFailure = { title: string; detail: string };

/**
 * Why a file did not open, in words a person can act on.
 *
 * The API answers a review the reader may not see with a **404**, never a 403 (a 403 would confirm that
 * the review exists), and the same 404 when the answer has no file or was replaced since the page
 * loaded. So a 404 says the file is not available and to reload, and does not claim it is still on the
 * answer. A 403 is permission middleware and is said plainly. Anything else carries the sentence the
 * request already made (a session that ended, a server that could not be reached); the file's name is
 * never part of one.
 */
export function evidenceOpenFailure(error: unknown): EvidenceOpenFailure {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return {
        title: "That file is not available",
        detail:
          "It may have been replaced since this page loaded. Reload the page and try again.",
      };
    }
    if (error.status === 403) {
      return {
        title: "You cannot open that file",
        detail: "It is not shared with you.",
      };
    }
    return { title: "That file did not open", detail: error.message };
  }
  return {
    title: "That file did not open",
    detail: "It is still on the answer. Try again.",
  };
}

/** Whether two files read in this browser are the same one: the name and the length of what was read. */
export function sameFile(
  a: InlineFile | null | undefined,
  b: InlineFile | null | undefined,
): boolean {
  if (!a || !b) return false;
  return (
    a.filename === b.filename &&
    a.contentBase64.length === b.contentBase64.length
  );
}

/** What is known of a file that is on an answer, from the record or from this visit's save. */
export type KeptFile = { filename: string; sizeBytes: number };

/**
 * The file the server holds for an answer, as far as this screen can tell.
 *
 * A file saved **in this visit** wins over the record the page loaded with: the record is read once and
 * is stale the moment a save lands, and showing the older file (or none) beside a newer one the server
 * holds is the mistake this exists to stop. Falls back to the record's metadata, and to nothing.
 */
export function keptFileOf(
  savedThisVisit: InlineFile | null | undefined,
  record: KeptFile | null | undefined,
): KeptFile | null {
  if (savedThisVisit) {
    return {
      filename: savedThisVisit.filename,
      sizeBytes: savedThisVisit.sizeBytes,
    };
  }
  return record
    ? { filename: record.filename, sizeBytes: record.sizeBytes }
    : null;
}
