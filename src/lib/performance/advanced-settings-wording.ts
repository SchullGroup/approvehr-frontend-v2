/**
 * The words a period's Advanced settings uses for what it does, written once so a row, a button, a
 * toast and a test say the same thing.
 *
 * Every sentence about a **rule**, a refusal or what a setting comes to is the server's and is drawn as
 * it came. What is written here is a label (a name, a button) and a sentence about where a setting
 * comes from, which is the popup's own business: that a period follows the company until it is changed.
 */

export const ADVANCED_BUTTON = "Advanced settings";
export const ADVANCED_TITLE = "Advanced settings";
export const ADVANCED_TAB_SETTINGS = "Settings";
export const ADVANCED_TAB_HOW = "How it works";

/** Which value a row is reading. */
export const SOURCE_COMPANY = "Company setting";
export const SOURCE_PERIOD = "Changed for this period";

/** The reset: one setting goes back to following the company. */
export const RESET_LABEL = "Use the company setting";

/** A key whose value is being typed over, until it is saved. */
export const NOT_SAVED_YET = "Not saved yet";

/** Said once, above the rows, while the period is a draft. */
export const FOLLOWS_COMPANY =
  "Until this period starts, a change to the company setting reaches every row that has not been changed here.";

/** Beside the rows a reader may not change, when nothing else says why. */
export const NOT_ALLOWED =
  "Only people who manage settings can change a period's settings.";

/** Over the settings the period follows and cannot change. */
export const COMPANY_ONLY_HEADING = "Set for the whole company";

/** The one Save, and its toast. */
export const SAVED_TITLE = "Saved for this period";

/** A period on the old maths has nothing to show, and the server says so. The title above its sentence. */
export const OLD_MATHS_TITLE = "Nothing to show for this period";

/** Beside Save while it waits for the server's check, so a shut button is never a mystery. */
export const CHECK_WAITING = "Checking the settings…";

/** What an unreadable read says it is. */
export const ADVANCED_SUBJECT = "this period's settings";
export const HOW_SUBJECT = "how it works";

/** Where the server has no explanation to draw, so the tab is never left blank. */
export const HOW_ABSENT = "This server has no explanation to show yet.";


/** What the explanation is about, as a sentence under its heading. */
export function howBasisWords(
  basis: "saved" | "period" | "snapshot" | "oldMaths",
): string {
  switch (basis) {
    case "saved":
      return "From the settings saved for the company.";
    case "period":
      return "From the company's settings with this period's changes on top.";
    case "snapshot":
      return "From the settings fixed on this period when it started.";
    case "oldMaths":
      return "From the weights this period was locked with.";
  }
}

export const HOW_RULES_HEADING = "What holds everywhere";
export const HOW_CHANGED_HEADING = "Changed for this period";
