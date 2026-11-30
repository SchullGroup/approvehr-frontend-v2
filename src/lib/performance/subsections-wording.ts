/**
 * What the *Use subsections* switch says, written once so the card, its info icon and the toast
 * that follows a press say the same thing.
 *
 * Kept apart from the card so the words can be read, and tested, without mounting anything. It
 * works out no rule: whether subsections are in use is the company's choice, held on the server,
 * and the only claims made here are the two that are true of the switch itself. It hides the
 * places that offer a subsection, and **nothing is deleted by turning it off**.
 */

/** The switch's name. The plan, the decision table and the API all say "subsections". */
export const USE_SUBSECTIONS_LABEL = "Use subsections";

/**
 * Behind the info icon beside the switch: what it is, what off means, and that nothing is lost.
 * It never says what a subsection is worth in the score, because the switch decides none of
 * that: the weights are the Parts of the score tab's to say.
 */
export const USE_SUBSECTIONS_NOTE =
  "A section can hold subsections, such as Communication under Behavioural competencies. " +
  "Off, a section holds its questions directly, and the places that offer a subsection do not. " +
  "Turning it off deletes nothing: your subsections, their ratings and the questions filed " +
  "under them stay as they are.";

/** The title of the toast after the switch is pressed. */
export function subsectionsSavedTitle(next: boolean): string {
  return next ? "Subsections are on" : "Subsections are off";
}

/** The line under it. Off says the thing somebody turning it off most wants to hear. */
export function subsectionsSavedDetail(next: boolean): string {
  return next ? "Sections can hold subsections now." : "Nothing was deleted.";
}

/**
 * Whether screens that can list subsections should. **`null` is "the server did not say"** and is
 * read as on, never off: hiding what a server that cannot say has would change what somebody
 * sees on the strength of a setting that does not exist there.
 */
export function showsSubsections(useSubsections: boolean | null): boolean {
  return useSubsections !== false;
}
