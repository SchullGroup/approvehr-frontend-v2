/**
 * What a person writes about themselves is a "self-appraisal", everywhere (owner, 23 Dec 2026). The
 * server names the same thing "Self appraisal", "self-review" and "Self review" in the labels and
 * sentences it sends, so each is put into the one spelling where it comes in.
 */
export function appraisalWords(text: string): string {
  return text.replace(
    /\bself[ -](?:appraisal|review)(s?)\b/gi,
    (found, plural) =>
      (found.startsWith("S") ? "Self-appraisal" : "self-appraisal") + plural,
  );
}

/**
 * The stage between manager reviews and publishing is called "Score review"
 * in the product (owner, 27 Nov 2026). "Calibration" is the HR textbook word and
 * means nothing to the people reading these screens.
 *
 * The server still names the stage `CALIBRATION` and still sends labels that say
 * "calibration" ("In calibration", `stageLabel`) and "manager review". That is the API's to keep; this
 * is the one place those labels are put into the product's words, so a screen
 * that shows one runs it through here.
 */
export function stageWords(label: string): string {
  return appraisalWords(label)
    .replace(/\bcalibration\b/gi, (word) =>
      word.startsWith("C") ? "Score review" : "score review",
    )
    .replace(
      /\bmanager review(s?)\b/gi,
      (word, plural) =>
        `${word.startsWith("M") ? "Manager" : "manager"} appraisal${String(plural)}`,
    );
}
