/**
 * Why an email would not leave right now, in one plain sentence, with where to fix it
 * when somebody in the company can.
 *
 * The API gives a list. One is said at a time, the one a person can fix first, because
 * a stack of reasons is read as a wall and the next one is there once this one is done.
 *
 * No React, no state.
 */

export type WhyNotSent = {
  text: string;
  /** Where the person can put it right. Absent when it is not theirs to fix. */
  fix: { href: string; label: string } | null;
};

const REPLY_TO = /reply-to/i;

/** The API's sentences that talk about its own running, said as a person would. */
const plain = (reason: string): string =>
  /not set up on this deployment/i.test(reason)
    ? "Email is not set up for ApproveHR yet."
    : /switched off for the whole deployment/i.test(reason)
      ? "Email is switched off for ApproveHR."
      : reason;

export function whyNotSent(
  mail: {
    blockedBy: readonly string[];
    sender?: { replyTo: string | null } | null;
  } | null,
): WhyNotSent | null {
  if (!mail) return null;
  if (
    (mail.sender && !mail.sender.replyTo) ||
    mail.blockedBy.some((reason) => REPLY_TO.test(reason))
  )
    return {
      text: "There is no address for replies yet.",
      fix: { href: "/hiring/postings/settings", label: "Add one" },
    };
  const reason = mail.blockedBy[0];
  return reason ? { text: plain(reason), fix: null } : null;
}
