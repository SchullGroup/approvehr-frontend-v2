/**
 * The lines the settings on Appraisal scoring share, written once so they say
 * the same thing in the same words.
 *
 * The owner asked (24 Nov 2026) for these pages to be short and plain: a title,
 * the control, at most one short line under it, and anything longer behind an
 * info icon. These are the short lines.
 */

/** Somebody who may read these settings but not change them. Said once on a page. */
export const READ_ONLY_MANY =
  "Only people who manage settings can change these.";

/** The setting's read failed: nothing is drawn rather than a guess. */
export const LOAD_FAILED =
  "This setting didn't load. Reload the page to try again.";

/** A server one deploy behind, which does not hold the setting yet. */
export const NOT_ON_SERVER = "This server doesn't offer this setting yet.";

/** No server at all (demo): the setting lives on the server. */
export const NO_SERVER = "This setting is kept on the server.";

/** When a change takes effect, for settings frozen onto a period. */
export const NEXT_PERIOD = "Applies to the next period you start.";

/** Over a form that changes weights, read before they are saved. */
export const WEIGHTS_WHEN = `${NEXT_PERIOD} One that is running keeps the weights it started with.`;
