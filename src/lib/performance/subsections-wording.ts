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

/* -------------------------------------------------------------------------- */
/* Weight subsections                                                          */
/* -------------------------------------------------------------------------- */

/** The second switch's name. The plan, the decision table and the API all say "Weight subsections". */
export const WEIGHT_SUBSECTIONS_LABEL = "Weight subsections";

/**
 * Behind the info icon beside the switch: what on and off each mean, and what turning it off keeps.
 * It says nothing about how a score is worked out beyond the two facts the switch itself decides:
 * the server does the working, and the browser repeats none of it.
 */
export const WEIGHT_SUBSECTIONS_NOTE =
  "On, each subsection has its own weight inside its section, and the weights add up to 100% there. " +
  "Off, a section counts its subsections equally. " +
  "Turning it off keeps the weights you typed, so turning it back on finds them where they were.";

/** Beside the switch while it is greyed because Use subsections is off. */
export const WEIGHT_NEEDS_SUBSECTIONS = "Turn on Use subsections first.";

/** The title of the toast after the switch is pressed. */
export function weightSavedTitle(next: boolean): string {
  return next ? "Subsections are weighted" : "Subsections count equally";
}

/** The line under it. Off says the thing somebody turning it off most wants to hear. */
export function weightSavedDetail(next: boolean): string {
  return next
    ? "Give each subsection its weight under Parts of the score."
    : "The weights you typed are kept.";
}

/**
 * Whether subsections carry their own weights. **Only a server that said yes, while subsections
 * are in use.** `null` is "the server did not say" and is read as not weighted, never as weighted:
 * showing a weight column for a setting that does not exist there would be a control that looks
 * saved and changes nothing.
 */
export function weighsSubsections(
  useSubsections: boolean | null,
  weightSubsections: boolean | null,
): boolean {
  return showsSubsections(useSubsections) && weightSubsections === true;
}
