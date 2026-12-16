/**
 * The bytes of evidence somebody attached in the demo, for as long as the tab is open.
 *
 * ## Why this is a module variable and not in the demo store
 *
 * The demo's state is saved to `localStorage`, which is a few megabytes in all. A ten megabyte file as
 * base64 would exceed it and take the whole demo down with it, so the store keeps what was attached
 * (its name and size) and not the file. That left an attached file that could be named and never
 * opened. This keeps the bytes **in memory only**, so in the tab where the file was attached it opens
 * exactly as it does against the API, and after a reload the name and size are still on the answer and
 * the Open button is simply not there: absent, never a button that fails.
 *
 * Nothing here is sent anywhere, and nothing is read from a server: a file is only ever one the person
 * picked in this tab.
 */

type Held = { filename: string; contentType: string; contentBase64: string };

const held = new Map<string, Held>();

const keyOf = (reviewId: string, questionId: string) =>
  `${reviewId}:${questionId}`;

/** Keep a file attached to one answer, replacing what was there. */
export function keepDemoEvidence(
  reviewId: string,
  questionId: string,
  file: Held,
): void {
  held.set(keyOf(reviewId, questionId), file);
}

/** Whether this tab still has the file for an answer. */
export function hasDemoEvidence(reviewId: string, questionId: string): boolean {
  return held.has(keyOf(reviewId, questionId));
}

/** The file as a download, or `null` when this tab never held it. */
export function demoEvidenceFile(
  reviewId: string,
  questionId: string,
): { filename: string; blob: Blob } | null {
  const file = held.get(keyOf(reviewId, questionId));
  if (!file) return null;
  const binary = atob(file.contentBase64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return {
    filename: file.filename,
    blob: new Blob([bytes], { type: file.contentType }),
  };
}

/** For tests: forget everything held. */
export function forgetDemoEvidence(): void {
  held.clear();
}
