import {
  dayOf,
  outOf5FromBp,
  outOf5Label,
  type ApiCalibration,
  type ApiEmployeeScore,
  type ApiReview,
} from "@/lib/api/performance";
import { MANAGER_REVIEW_LABEL, SELF_REVIEW_LABEL } from "./review-comparison";

/**
 * One person's appraisal in one period, put into words.
 *
 * The score, its parts and its sections are the API's and are drawn by the
 * shared breakdown (`RatingParts`). What is here is the rest of the page: which
 * forms were written about them, in what order, in what words, and the one line
 * each for sign-off and for a moved score. Pure, so it is tested without a screen.
 *
 * ## What is never invented
 *
 * A form that was not written has no date, no rating and no text, and the page
 * draws nothing for them rather than "No rating" or a dash that reads like a
 * result. Peer feedback is counted and never named: the API returns no author for
 * it, to anybody, and a name inferred from anywhere else would break that.
 */

export type ReviewLine = {
  id: string;
  kind: "SELF" | "MANAGER";
  /** "Self review" or "Manager review", the product's own two words. */
  form: string;
  /** Who wrote it. Null on a form with no author, which draws no name. */
  by: string | null;
  /** Theirs, so their photo shows. Null whenever they are not named. */
  byId: string | null;
  status: string;
  /** The day it was sent, or null while it has not been. */
  sentOn: string | null;
  /** The author's own overall rating, a level. Null when none was given. */
  rating: number | null;
  /** The closing note: a manager's recommendations, or the person's own note. */
  note: string | null;
  /** What the person said as they acknowledged or disputed the rating. */
  response: string | null;
  responseKind: "acknowledged" | "disputed" | null;
};

export type PeerSummary = { asked: number; sent: number };

export function reviewStatus(
  review: Pick<
    ApiReview,
    "kind" | "submitted" | "finalised" | "acknowledged" | "disputed"
  >,
): string {
  if (review.kind === "MANAGER") {
    if (review.disputed) return "Disputed";
    if (review.acknowledged) return "Acknowledged";
    if (review.finalised) return "Final";
  }
  return review.submitted ? "Sent" : "Not sent";
}

const byName = (a: string | null, b: string | null) =>
  (a ?? "").localeCompare(b ?? "", undefined, { sensitivity: "base" });

/**
 * The forms in the order a reader wants them: their own, then each appraiser's
 * (by name, so the order does not move between visits), with peer feedback
 * counted apart because it has no author to list.
 */
export function reviewLines(reviews: readonly ApiReview[]): {
  lines: ReviewLine[];
  peers: PeerSummary | null;
} {
  const lines = reviews
    .filter(
      (review): review is ApiReview & { kind: "SELF" | "MANAGER" } =>
        review.kind !== "PEER",
    )
    .map((review): ReviewLine => ({
      id: review.id,
      kind: review.kind,
      form: review.kind === "SELF" ? SELF_REVIEW_LABEL : MANAGER_REVIEW_LABEL,
      by: review.authorName,
      byId: review.authorName ? review.authorId : null,
      status: reviewStatus(review),
      sentOn: review.submittedAt ? dayOf(review.submittedAt) : null,
      rating: review.rating,
      note: textOf(review.summary),
      response:
        review.kind === "MANAGER" ? textOf(review.employeeComment) : null,
      responseKind:
        review.kind === "MANAGER" && textOf(review.employeeComment) !== null
          ? review.disputed
            ? "disputed"
            : "acknowledged"
          : null,
    }))
    .sort((a, b) =>
      a.kind === b.kind ? byName(a.by, b.by) : a.kind === "SELF" ? -1 : 1,
    );

  const peerForms = reviews.filter((review) => review.kind === "PEER");
  return {
    lines,
    peers:
      peerForms.length === 0
        ? null
        : {
            asked: peerForms.length,
            sent: peerForms.filter((review) => review.submitted).length,
          },
  };
}

/** Text that says something, or null: a note of spaces is not a note. */
function textOf(value: string | null | undefined): string | null {
  return value && value.trim() !== "" ? value : null;
}

/**
 * Where the period is, in the words its card and its page use. The API's own
 * labels are lower case ("calibration"), and the product calls that stage "Score
 * review" (`stageWords`), so this is the same wording with a capital to stand in a
 * badge.
 */
export function stageName(stage: ApiEmployeeScore["stage"]): string {
  switch (stage) {
    case "DRAFT":
      return "Not started";
    case "SELF":
      return "Self-appraisal";
    case "MANAGER":
      return "Manager appraisal";
    case "CALIBRATION":
      return "Score review";
    case "PUBLISHED":
      return "Published";
  }
}

/** "3 of 5 sent", the peer line. */
export function peerWords(peers: PeerSummary): string {
  return `${String(peers.sent)} of ${String(peers.asked)} sent`;
}

/**
 * Where the sign-off stands, as a headline and the day it got there.
 *
 * The strongest fact first, as the Scores tab's cell tests them. `null` when no
 * manager review has been written: there is nothing to sign off, and the page
 * says so rather than showing a state.
 */
export function signOffStat(
  signOff: ApiEmployeeScore["signOff"],
): { value: string; hint: string | null } | null {
  if (signOff.disputed) {
    return {
      value: "Disputed",
      hint: signOff.disputedAt ? `On ${dayOf(signOff.disputedAt)}` : null,
    };
  }
  if (signOff.acknowledged) {
    return {
      value: "Acknowledged",
      hint: signOff.acknowledgedAt
        ? `On ${dayOf(signOff.acknowledgedAt)}`
        : null,
    };
  }
  if (signOff.finalised) {
    return {
      value: "Final",
      hint: signOff.finalisedAt
        ? `Made final on ${dayOf(signOff.finalisedAt)}`
        : null,
    };
  }
  if (signOff.submitted) return { value: "Written", hint: null };
  return null;
}

/**
 * A moved score, in one line: where it started, where it ended up and why.
 *
 * Never the moved figure alone: "why is this person's score different" is the
 * question the row exists to answer. Checked for the object, never for a falsy
 * figure, because a score moved to nothing is still a decision.
 */
export function calibrationLine(
  calibration: ApiCalibration | null,
): string | null {
  if (!calibration) return null;
  const who = calibration.calibratedByName
    ? ` by ${calibration.calibratedByName}`
    : "";
  return `Moved from ${outOf5Label(outOf5FromBp(calibration.originalBp))} to ${outOf5Label(outOf5FromBp(calibration.calibratedBp))}${who} on ${dayOf(calibration.calibratedAt)}. ${calibration.reason}`;
}

/** Their objectives as one line: how many were agreed, and how many are not yet. */
export function objectivesLine(objectives: ApiEmployeeScore["objectives"]): {
  value: string;
  hint: string | null;
} {
  const waiting =
    objectives.awaitingApproval + objectives.draft + objectives.needsRevision;
  return {
    value:
      objectives.agreed === 1
        ? "1 agreed"
        : `${String(objectives.agreed)} agreed`,
    hint: waiting === 0 ? null : `${String(waiting)} not agreed yet`,
  };
}
