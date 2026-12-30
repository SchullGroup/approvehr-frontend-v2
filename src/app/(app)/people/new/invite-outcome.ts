import type { ApiCreateInviteOutcome } from "@/lib/api/endpoints";

/**
 * One sentence about the invitation a create just tried, or `null` when there
 * is nothing to say.
 *
 * `POST /employees` attempts the invite and reports exactly what happened —
 * `sent`, `noEmail`, `alreadyHadLogin`, `failed`, `skippedEntirely` — and the
 * wizard used to keep only the created record and discard all of it. That is
 * the exact shape of bug this codebase's own history is full of: a screen
 * that says "Added!" while the one follow-on action it promised — "they'll
 * get an email" — silently did not happen. `useEmployeeMutations` now carries
 * the outcome on the returned record for exactly this reader.
 *
 * `noEmail` is never checked: this form only asks to invite when an email was
 * typed, so a response from this specific call can never report one. Every
 * other case is worth a sentence, in the server's own words wherever it
 * supplied one — paraphrasing here is how this screen and the server stop
 * agreeing about what happened.
 */
export function inviteWarningFrom(
  outcome: ApiCreateInviteOutcome | undefined,
): string | null {
  if (!outcome || outcome.sent > 0) return null;
  if (outcome.skippedEntirely) return outcome.skippedEntirely;
  if (outcome.alreadyHadLogin > 0) {
    return (
      "That email address already has an ApproveHR account somewhere, so " +
      "no new invitation was sent. If that is a mistake, fix the address " +
      "on their record and invite them from there."
    );
  }
  const reason = outcome.failed[0]?.reason;
  return reason
    ? `They were not invited: ${reason}`
    : "They were not invited, and the reason was not recorded. Try inviting them from their record.";
}
