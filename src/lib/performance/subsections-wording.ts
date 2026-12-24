/**
 * What the *Use subsections* switch says, written once so its info icon and the question that asks
 * before it is turned off say the same thing.
 *
 * Kept apart from the card so the words can be read, and tested, without mounting anything. It
 * works out no rule: whether subsections are in use is the company's choice, held on the server,
 * and the claims made here are the ones that are true of the switch itself. It is a real switch.
 * Off, no competency is asked on a form or counted, a section is scored from the questions under
 * it, and the places that offer a subsection are hidden. **Nothing is deleted by turning it off**:
 * the subsections, their ratings and the questions filed under them wait for it to come back, and
 * a period that has started keeps what it started with.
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
  "Off, a section holds its questions directly, and a section's score comes from the questions under it that count. " +
  "No competency is asked on a form or added to a new period, and none counts. " +
  "Turning it off deletes nothing: your subsections, their ratings and the questions filed under them stay as they are, " +
  "and a period that has already started keeps what it started with.";

/**
 * The line on the competency pages while the switch is off: those pages still exist and still list
 * what was recorded, because nothing is deleted, and a reader who finds them should be told why
 * nothing new arrives. One sentence, with the way back to the switch for somebody who may change it.
 */
export const SUBSECTIONS_OFF_PAGE_NOTE =
  "Use subsections is off, so competencies are not asked on review forms and do not count towards the score. Ratings already recorded are kept.";

/** The link that goes with it, for somebody who may change the setting. */
export const SUBSECTIONS_OFF_PAGE_LINK = "Switch it on";

/** Where the switch is: Settings, Appraisal scoring, Sections. */
export const SUBSECTIONS_OFF_PAGE_HREF = "/settings/performance?tab=sections";

/** The question that asks before the switch is turned off, because off changes what people are asked. */
export const TURN_OFF_SUBSECTIONS_TITLE = "Turn off subsections?";

/**
 * What turning it off does, said before the press: what stops, what is kept and what is not touched.
 * No figure is quoted: how many draft periods hold competencies is the server's to know, not ours.
 */
export const TURN_OFF_SUBSECTIONS_BODY =
  "Competencies stop being asked and stop counting, except in periods that have already started. " +
  "Nothing is deleted, but a draft period does not get its competencies back if you turn this on again.";

/** The button that goes ahead. */
export const TURN_OFF_SUBSECTIONS_CONFIRM = "Turn off";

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
