"use client";

import type { IssueObjective } from "@/lib/projects/types";
import { request, requestPaged, type Paged } from "@/lib/api/client";
import { downloadBlob, fetchBinary } from "@/lib/api/download";
import type { ApiSuggestOutcome } from "@/lib/api/ai";
import type { ApiPin } from "@/lib/api/work-pins";
import type { ApiSectionRow } from "@/lib/api/section-rating";
import type {
  ApiRegisterDepartmentWeights,
  ApiRowDepartmentWeights,
} from "@/lib/api/department-weights";

/**
 * KPIs, appraisals and skills — `/api/v1/performance`.
 *
 * Typed wrappers only, hand-written in the same style as `endpoints.ts`,
 * `grades.ts` and `loans.ts`. No React, no state: this file knows the shape of
 * the wire and nothing else.
 *
 * ## There is no money in this module, and that is deliberate
 *
 * Every other API module here converts integer kobo to naira at this boundary.
 * This one has **no kobo field at all** — a key result is a `Decimal(18,4)`
 * with a free-text unit, because the thing being measured is "customers",
 * "days to hire", "%" and sometimes "₦". So the values cross the wire as
 * **strings** and stay strings, and nothing in this file or in
 * `store/performance.ts` divides or multiplies by 100.
 *
 * Strings rather than numbers is the backend's decision and it is right:
 * fourteen digits before the point does not survive a round trip through a JS
 * number, and a target of 1,000,000,000,000.0001 quietly becoming …0000 is the
 * class of silent wrongness this codebase exists to refuse. If a screen needs
 * to *display* one it formats the string; if it needs to *edit* one it edits
 * the string. `parseMeasure` below is for comparison and width arithmetic only,
 * never for anything that gets stored.
 *
 * ## `percent` comes from the API. Never recompute it
 *
 * `ApiKeyResult.percent` already honours `lowerIsBetter` — a cost-reduction
 * target progresses as the number *falls*, and the arithmetic for that lives in
 * `keyResultPercent` in the service with tests pinning it down. A screen that
 * computes `current / target` gets every reduction goal in the company wrong,
 * which is the easy bug in this feature. Read `percent`, read `met`, and read
 * `measuredProgress` on the goal.
 *
 * ## One list, narrowed by who asks
 *
 * `GET /goals`, `/goals/mine` and `/goals/team` all answer with the same
 * `ApiGoal`. They differ only in scope, and none of them takes an `ownerId`
 * naming somebody else — that is the whole reason the scoped routes exist:
 *
 * | | Scope | Gate |
 * |---|---|---|
 * | `goals` | company goals, mine, my reports' — widened by `EDIT_RECORDS` | none |
 * | `mine` | the caller's own | none |
 * | `team` | direct reports' | **refuses with 403 when nobody reports to you** |
 *
 * That 403 on `/goals/team` is not an error to swallow: the message says "Nobody
 * reports to you yet", and a screen should ask `useIsManager()` before calling
 * it rather than showing a failure to a person who simply has no team.
 *
 * ## Peer feedback carries no author, at any layer
 *
 * `ApiReview.authorId` and `authorName` are `null` whenever `anonymous` is true,
 * and the aggregate in `ApiMyReviews.peerFeedback` has no author field to be
 * null. Nothing here filters a name out — the API never sends one. A screen must
 * not add a "who wrote this" column and hope.
 *
 * ## Scores are integers in basis points, and an absence is `null`
 *
 * There is no money here and there is arithmetic all the same, so the same rule
 * applies for the same reason: `scoreBp` and every `weightBp` are **integers**,
 * 10000 is the whole mark, and nothing on this side divides one. A score
 * assembled from floats does not reproduce, and a score that does not reproduce
 * cannot be defended when somebody disputes it.
 *
 * A component with nothing recorded against it arrives with `scoreBp: null`,
 * `included: false` and a reason in `excludedBecause`. **Render the absence as an
 * absence.** "Rated 0 on leadership" and "manages nobody, so not rated on
 * leadership" are different claims about a person, and a screen that prints 0 for
 * the second one is making the first. `scoreLabel` refuses `null` in its
 * signature so the compiler asks every caller what it wants to say instead.
 *
 * ## Sign-off is three facts, not one
 *
 * `finalised`, `acknowledged` and `disputed` are separate booleans and they are
 * not each other's opposites. Not acknowledged usually means nobody has asked
 * yet. Check the one you mean.
 */

/* ------------------------------------------------------------------- shapes */

/** Mirrors `GoalStatus`. There is no draft and no cancelled — see the notes. */
export type GoalStatus = "ON_TRACK" | "AT_RISK" | "OFF_TRACK" | "DONE";

/**
 * Mirrors `ObjectiveApproval`. **A separate axis from `GoalStatus`.**
 *
 * An objective can be agreed and off track at the same time, which is why these
 * are two columns and not one: a single field carrying both "nobody has agreed
 * this" and "this is going badly" makes the two facts indistinguishable, and
 * they call for opposite actions.
 */
export type ObjectiveApproval =
  "DRAFT" | "AWAITING_APPROVAL" | "AGREED" | "NEEDS_REVISION" | "REJECTED";

/** Mirrors `ReviewCycleStage`. Forward only, and `PUBLISHED` is one-way. */
export type ReviewCycleStage =
  "DRAFT" | "SELF" | "MANAGER" | "CALIBRATION" | "PUBLISHED";

export type ReviewKind = "SELF" | "MANAGER" | "PEER";

/** `REPORT` exists in the enum and no `ReviewKind` reaches it. Handle it anyway. */
export type ReviewAudience = "SELF" | "MANAGER" | "PEER" | "REPORT";

export type ReviewQuestionKind =
  | "RATING"
  | "TEXT"
  | "CHOICE"
  | "BOOLEAN"
  /** The answer **is** a file. No value field is set — see `ApiAnswer`. */
  | "FILE";

/**
 * One measured number on a goal.
 *
 * `startValue`, `targetValue` and `currentValue` are decimal **strings**. See
 * the header. `percent` and `met` are direction-aware and already computed.
 */
export type ApiKeyResult = {
  id: string;
  goalId: string;
  label: string;
  /**
   * What the measure is. Absent on a server that predates measure kinds, and
   * absent means a number, which is all there was.
   */
  kind?: MeasureKind;
  /** "₦", "%", "customers". Free text: every company invents its own. */
  unit: string | null;
  startValue: string;
  targetValue: string;
  currentValue: string;
  /** True when success means the number going down. */
  lowerIsBetter: boolean;
  /**
   * 0–100, honouring `lowerIsBetter`. Read this; do not derive it.
   *
   * **A number even when nobody has read the measure**, where it is the 0 it
   * started at. `lastReadAt` says whether it means anything: read it before
   * drawing a bar, or an unread measure shows as a result.
   */
  percent: number;
  met: boolean;
  /**
   * When a reading was last entered. **Null is unread**, which is a different
   * fact from "no movement". Absent (a server that predates this) makes no
   * claim either way, so a screen must not call that measure unread.
   */
  lastReadAt?: string | null;
  /** A done-or-not-done measure's confirmation. Null until a manager says so. */
  confirmedAt?: string | null;
  confirmedByName?: string | null;
  confirmNote?: string | null;
  updatedAt: string;
};

/** What a measure is. A closed list: see the design report. */
export type MeasureKind = "NUMBER" | "DONE";

export type ApiGoal = {
  id: string;
  title: string;
  description: string | null;
  ownerId: string | null;
  ownerName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  /**
   * Which rung of the cascade this is: **company → department → personal**.
   *
   * Derived by the API from which of `ownerId` and `departmentId` are set, so
   * there is one answer rather than a stored column that can contradict them.
   * Before this the screen guessed — a personal KPI that happened to have
   * children was labelled "Team KPI".
   */
  level: "company" | "department" | "personal";
  /** No owner means a company goal: everybody can see it. */
  companyWide: boolean;
  parentId: string | null;
  parentTitle: string | null;
  status: GoalStatus;
  /**
   * The stored figure. Equal to `measuredProgress` whenever it is not null; when
   * it is null this is what the goal was created with, or the owner's own
   * figure, and is not a result.
   */
  progress: number;
  /**
   * From the measures **that have been read**. Null when the goal has none, so
   * progress is by hand, and also when it has measures and none has been read:
   * there is nothing to average, and `progress` must not be shown as one.
   */
  measuredProgress: number | null;
  dueQuarter: string | null;
  /**
   * The review period this objective will be scored in.
   *
   * Null for a standing operational goal, which belongs to no cycle and is
   * never scored. Anything that *will* be scored needs one — the API refuses to
   * send an objective for agreement with neither a cycle nor a quarter, because
   * an objective that belongs to no period cannot be agreed before it.
   */
  reviewCycleId: string | null;
  reviewCycleName: string | null;
  approval: ObjectiveApproval;
  /** The API's own wording. Do not keep a second copy of these five strings. */
  approvalLabel: string;
  /**
   * Whether the target is frozen. Derived by the API from `approval`, never
   * stored twice — a second field saying the same thing can disagree with it.
   */
  targetFrozen: boolean;
  submittedAt: string | null;
  agreedAt: string | null;
  /**
   * Why it was sent back, refused, or reopened. **The reason is the record.**
   *
   * Cleared when the objective is sent again, because it described a version
   * that no longer exists.
   */
  approvalNote: string | null;
  /**
   * Every time it was declined, oldest first: who, when, and what they said.
   *
   * `approvalNote` is cleared when the objective is sent again, so this is the
   * only record of an earlier decline once it has been resent. Absent from a
   * server that does not send it, and from the demo; a screen then has only
   * `approvalNote` and says nothing about earlier ones.
   */
  declines?: ApiDecline[];
  /** How often an agreed target has been reopened. Zero is the ordinary case. */
  revisionCount: number;
  revisedAt: string | null;
  keyResults: ApiKeyResult[];
  childCount: number;
  createdAt: string;
  updatedAt: string;
};

/** One decline of an objective, as the API keeps it. */
export type ApiDecline = { at: string; byName: string; reason: string };

/* -------------------------------------------------- the approval lifecycle */

/**
 * `POST /goals/:id/submit`.
 *
 * `sentTo` is who it was addressed to, as **employee ids**: the owner's line
 * manager, or else their department head, or else everybody who can edit
 * records — less the person sending. It used to be typed as a nullable string,
 * which the API has never sent, and nothing read it.
 *
 * **Empty is a real answer**: nobody else was asked to agree it. It is not who
 * it *reached* — each is notified and the API does not report whether the
 * notification landed — so a screen may count them and may not say they were
 * told.
 */
export type ApiObjectiveSubmitted = ApiGoal & { sentTo: string[] };

/** `POST /goals/:id/agree`. `note` is the API's one sentence about the freeze. */
export type ApiObjectiveAgreed = ApiGoal & { agreed: true; note: string };

export type ApiObjectiveSentBack = ApiGoal & { sentBack: true; reason: string };

export type ApiObjectiveRejected = ApiGoal & { rejected: true; reason: string };

/** `POST /goals/:id/revise`. The only way through the one-way door. */
export type ApiObjectiveReopened = ApiGoal & {
  reopened: true;
  reason: string;
  revisionCount: number;
};

/** `POST /goals/:id/publish`. `shared` is how many people were told. */
export type ApiGoalShared = ApiGoal & { shared: number };

/** `POST /goals/:id/complete`. Done is a judgement; the measures may disagree. */
export type ApiGoalCompleted = ApiGoal & {
  completed: true;
  measuresShortOfTarget: number;
};

/**
 * `POST /goals/:id/cancel`.
 *
 * `GoalStatus` has no `CANCELLED`, so the goal comes back as `OFF_TRACK` and
 * `note` says so. Do not render a "Cancelled" badge off the back of this.
 */
export type ApiGoalCancelled = ApiGoal & {
  cancelled: true;
  reason: string;
  note: string;
};

/** Every key-result write returns the goal's recomputed progress beside it. */
export type ApiKeyResultWritten = ApiKeyResult & {
  /**
   * Null when the goal has no measures, and also when none of them has been read
   * yet: there is nothing to average, so the goal keeps the figure it had.
   */
  goalProgress: number | null;
};

/**
 * What a section can be told. Leaving a key out leaves it as it is. Where a section sits in the
 * score is not one of them: its weight is set under Parts of the score.
 */
export type SectionBody = {
  name?: string;
  /** Blank or null clears it. */
  description?: string | null;
  order?: number;
  /**
   * Who is asked about it: the person, their manager, or both. Never empty and never a
   * colleague (the API refuses both in a sentence). Absent leaves it as it is, or both on
   * a new one.
   */
  askedOf?: SubsectionAudience[];
  /**
   * Only people who lead others are asked about it, and only they appear in it. Absent
   * leaves it as it is, or off on a new one.
   */
  managersOnly?: boolean; /** The departments it is asked of; an empty list is every department. Absent leaves it as it is. */
  departmentIds?: string[];
};

/**
 * What a subsection can be made with. One definition for the call and for the store's wrapper
 * of it, because a second inline copy is how the wrapper once refused a field the call took.
 */
export type CreateCompetencyBody = {
  name: string;
  sectionId?: string;
  description?: string;
  isCore?: boolean;
  scaleMax: number;
  answerKind?: AnswerKind;
  /** Absent: asked of whoever its section is, or both. It can narrow its section and never widen it. */
  askedOf?: SubsectionAudience[];
  managersOnly?: boolean; /** The departments it is asked of; empty or absent is every department. It can only narrow its section's. */
  departmentIds?: string[];
};

/** What a subsection can be told. `sectionId: null` takes it out of its section; absent leaves it. */
export type UpdateCompetencyBody = {
  name?: string;
  sectionId?: string | null;
  description?: string | null;
  isCore?: boolean;
  scaleMax?: number;
  active?: boolean;
  answerKind?: AnswerKind;
  askedOf?: SubsectionAudience[];
  managersOnly?: boolean;
  /** The departments it is asked of; an empty list is every department. Absent leaves it as it is. */
  departmentIds?: string[];
};

/** A section of an appraisal — "Core competency", a company's own values. */
export type ApiSection = {
  id: string;
  name: string;
  /**
   * What the section is for, in the company's own words. Null until written.
   * Optional because an API from before the column was added does not send it.
   */
  description?: string | null;
  order: number;
  competencyCount: number;
  /**
   * The old part of the score this section was filed under, or null for none. **No screen sets it
   * any more** (the "Counts towards" setting is gone): the server keeps what was stored, so nothing
   * already scored moves, and the first setup wizard, shown only against a server with no scoring
   * structure, still reads it to find the section a part's competencies sit under. Nothing else
   * reads it: what a section is worth is `weightBp`.
   */
  component: ScoreComponent | null;
  /**
   * The section's share of the whole score right now, set under Parts of the score. **Null when it
   * is not in the score**, and null is not zero: its ratings are recorded and simply do not enter
   * the score, and a screen saying "0%" would read as a weight somebody chose.
   */
  weightBp: number | null;
  /**
   * Who is asked about it: the person, their manager, or both. **Optional, and absent is not
   * "both"**: a server one deploy behind sends neither this nor `managersOnly`, and a screen
   * then offers no control for them, because it would be changing something that server does
   * not have. Read it through `whoIsAskedOf` in `lib/performance/who-is-asked.ts`.
   */
  askedOf?: SubsectionAudience[];
  /** Only people who lead others are asked about it, and only they appear in it. */
  managersOnly?: boolean;
  /**
   * The departments it is asked of. **Empty means every department, and absent is not "everyone"**:
   * a server one deploy behind sends none, and a screen then offers no control and says nothing.
   * It can narrow its parent's and never widen it (the API refuses that in a sentence).
   */
  departmentIds?: string[];
  /**
   * What its figure is worked out from: its questions, or one overall rating of its own (Phase 4c).
   * The company's saved setting, and with `?cycleId=` the period's own. **Optional, and absent means
   * the server did not say**, never "worked out from its questions".
   */
  workedOutFrom?: WorkedOutFrom;
  /**
   * The period asks its overall rating on the review form, so Record a level takes none for it. Sent
   * only on a list read for a period, and absent means the server did not say.
   */
  answeredOnForm?: boolean;
};

/**
 * How a subsection is answered when somebody records an answer on it directly.
 *
 * `RATING` is a level from 1 to the subsection's `scaleMax`, and is what every
 * subsection was before there were kinds. `BOOLEAN` is a yes or a no. `CHOICE`
 * is one pick from the subsection's own list, each pick carrying a score
 * somebody set by hand. Whatever the kind, an answer reduces to the same 0 to
 * 10,000 basis points on the API, so nothing about weights or bands changed.
 *
 * `TEXT` is a written answer, 1 to 4,000 characters, read by people and **never
 * scored**: the API leaves it out of every average and every part of the mark
 * (absent, never zero; ADR 0003), because a score is never made up from a
 * paragraph. A file answer is deliberately not a kind.
 */
export type AnswerKind = "RATING" | "BOOLEAN" | "CHOICE" | "TEXT";

/** One pick on a `CHOICE` subsection, and what picking it is worth. */
export type ApiChoiceOption = {
  id: string;
  label: string;
  /**
   * What a pick of this choice scores, 0 to 10,000 basis points. Set by hand and
   * never worked out from the other choices. A choice that any rating has picked
   * keeps its score for good: the API refuses to change it.
   */
  scoreBp: number;
  sortOrder: number;
  /**
   * How many ratings, in any period, picked this choice. Above 0 means its score
   * is fixed, which is the API's rule above, so an editor can say so before a
   * save is refused instead of after. Optional because a server one deploy behind
   * does not send it, and an absent count claims nothing: such a choice is not
   * shown as fixed.
   */
  ratingCount?: number;
};

/** What starting a new version of a subsection answers with. */
export type NewVersionResult = {
  /** The new subsection: same name and section, answered the way that was asked. */
  competency: ApiCompetency;
  /** The one it replaces, under the name it was given when it was retired. */
  retired: { id: string; name: string; ratingsKept: number };
  /** What moved or was left behind, in the API's own sentences. May be empty. */
  notes: string[];
};

export type ApiCompetency = {
  id: string;
  name: string;
  /** The subsection this competency lives under, or null if unfiled. */
  sectionId: string | null;
  /** "Core competency", "Behavioural competency", "Key result area", "Leadership". */
  sectionName: string | null;
  description: string | null;
  /** Expected of everybody, as against role-specific. */
  isCore: boolean;
  /**
   * The ceiling of the scale. A level means nothing without it. Carried for
   * every kind, and means nothing for a yes or no and for a pick.
   */
  scaleMax: number;
  active: boolean;
  archived: boolean;
  /**
   * Ratings of any kind recorded against it. Above 0, `answerKind` can no
   * longer be changed, which is how a screen knows to say so beforehand.
   */
  ratingCount: number;
  /**
   * How it is answered. **Optional on this side**, because a server that
   * predates answer kinds sends neither field, and the API's own rule is that a
   * subsection that does not say is `RATING`. Read it through `answerKindOf` in
   * `lib/performance/answer-kind.ts` rather than by hand, so that one decision
   * is made in one place.
   */
  answerKind?: AnswerKind;
  /**
   * The live choices, in `sortOrder`. **Read only when `answerKind` is
   * `CHOICE`**: a subsection switched away from `CHOICE` before its first
   * rating keeps its old choices, and the API still lists them.
   */
  choiceOptions?: ApiChoiceOption[];
  /**
   * Who is asked about it: the person, their manager, or both. It can narrow its section's and
   * never widen it. Optional, and absent is not "both", as on `ApiSection`.
   */
  askedOf?: SubsectionAudience[];
  /** Only people who lead others are asked about it, and only they appear in it. Optional, as above. */
  managersOnly?: boolean;
  /**
   * The departments it is asked of. **Empty means every department, and absent is not "everyone"**:
   * a server one deploy behind sends none, and a screen then offers no control and says nothing.
   * It can narrow its parent's and never widen it (the API refuses that in a sentence).
   */
  departmentIds?: string[];
  /** What its figure is worked out from (4c). Optional, as on `ApiSection`: absent is not "its questions". */
  workedOutFrom?: WorkedOutFrom;
  /** The period asks it on the review form (4c). Sent only for a period; absent is not "no". */
  answeredOnForm?: boolean;
};

/**
 * One line of somebody's framework.
 *
 * **`ratedAt: null` means never answered**, which is a different fact from a low
 * score and must not render as zero. It is not `level: null`: a yes or no and a
 * pick have no level, so their rows always carry `level: null` and are answered
 * all the same. `gap` is null until there is both a level and a target, and only
 * a rated level can have either.
 */
export type ApiCompetencyRow = {
  competencyId: string;
  name: string;
  sectionId: string | null;
  sectionName: string | null;
  isCore: boolean;
  scaleMax: number;
  /** Absent from a server that predates answer kinds, which means `RATING`. */
  answerKind?: AnswerKind;
  /** `RATING` only. `null` on a yes or no and on a pick, answered or not. */
  level: number | null;
  /** `BOOLEAN` only. `null` until somebody answers it. */
  boolValue?: boolean | null;
  /**
   * `TEXT` only: the words, in full. `null` on any other kind and while
   * unanswered. Optional because a server one deploy behind does not send it, and
   * an absent value draws nothing: never "No answer", never a zero.
   */
  textValue?: string | null;
  /**
   * `CHOICE` only: the id of the pick, which is what a form preselects by. Labels
   * are not unique and the pick may have been taken off the list since, so the
   * label below cannot stand in for it. `null` on any other kind and while
   * unanswered. Optional because a server one deploy behind does not send it, and
   * then nothing is preselected.
   */
  choiceOptionId?: string | null;
  /** `CHOICE` only: the label of the pick, which is shown but never matched on. */
  choiceOptionLabel?: string | null;
  target: number | null;
  gap: number | null;
  note: string | null;
  ratedAt: string | null;
  /** What it is worked out from (4c). Optional: absent is not "its questions". */
  workedOutFrom?: WorkedOutFrom;
  /** The period asks it on the review form (4c). Sent only for a period; absent is not "no". */
  answeredOnForm?: boolean;
};

export type ApiEmployeeCompetencies = {
  employeeId: string;
  employeeName: string;
  rows: ApiCompetencyRow[];
  summary: { total: number; rated: number; gaps: number };
  /**
   * The sections worked out from their own overall rating, each with the latest rating recorded for
   * it (4c). Absent from a server that predates it, and absent is not "there are none".
   */
  sectionRows?: ApiSectionRow[];
};

/** A gap is arithmetic: `target - level`, latest rating only. */
export type ApiGap = {
  employeeId: string;
  employeeName: string;
  departmentId: string | null;
  competencyId: string;
  competencyName: string;
  sectionId: string | null;
  sectionName: string | null;
  isCore: boolean;
  level: number;
  target: number;
  scaleMax: number;
  gap: number;
  ratedAt: string;
};

export type ApiRating = {
  id: string;
  competencyId: string;
  employeeId: string;
  /** Absent from a server that predates answer kinds, which means `RATING`. */
  answerKind?: AnswerKind;
  /** `RATING` only. A yes or no, a pick and a written answer have no level. */
  level: number | null;
  /** `BOOLEAN` only. */
  boolValue?: boolean | null;
  /** `TEXT` only: the words. */
  textValue?: string | null;
  /** `CHOICE` only. */
  choiceOptionId?: string | null;
  /** `CHOICE` only. */
  choiceOptionLabel?: string | null;
  target: number | null;
  note: string | null;
  createdAt: string;
};

export type ApiCycle = {
  id: string;
  name: string;
  stage: ReviewCycleStage;
  /** The API's own wording for the stage. Use it rather than a second copy. */
  stageLabel: string;
  /**
   * When an administrator put this period away, or `null` while it is in the lists.
   *
   * **Optional, and absent means the server did not say**, never "not archived": a server that
   * predates the archive sends no such field, and then no archive control is drawn for it. `null`
   * is the server saying it is not archived.
   */
  archivedAt?: string | null;
  dueDate: string | null;
  /**
   * The time of day on `dueDate`, "HH:mm" in the company's timezone. Present whenever there is a due date
   * (a period that chose none is due at 23:59) and `null` without one. **Optional, and absent means the
   * server did not say**: a server that predates it sends none, and the date is then the day alone.
   */
  dueTime?: string | null;
  /**
   * What the period covers. Both dates or neither — the API refuses half of a
   * range, in the payload *and* in the resulting row.
   *
   * Null on every cycle written before this existed, and **nothing was
   * back-filled**: a period derived from a name would be a guess presented as
   * a record. "H2 2026 appraisal" is not evidence that July is the start.
   */
  periodStart: string | null;
  periodEnd: string | null;
  /**
   * What the company wants to say above question 1, in its own words.
   *
   * Plain text rendered with its line breaks, deliberately **not** markdown: a
   * parser here is a second rendering path for HR-authored content on a screen
   * every employee opens, and the one thing anybody needs a link for has its
   * own field.
   */
  instructions: string | null;
  /** A link to the company's own guide. `http(s)` only — the API refuses the rest. */
  guideUrl: string | null;
  questionCount: number;
  reviewCount: number;
  /**
   * Whether the scoring weights are frozen onto this cycle.
   *
   * False on a cycle that started before the snapshot existed, and the score
   * then says `weightsFrom: "current"`. A reader who cannot tell a frozen set
   * from a live one cannot tell whether the mark on screen is the one awarded.
   */
  scoringFrozen: boolean;
  /**
   * How the mark is made up for this period, and whether it is still open to
   * change. Absent from an API older than per-period weights, so optional.
   */
  weights?: CycleWeights;
  /**
   * This server keeps whose answer counts and who rates a written answer on a question, so the question
   * form can offer both before any question exists to say so. **Absent from a server that predates it,
   * and absent means neither is drawn** for a question not yet written, never "off". A question that
   * already carries `countsFor` or `ratedBy` says it for itself.
   */
  questionSides?: boolean;
  /**
   * What weighting the appraisers' overall mark does, in the API's own words, for
   * **this period's** weights: a sibling of `weights`, so that the screen that sets
   * a period's weights says what the weight does without writing a sentence of its
   * own. Absent from a server that predates the part, and then nothing is said.
   * See `ApiScoringWeights.managerAppraisalNote`, which is the company's.
   */
  managerAppraisalNote?: string;
  /** Empty means everybody — see `createCycle`'s own note. */
  departmentIds: string[];
  /** Null means no automatic reminder, which is the default. */
  remindDaysBefore: number | null;
  /** Off by default. Lets a manager add their own questions, scoped to their team. */
  managersCanAddQuestions: boolean;
  /**
   * Whether the period lets the person and their manager add a comment beside an answer (a rating, a
   * yes or no, or a pick). Off for every period that existed and for a new one until it is turned on, and
   * fixed once the period starts. A comment is read by people and never counts towards a score.
   * **Optional, and absent means the server did not say**, never off: a server that predates it sends none
   * and then no control for it is drawn.
   */
  allowAnswerComments?: boolean;
  /** The manager's review also asks how far the person could go. On by default. */
  askPotential?: boolean;
  /**
   * Whether the Owner is themselves appraised in this period.
   *
   * Off by default. The Owner reports to nobody, so the reporting line has no
   * author to supply for their form, and before this they appeared in every
   * period as somebody with no mark and no way out short of archiving them.
   *
   * **Excluded as a subject, never as an appraiser.** Whoever is left out still
   * reviews the people who report to them — this is a decision about whose
   * performance is being judged, not about who does the judging.
   */
  appraiseOwner: boolean;
  /**
   * Whether the HR manager is themselves appraised in this period.
   *
   * Its own field rather than half of one shared with `appraiseOwner`, because
   * the two decisions are unrelated: an HR manager is an employee with a
   * manager like anybody else, so a company that does not appraise the person
   * who owns it may still want its HR manager appraised.
   */
  appraiseHrManager: boolean;
  /**
   * Whether only the people who lead others are appraised: somebody reports to them, they lead a team or
   * they head a department. A narrowing beside the departments; a person has to satisfy every one that is
   * set. Fixed once the period starts.
   *
   * **Optional on this side, and absent means the server did not say.** A server that predates it sends
   * none of the three, and nothing is drawn or claimed for it: absent is never "everybody", because a
   * control for a setting the server would drop looks saved and moves nobody.
   */
  appraiseManagersOnly?: boolean;
  /** The job roles the period covers. Empty means any job role. Ids; the screen names them from the catalogue. */
  jobRoleIds?: string[];
  /** The teams the period covers: a member of at least one. Empty means any team. */
  teamIds?: string[];
  createdAt: string;
};

export type ApiCycleActivated = ApiCycle & {
  reviewsCreated: number;
  participants: number;
  /** How many people were told in the app. Not an email count — see the store. */
  notified: number;
  /**
   * Anybody the cycle started without an appraiser, by name.
   *
   * Starting a cycle fills in the obvious mapping — one line manager each — so
   * this is the people who have no manager either. They will finish the cycle
   * with no mark unless somebody is assigned, which is why it is a name list and
   * not a count.
   */
  withoutAppraiser: string[];
  /**
   * Who was given their department head because nobody is recorded as their
   * manager, by name. Only a server with that rule sends it (today's does not), so
   * it is optional: absent says nothing and an empty list says nobody was.
   */
  viaDepartmentHead?: string[];
  /**
   * Who was given HR as appraiser because nobody above them is recorded, by name.
   * Starting never refuses for this. Absent from a server that does not send it.
   */
  viaFallback?: string[];
  /**
   * Anybody with nothing agreed to be scored against, by name.
   *
   * Named for the same reason. Delivery against objectives is one of the four
   * parts the framework seeds, and an employee with no agreed objective has
   * nothing under that heading — a cycle that starts silently is how half a
   * company reaches the end of a period unscored.
   */
  withoutAgreedObjectives: string[];
  /** The weights this cycle is now frozen against, in basis points. */
  scoringWeights: WeightSet;
};

export type ApiCyclePublished = ApiCycle & {
  published: true;
  submitted: number;
  /** Reported, never refused: people leave mid-cycle. */
  unsubmitted: number;
  notified: number;
  /** Who finishes with no mark, by name. A count is not something to act on. */
  unscored: string[];
  /** Written but not finalised: they can read the appraisal, and not the score. */
  notFinalised: string[];
};

/** `POST /cycles/:id/finalise`. One batch: ask again while `remaining` is above 0. */
export type ApiCycleFinalised = {
  finalised: number;
  /** Made final, but the person has no sign-in, so nothing reached them. */
  notTold: string[];
  /** Not made final, each with the API's reason. */
  left: { employeeId: string; employeeName: string; reason: string }[];
  remaining: number;
};

/** One step of the appraisal, in order: questions, core, behavioural, leadership (only when asked), submitted. */
export type ApiProgressStep = {
  key: string;
  label: string;
  total: number;
  answered: number;
  done: boolean;
};

export type ApiProgressPerson = {
  employeeId: string;
  employeeName: string;
  selfSubmitted: boolean;
  submitted: boolean;
  overallRating: number | null;
  /** The manager's step waits for the self review; the sentence says why. */
  locked: boolean;
  lockedReason: string | null;
  currentStep: string | null;
  steps: ApiProgressStep[];
};

/**
 * `GET /performance/cycles/:id/appraisal-progress`. `mine` is the caller's own
 * self review, `team` the people they appraise (everybody, for HR) and null when
 * they appraise nobody, `totals` is HR's. Every part is optional here: a server
 * that does not have the route answers 404 and the screen says nothing is there.
 */
export type ApiAppraisalProgress = {
  cycleId: string;
  cycleName: string;
  stage: ReviewCycleStage;
  mine: {
    reviewId: string | null;
    submitted: boolean;
    currentStep: string | null;
    steps: ApiProgressStep[];
  } | null;
  team: ApiProgressPerson[] | null;
  totals?: {
    people: number;
    selfSubmitted: number;
    managerStarted: number;
    managerSubmitted: number;
  };
};

export type ApiNotifyObjectives = {
  notified: number;
  alreadyHad: number;
  /** People with no sign-in cannot be told in the app. Absent from older servers. */
  noAccount?: number;
  /**
   * When people were last asked: now, or the last time when this press asked
   * nobody because they had all been asked in the day. Absent when nobody has
   * been asked at all.
   */
  askedAt?: string;
};

export type ApiRemindResult = {
  cycleId: string;
  outstanding: number;
  reminded: number;
  /** People with no sign-in cannot be chased in the app. Say so. */
  noAccount: number;
};

/**
 * One person's row in a cycle. Peer forms are counted, never named.
 *
 * `managers` is a list, not a single field: with `multiAppraiser` on, one
 * person can have more than one manager review — a line manager and a
 * functional manager both writing about the same cycle — and each needs its
 * own reviewId or there is no way to open, write or finalise it. With one
 * appraiser (the default) this holds exactly one entry.
 */
export type ApiParticipant = {
  employeeId: string;
  employeeName: string;
  departmentId: string | null;
  self: { reviewId: string; submitted: boolean } | null;
  managers: {
    reviewId: string;
    submitted: boolean;
    finalised: boolean;
    managerName: string;
    rating: number | null;
  }[];
  peers: { asked: number; answered: number };
};

/** "9 of 13": how many are done out of how many it applies to. */
export type ApiProgressCount = { done: number; of: number };

export type ApiCycleParticipants = {
  cycleId: string;
  cycleName: string;
  stage: ReviewCycleStage;
  rows: ApiParticipant[];
  counts: {
    people: number;
    selfDone: number;
    managerDone: number;
    /**
     * People with a self-review form, and people with a manager review: what
     * `selfDone` and `managerDone` are out of (UAT 23 Nov, U103). The same
     * figures as the report's `progress`. Absent from an older API.
     */
    selfTotal?: number;
    managerTotal?: number;
  };
};

/**
 * Who a directly rated subsection can be put to on the review form. The API
 * refuses anything else, colleagues included: a subsection's answer is given by
 * the person or by their manager.
 */
export type SubsectionAudience = "SELF" | "MANAGER";

export type ApiQuestion = {
  id: string;
  reviewCycleId: string;
  /** The subsection this sits under, or null for a cycle-wide question. */
  competencyId: string | null;
  prompt: string;
  kind: ReviewQuestionKind;
  /** Empty means everybody. */
  askedOf: ReviewAudience[];
  required: boolean;
  options: string[];
  /** For a CHOICE question: also accept a typed answer, not only the list. */
  allowCustom: boolean;
  order: number;
  /** Who wrote it — HR's standard set, or a manager's own addition. */
  source: "HR" | "MANAGER";
  /** Non-empty only for a MANAGER question. */
  departmentIds: string[];
  /**
   * True when this question **is** a directly rated subsection's own answer, put
   * on the form by this period (`PUT .../subsection-questions/:competencyId`).
   * Its `prompt` is the subsection's name, its `kind` is derived from how the
   * subsection is answered, `askedOf` is a non-empty subset of the person and
   * their manager, and it is always required.
   *
   * **Optional on this side, and absent means an ordinary question.** A server
   * that predates it sends neither this nor `competencyName`, and every screen
   * then behaves exactly as it did.
   */
  answersSubsection?: boolean;
  /** The subsection's name. Sent with a subsection question only. */
  competencyName?: string;
  /**
   * True when this question **is** a section's own overall rating, put on the form by this period
   * (`PUT .../section-questions/:sectionId`, 4c). Its `prompt` is the section's name and its answer is
   * a level on the company's five rating names. Optional, and absent means an ordinary question.
   */
  answersSection?: boolean;
  /**
   * The section the question is filed under, or **null for a general question**, which is asked
   * and read and never scored. A question under a subsection sits in that subsection's section.
   * Optional: a server one deploy behind sends none of these three, and a screen then files
   * nothing under a section and says nothing about it.
   */
  sectionId?: string | null;
  sectionName?: string | null;
  /**
   * Whether the answer to this question counts towards the score. Off for every question that
   * existed before it, and only a rating, a yes or no, or a pick whose choices have scores, filed
   * under a section, may turn it on. **Optional, and absent means the server did not say**: not
   * "does not count", so nothing about a score is claimed for it.
   */
  countsTowardsScore?: boolean;
  /**
   * This question's own say on comments with answers: `true` or `false` overrides the period's setting,
   * `null` follows it. Only a rating, a yes or no, or a pick can take one. **Optional, and absent means the
   * server did not say**, not "follows the period": no control for it is drawn.
   */
  allowComment?: boolean | null;
  /**
   * Whether an answer to this question can carry a comment, as the server works it out for the people who
   * write the questions (its kind, who it is asked of, its own setting else the period's). The server
   * decides; nothing here works the rule out. Absent means the server did not say.
   */
  commentsAllowed?: boolean;
  /**
   * The live choices of a **counting** pick question, each with what picking it is worth, in the
   * order they are offered. `null` when it has none (a question that does not count keeps its
   * `options` as plain text). Optional: a server one deploy behind sends neither this nor the flag.
   */
  scoredOptions?: ApiScoredOption[] | null;
  /**
   * Only people who lead others are asked it. Its own flag only: it is also so whenever its
   * subsection or its section is, and the form says so (`ApiFormQuestion.managersOnly`).
   */
  managersOnly?: boolean;
  /**
   * Whose answer counts towards the score: `NONE` does not count, `BOTH` counts every side the
   * question is asked of, `MANAGER` counts the manager's answer only (the employee is asked it too and
   * theirs is read, not scored). **Optional, and absent means the server did not say**: not "does not
   * count", and the three-way choice is not drawn. `countsTowardsScore` still says the same as a boolean.
   */
  countsFor?: QuestionSides;
  /**
   * Who rates a written answer: `NONE` leaves it read and never scored, `MANAGER` or `BOTH` puts a rating
   * on the five rating names beside the words, and **the rating** is what counts. Only a written question
   * is rated. Optional, and absent means the server did not say, so nothing about rating is drawn.
   */
  ratedBy?: QuestionSides;
  /**
   * A second wording of the question, shown **only to the manager**: their form reads this where the
   * employee and a colleague read `prompt`. `null` is one wording for everybody. Sent to the people
   * who write the questions and never on a review's form, whose `prompt` is already the wording for
   * that form. **Optional, and absent means the server did not say** (one deploy behind): not "has
   * none", so no switch is drawn for it and a save that sent one says it was not kept.
   */
  managerPrompt?: string | null;
  /**
   * This question's own split across the tiers of appraiser, in basis points for each tier that counts, or
   * `null` to use its section's. **Optional, and absent means the server does not have tiers**: not "uses its
   * section's split", so no control is drawn for it. Set with `PUT /questions/:id/tier-split`.
   */
  tierSplit?: Partial<
    Record<"MANAGER" | "TEAM_LEAD" | "MANAGEMENT", number>
  > | null;
};

/** The three answers to "whose answer counts" and "who rates a written answer". */
export type QuestionSides = "NONE" | "MANAGER" | "BOTH";

/**
 * One choice of a pick question that counts towards the score, and what picking it is worth.
 *
 * `scoreBp` is 0 to 10,000 and set by hand: nothing here works one out from the others. It is read
 * by whoever writes the question and **is never sent to a person answering it** (`ApiFormQuestion.choices`
 * carries labels and ids only), because a person decides which description fits, not which figure.
 */
export type ApiScoredOption = {
  id: string;
  label: string;
  scoreBp: number;
  order: number;
};

/**
 * Where a question sits on a form, for the form to draw its headings from.
 *
 * `section` is null for a general question and `subsection` is null for a question directly under
 * its section. A subsection has no order of its own, so a form groups them as its questions
 * appear. Read it through `groupBySection` in `lib/performance/form-groups.ts`.
 */
export type ApiPlacement = {
  section: { id: string; name: string; order: number } | null;
  subsection: { id: string; name: string } | null;
};

/**
 * What a form needs to know about the subsection a question is the answer to.
 *
 * `choices` is for `CHOICE` only: the active choices in `sortOrder`, **labels and
 * ids and never their scores**. A person answering a pick-one question decides
 * which description fits, not which score they want.
 */
export type ApiSubsectionOnForm = {
  name: string;
  answerKind: AnswerKind;
  /** The ceiling of the subsection's own scale, which is not the company's. */
  scaleMax: number;
  choices: { id: string; label: string }[];
};

/**
 * The subject's own answer to a subsection question, shown on their manager's
 * form beside the manager's own control.
 *
 * Only ever present on a MANAGER form, and `null` there until the subject has
 * **sent** their self-review: a draft is not shown to the person marking them.
 * Null is nothing to show, never "No answer" and never a 0.
 */
export type ApiSelfAnswer = {
  ratingValue: number | null;
  boolValue: boolean | null;
  choiceOptionId: string | null;
  /** The label of the pick, for display. */
  choiceValue: string | null;
  /**
   * The person's own words, for a subsection that is answered in words. Optional
   * because a server that predates written answers sends no such key, and an
   * absent or blank one draws nothing.
   */
  textValue?: string | null;
  /**
   * The person's own comment beside that answer, from the review they **sent**. Optional: a server that
   * predates comments sends none, and an absent or blank one draws nothing.
   */
  comment?: string | null;
  answeredAt: string | null;
};

export type ApiAnswer = {
  ratingValue: number | null;
  textValue: string | null;
  choiceValue: string | null;
  /**
   * `CHOICE` subsection answers only: the id of the pick, which is what an
   * answer is matched on (`choiceValue` is its label, and two choices can share
   * one). Optional because a server that predates subsection questions sends no
   * such key.
   */
  choiceOptionId?: string | null;
  /**
   * A **scored** pick-one question's answer, as the response row carries it: the id of the choice
   * (`ApiFormQuestion.choices`). Optional because a server that predates question scoring sends no
   * such key; it is read together with `choiceOptionId` (`savedPickId`), and the label saved beside
   * it (`choiceValue`) is only ever for display.
   */
  questionOptionId?: string | null;
  boolValue: boolean | null;
  /**
   * The comment beside this answer, or null. Read by whoever may read the answer and never scored. Optional:
   * a server that predates comments sends none, and absent or blank draws nothing, never "No comment".
   */
  comment?: string | null;
  /**
   * The evidence attached to this answer, or null.
   *
   * **Metadata only, never the bytes.** The file comes down its own route —
   * `evidenceFile` below — so a form with three attachments is three small
   * numbers here rather than thirty megabytes of base64 in a JSON body
   * somebody's phone has to parse.
   *
   * Only ever set on a `FILE` question, where every value field above is null:
   * the file is the answer rather than a decoration on one.
   */
  attachment: {
    id: string;
    filename: string;
    contentType: string;
    sizeBytes: number;
  } | null;
  answeredAt: string;
};

export type ApiReview = {
  id: string;
  cycleId: string;
  cycleName: string;
  cycleStage: ReviewCycleStage;
  dueDate: string | null;
  /** The time of day on `dueDate`, in the company's timezone. Absent from a server that predates it. */
  dueTime?: string | null;
  /**
   * The period this form is about, on a list row as well as a form.
   *
   * "January to July 2026" is what a person recognises; the cycle's name is
   * what somebody in HR typed. Null where the cycle states no period.
   */
  periodStart: string | null;
  periodEnd: string | null;
  kind: ReviewKind;
  /** The API's wording: "Self-review", "Manager review", "Peer feedback". */
  kindLabel: string;
  /** True for peer feedback. No author is returned, to anybody. */
  anonymous: boolean;
  subjectId: string;
  subjectName: string;
  authorId: string | null;
  authorName: string | null;
  /** One appraiser's overall mark. Not the rating the person is told: see `outcome`. */
  rating: number | null;
  /**
   * The rating a person is told, which is the period's score of record and not any
   * one appraiser's mark (UAT 23 Nov, U36 / PERF-2; and F42 of the Performance test,
   * where an Overview said "Exceeds Expectations", one appraiser's mark, for a
   * person whose record said "Meets Expectations, 3.1"). On a manager's review once
   * it is final or the period is published: the company's band word and the score on
   * the 1.0 to 5.0 scale, each `null` when nothing was recorded. `null` on any other
   * form. Sent by the review itself and by the rows of the person's own list
   * (`aboutMe`); absent from an older API. Read it through `outcomeWords`, and
   * decide which line to print with `ratingToRead`.
   */
  outcome?: { bandLabel: string | null; scoreOutOf5: number | null } | null;
  summary: string | null;
  submitted: boolean;
  submittedAt: string | null;
  answerCount: number;
  /**
   * A self-appraisal its author is still writing, read by somebody else: the answers,
   * the mark and the summary are held back until they send it. Absent otherwise.
   */
  unsent?: boolean;
  /**
   * Sign-off. **Presence, never a falsy stand-in.**
   *
   * `finalised` is a one-way door: after it the rating is what the employee was
   * told, and it cannot be re-marked. Then they either acknowledge or formally
   * dispute — one or the other, and never neither by omission, which is why the
   * cycle register names whoever has not answered rather than counting silence
   * as agreement.
   *
   * `acknowledged` and `disputed` are mutually exclusive and both start false.
   * A screen must not read `!acknowledged` as "they disagreed": the third state
   * is that nobody has asked them yet, and that is the common one.
   */
  finalised: boolean;
  finalisedAt: string | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  disputed: boolean;
  disputedAt: string | null;
  /**
   * What the employee said. Optional on an acknowledgement, required on a
   * dispute — so a non-null value here does not tell you which act it was.
   */
  employeeComment: string | null;
  /**
   * On a form in the list of what you have to write: why Send would be refused
   * right now, in the API's own sentence, or `null` when it would not. The same
   * rule and the same sentence as the form's own `sendBlockedBy`, so the row can
   * say it before the form is opened.
   *
   * **Absent from a server that predates it, and from any list that is not a work
   * list, and absent means there is nothing to say**, never "Send is open".
   */
  sendBlockedBy?: string | null;
};

/**
 * `POST /reviews/:id/finalise`.
 *
 * `subjectNotified` is false for somebody with no sign-in — a cleaner on the
 * payroll who does not use the product. The acknowledgement still has to be
 * recorded, on paper if necessary, and reporting this is what stops "we told
 * them" from being assumed.
 */
export type ApiReviewFinalised = ApiReview & {
  finalised: true;
  subjectNotified: boolean;
  /**
   * What was kept with the rating: how many tasks, whether that is all of them, and when the
   * record is removed. `null` when nothing was kept, which is every company until it chooses a
   * period. Optional because an older server does not send it, and **absent says nothing**:
   * the screen mentions a record only when this is there and not `null`.
   */
  workEvidence?: {
    items: number;
    total: number;
    truncated: boolean;
    retainUntil: string;
  } | null;
};

export type ApiReviewAcknowledged = ApiReview & { acknowledged: true };

/** The rating does not move. `note` is the API's sentence saying so. */
/* `ApiReviewDisputed` was here — the response shape of the dispute endpoint,
   which this product no longer calls. The `disputed` and `disputedAt` fields
   on `ApiReview` itself stay: they are how an existing dispute is read. */

export type ApiFormQuestion = {
  id: string;
  /** The subsection this sits under, or null for a cycle-wide question. */
  competencyId: string | null;
  prompt: string;
  kind: ReviewQuestionKind;
  required: boolean;
  options: string[];
  /** For a CHOICE question: also accept a typed answer, not only the list. */
  allowCustom: boolean;
  order: number;
  answer: ApiAnswer | null;
  /**
   * Where the question sits: its section, and the subsection under that. What a form draws its
   * headings from. **Optional, and absent means no headings**: a server one deploy behind sends
   * none, and the form is then one list as it always was.
   */
  placement?: ApiPlacement;
  /**
   * Only people who lead others are asked it: its own flag, its subsection's or its section's.
   * Optional, as above. The form already leaves such a question off the form of somebody who
   * leads nobody, so this is for a screen that wants to say why a question is there.
   */
  managersOnly?: boolean;
  /**
   * The departments it is asked of, whichever of its own, its subsection's and its section's is
   * narrowest. Empty is every department. Optional, and absent is not "everyone".
   */
  departmentIds?: string[];
  /**
   * True when this question is a directly rated subsection's own answer, so its
   * `prompt` is the subsection's name and its answer is recorded as the person's
   * rating of it. **Absent means an ordinary question**, which is what a server
   * that predates it sends for every one. Read it through
   * `isSubsectionQuestion` in `lib/performance/subsection-answer.ts`.
   */
  answersSubsection?: boolean;
  /** Sent with `answersSubsection: true`, and what the form is drawn from. */
  subsection?: ApiSubsectionOnForm;
  /**
   * True when this question is a section's own overall rating (4c): its `prompt` is the section's
   * name, its `kind` is `RATING` on the company's five rating names, and it is answered like any
   * rating question. **Absent means an ordinary question.** Read it through `isSectionQuestion` in
   * `lib/performance/section-answer.ts`.
   */
  answersSection?: boolean;
  /** Sent with `answersSection: true`: which section it is the overall rating of. */
  section?: { id: string; name: string; scaleMax: number };
  /**
   * Whether the answer to this question counts towards the score. **Absent means the server did
   * not say, and nothing is claimed**: never "does not count". An unscored question is answered
   * exactly as it always was.
   */
  countsTowardsScore?: boolean;
  /**
   * Whether an answer to this question, **on this form**, can carry a comment: the kind, the form's
   * audience (colleague feedback never can) and the question's own setting else the period's. The server
   * decides. **Absent means the server did not say**, never "takes one": a comment box is drawn only where
   * this is true.
   */
  commentsAllowed?: boolean;
  /**
   * The live choices of a **counting** pick-one question: ids and labels, **never their scores**.
   * What is picked is sent as the choice's id (`AnswerBody.choiceOptionId`) and read back by the label
   * saved with it. Absent on every other question, and a pick question with none is answered by its
   * text as before. Read it through `isScoredPick` in `lib/performance/scored-pick.ts`.
   */
  choices?: { id: string; label: string }[];
  /**
   * The finished work the person pinned to this answer, on a **self-review** only: their own
   * choice, with a note of their own, read by whoever may read the review. Absent on every other
   * form and from a server that predates pins, and absent means there is nothing to show, never
   * "they pinned nothing". Read it through `pinsOf` in `lib/api/work-pins.ts`, which keeps only
   * what is a pin and no title.
   */
  pins?: ApiPin[];
  /**
   * The subject's own answer, on their manager's form only. `null` and absent
   * are the same thing: nothing to show.
   */
  selfAnswer?: ApiSelfAnswer | null;
  /**
   * Whether the answer **on this form** counts towards the score: the question counts and this form's
   * side is one it counts on, or it is a written question this form rates. It differs from
   * `countsTowardsScore` on the employee's form of a question that counts the manager's answer only.
   * **Absent from a server that predates it, and absent means the server did not say**: the mark beside
   * the question then follows `countsTowardsScore` as it always did.
   */
  countsHere?: boolean;
  /** Who rates a written answer (`NONE`, `MANAGER` or `BOTH`). Absent from a server that predates it. */
  ratedBy?: QuestionSides;
  /**
   * Whether this form's answer takes a rating on the five rating names beside its words: only a written
   * question rated by this form's side. Then the answer is `textValue` and `ratingValue` together, the
   * rating can follow the words, and a required question is not finished until it has one. **Absent
   * means no rating control**, never "rated by nobody it is shown to".
   */
  takesRating?: boolean;
};

export type ApiReviewDetail = ApiReview & {
  /** Whether *this* caller is the one who has to fill it in. */
  mine: boolean;
  /**
   * Whether the company's appraisal forms end with an overall mark: its setting
   * in Appraisal scoring, sent with the form so the page that draws it needs no
   * second request. **Absent from a server that predates the setting, and absent
   * means off**, never on: a form must not ask for something the company has not
   * chosen. The API takes a `rating` either way, and a review that already
   * carries one still shows it.
   */
  overallMark?: boolean;
  /**
   * Whether the form **has to** end with an overall mark: true only on a manager's
   * form in a period that weights the Manager appraisal part, because without one
   * that appraiser's share of the mark would be silently left out and two people
   * in one period could be scored on different mixes. Then `overallMark` is true
   * too, whatever the company's own setting says. **Absent from a server that
   * predates it, and absent means not required**, never required: the API still
   * refuses a send without one where it is, in a sentence the form shows.
   */
  overallMarkRequired?: boolean;
  /**
   * Whether this company lets people pin their own finished project work to an answer: its
   * "Work in review answers" setting (and Projects) in Appraisal scoring, sent with the form so
   * the page needs no second request. **Absent from a server that predates it, and absent means
   * off**, never on: a form must not offer something the company has not chosen. Pins that were
   * already written are drawn whatever this says.
   */
  workPins?: boolean;
  /**
   * Why Send would be refused right now, in the API's own sentence, or `null`
   * when it would not.
   *
   * It is the rule that holds a manager's review until the employee has sent
   * their self-appraisal (released by a past due date, by the appraiser holding
   * the records permission, or when nobody was asked for one). Only the author
   * of an unsent form is told, because it is a fact about their next press. The
   * form says it at the start and keeps Send shut, so nobody fills in twelve
   * answers to learn at the end that it could not go.
   *
   * **Absent from a server that predates it, and absent means there is nothing
   * to say**, never "Send is open": the API still refuses at Send with the same
   * sentence, and the form shows that.
   */
  sendBlockedBy?: string | null;
  /**
   * HR sent this form back, and why. Only on the author's own form while it is waiting to be sent again.
   *
   * `sentence` is the API's own words ("HR sent this back on 5 Dec 2026. Their reason:") and `reason` is
   * what HR wrote, drawn beneath it as it was written. The notification that tells the author to open the
   * form never carries the reason: it is feedback on somebody's work, so it is read here, behind the
   * sign-in.
   *
   * **Absent when the form was not sent back, and from a server that predates it**, which a screen reads
   * as nothing to say, never as "HR had no reason".
   */
  revisionRequest?: { sentence: string; reason: string; requestedAt: string };
  /**
   * What HR recommended when this rating was made final, or `null`. Read by
   * whoever may read the review, the person it is about included once the rating
   * is theirs to read, so it is part of what they are told. **Absent from a server
   * that predates it, and absent means there is none to show**, never "HR chose
   * to say nothing". It is also the screen's only way to know the server keeps a
   * recommendation at all, so the box that writes one is offered only where the key
   * is present (`null` counts): an older server ignores the body of the finalise.
   */
  hrRecommendation?: string | null;
  /**
   * What the author is to the subject, on a manager form.
   *
   * **Absent when there is no appraiser assignment** — not a role of "line
   * manager" and not a weight of 0. A manager review written before the mapping
   * existed has no answer to this question, and rendering "0% of the mark" would
   * be a wrong claim rather than a blank. Check for the key, not for a value.
   */
  appraiser?: ApiAppraiserContext;
  /**
   * Why this form exists, and where the guide is. **On the detail only.**
   *
   * The API does not put these on a list row and this type does not either:
   * four paragraphs belong on the screen somebody is filling in, not on
   * twenty-five rows they are scanning.
   */
  instructions: string | null;
  guideUrl: string | null;
  /** The period asks a manager how far the person could go. Absent from an older API. */
  askPotential?: boolean;
  /**
   * What on this form counts towards the score, and whose answer: how many questions count and the
   * server's own sentence about it (one appraiser, several with their shares, or the person's own).
   * **Absent when nothing on the form counts and from a server that predates question scoring, and
   * absent means there is nothing to say**, never "nothing counts". The line is drawn as it came.
   */
  scoredAnswers?: { count: number; line: string };
  questions: ApiFormQuestion[];
  /** Prompts, not ids: a refusal that names the questions is a refusal you can act on. */
  outstanding: string[];
};

/**
 * Whether a review's overall mark belongs on the screen showing it.
 *
 * The company's setting decides, and a mark that was given is never hidden
 * because the setting moved. So: a review that carries a mark shows it, and one
 * that carries none shows "None given" only where the company asks for one.
 * Where the company does not, a row saying nobody gave a mark is a row about
 * something that cannot happen, and "None given" reads as something missing.
 *
 * The same rule the answering form follows, read from the same field. Absent
 * means off (see `ApiReviewDetail.overallMark`), so a server that predates the
 * setting shows no empty row either.
 */
export function showsOverallMark(
  review: Pick<ApiReviewDetail, "rating" | "overallMark">,
): boolean {
  return review.rating !== null || review.overallMark === true;
}

/* -------------------------------------------------- multi-appraiser mapping */

/** Mirrors `AppraiserRole`. */
export type AppraiserRole =
  "LINE_MANAGER" | "FUNCTIONAL_MANAGER" | "PROJECT_LEAD" | "SKIP_LEVEL";

export type ApiAppraiserContext = {
  role: AppraiserRole;
  /** The API's wording. Do not keep a second copy of these labels. */
  roleLabel: string;
  /** Basis points. 10000 is the whole mark. Never a float. */
  weightBp: number;
  note: string | null;
  /** How many appraisers this person has, so "30%" reads as a share of what. */
  appraiserCount: number;
  /**
   * The Manager appraisal part's share of the whole mark in this period, in basis
   * points: what the overall marks of everybody who appraises this person are
   * worth between them. **0 when the period does not weight it**, which is the
   * ordinary case, and then the overall mark is for reference only.
   *
   * **Absent from a server that predates the part, and absent says nothing**:
   * not 0, and so not "does not count". The strip makes no claim about the mark
   * without it (`appraiserStripLine`).
   */
  markShareBp?: number;
};

export type ApiAppraiser = {
  assignmentId: string;
  appraiserId: string;
  appraiserName: string;
  jobTitle: string;
  role: AppraiserRole;
  roleLabel: string;
  weightBp: number;
  note: string | null;
  /** Null until the cycle has started and the form exists. */
  reviewId: string | null;
  submitted: boolean;
  rating: number | null;
  /** Archived or exited: their share of the mark can never be filled in. */
  unavailable: boolean;
  /**
   * Where this appraiser came from. `HR_FALLBACK` is a stand-in: nobody above the
   * person is recorded, so HR appraises. Absent from a server that does not send
   * it, and then nothing is claimed about where the appraiser came from.
   */
  source?: AppraiserSource;
};

export type AppraiserSource =
  "REPORTING_LINE" | "DEPARTMENT_HEAD" | "HR_FALLBACK" | "SET";

/**
 * Exceptions, in the same shape the payroll run uses for blockers.
 *
 * That is deliberate, not a coincidence of naming. An employee with no appraiser
 * in an open cycle is the performance module's missing bank account: everything
 * looks finished and one person silently got nothing.
 */
export type ApiAppraiserException = {
  severity: "BLOCKER" | "WARNING";
  code:
    | "NO_APPRAISER"
    | "WEIGHTS_NOT_WHOLE"
    | "APPRAISER_UNAVAILABLE"
    | "NO_LINE_MANAGER"
    /* Two group rules (a team and a job role) name different appraisers for one person, so neither is used. */
    | "CONFLICTING_RULES";
  message: string;
};

/**
 * One line per **kind** of exception, not one line per person.
 *
 * The API names every blocker by person on purpose — "one refusal naming
 * eleven problems beats eleven refusals naming one" is the rule the payroll
 * run and this mapping both follow. That rule stops helping once a dozen
 * people share the exact same templated sentence differing only by name:
 * thirty lines that all read "X has no appraiser yet..." is not thirty facts,
 * it is one fact said thirty times. So this groups by `code` — a genuinely
 * different problem still gets its own line; a repeated one collapses to a
 * count, and the caller decides what "go and look at them" means (a filter,
 * a modal, whatever the screen already offers).
 *
 * A group of exactly one is not collapsed — a single full sentence is not a
 * wall of anything, and naming the one person by name there is strictly more
 * useful than a count of one.
 */
export function groupExceptionsByCode<
  T extends { code: string; severity: "BLOCKER" | "WARNING"; message: string },
>(
  issues: T[],
): { code: string; severity: "BLOCKER" | "WARNING"; items: T[] }[] {
  const order: string[] = [];
  const byCode = new Map<string, T[]>();
  for (const issue of issues) {
    if (!byCode.has(issue.code)) {
      byCode.set(issue.code, []);
      order.push(issue.code);
    }
    byCode.get(issue.code)!.push(issue);
  }
  return order.map((code) => {
    const items = byCode.get(code)!;
    return { code, severity: items[0]!.severity, items };
  });
}

/**
 * What a *group* of the same exception says, since the API's own `message` is
 * written for exactly one person and does not pluralise.
 *
 * Neither did this, until it went on the landing page: a company with one
 * unassigned person read **"1 people have no appraiser yet."** on the first
 * screen of the module. It was defensible while this only rendered inside a
 * table somebody had gone looking for, and one is much the commonest count —
 * most companies have nobody unassigned, and the next commonest number is one.
 */
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
const have = (n: number) => (n === 1 ? "has" : "have");

export const EXCEPTION_CODE_SUMMARY: Record<
  ApiAppraiserException["code"],
  (count: number) => string
> = {
  NO_APPRAISER: (n) =>
    `${people(n)} ${have(n)} no manager or department head, so HR appraises them.`,
  NO_LINE_MANAGER: (n) =>
    `${people(n)} ${have(n)} no line manager on file, so there is nobody to fall back to.`,
  WEIGHTS_NOT_WHOLE: (n) =>
    `${people(n)} ${have(n)} appraiser weights that do not add up to 100%.`,
  APPRAISER_UNAVAILABLE: (n) =>
    `${people(n)} ${have(n)} an appraiser who has since left.`,
  CONFLICTING_RULES: (n) =>
    `${people(n)} ${have(n)} two rules that name different appraisers, so neither is used.`,
};

export type ApiAppraiserMapRow = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  /** Their reporting line, so the screen can offer the obvious appraiser. */
  lineManagerId: string | null;
  lineManagerName: string | null;
  appraisers: ApiAppraiser[];
  /**
   * On a draft, what starting the period will map them to when nobody is mapped yet, and where each
   * comes from. Absent from a server that does not say.
   */
  defaultAppraisers?: ApiStandingAppraiser[];
  totalWeightBp: number;
  /** How much of the weight has actually answered. */
  submittedWeightBp: number;
  /**
   * The weighted mark over **submitted** weight, or null when nothing is in.
   *
   * Not a share of the whole: dividing by 10000 mid-cycle halves everybody's
   * mark and reads as a company-wide collapse. Show it beside
   * `submittedWeightBp` so a reader can see how much of the mark it is.
   */
  weightedRating: number | null;
  exceptions: ApiAppraiserException[];
};

/**
 * Which kind of group a standing appraiser rule is about, and which group gave somebody their appraisers.
 * `via` is absent for the reporting line, the department head and a person's own setting.
 */
export type AppraiserRuleKind = "TEAM" | "JOB_ROLE" | "DEPARTMENT";
export type ApiAppraiserVia = {
  kind: AppraiserRuleKind;
  id: string;
  name: string;
};

/** One appraiser a period starting now would give somebody, and where they come from. */
export type ApiStandingAppraiser = {
  appraiserId: string;
  appraiserName: string;
  jobTitle: string;
  role: AppraiserRole;
  roleLabel: string;
  weightBp: number;
  note: string | null;
  source: "REPORTING_LINE" | "DEPARTMENT_HEAD" | "SET";
  via?: ApiAppraiserVia | null;
  unavailable: boolean;
};

/**
 * One person's line of "who appraises them with no period": the appraisers a period starting now would give
 * them. `source` is the reporting line, the department head standing in, or somebody's choice (their own
 * setting or a rule: `via` says which group's rule); null where nobody would.
 */
export type ApiStandingRow = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  lineManagerId: string | null;
  lineManagerName: string | null;
  source: "REPORTING_LINE" | "DEPARTMENT_HEAD" | "SET" | null;
  via?: ApiAppraiserVia | null;
  appraisers: ApiStandingAppraiser[];
  /** Their own setting as kept, whether or not it can be used. */
  standing: ApiStandingAppraiser[];
  exceptions: ApiAppraiserException[];
};

export type ApiStandingMap = {
  rows: ApiStandingRow[];
  counts: {
    people: number;
    reportingLine: number;
    departmentHead: number;
    set: number;
    /** Given by a team, job role or department rule. Absent from a server that has no rules. */
    rule?: number;
    unassigned: number;
    warnings: number;
  };
};

/** One rule: who appraises everybody in a team, a job role or a department, in every period. */
export type ApiAppraiserRule = {
  kind: AppraiserRuleKind;
  scopeId: string;
  scopeName: string;
  /** "the Platform team", "the Engineer job role", "the Sales department". */
  label: string;
  /** The group was archived after the rule was written, so it applies to nobody until it is changed or removed. */
  archived: boolean;
  appraisers: {
    appraiserId: string;
    appraiserName: string;
    jobTitle: string;
    role: AppraiserRole;
    roleLabel: string;
    weightBp: number;
    note: string | null;
    unavailable: boolean;
  }[];
  /** People in the group now. */
  members: number;
  /** People this rule is the one that gives an appraiser to. */
  usedFor: number;
  /** People it reaches who are also covered by a rule that names different appraisers: neither is used for them. */
  conflicts: number;
};

export type ApiAppraiserRules = { rules: ApiAppraiserRule[] };

/** The path word for each kind of group. */
export const RULE_PATH: Record<
  AppraiserRuleKind,
  "team" | "job-role" | "department"
> = {
  TEAM: "team",
  JOB_ROLE: "job-role",
  DEPARTMENT: "department",
};

export type ApiAppraiserMap = {
  cycleId: string;
  cycleName: string;
  stage: ReviewCycleStage;
  /** False for a draft, where nothing is wrong yet. */
  started: boolean;
  rows: ApiAppraiserMapRow[];
  counts: {
    people: number;
    /** Exactly one line manager at 100% — the shape nobody had to configure. */
    simple: number;
    multiAppraiser: number;
    unassigned: number;
    blockers: number;
    warnings: number;
  };
};

export type ApiAppraiserEntry = {
  appraiserId: string;
  role: AppraiserRole;
  weightBp: number;
  note?: string;
};

export type ApiAppraisersSet = {
  subjectId: string;
  row: ApiAppraiserMapRow | null;
  formsCreated: number;
  removed: number;
};

export type ApiAutoAssigned = {
  cycleId: string;
  created: number;
  /**
   * Manager forms this press wrote on a running period, so a manager's list holds
   * what the mapping now says they owe. 0 where there was nothing to write (a
   * draft gets its forms when it starts, and a period that already had them all
   * needs none). Optional because a server one deploy behind does not send it, and
   * an absent count claims nothing about forms.
   */
  formsCreated?: number;
  /**
   * Named, never counted: these are the people who would get no mark. Nobody is
   * recorded as their manager and, from a server that sends `viaDepartmentHead`,
   * no department head could stand in either.
   */
  withoutManager: string[];
  /** Who was given HR as appraiser, by name. Absent from an older server. */
  viaFallback?: string[];
  /** Only people with no fallback at all. Absent from an older server. */
  withoutAppraiser?: string[];
  /**
   * The people given their department head as appraiser because nobody is
   * recorded as their manager, by name so they can be checked. Only a server with
   * that rule sends it (today's does not), so it is optional: absent says nothing,
   * and an empty list says nobody was.
   */
  viaDepartmentHead?: string[];
};

/* -------------------------------------------------------- the composite score
 *
 * Every figure here is an **integer in basis points** — 10000 is the whole mark,
 * 5833 is 58.33%. Same reason money is integer kobo: a score assembled from
 * floats does not reproduce, and a score that does not reproduce cannot be
 * defended when somebody disputes it. `scorePercent` is the same integer read as
 * a percentage for display, sent by the API rather than derived here so the two
 * can never disagree.
 *
 * **`null` is the load-bearing value in this block.** A component with nothing
 * recorded against it comes back with `scoreBp: null` and `included: false`, and
 * the reason is in `excludedBecause`. Rendering a 0 there would be a wrong claim
 * about a person: "rated 0 on leadership" and "manages nobody, so not rated on
 * leadership" are different statements and only one of them is true.
 */

/**
 * Mirrors `ScoreComponent`. Self-assessment and Weekly tasks ship weighted at
 * zero, and so does Manager appraisal.
 */
export type ScoreComponent =
  | "OBJECTIVES"
  | "TASKS"
  | "CORE_COMPETENCY"
  | "BEHAVIOURAL_COMPETENCY"
  | "LEADERSHIP"
  | "MANAGER_APPRAISAL"
  | "SELF_ASSESSMENT";

/**
 * The three appraisals a mark is read as: what was delivered (`RESULTS`), what the
 * manager said (`MANAGER`) and what the person said of themselves (`SELF`).
 *
 * Which part belongs to which is the **server's**: it sends `appraisal` on each
 * part and `appraisals` (the groups, with their sums) beside the weights. Nothing
 * on this side keeps a map from a part to its appraisal, and a part the server
 * did not place is never put in a group here.
 */
export type AppraisalKey = "RESULTS" | "MANAGER" | "SELF";

/**
 * One appraisal and the parts under it, with the sum of their weights.
 *
 * Always all three arrive, in the order Results, Manager appraisal, Self
 * appraisal; one with no part in play has `components: []` and `subtotalBp: 0`.
 * `subtotalBp` is the plain sum of those parts' weights, and `shareBp` is that sum
 * over every part's, rounded one by one, so the three need not add to exactly
 * 10000. **Absent from a server that predates the grouping**, and then the parts
 * are listed flat, as they always were.
 */
export type ApiAppraisalGroup = {
  appraisal: AppraisalKey;
  /** The server's name for the appraisal: "Results", "Manager appraisal", "Self appraisal". */
  label: string;
  /** The parts in play in this group, in source order. */
  components: ScoreComponent[];
  subtotalBp: number;
  shareBp: number;
};

/**
 * The components in the order they are listed everywhere, which is the order
 * the API sends them: Weekly tasks sits straight after objectives, because both
 * are measured delivery, and Manager appraisal sits before Self-assessment,
 * because what the manager says comes before what the person says of
 * themselves.
 */
export const SCORE_COMPONENT_ORDER: readonly ScoreComponent[] = [
  "OBJECTIVES",
  "TASKS",
  "CORE_COMPETENCY",
  "BEHAVIOURAL_COMPETENCY",
  "LEADERSHIP",
  "MANAGER_APPRAISAL",
  "SELF_ASSESSMENT",
];

/**
 * The parts a server may predate.
 *
 * A server that has never heard of one sends no row, no weight and no score for
 * it, and **that is how this side tells it apart from a server that has**: an
 * absent part is not a part at 0%. So a weights screen draws a row for one only
 * when the server spoke of it, and what is sent back leaves it out when it did
 * not. Offering a weight the server would silently drop is a control that looks
 * saved and moves no mark, and writing a 0 over one set on a newer screen
 * would be worse.
 *
 * Every other part has been there since weights were per period, and an absent
 * one of those is read as 0, as it always was.
 */
export type LaterComponent = "MANAGER_APPRAISAL";

export function isLaterComponent(
  component: ScoreComponent,
): component is LaterComponent {
  return component === "MANAGER_APPRAISAL";
}

/**
 * A whole weight set, in basis points (10000 = 100%).
 *
 * Every part the server has always had, and a `LaterComponent` only when the
 * server spoke of it. The API refuses a partial set on a period, because a
 * missing key is a weight nobody chose; a part it has never heard of is the one
 * thing that is not that.
 */
export type WeightSet = Record<
  Exclude<ScoreComponent, LaterComponent>,
  number
> &
  Partial<Record<LaterComponent, number>>;

/**
 * A weight set from the rows a server sent: a part the server has always had is
 * 0 when its row is missing, and a `LaterComponent` is left out unless the
 * server sent it. The one place that rule is written.
 */
export function weightSetFromRows(
  rows: readonly { component: ScoreComponent; weightBp: number }[],
): WeightSet {
  const set: Partial<Record<ScoreComponent, number>> = {};
  for (const component of SCORE_COMPONENT_ORDER) {
    const row = rows.find((one) => one.component === component);
    if (row) set[component] = row.weightBp;
    else if (!isLaterComponent(component)) set[component] = 0;
  }
  return set as WeightSet;
}

/**
 * Where a period's weights come from, as the API reports it.
 *
 * - `period`: somebody set them on this draft period.
 * - `company`: a draft with none of its own, so it follows the weights in Settings.
 * - `frozen`: the period has started and these are the ones it was fixed with.
 */
export type CycleWeights = {
  values: WeightSet;
  basis: "period" | "company" | "frozen";
  /**
   * The parts this period is made up of: the company's parts from Settings
   * while it is a draft, the parts that carried a weight once it started. A
   * screen lists these and no others. Absent from an older API.
   */
  parts?: ScoreComponent[];
  /**
   * The parts grouped under the three appraisals, each with the sum of its
   * weights: this period's own (the parts that counted, once it has started).
   * Absent from an older API, and then the parts are listed flat.
   */
  appraisals?: ApiAppraisalGroup[];
};

/** Why a component did not enter the arithmetic. Null means it did. */
export type ScoreExclusionReason =
  | "NOT_WEIGHTED"
  | "NO_DATA"
  | "NOT_A_MANAGER"
  | "NO_GRADED_TASKS"
  | "NO_APPRAISER_MARK";

/**
 * Where a score's weights came from. `"period"` is a draft previewing the set
 * it holds for itself, before it has started and been frozen.
 */
export type WeightsFrom = "snapshot" | "period" | "current";

/** The sentence for a draft scored on its own weights. One copy, four screens. */
export function weightsFromNote(from: WeightsFrom): string | null {
  return from === "period"
    ? "Previewed with the weights set for this period."
    : null;
}

/**
 * The components a breakdown shows. Weekly tasks and Manager appraisal weighted
 * at nothing are dropped: every period set up before either became a component
 * carries it at 0%, and "Weekly tasks: weighted at 0%" on every mark says
 * nothing. Every other exclusion stays, in the API's words.
 */
export function visibleComponents<
  T extends Pick<ApiComponentScore, "component" | "excludedBecause">,
>(components: T[], options: { projects?: boolean } = {}): T[] {
  return components.filter(
    (part) =>
      /* Tasks done comes from Projects: a company without Projects has none. */
      !(options.projects === false && part.component === "TASKS") &&
      !(
        (part.component === "TASKS" ||
          part.component === "MANAGER_APPRAISAL") &&
        part.excludedBecause === "NOT_WEIGHTED"
      ),
  );
}

/**
 * The parts a period actually appraises on: every part with a weight above nothing.
 *
 * A company that sets a part to 0% has chosen not to appraise on it, so a table
 * about how the mark came out has no row to give it. This is not
 * `visibleComponents`, which is about one person's mark and keeps a part the
 * company weighted at nothing for every reason but one; here the weight alone
 * decides, because the table is about the period and the period's weights are
 * fixed when it starts.
 */
export function weightedParts<T extends { weightBp: number }>(
  parts: readonly T[],
): T[] {
  return parts.filter((part) => part.weightBp > 0);
}

export type ApiComponentScore = {
  component: ScoreComponent;
  /** The appraisal the part sits under, the server's. Absent from an older API. */
  appraisal?: AppraisalKey;
  /** The API's wording. Do not keep a second copy of these five labels. */
  label: string;
  /** 0–10000, or **null** when nothing was recorded. Never 0 for an absence. */
  scoreBp: number | null;
  /** The weight the company set. */
  weightBp: number;
  /** The weight it actually carried, after excluded components were dropped. */
  effectiveWeightBp: number;
  included: boolean;
  excludedBecause: ScoreExclusionReason | null;
  /** The API's sentence for the exclusion. Render this, not your own. */
  excludedNote: string | null;
  /** How many things were averaged. Zero is why `scoreBp` is null. */
  evidenceCount: number;
  /**
   * For Tasks done: how many of the counted tasks (`evidenceCount`) were
   * finished. Absent from a server that does not send it, and then the line
   * says what was counted and nothing about how many were done.
   */
  done?: number;
};

/**
 * A section of a score that reads as none of the old parts, listed by its own name, in the terms a part
 * is listed in. A score's `components` are the old parts, and a section filed under none of them (every
 * section a company makes, now that nothing files a section under a part) has no part to be listed as. The
 * server lists each one that holds a weight here, so `components` and these together are the whole score.
 */
export type ApiSectionPartScore = Omit<
  ApiComponentScore,
  "component" | "appraisal" | "done"
> & {
  sectionId: string;
  /** The appraisal it sits under: the server's, never worked out here. */
  appraisal: AppraisalKey;
};

/** Exceptions, in the same shape and severities the payroll run uses. */
export type ApiScoreException = {
  severity: "BLOCKER" | "WARNING";
  code:
    | "NO_AGREED_OBJECTIVES"
    | "NO_SCORE"
    | "NOT_FINALISED"
    | "AWAITING_ACKNOWLEDGEMENT"
    | "DISPUTED";
  message: string;
};

/**
 * A mark somebody moved, and why.
 *
 * A **row, not an edit** — the same shape as a payroll exclusion: a figure, a
 * reason, a person, a date. `ApiScoreRow.computedBp` still reads what the
 * answers produced, so "why is this person's mark different" has an answer a
 * year later. An edit in place could not answer it.
 */
export type ApiCalibration = {
  cycleId: string;
  employeeId: string;
  /** What the answers produced, untouched. */
  originalBp: number;
  /** What the company decided. This is the mark of record. */
  calibratedBp: number;
  /** Required, and a floor of ten characters. A move with no account of why is
   *  the single most common way an appraisal becomes indefensible. */
  reason: string;
  calibratedAt: string;
  calibratedByName: string | null;
};

/**
 * Why a section (or a subsection) has no figure on one side, as the server says it.
 * `WRITTEN` is a subsection's alone: a written answer is read and never scored.
 */
export type SectionScoreReason =
  | "NOT_ASKED_OF_THIS_SIDE"
  | "MANAGERS_ONLY"
  | "OTHER_DEPARTMENT"
  | "NO_DATA"
  | "WRITTEN";

/**
 * One subsection's figure on one side. `scoreBp` is null when it is not asked,
 * when nothing was recorded and for a written answer; **null is never 0**, and
 * `note` is the server's sentence for why (read it, never write one).
 */
export type ApiSubsectionScore = {
  competencyId: string;
  name: string;
  answerKind: "RATING" | "BOOLEAN" | "CHOICE" | "TEXT";
  scoreBp: number | null;
  evidenceCount: number;
  asked: boolean;
  reason: SectionScoreReason | null;
  note: string | null;
};

/**
 * One section's figure on one side, in the order the company's settings give the
 * sections. Every section is listed whether or not it is asked, so a line can say
 * why it has no figure from `note` and a screen decides nothing about it.
 */
export type ApiSectionScore = {
  sectionId: string;
  name: string;
  order: number;
  /** The old part it was filed under, or null. Kept by the server for periods scored the old way; no screen reads it. */
  component: ScoreComponent | null;
  asked: boolean;
  /** 0 to 10000. Null when it is not asked and when nothing was recorded. Never 0 for an absence. */
  scoreBp: number | null;
  /** The answers averaged; when it is not asked, how many were recorded and are not counted. */
  evidenceCount: number;
  reason: Exclude<SectionScoreReason, "WRITTEN"> | null;
  /** The server's sentence for `reason`. Null where there is a figure. */
  note: string | null;
  /** Null when the company has Use subsections off. */
  subsections: ApiSubsectionScore[] | null;
};

/**
 * A person's score by section: what the manager recorded about them, and what
 * they said themselves, kept apart (never mixed). **Absent from a server that
 * predates it**, and then nothing is said about sections.
 */
export type ApiSectionScores = {
  manager: ApiSectionScore[];
  self: ApiSectionScore[];
};

export type ApiScoreRow = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  /** Derived from the reporting line, not stored. Decides leadership. */
  managesOthers: boolean;
  /** 0–10000. **Null** when no weighted component carried any data. */
  scoreBp: number | null;
  /** The same integer as a percentage. Null for the same reason. */
  scorePercent: number | null;
  /**
   * The same score on the forms' 1.0 to 5.0 scale, one decimal (UAT 23 Nov,
   * U88 / PERF-17). Null with `scoreBp`; absent from an older API. Read it
   * through `scoreWords`.
   */
  scoreOutOf5?: number | null;
  /**
   * Which band the mark falls in, decided by the API.
   *
   * **Null when there is no mark**, and a screen must render that as an absence
   * rather than as the bottom band — putting an unscored person in *Below
   * expectations* is the distribution's version of paying somebody ₦0 because no
   * attendance row exists. Do not band a score locally: the thresholds are the
   * midpoints of the 1–5 scale and they live once, in `scoring.ts`.
   */
  band: ScoreBand | null;
  /** The API's wording for the band. Render this, not a local table. */
  bandLabel: string | null;
  /**
   * What the answers produced, before anybody moved it.
   *
   * Equal to `scoreBp` for almost everybody. It differs only where a
   * `calibration` row exists, and a screen showing a calibrated mark should
   * show this beside it — the moved figure alone is a number nobody can
   * account for.
   */
  computedBp: number | null;
  /**
   * The calibration on this person, or **null** where there is none.
   *
   * Null is the ordinary state and is not a mark of zero. Check for the object,
   * never for a falsy `calibratedBp`.
   */
  calibration: ApiCalibration | null;
  /**
   * The score by section, display only: it moves no part of the mark. Absent
   * from an older API.
   */
  sections?: ApiSectionScores;
  /**
   * How this person's figures were combined across the tiers of appraiser, where the period uses tiers: one
   * explanation for each section or question whose split was in force, in the server's words
   * (`toTierExplanations` reads them). Absent from an older API and for a period that uses no tiers.
   */
  tiers?: { explanations?: unknown } | null;
  components: ApiComponentScore[];
  /**
   * The sections that read as none of the old parts, each by its own name (`ApiSectionPartScore`). Empty
   * when every section reads as a part. **Absent from an older API and for a period scored the old way**,
   * and absent draws nothing: it is never read as "no such sections".
   */
  sectionParts?: ApiSectionPartScore[];
  /** The three appraisals over what counted, each with the share it carried. Absent from an older API. */
  appraisals?: ApiAppraisalGroup[];
  objectives: {
    agreed: number;
    awaitingApproval: number;
    draft: number;
    needsRevision: number;
    /** Agreed objectives whose progress comes from measures, not a typed figure. */
    measured: number;
  };
  /**
   * The appraisers' own overall mark, weighted across them by `weightBp` over
   * the weight that has actually come in.
   *
   * **Scored only where a period weights the Manager appraisal part**, and that
   * part is this same figure: `components` says which. Otherwise it is for
   * reference, because it is the same judgement the competency ratings already
   * express and weighting one judgement twice is a choice a company has to make
   * on purpose. Read whether it counts off the part (`scoredFrom`), never assume
   * it.
   */
  appraiserMark: {
    ratingBp: number | null;
    submittedWeightBp: number;
    totalWeightBp: number;
    appraisers: number;
  };
  signOff: {
    /** Null when there is no manager review at all, which is its own fact. */
    reviewId: string | null;
    submitted: boolean;
    finalised: boolean;
    finalisedAt: string | null;
    acknowledged: boolean;
    acknowledgedAt: string | null;
    disputed: boolean;
    disputedAt: string | null;
    employeeComment: string | null;
  };
  /** Ratings filed under a category no component reads. Counted, never dropped. */
  unmappedRatings: number;
  exceptions: ApiScoreException[];
  /**
   * Present **only** where this row was worked out on a department's weights that differ from the
   * company's: the server's sentence about it. Absent is "nothing to say", never "the company's".
   */
  departmentWeights?: ApiRowDepartmentWeights;
};

export type ApiScoreRegister = {
  cycleId: string;
  cycleName: string;
  stage: ReviewCycleStage;
  started: boolean;
  /** `"snapshot"` frozen, `"period"` a draft's own, `"current"` the company's live set. */
  weightsFrom: WeightsFrom;
  weights: {
    component: ScoreComponent;
    label: string;
    weightBp: number;
    /** The appraisal the part belongs to. Absent from an older API. */
    appraisal?: AppraisalKey;
  }[];
  /** Published rather than left to be added up. 10000 for anything saved here. */
  weightsTotalBp: number;
  rows: ApiScoreRow[];
  counts: {
    people: number;
    scored: number;
    unscored: number;
    withoutAgreedObjectives: number;
    awaitingAcknowledgement: number;
    disputed: number;
    blockers: number;
    warnings: number;
  };
  /**
   * Present **only** where some department's frozen weights differ from the company's: the server's
   * sentence that scores are less comparable across the departments it names. Absent is "nothing to
   * say". Never a ranking, and nothing here compares departments.
   */
  departmentWeights?: ApiRegisterDepartmentWeights;
};

/** One person's score. The register's head fields, plus their one row. */
export type ApiEmployeeScore = ApiScoreRow & {
  cycleId: string;
  cycleName: string;
  stage: ReviewCycleStage;
  weightsFrom: WeightsFrom;
};

export type ApiScoringWeights = {
  /** Whether the company chose these or is on the shipped defaults. */
  source: "saved" | "default";
  rows: {
    component: ScoreComponent;
    /** The company's own name for the part, or the built-in one. */
    label: string;
    /** The built-in name. Absent from an API one deploy behind. */
    defaultLabel?: string;
    /** The company's description of the part, or the built-in one. Absent from an older API. */
    description?: string;
    /** The built-in description. Absent from an older API. */
    defaultDescription?: string;
    weightBp: number;
    /** Its share of a mark: weight over total. Absent from an older API. */
    shareBp?: number;
    /**
     * Whether the company has a part scored from this source. False for a
     * source it has no part for, which no screen lists or offers. Absent from
     * an older API, where every row is a part.
     */
    isPart?: boolean;
    /** The appraisal the part belongs to. Absent from an older API. */
    appraisal?: AppraisalKey;
  }[];
  /** The parts under the three appraisals, with their sums. Absent from an older API. */
  appraisals?: ApiAppraisalGroup[];
  /** Weights are proportional, so this need not be 10000. */
  totalBp: number;
  /**
   * What turning self-assessment on does to somebody's official mark, in the
   * API's own words. It is the one weight a company should not be able to move
   * without reading a sentence about it, so the sentence travels with the data.
   */
  selfAssessmentNote: string;
  /**
   * What the Manager appraisal weight does to a mark, in the API's own words,
   * including that the manager's judgement then reaches the score both through
   * the levels they record under Competency ratings and through the overall
   * mark. A note, never a refusal.
   *
   * It is about the **saved** weight. **Absent from a server that predates the
   * part, and absent means there is nothing to say**: this side writes no
   * sentence of its own about the double count. What tells this side that the
   * server has the part is the row for it (`rows`), not this sentence.
   */
  managerAppraisalNote?: string;
};

export type ApiScoringWeightsSaved = ApiScoringWeights & {
  saved: true;
  /** Running cycles these weights will not touch, because theirs are frozen. */
  frozenCycles: string[];
};

/**
 * One appraisal scoring part, as the company wrote it: its own name and
 * description, a weight, and the source its mark is scored from. Each source
 * backs one part at most.
 */
export type ApiScoringPart = {
  id: string;
  source: ScoreComponent;
  /** The source's built-in name, for "Scored from". */
  sourceLabel: string;
  name: string;
  /** Null when the company wrote none. */
  description: string | null;
  weightBp: number;
  /** Its share of a whole mark: weight over the total. */
  shareBp: number;
  /** The appraisal the part is read under. Absent from an older API. */
  appraisal?: AppraisalKey;
};

export type ApiScoringParts = {
  parts: ApiScoringPart[];
  /** 10000 for a set saved since the 100% rule; an older set may differ. */
  totalBp: number;
  /** Every source a part can be scored from, and the part using it if any. */
  sources: {
    source: ScoreComponent;
    label: string;
    description: string;
    usedBy: string | null;
    /** The appraisal a part scored from this source is read under. Absent from an older API. */
    appraisal?: AppraisalKey;
  }[];
  /** What self-assessment does to a mark, in the API's own words. */
  selfAssessmentNote: string;
  /** The parts under the three appraisals, with their sums. Absent from an older API. */
  appraisals?: ApiAppraisalGroup[];
};

/* --------------------------------------------- the scoring structure (model 2) */

/**
 * Where an appraisal, a section or a subsection gets its figure from. `QUESTIONS` is the scored
 * answers under it; `OVERALL_RATING` is one rating that decides, with what is under it still asked
 * and not scored. A subsection's own recorded rating is its `OVERALL_RATING`, so that is what every
 * subsection a company already had starts on.
 */
export type WorkedOutFrom = "QUESTIONS" | "OVERALL_RATING";

/** One thing the server found in a set of weights, in its own sentence. */
export type ApiStructureProblem = {
  code: string;
  /** A blocker refuses Save and Start. A warning is said and does not. */
  severity: "BLOCKER" | "WARNING";
  /** The server's sentence, shown as it came. */
  message: string;
  /** Which row it is about, where it is about one. All optional: a total names none. */
  appraisal?: AppraisalKey;
  sectionId?: string;
  competencyId?: string;
};

/** What the one-off conversion did to a company's old weights, in the server's sentence. */
export type ApiConversionNote = {
  code: string;
  appraisal?: AppraisalKey;
  sectionIds?: string[];
  message: string;
};

export type ApiStructureSubsection = {
  competencyId: string;
  name: string;
  /** A `TEXT` subsection is read by people and never scored. */
  answerKind: AnswerKind;
  /** One value for the subsection, whichever appraisal it is listed under. */
  workedOutFrom: WorkedOutFrom;
  /**
   * Its weight inside its section **under this appraisal**. Used only while subsections are
   * weighted; with that off every subsection counts equally and this is 0.
   */
  weightBp: number;
};

export type ApiStructureSection = {
  sectionId: string;
  name: string;
  order: number;
  askedOf: SubsectionAudience[];
  managersOnly: boolean;
  /** Its weight under **this** appraisal. 0 is not counted here. */
  weightBp: number;
  /** Reserved for question scoring: always 0 for now, and a set that sends more is refused. */
  otherQuestionsBp: number;
  /** What its figure is worked out from: its questions, or one overall rating of its own (4c). */
  workedOutFrom: WorkedOutFrom;
  /**
   * What it may be worked out from (4c). **Optional, and absent means no choice is offered**: a
   * server that predates it keeps the section's setting as it is, and the editor draws no picker.
   */
  workedOutFromOptions?: WorkedOutFrom[];
  subsectionsTotalBp: number;
  subsections: ApiStructureSubsection[];
};

export type ApiStructureAppraisal = {
  appraisal: AppraisalKey;
  /** The server's name: "Results", "Manager appraisal", "Self appraisal". */
  label: string;
  weightBp: number;
  workedOutFrom: WorkedOutFrom;
  /** What it may be worked out from. Results has `["QUESTIONS"]` only. */
  workedOutFromOptions: WorkedOutFrom[];
  /** Results only: the split inside it. `tasksAvailable` is false while Projects is off. */
  results: {
    objectivesBp: number;
    tasksBp: number;
    tasksAvailable: boolean;
  } | null;
  sectionsTotalBp: number;
  /** Results has none. A section asked of both is listed under both, with a weight under each. */
  sections: ApiStructureSection[];
};

/**
 * The company's scoring structure: three appraisals, the sections under them and the subsections
 * under those, with a weight at every level. **Reading it may write**: the first read converts a
 * company that has used scoring (or gives a new one the default), once.
 */
export type ApiScoringStructure = {
  model: number;
  origin: "converted" | "default" | "edited";
  editedAt: string | null;
  /** The reader holds the permission to change it. */
  editable: boolean;
  useSubsections: boolean;
  weightSubsections: boolean;
  appraisals: ApiStructureAppraisal[];
  appraisalsTotalBp: number;
  /** Null once somebody has saved: the notes are shown only until the first save. */
  conversion: { at: string; notes: ApiConversionNote[] } | null;
  /** The check of what is saved, warnings included. */
  problems: ApiStructureProblem[];
};

/** The whole set, as sent to the check and to Save. */
export type ApiStructureBody = {
  weightSubsections: boolean;
  appraisals: {
    RESULTS: { weightBp: number; objectivesBp: number; tasksBp: number };
    MANAGER: { weightBp: number; workedOutFrom: WorkedOutFrom };
    SELF: { weightBp: number; workedOutFrom: WorkedOutFrom };
  };
  sections: {
    sectionId: string;
    workedOutFrom: WorkedOutFrom;
    /** A key for each appraisal the section is listed under; leaving one out is 0 there. */
    weights: Partial<
      Record<"MANAGER" | "SELF", { weightBp: number; otherQuestionsBp: number }>
    >;
    subsections: {
      competencyId: string;
      workedOutFrom: WorkedOutFrom;
      weights: Partial<Record<"MANAGER" | "SELF", number>>;
    }[];
  }[];
};

export type ApiStructureCheck = {
  /** No blocker. Warnings do not stop a save. */
  ok: boolean;
  problems: ApiStructureProblem[];
};

/**
 * What counts towards the score, as the server reads it from a saved structure and the scored
 * questions of a period (`GET /performance/scoring-preview`, `MANAGE_SETTINGS`). **Every sentence in it
 * is the server's**, the warning and the soft mark included, and is drawn as it came. The names of
 * things (a section, a subsection, a question) are the company's own words.
 *
 * Nothing here is a figure for anybody: it says what is read, never what it comes to.
 */
export type ApiPreviewQuestion = {
  questionId: string;
  prompt: string;
  /** `TEXT` is a written question that is rated: it counts through its rating, never its words. */
  kind: "RATING" | "BOOLEAN" | "CHOICE" | "TEXT";
  /**
   * What is worth saying about how this one counts, in the server's words: a rated written question
   * (who answers and rates it, and that the words are never scored) or a question that counts the manager's
   * answer only. `null` or absent when there is nothing to say. Drawn as it came.
   */
  note?: string | null;
};

export type ApiPreviewItem =
  | {
      /** A subsection worked out from its own recorded rating. */
      kind: "SUBSECTION_RATING";
      competencyId: string;
      name: string;
      answerKind: AnswerKind;
    }
  | {
      /** A subsection worked out from the scored questions filed under it. */
      kind: "SUBSECTION_QUESTIONS";
      competencyId: string;
      name: string;
      /** Its weight in its section, only while Weight subsections is on. Null otherwise. */
      weightBp: number | null;
      questions: ApiPreviewQuestion[];
    }
  | {
      /** The scored questions that sit in the section but in no subsection. */
      kind: "OTHER_QUESTIONS";
      weightBp: number | null;
      questions: ApiPreviewQuestion[];
    }
  | {
      /** The whole section worked out from one overall rating of its own (4c). */
      kind: "SECTION_OVERALL_RATING";
      sectionId: string;
      name: string;
    };

export type ApiPreviewSection = {
  sectionId: string;
  name: string;
  /** Under this appraisal. 0 means it is not counted here. */
  weightBp: number;
  /** The soft mark: it has a weight and nothing scored under it. The server's sentence, or null. */
  mark: string | null;
  items: ApiPreviewItem[];
};

export type ApiPreviewAppraisal = {
  appraisal: AppraisalKey;
  /** The company's word for it. */
  label: string;
  weightBp: number;
  workedOutFrom: WorkedOutFrom;
  /** False means `warning` is set, for an appraisal that has a weight. */
  counts: boolean;
  /** "Manager appraisal is 40% of the score and nothing counts towards it." or `null`. */
  warning: string | null;
  /** Results only. */
  parts: { kind: "OBJECTIVES" | "TASKS"; weightBp: number }[];
  /** Manager appraisal and Self appraisal only. */
  sections: ApiPreviewSection[];
  /** The whole appraisal is worked out from its overall rating, so it has no sections here. */
  overallRating: boolean;
};

export type ApiScoringPreview = {
  /** Which period's scored questions were read. `null` when there is none. */
  basis: { cycleId: string; cycleName: string; stage: ReviewCycleStage } | null;
  from: "saved" | "snapshot" | "period";
  appraisals: ApiPreviewAppraisal[];
  /** Exactly the structure check's problems for this structure and these questions. */
  problems: ApiStructureProblem[];
};

export type ScoringPartInput = {
  source: ScoreComponent;
  name: string;
  /** Empty or null means no description. */
  description?: string | null;
  weightBp: number;
};

/* ---------------------------------------------------- bands and the report */

/**
 * The five bands a finished mark is reported in, highest first.
 *
 * Mirrors `SCORE_BAND_KEYS`. The thresholds are **not** here on purpose: the
 * boundaries are the midpoints between the five points of a 1–5 rating and they
 * live in `scoring.ts`, so the row carries its own `band` and nothing on this
 * side compares a score against a number. Two screens each deciding where "meets
 * expectations" starts is how the same person ends up in two different bands.
 */
export type ScoreBand =
  "OUTSTANDING" | "EXCEEDS" | "MEETS" | "PARTIALLY_MEETS" | "BELOW";

/** One band, with the edges and the sentence the API sends for it. */
export type ApiBandCount = {
  band: ScoreBand;
  label: string;
  /** What the band claims about the person. The API's words. */
  meaning: string;
  fromBp: number;
  toBp: number;
  /** People with a mark in this band. **Never anybody unscored.** */
  people: number;
  /** Their names, because a count is not something anybody can act on. */
  names: string[];
};

export type ApiScoreDistribution = {
  bands: ApiBandCount[];
  /** How many marks this is over. Deliberately not the headcount. */
  scored: number;
  /** People with no mark. Counted, never banded, never averaged. */
  unscored: number;
  /**
   * The mean of the marks that exist, or **null** when there are none.
   *
   * Never divide this by anything, and never show it beside a headcount it did
   * not come from. The audit of the incumbent found an organisation average of
   * 3.9 rendered directly above "0 total criteria".
   */
  meanBp: number | null;
  /** The mean on the 1.0 to 5.0 scale (U88). Null with `meanBp`; absent from an older API. */
  meanOutOf5?: number | null;
};

/** One person on a named list, with the API's own reason for being on it. */
export type ApiNamedOnList = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  departmentName: string | null;
  /** Render this sentence. Do not write a second one for the same fact. */
  note: string;
};

/** How one component came out across a whole cycle. */
export type ApiReportComponent = {
  component: ScoreComponent;
  label: string;
  weightBp: number;
  /** People it actually counted for. */
  includedPeople: number;
  /** The mean over exactly those people. **Null** when it counted for nobody. */
  meanBp: number | null;
  /** Why it did not count, per reason, with the API's note and a headcount. */
  excluded: {
    reason: ScoreExclusionReason;
    note: string;
    people: number;
  }[];
};

/** How one section that reads as none of the old parts came out across a whole cycle: as `ApiReportComponent`. */
export type ApiReportSectionPart = Omit<ApiReportComponent, "component"> & {
  sectionId: string;
  appraisal: AppraisalKey;
};

/**
 * The outcome of one cycle.
 *
 * ## Two headcounts, and they are not interchangeable
 *
 * `forms.people` is everybody who has a form; `marks.people` is everybody the
 * register covers. They are usually the same number and never the same fact, so
 * each block carries its own, and **nothing on a screen may divide one by the
 * other**. That rule is the whole reason this type has two nested objects
 * instead of one flat `counts`.
 */
export type FairnessPeriods = 1 | 3;

export type ApiFairnessGap = {
  against: string | null;
  gapBp: number;
  lowBp: number | null;
  highBp: number | null;
  flagged: boolean;
};

export type ApiFairnessGroup = {
  label: string;
  people: number;
  meanBp: number;
  lowBp: number | null;
  highBp: number | null;
  bands: Record<ScoreBand, number>;
  gap: ApiFairnessGap | null;
};

export type ApiFairnessDimension = {
  key:
    | "gender"
    | "ageBand"
    | "tenure"
    | "workLocation"
    | "employmentType"
    | "department";
  label: string;
  groups: ApiFairnessGroup[];
  hidden: { label: string; people: number; reason: "small" | "protects" }[];
  notRecorded: number;
  flags: (ApiFairnessGap & { label: string })[];
};

export type ApiFairnessManager = {
  name: string;
  people: number;
  meanBp: number;
  lowBp: number | null;
  highBp: number | null;
  spreadBp: number | null;
  sameBandShare: number;
  gap: ApiFairnessGap | null;
  flags: ("apart" | "flat")[];
};

export type ApiFairnessMove = {
  id: string;
  employeeName: string;
  computedBp: number;
  previousBp: number | null;
  calibratedBp: number | null;
  reason: string | null;
  actorName: string | null;
  at: string;
};

export type ApiReviewStatus = "below" | "above" | "matches" | "unclear";

export type ApiFlagResolution =
  | { state: "open" }
  | { state: "waiting"; since: string; reason: string }
  | {
      state: "moved";
      by: string | null;
      at: string;
      reason: string;
      /**
       * What the score is now and what the answers produced before it was moved,
       * in basis points. Optional: a server from before they were sent says
       * only that it moved, and then so does the screen.
       */
      calibratedBp?: number;
      originalBp?: number;
    }
  | { state: "stands"; by: string | null; at: string; note: string | null };

/** One person's mark, taken apart: how it was built, and what stands behind it. All `*Bp` are basis points; missing is `null`. */
export type ApiFlagBreakdown = {
  employee: { id: string; name: string };
  cycle: {
    id: string;
    name: string;
    periodStart: string | null;
    periodEnd: string | null;
  };
  mark: {
    markBp: number;
    expectedBp: number | null;
    gapBp: number | null;
    calibration: {
      originalBp: number;
      calibratedBp: number;
      reason: string | null;
      at: string;
      byName: string | null;
    } | null;
  };
  components: {
    key: string;
    label: string;
    scoreBp: number | null;
    weightBp: number;
    effectiveWeightBp: number;
    included: boolean;
    whyLeftOut: string | null;
  }[];
  areas: {
    id: string;
    name: string;
    managerBp: number | null;
    evidence: {
      source: "objectives" | "peers" | null;
      label: string | null;
      bp: number | null;
      detail: string | null;
    };
    gapBp: number | null;
  }[];
  objectives: {
    id: string;
    title: string;
    status: string;
    progressBp: number;
    finished: number;
    keyResults: {
      id: string;
      title: string;
      startValue: number;
      currentValue: number | null;
      targetValue: number;
      lowerIsBetter: boolean;
      doneBp: number | null;
      lastReadAt: string | null;
      confirmedByName: string | null;
    }[];
  }[];
  work: {
    totals: {
      finished: number;
      onTime: number;
      late: number;
      linkedToObjective: number;
    };
    weeks: {
      weekStart: string;
      finished: number;
      onTime: number;
      late: number;
    }[];
    byObjective: {
      objectiveId: string | null;
      title: string;
      finished: number;
    }[];
    tally: { done: number; counted: number } | null;
  };
  history: {
    periods: { id: string; name: string; markBp: number }[];
    companyAverageBp: number | null;
  };
  peers: {
    responses: number;
    averageBp: number | null;
    distribution: { level: number; count: number }[];
  } | null;
};

export type ApiBreakdownTask = {
  id: string;
  title: string;
  projectName: string | null;
  doneAt: string | null;
  dueAt: string | null;
  onTime: boolean | null;
  objectiveTitle: string | null;
  grade: string | null;
  gradeNote: string | null;
};

export type ApiBreakdownWork = {
  items: ApiBreakdownTask[];
  next: string | null;
};

export type ApiReviewFlag = {
  employeeId: string;
  name: string;
  firstName: string;
  managerName: string | null;
  jobTitle: string;
  department: string | null;
  markBp: number;
  expectedBp: number | null;
  gapBp: number | null;
  status: ApiReviewStatus;
  evidence: {
    objectives: { agreed: number; measured: number; scoreBp: number | null };
    peers: { responses: number; averageBp: number | null } | null;
    history: { periods: number; averageBp: number } | null;
  };
  patterns: { kind: string; text: string }[];
  /** What has been done about a flagged mark. Null when the mark isn't flagged. */
  resolution: ApiFlagResolution | null;
  /** Whether there is a submitted manager review that could be sent back. */
  managerReviewSubmitted: boolean;
};

export type ApiClaim = {
  author: string;
  rating: string | null;
  summary: string | null;
  /** Why they kept a mark the evidence did not point to, where they said. */
  markReason?: string;
  answers: { question: string; answer: string }[];
};

export type ApiClaims = {
  manager: ApiClaim[];
  employee: (ApiClaim & { onFinalMark: string | null }) | null;
};

export type ApiReviewFlags = {
  cycle: { id: string; name: string };
  rules: { gapBp: number; peerFloor: number };
  counts: Record<ApiReviewStatus, number> & {
    /** Flagged marks that stand or were moved. */
    decided: number;
    /** Flagged marks whose review is back with the manager. */
    waiting: number;
    /** Flagged marks nobody has acted on yet. */
    open: number;
  };
  people: ApiReviewFlag[];
};

export type ApiFairness = {
  cycle: { id: string; name: string; stage: string };
  referenceDate: string;
  inPeriod: number;
  periods: { id: string; name: string }[];
  skipped: { name: string; reason: string }[];
  compared: number;
  averageBp: number | null;
  spreadBp: number | null;
  rules: { minGroup: number; minGapBp: number; likelyRange: string };
  notChecked: string[];
  dimensions: ApiFairnessDimension[];
  managers: {
    managers: ApiFairnessManager[];
    hidden: { managers: number; people: number };
    noManager: number;
    rules: {
      minRated: number;
      apartBp: number;
      flatBelowSpreadBp: number | null;
    };
  };
  calibration: {
    moved: number;
    up: number;
    down: number;
    byGroup: {
      key: string;
      label: string;
      comparable: boolean;
      groups: { label: string; moves: number; averageMoveBp: number }[] | null;
    }[];
    latest: ApiFairnessMove[] | null;
  };
};

export type ApiCycleReport = {
  cycleId: string;
  cycleName: string;
  stage: ReviewCycleStage;
  started: boolean;
  published: boolean;
  /**
   * Whether the period reads the people it was published with (UAT 23 Nov,
   * U96): true once it has been published since that rule; false while it runs
   * and for a period published before it, which still reads today's staff.
   * Absent from an older API.
   */
  participantsFrozen?: boolean;
  /** `"snapshot"` frozen, `"period"` a draft's own, `"current"` the company's live set. */
  weightsFrom: WeightsFrom;
  weights: {
    component: ScoreComponent;
    /** The appraisal the part sits under, the server's. Absent from an older API. */
    appraisal?: AppraisalKey;
    label: string;
    weightBp: number;
  }[];
  weightsTotalBp: number;
  distribution: ApiScoreDistribution;
  forms: {
    people: number;
    selfIn: number;
    selfOutstanding: number;
    managerIn: number;
    managerOutstanding: number;
  };
  marks: {
    people: number;
    scored: number;
    unscored: number;
    written: number;
    finalised: number;
    acknowledged: number;
    disputed: number;
    awaitingAnswer: number;
    /** No manager review row at all — a different fact from an unwritten one. */
    noReview: number;
  };
  /**
   * The one set of progress counts every screen shows (UAT 23 Nov, U103 /
   * CRAWL-2: "Self 9 of 29" on the dashboard and "9 of 13" on the period page).
   * Each is people out of the people it applies to: self-reviews out of people
   * with a self form, manager reviews out of people with a manager review,
   * final scores out of the period's people, sign-off out of the scores made
   * final. Absent from an older API.
   */
  progress?: {
    self: ApiProgressCount;
    manager: ApiProgressCount;
    finalised: ApiProgressCount;
    acknowledged: ApiProgressCount;
  };
  components: ApiReportComponent[];
  /**
   * Beside `components`, in the same terms: the sections that read as none of the old parts, so the parts
   * listed are the whole score. Absent from an older API and for a period scored the old way.
   */
  sectionParts?: ApiReportSectionPart[];
  /** Who finishes with no mark, by name. */
  unscored: ApiNamedOnList[];
  /** Written but not finalised, by name. Their score is not shown to them. */
  unfinalised: ApiNamedOnList[];
  /** Told, and neither acknowledged nor disputed. Silence is not acceptance. */
  awaitingAcknowledgement: ApiNamedOnList[];
  disputed: (ApiNamedOnList & {
    reviewId: string | null;
    employeeComment: string | null;
  })[];
  /** As on the register: present only where some department's frozen weights differ from the company's. */
  departmentWeights?: ApiRegisterDepartmentWeights;
};

/* --------------------------------------------------------------- the trend */

/** One cycle on somebody's trend. Every field is a register row's field. */
export type ApiHistoryPoint = {
  cycleId: string;
  cycleName: string;
  stage: ReviewCycleStage;
  dueDate: string | null;
  /** The time of day on `dueDate`, in the company's timezone. Absent from a server that predates it. */
  dueTime?: string | null;
  weightsFrom: WeightsFrom;
  scoreBp: number | null;
  scorePercent: number | null;
  /** On the 1.0 to 5.0 scale (U88). Null with `scoreBp`; absent from an older API. */
  scoreOutOf5?: number | null;
  band: ScoreBand | null;
  bandLabel: string | null;
  /**
   * Against the previous cycle **that has a mark**.
   *
   * Null on the first mark and on any point without one. It deliberately skips
   * over an unscored cycle rather than measuring against a zero, so a chart never
   * shows a collapse and a recovery that never happened.
   */
  changeBp: number | null;
  components: ApiComponentScore[];
  /** As on a score row: the sections that read as none of the old parts. Absent from an older API. */
  sectionParts?: ApiSectionPartScore[];
  /** The three appraisals over what counted, each with the share it carried. Absent from an older API. */
  appraisals?: ApiAppraisalGroup[];
  objectives: ApiScoreRow["objectives"];
  appraiserMark: ApiScoreRow["appraiserMark"];
  signOff: ApiScoreRow["signOff"];
  exceptions: ApiScoreException[];
};

export type ApiScoreHistory = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  /** Oldest first. */
  points: ApiHistoryPoint[];
  counts: { cycles: number; scored: number; unscored: number };
  /** Cycles the person was in and has no mark for, by name. */
  unscoredCycles: string[];
  /** First mark to last. **Null with fewer than two** — one point is not a trend. */
  trend: {
    fromCycle: string;
    toCycle: string;
    fromBp: number;
    toBp: number;
    changeBp: number;
    direction: "UP" | "DOWN" | "FLAT";
  } | null;
  /** True when older cycles were left out of the response. */
  truncated: boolean;
  limit: number;
  /**
   * Cycles hidden from the subject because their rating is not final yet.
   *
   * Zero for anybody reading somebody else's history. When it is not zero,
   * `withheldNote` is the only sentence worth showing for it — a person whose
   * current period is missing needs to be told it is in progress rather than left
   * to conclude they were not in it.
   */
  withheldCycles: number;
  withheldNote: string | null;
};

/**
 * Everything peers said, with nobody's name on it.
 *
 * `withheld: true` with an empty `answers` means fewer people have answered than
 * the floor, and `note` carries the only sentence worth showing for it. Below
 * the floor there is nothing to render but that line.
 */
export type ApiPeerFeedback = {
  cycleId: string;
  cycleName: string;
  responses: number;
  withheld: boolean;
  note: string | null;
  answers: {
    questionId: string;
    prompt: string;
    kind: ReviewQuestionKind;
    averageRating: number | null;
    texts: string[];
    choices: string[];
    yeses: number;
    answered: number;
  }[];
};

export type ApiMyReviews = {
  /** Forms this person owes. Their own self-review, and one per direct report. */
  toComplete: ApiReview[];
  /** What was said about them: their self-review, and the manager's once published. */
  aboutMe: ApiReview[];
  peerFeedback: ApiPeerFeedback[];
};

/**
 * HR sending one person's review back for another pass.
 *
 * Reopens just that review — clears its submission and sign-off — without
 * touching the cycle's stage or anyone else's review. Resolves itself the
 * moment they resubmit.
 */
export type ApiRevisionRequest = {
  id: string;
  employeeId: string;
  targetStage: "SELF" | "MANAGER";
  reason: string;
  requestedById: string;
  requestedAt: string;
};

/**
 * How a reviewer marked a task. `REJECTED` is "not accepted as work against
 * this objective" — it counts as not done, and the API will not take it
 * without a reason.
 */
export type ApiTaskGrade =
  "COMPLETED" | "PARTIALLY_COMPLETED" | "NOT_COMPLETED" | "REJECTED";

/**
 * Where a weekly task came from, when a finished Projects issue filed it.
 *
 * `null`, or absent on an API that predates the field, for a task somebody typed
 * in and for one a Jira ticket filed. `projectId` is `null` once the issue or its
 * project has been deleted: the tag keeps its text and loses its link. Whether
 * the viewer may open the project is not in here — see `ProjectSourceTag`.
 */
export type ApiProjectSource = {
  /** `CHK-2`. */
  key: string;
  projectId: string | null;
};

/** One task logged against an objective, within one open week. */
export type ApiTask = {
  id: string;
  periodId: string;
  goalId: string;
  keyResultId: string | null;
  employeeId: string;
  description: string;
  grade: ApiTaskGrade | null;
  /** The reviewer's comment on that grade, for the employee to read. */
  gradeNote: string | null;
  gradedById: string | null;
  gradedAt: string | null;
  createdAt: string;
  projectSource?: ApiProjectSource | null;
};

/**
 * Where a weekly task came from when it was not typed in: a ticket synced from
 * a connected work tracker (`src/lib/api/work-trackers.ts`). Optional on both
 * task rows because an API that predates the field leaves it out, and absent
 * means typed in by hand, the same as `null`.
 */
export type ApiTaskSource = {
  provider: "JIRA" | "ASANA" | "CLICKUP" | "MONDAY" | "TRELLO";
  key: string;
  url: string;
} | null;

/**
 * One row in somebody's own record of what they logged.
 *
 * Carries the objective's title and the week, because this list is read on
 * its own screen rather than inside the objective it belongs to — a task
 * without what it was toward is a sentence with no subject.
 */
export type ApiMyTask = {
  id: string;
  goalId: string;
  goalTitle: string;
  keyResultId: string | null;
  description: string;
  source?: ApiTaskSource;
  grade: ApiTaskGrade | null;
  /** The reviewer's comment on that grade, if they left one. */
  gradeNote: string | null;
  gradedAt: string | null;
  weekStart: string;
  weekEnd: string;
  createdAt: string;
  projectSource?: ApiProjectSource | null;
};

/**
 * What one assignment actually did.
 *
 * `alreadyHad` is the honest half: picking eight people and seeing six KPIs
 * appear is a difference the screen has to be able to explain, so the people
 * skipped come back named rather than counted.
 */
export type ApiAssignedObjectives = {
  created: ApiGoal[];
  alreadyHad: { employeeId: string; name: string; goalId: string }[];
};

/** One row in a manager's or HR's grading queue — named, so no follow-up lookup. */
export type ApiTaskForGrading = {
  id: string;
  employeeId: string;
  employeeName: string;
  goalId: string;
  goalTitle: string;
  description: string;
  source?: ApiTaskSource;
  createdAt: string;
  /**
   * Its week has ended, so it can no longer be graded. Optional because an API
   * that predates the field simply leaves it out, and absent means open.
   */
  weekClosed?: boolean;
  /**
   * Whether a grade is still taken: until the due date of the period its
   * objective counts towards, not only in its own week (UAT 23 Nov, U38 /
   * PERF-5). Absent from an older API, where the week rule decides
   * (`taskGradeable`).
   */
  gradeable?: boolean;
  /** The last day it can be graded (`YYYY-MM-DD`), only where the period carries grading past the week. */
  gradeableUntil?: string | null;
  projectSource?: ApiProjectSource | null;
};

/**
 * Whether a task in the grading queue can still be graded: the API's
 * `gradeable` where it says, and otherwise the week rule it used to apply.
 */
export function taskGradeable(task: {
  gradeable?: boolean;
  weekClosed?: boolean;
}): boolean {
  return task.gradeable ?? !task.weekClosed;
}

/* -------------------------------------------------------------------- bodies */

export type GoalListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  sort?:
    "title" | "progress" | "status" | "dueQuarter" | "createdAt" | "updatedAt";
  order?: "asc" | "desc";
  status?: GoalStatus;
  /** Where an objective is in the agreement lifecycle. */
  approval?: ObjectiveApproval;
  ownerId?: string;
  parentId?: string;
  dueQuarter?: string;
  reviewCycleId?: string;
  /** Only goals with no owner — the company-level ladder. */
  companyOnly?: boolean;
};

export type CreateGoalBody = {
  title: string;
  description?: string;
  /**
   * Absent means mine. Explicit `null` means a company goal with no owner,
   * which the API gates on `EDIT_RECORDS` because everybody can then read it.
   */
  ownerId?: string | null;
  parentId?: string;
  /**
   * Which department this belongs to — the middle rung of the cascade.
   *
   * Absent means "inherit whatever the parent is filed under", which is what
   * makes the ladder hold without anybody re-typing the department at every
   * level. Set with `ownerId: null` it makes a **department objective**: a
   * shared target the department's own head may raise and HR agrees.
   */
  departmentId?: string | null;
  /** `2026-Q1`. A quarter, not a date. */
  dueQuarter?: string;
  /** The period it will be scored in. Needed for anything that gets a mark. */
  reviewCycleId?: string;
  status?: GoalStatus;
  /**
   * No `approval` field, deliberately. A client does not get to declare its own
   * objective agreed — every one starts as a draft and moves through the
   * lifecycle endpoints, which is the whole of what makes the trail worth
   * anything.
   */
};

export type UpdateGoalBody = {
  title?: string;
  description?: string | null;
  ownerId?: string | null;
  parentId?: string | null;
  dueQuarter?: string | null;
  /** Refused on an agreed objective, like every other part of the target. */
  reviewCycleId?: string | null;
  status?: GoalStatus;
  /** Only honoured while the goal has no key results. */
  progress?: number;
};

export type CreateKeyResultBody = {
  label: string;
  /** Absent means a number. A done-or-not-done measure sends only `label`. */
  kind?: MeasureKind;
  unit?: string;
  /** Decimal strings. See the header on why these are not numbers. */
  startValue?: string;
  /** Required for a number, and refused for a done-or-not-done measure. */
  targetValue?: string;
  currentValue?: string;
  lowerIsBetter?: boolean;
};

export type UpdateKeyResultBody = {
  label?: string;
  unit?: string | null;
  startValue?: string;
  targetValue?: string;
  currentValue?: string;
  lowerIsBetter?: boolean;
};

export type CompetencyListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  sectionId?: string;
  isCore?: boolean;
  includeArchived?: boolean;
};

export type GapListParams = {
  page?: number;
  pageSize?: number;
  departmentId?: string;
  employeeId?: string;
};

/**
 * One answer on one subsection.
 *
 * **Exactly one of `level`, `boolValue`, `choiceOptionId` and `textValue`, the
 * one the subsection's kind names.** The API refuses any other of the four by
 * name, so a form builds the body from the kind rather than sending all of them.
 */
export type RateBody = {
  employeeId: string;
  /** `RATING` only. */
  level?: number;
  /** `BOOLEAN` only. */
  boolValue?: boolean;
  /** `CHOICE` only: one of the subsection's own live choices. */
  choiceOptionId?: string;
  /** `TEXT` only: 1 to 4,000 characters once trimmed. */
  textValue?: string;
  /**
   * `RATING` only. Where the company wants them, so a gap is arithmetic rather
   * than opinion. A yes or no, a pick and a written answer have no target,
   * because there is no honest distance between two answers that are not on a
   * scale.
   */
  target?: number;
  reviewCycleId?: string;
  note?: string;
};

/** One row of the whole list `PUT .../choice-options` replaces. */
export type ChoiceOptionBody = {
  /**
   * Present means this existing choice, which keeps its identity. Absent makes
   * a new one. A live choice left out of the list is archived, never deleted,
   * because a rating can point at it.
   */
  id?: string;
  /** 1 to 80 characters. */
  label: string;
  /** A whole number from 0 to 10,000. */
  scoreBp: number;
  sortOrder: number;
};

export type CycleListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  /** The API refuses anything outside its own allow-list, so this is it. */
  sort?: "name" | "createdAt" | "dueDate";
  order?: "asc" | "desc";
  stage?: ReviewCycleStage;
  /**
   * Which periods as to the archive: `exclude` is the server's default and leaves archived ones out,
   * `only` is the archive, `include` is both. A server that predates the archive ignores it and
   * answers with every period, so a caller that asks for `only` keeps just the rows that say they
   * are archived.
   */
  archived?: "exclude" | "only" | "include";
};

/**
 * What copying a period's questions did.
 *
 * `skipped` and `skippedNote` are only on a server that knows a subsection can be
 * asked on the review form. A question that asks one is not copied word for word:
 * it is read again from the subsection, and one whose subsection has since been
 * switched off or removed is left behind, and the API says so in `skippedNote`
 * (`Left out: "Teamwork" (it is switched off).`). A server that predates it sends
 * neither, which reads as nothing left behind and never as an answer about it.
 */
export type QuestionCopy = {
  cycleId: string;
  copied: number;
  skipped?: number;
  skippedNote?: string | null;
};

export type CreateQuestionBody = {
  prompt: string;
  kind?: ReviewQuestionKind;
  /** Empty or absent means everybody. */
  askedOf?: ReviewAudience[];
  required?: boolean;
  /** Only a CHOICE question may carry these, and it needs at least two. */
  options?: string[];
  /** Only a CHOICE question may set this. */
  allowCustom?: boolean;
  /** Files the question under this subsection. Absent: a cycle-wide question. */
  competencyId?: string;
  /**
   * Files the question under this section. Absent means wherever its subsection puts it, or none
   * (a general question, which is asked and read and never scored). With a subsection it has to
   * be that subsection's own section, which the API refuses otherwise.
   */
  sectionId?: string | null;
  /** Only people who lead others are asked it. */
  managersOnly?: boolean;
  /** The departments it is asked of; empty or absent is every department. */
  departmentIds?: string[];
  /**
   * The answer counts towards the score. Only a rating, a yes or no, or a pick whose choices have
   * scores, filed under a section and asked of the person or their manager, in a period that has
   * not started. The API refuses the rest in its own sentence, shown as it comes.
   */
  countsTowardsScore?: boolean;
  /**
   * Whether an answer can carry a comment: `true` or `false` overrides the period's setting, `null` (or
   * absent) follows it. Only for a rating, a yes or no, or a pick, and fixed once the period starts; the
   * API refuses the rest in its own sentence, shown as it comes.
   */
  allowComment?: boolean | null;
  /**
   * The choices of a pick question that counts, each with a score: 2 to 10. It **replaces**
   * `options` (the server sets those to the labels in order), so a counting pick question sends this
   * and not `options`. An `id` keeps a choice's identity across saves.
   */
  scoredOptions?: ScoredOptionBody[];
  /**
   * Whose answer counts: `NONE`, `BOTH` or `MANAGER`. Folds into `countsTowardsScore`, which still works
   * alone. Sent beside the flag so a server that does not know it still hears whether it counts.
   */
  countsFor?: QuestionSides;
  /** Who rates a written answer: `NONE`, `MANAGER` or `BOTH`. Only a written question. */
  ratedBy?: QuestionSides;
  /**
   * A second wording shown only to the manager. Only on a question asked of the manager and of
   * somebody else; the API refuses the rest in a sentence that names the question, shown as it
   * comes. Sent only when one is typed. 5 to 300 characters, as `prompt`.
   */
  managerPrompt?: string;
};

/** One choice as it is sent: a score is a whole number of basis points, 0 to 10,000. */
export type ScoredOptionBody = {
  id?: string;
  label: string;
  scoreBp: number;
};

/**
 * Every field optional, the usual PATCH contract — absent means "leave it
 * alone". The API still refuses `prompt`, `kind` or `options` once somebody
 * has answered the question; `required` and `askedOf` stay changeable even
 * then. See `updateQuestionSchema` on the API for the exact wording.
 */
export type UpdateQuestionBody = {
  prompt?: string;
  kind?: ReviewQuestionKind;
  askedOf?: ReviewAudience[];
  required?: boolean;
  options?: string[];
  allowCustom?: boolean;
  competencyId?: string | null;
  /** Moves the question to this section. `null` takes it out of every section. */
  sectionId?: string | null;
  managersOnly?: boolean;
  /** An empty list sends it to every department. */
  departmentIds?: string[];
  /** See `CreateQuestionBody.countsTowardsScore`. Never sent once the period has started. */
  countsTowardsScore?: boolean;
  /** See `CreateQuestionBody.scoredOptions`. */
  scoredOptions?: ScoredOptionBody[];
  /** See `CreateQuestionBody.countsFor`. Never sent once the period has started. */
  countsFor?: QuestionSides;
  /** See `CreateQuestionBody.ratedBy`. Never sent once the period has started. */
  ratedBy?: QuestionSides;
  /**
   * A second wording shown only to the manager. A string sets or changes it, **`null` takes a saved
   * one off**, and absent leaves it alone. The same lock as `prompt`: once somebody has answered the
   * question, a change to it is refused.
   */
  managerPrompt?: string | null;
  /** See `CreateQuestionBody.allowComment`. `null` takes an override off. Never sent once the period has started. */
  allowComment?: boolean | null;
};

export type AnswerBody = {
  questionId: string;
  ratingValue?: number;
  textValue?: string;
  choiceValue?: string;
  /**
   * For a **subsection** question that is answered by picking: the id of one of
   * the subsection's own live choices, which is what the API matches on. An
   * ordinary pick-from-a-list question sends `choiceValue`, the text of the
   * option. Never both, and never the label for a subsection's choice: two
   * choices can share one.
   *
   * It is also what a **scored** pick-one question takes (`ApiFormQuestion.choices`): the id of
   * the choice, because what it is worth is the choice's own and a label is only for display.
   */
  choiceOptionId?: string;
  boolValue?: boolean;
  /**
   * A comment beside the answer, at most `ANSWER_COMMENT_MAX_LENGTH` characters. **Absent leaves the saved
   * comment alone; `null` clears it.** It travels with the answer it comments on, in the same request, and
   * is never sent alone. Sent only where the question says `commentsAllowed`.
   */
  comment?: string | null;
  /**
   * For a `FILE` question. `readAsAttachment` in `lib/api/uploads.ts` produces
   * the shape — base64 in the body, the same way a document and a signature
   * already travel, because every other write here is JSON and one endpoint
   * with a different content type is a second code path in every client.
   *
   * Sending one for a question that does not ask for a file is **refused**,
   * not ignored: a file somebody attached and we discarded looks to them
   * exactly like one we kept.
   */
  file?: {
    filename: string;
    contentType: string;
    contentBase64: string;
  };
};

export type SubmitReviewBody = {
  rating?: number;
  summary?: string;
  /** How far the person could go, on a manager's review in a period that asks it. */
  potential?: "LOW" | "MEDIUM" | "HIGH";
  /** Required, at least ten characters, for "HIGH". */
  potentialReason?: string;
  /** Why a manager kept a mark the evidence did not point to. HR reads it; the person does not. */
  markReason?: string;
};

/** Where the evidence a manager does not set points, once they have given their own mark. */
export type ApiEvidenceCheck =
  | { state: "unknown" }
  | {
      state: "fits" | "below" | "above";
      /** Marks out of 5 the evidence supports, lowest first. */
      suggests: number[];
      gave: number;
      /** `gave` is the average of their ratings: the form asks for no overall mark. */
      averaged: boolean;
      from: string[];
    };

/** Lines of their own a manager would find hard to stand behind. */
export type ApiWritingCheck =
  | {
      available: true;
      lines: {
        kind: "vague" | "personal" | "mismatch" | "unrelated";
        /** Null for the overall comment. */
        questionId: string | null;
        quote: string;
        says: string;
        ask: string;
      }[];
    }
  | { available: false; reason: string };

export type ApiRespondResult = {
  reviewId: string;
  saved: number;
  anonymous: boolean;
  outstanding: string[];
};

/* -------------------------------------------------------------------- calls */

/** Drops absent keys and stringifies the booleans the API reads as `"true"`. */
function listQuery(
  params: Record<string, string | number | boolean | undefined>,
): Record<string, string | number> {
  const query: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    query[key] = typeof value === "boolean" ? String(value) : value;
  }
  return query;
}

const signalOf = (signal?: AbortSignal) => (signal ? { signal } : {});

export type ApiPotentialLevel = "LOW" | "MEDIUM" | "HIGH";
export type ApiPerformanceAxis = "BELOW" | "MEETS" | "EXCEEDS";

export type ApiNineBoxPerson = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  /** Null where nothing has been recorded. Never a zero. */
  scoreBp: number | null;
  band: string | null;
  bandLabel: string | null;
  performance: ApiPerformanceAxis | null;
  potential: ApiPotentialLevel | null;
  potentialReason: string | null;
  potentialAssessedAt: string | null;
  /** The box, or null when either half is missing. */
  box: string | null;
};

export type ApiNineBoxCell = {
  box: string;
  potential: ApiPotentialLevel;
  performance: ApiPerformanceAxis;
  label: string;
  meaning: string;
  people: ApiNineBoxPerson[];
};

export type ApiNineBox = {
  cycleId: string;
  cells: ApiNineBoxCell[];
  /**
   * Everybody the grid could not place, split by which half is missing.
   *
   * A list rather than a tenth box, and that is the shape of the whole
   * feature: somebody nobody has assessed is **not low potential**, and
   * somebody with no mark is **not a low performer**. Rendering either at the
   * bottom of a scale would be a claim, on a grid whose bottom row is the one
   * a company acts on hardest.
   */
  unplaced: {
    noPotential: ApiNineBoxPerson[];
    noPerformance: ApiNineBoxPerson[];
    neither: ApiNineBoxPerson[];
  };
  counts: { people: number; placed: number; unplaced: number };
};

/**
 * What the two axes claim, written here because the grid renders them and the
 * server sends the per-box sentences with the cells.
 *
 * `LOW` is the one that has to be on screen. It does not mean somebody is not
 * valued; a grid that lets a manager read it that way is a grid that does
 * damage.
 */
export const POTENTIAL_LABELS: Record<ApiPotentialLevel, string> = {
  HIGH: "High potential",
  MEDIUM: "Some potential",
  LOW: "At their level",
};

export const POTENTIAL_MEANING: Record<ApiPotentialLevel, string> = {
  HIGH: "Could take on a substantially bigger or different role within a year or two.",
  MEDIUM:
    "Could grow further in this kind of role, or take a bigger one in time.",
  LOW: "Well placed where they are. This is not a judgement of their value, most people are here, and it is what makes a company work.",
};

export const PERFORMANCE_AXIS_LABELS: Record<ApiPerformanceAxis, string> = {
  BELOW: "Below expectations",
  MEETS: "Meets expectations",
  EXCEEDS: "Exceeds expectations",
};

/** The API's own floor, so somebody is told before they press rather than by a 422. */
export const POTENTIAL_REASON_MIN = 10;

export function potentialReasonProblem(reason: string): string | null {
  if (reason.trim().length >= POTENTIAL_REASON_MIN) return null;
  return (
    `Say why in a sentence, at least ${String(POTENTIAL_REASON_MIN)} characters. ` +
    "This placement is read by the people who decide promotions, and one " +
    "nobody can explain should not be deciding anything."
  );
}

/* ------------------------------------------------------------ work record */

export type ApiWorkRecordPeriod = "day" | "week" | "month" | "quarter";

export type ApiWorkRecordIssue = {
  id: string;
  key: string;
  title: string;
  projectId: string;
  projectName: string;
  type: string;
  labels: string[];
  doneAt: string;
  /** A calendar date, `YYYY-MM-DD`. */
  dueDate: string | null;
  /** `null` when the issue has no due date. */
  onTime: boolean | null;
  grade: ApiTaskGrade | null;
  gradedByName: string | null;
  /** True when a weekly task of theirs is attached and still ungraded. */
  waitingForGrade: boolean;
  /** `otherKey` is `null` when the viewer may not open the other task. */
  links: { label: string; otherKey: string | null }[];
  /**
   * Where it is under an objective or KPI, as the API says it: `LINKED`,
   * `UNLINKED` (not a fault) or `CLOSED`. Absent on an API that predates it.
   */
  objective?: IssueObjective;
};

/**
 * What somebody finished on the project boards in a day, week, month or
 * quarter — `GET /performance/employees/:id/work-record`, or `/work-record/mine`.
 * `period.start` is inclusive and `period.end` exclusive, both instants.
 */
export type ApiWorkRecord = {
  employee: {
    id: string;
    name: string;
    jobTitle: string;
    departmentName: string | null;
  };
  period: {
    kind: ApiWorkRecordPeriod;
    start: string;
    end: string;
    label: string;
  };
  summary: {
    finished: number;
    withDueDate: number;
    onTime: number;
    /** 0 to 100, or `null` when nothing in the period has been graded. */
    completionRate: number | null;
    graded: number;
    /** Under an objective by the task's own link or its project's. */
    linkedToObjective: number;
    /** Finished after the deadline. Absent on an API that predates it. */
    late?: number;
    /** Under no objective. Not a fault. */
    unlinked?: number;
  };
  byObjective: {
    /** `null` for the row of issues with no objective. */
    goalId: string | null;
    title: string;
    keyResultTitle?: string;
    finished: number;
    completionRate: number | null;
    /** Work under an objective this reader may not open: its title is withheld. */
    hidden?: boolean;
  }[];
  days: { date: string; issues: ApiWorkRecordIssue[] }[];
};

export type WorkRecordParams = {
  period: ApiWorkRecordPeriod;
  /** Any day inside the period. Omit for today. */
  date?: string | undefined;
};

export const performanceApi = {
  /* ------------------------------------------------------------------ goals */

  /** Company goals, mine, and my reports'. Widened by `EDIT_RECORDS`. */
  goals: (params: GoalListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiGoal>("/performance/goals", {
      query: listQuery(params),
      ...signalOf(signal),
    }),

  myGoals: (params: GoalListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiGoal>("/performance/goals/mine", {
      query: listQuery(params),
      ...signalOf(signal),
    }),

  /** **403 when nobody reports to you.** Ask `useIsManager()` first. */
  teamGoals: (params: GoalListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiGoal>("/performance/goals/team", {
      query: listQuery(params),
      ...signalOf(signal),
    }),

  /**
   * The objective approval queue: what is waiting for **this** caller to agree.
   *
   * Narrowed by who asks — a manager's queue is their reports', `EDIT_RECORDS`
   * widens it to the company. **Nobody's own objectives appear in their own
   * queue**, because nobody may agree their own, so an empty queue for somebody
   * who manages nobody is the right answer rather than a permission problem.
   */
  objectiveApprovals: (params: GoalListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiGoal>("/performance/goals/approvals", {
      query: listQuery(params),
      ...signalOf(signal),
    }),

  goal: (id: string, signal?: AbortSignal) =>
    request<ApiGoal>(`/performance/goals/${id}`, signalOf(signal)),

  createGoal: (body: CreateGoalBody) =>
    request<ApiGoal>("/performance/goals", { method: "POST", body }),

  updateGoal: (id: string, body: UpdateGoalBody) =>
    request<ApiGoal>(`/performance/goals/${id}`, { method: "PATCH", body }),

  deleteGoal: (id: string) =>
    request<{ id: string; deleted: boolean; measuresRemoved: number }>(
      `/performance/goals/${id}`,
      { method: "DELETE" },
    ),

  /**
   * Tell the people it affects.
   *
   * Refused without a quarter and at least one measure, naming both. Changes no
   * status — the response says `shared`, not published.
   */
  shareGoal: (id: string) =>
    request<ApiGoalShared>(`/performance/goals/${id}/publish`, {
      method: "POST",
    }),

  completeGoal: (id: string, note?: string) =>
    request<ApiGoalCompleted>(`/performance/goals/${id}/complete`, {
      method: "POST",
      body: note === undefined ? {} : { note },
    }),

  /** The reason is required: it is the only record that this was stopped. */
  cancelGoal: (id: string, reason: string) =>
    request<ApiGoalCancelled>(`/performance/goals/${id}/cancel`, {
      method: "POST",
      body: { reason },
    }),

  /* ---------------------------------------------- the approval lifecycle
   *
   * Five calls rather than one `PATCH { approval }`, matching the API. Three of
   * them require a reason and a single state-setting endpoint cannot make a
   * field required for three of five values without the requirement becoming
   * advice. None of them needs a permission: the API checks the reporting line,
   * because being somebody's manager is a fact about the org chart.
   */

  /** Send it to be agreed. Refused when it belongs to no period. */
  submitObjective: (id: string) =>
    request<ApiObjectiveSubmitted>(`/performance/goals/${id}/submit`, {
      method: "POST",
    }),

  /**
   * Agree it. **The one-way door**, the same shape as approving a payroll run.
   *
   * Refused for the owner, whatever permissions they hold: a self-agreed target
   * carries no more evidence than one somebody simply wrote down. After this the
   * target is frozen and progress still moves.
   */
  agreeObjective: (id: string) =>
    request<ApiObjectiveAgreed>(`/performance/goals/${id}/agree`, {
      method: "POST",
    }),

  /** Back for another go, with a reason. A refusal with no reason is not feedback. */
  sendBackObjective: (id: string, reason: string) =>
    request<ApiObjectiveSentBack>(`/performance/goals/${id}/send-back`, {
      method: "POST",
      body: { reason },
    }),

  /**
   * Refuse it outright. **Terminal** — there is no route out of refused.
   *
   * The answer to a refused objective is a different objective, not the same one
   * re-sent with the refusal quietly attached.
   */
  rejectObjective: (id: string, reason: string) =>
    request<ApiObjectiveRejected>(`/performance/goals/${id}/reject`, {
      method: "POST",
      body: { reason },
    }),

  /**
   * Reopen an agreed target so it can change, with a reason.
   *
   * The only way through the one-way door, and the audit entry is the point of
   * the endpoint: who moved a target that had been agreed, when, and why. A
   * silent post-hoc target edit is the single most common way an appraisal
   * becomes indefensible.
   */
  reviseObjective: (id: string, reason: string) =>
    request<ApiObjectiveReopened>(`/performance/goals/${id}/revise`, {
      method: "POST",
      body: { reason },
    }),

  addKeyResult: (goalId: string, body: CreateKeyResultBody) =>
    request<ApiKeyResultWritten>(`/performance/goals/${goalId}/key-results`, {
      method: "POST",
      body,
    }),

  updateKeyResult: (id: string, body: UpdateKeyResultBody) =>
    request<ApiKeyResultWritten>(`/performance/key-results/${id}`, {
      method: "PATCH",
      body,
    }),

  /** The everyday write: a new reading on one measure. */
  recordProgress: (id: string, currentValue: string, note?: string) =>
    request<ApiKeyResultWritten & { met: boolean }>(
      `/performance/key-results/${id}/progress`,
      {
        method: "POST",
        body: note === undefined ? { currentValue } : { currentValue, note },
      },
    ),

  /**
   * A manager says a done-or-not-done measure is done. The note is free text and
   * is where a link to the evidence goes.
   *
   * The owner is refused, and so is anyone who may not agree their objective:
   * the API says which, in words about confirming, and that sentence is shown
   * as it arrives.
   */
  confirmMeasure: (id: string, note?: string) =>
    request<ApiKeyResultWritten & { met: boolean }>(
      `/performance/key-results/${id}/confirm`,
      { method: "POST", body: note === undefined ? {} : { note } },
    ),

  /** Takes a confirmation back, by the same people. The measure stays read. */
  unconfirmMeasure: (id: string) =>
    request<ApiKeyResultWritten & { met: boolean }>(
      `/performance/key-results/${id}/confirm`,
      { method: "DELETE" },
    ),

  /* ----------------------------------------------------------- competencies */

  competencies: (params: CompetencyListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiCompetency>("/performance/competencies", {
      query: listQuery(params),
      ...signalOf(signal),
    }),

  /** Scoped by who asks: the company, your reports, or just you. */
  gaps: (params: GapListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiGap>("/performance/competencies/gaps", {
      query: listQuery(params),
      ...signalOf(signal),
    }),

  /** Self, direct report, or `EDIT_RECORDS`. Checked in the service. */
  employeeCompetencies: (employeeId: string, signal?: AbortSignal) =>
    request<ApiEmployeeCompetencies>(
      `/performance/employees/${employeeId}/competencies`,
      signalOf(signal),
    ),

  /** Refuses a self-rating outright: an assessment is somebody else's or nothing. */
  rate: (competencyId: string, body: RateBody) =>
    request<ApiRating>(`/performance/competencies/${competencyId}/rate`, {
      method: "POST",
      body,
    }),

  /* ----------------------------------------------------------------- cycles */

  cycles: (params: CycleListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiCycle>("/performance/cycles", {
      query: listQuery(params),
      ...signalOf(signal),
    }),

  cycle: (id: string, signal?: AbortSignal) =>
    request<ApiCycle>(`/performance/cycles/${id}`, signalOf(signal)),

  createCycle: (body: {
    name: string;
    dueDate?: string;
    /** "HH:mm", sent only with a due date. Left out, the server uses 23:59. */
    dueTime?: string;
    /**
     * What the period covers. **Both or neither**, and not backwards — the API
     * refuses half a range rather than storing an end with no start.
     *
     * Distinct from `dueDate`, which is when the form is owed. A period runs
     * January to July and is answered in August; conflating the two is how a
     * report ends up describing the wrong months.
     */
    periodStart?: string;
    periodEnd?: string;
    /** What to say above question 1. Plain text; line breaks are kept. */
    instructions?: string;
    /** The company's own guide. `http(s)` only. */
    guideUrl?: string;
    /**
     * Who the period covers. **Empty means everybody**, which is the default
     * and what every period did before scoping existed.
     *
     * Read once, at activation — the forms are written in that call, so
     * changing the scope afterwards moves nobody. The interface only offers it
     * on a draft for that reason.
     */
    departmentIds?: string[];
    /** Days before `dueDate` to nudge whoever still owes a form. */
    remindDaysBefore?: number;
    /** Off by default. Lets a manager add their own questions, scoped to their team. */
    managersCanAddQuestions?: boolean;
    /** Off by default, and sent only when true. See `ApiCycle.allowAnswerComments`. */
    allowAnswerComments?: boolean;
    /**
     * Whether the Owner and the HR manager are themselves appraised.
     *
     * Both off by default, and sent separately because they are separate
     * decisions. Each excludes that person as a **subject** only; they go on
     * appraising their own reports either way.
     */
    appraiseOwner?: boolean;
    appraiseHrManager?: boolean;
    /** Which group the period appraises, beside its departments. Each is sent only when it narrows. */
    appraiseManagersOnly?: boolean;
    jobRoleIds?: string[];
    teamIds?: string[];
    /** The whole set, in basis points. Omitted means the weights in Settings. */
    weights?: WeightSet;
  }) => request<ApiCycle>("/performance/cycles", { method: "POST", body }),

  /**
   * Change a draft period's scope, its reminder, or whether managers may add
   * their own questions.
   *
   * Separate from `advanceCycle`, which is the same endpoint carrying a stage.
   * Kept apart because they are different acts with different rules — a stage
   * moves a running period on and cannot go back, while these two only mean
   * anything before it starts.
   */
  updateCycle: (
    id: string,
    body: {
      /** Refused (409) when another period already has it. 3–80 characters. */
      name?: string;
      departmentIds?: string[];
      remindDaysBefore?: number | null;
      managersCanAddQuestions?: boolean;
      /** Refused (409) once the period has started, in the API's own sentence. */
      allowAnswerComments?: boolean;
      askPotential?: boolean;
      /**
       * The whole set, or `null` to go back to the weights in Settings. Refused
       * (409) once the period has started: the weights are fixed by then.
       */
      weights?: WeightSet | null;
      /**
       * Nullable, unlike on create: clearing a period is a real edit, and
       * `null` is how it is said. Both together or neither — the API checks the
       * **resulting row**, so `{ periodStart: null }` on its own is refused
       * even though the payload looks consistent.
       */
      periodStart?: string | null;
      periodEnd?: string | null;
      instructions?: string | null;
      guideUrl?: string | null;
      /** When answers are due, `YYYY-MM-DD`, or `null` to clear it. */
      dueDate?: string | null;
      /** The time of day, "HH:mm"; `null` puts it back to 23:59. Clearing the date clears it too. */
      dueTime?: string | null;
      /**
       * Meaningful on a draft, and near enough inert afterwards — which is why
       * the API does not guard either to `DRAFT`.
       *
       * The exclusion only ever applies to somebody with **no form in this
       * period**, so switching one off after the forms are written leaves
       * everybody who already has one exactly where they are. Switching one on
       * late widens the register to a person the period never asked, who then
       * reads as unscored — the same thing widening `departmentIds` late does.
       *
       * Sent independently, so one can change without restating the other.
       */
      appraiseOwner?: boolean;
      appraiseHrManager?: boolean;
      /**
       * Which group the period appraises. **Fixed once the period starts**: the API refuses a change then,
       * because forms were written for the people it covered. A list is sent whole, so an empty one clears it.
       */
      appraiseManagersOnly?: boolean;
      jobRoleIds?: string[];
      teamIds?: string[];
    },
  ) =>
    request<ApiCycle>(`/performance/cycles/${id}`, { method: "PATCH", body }),

  /**
   * Delete a draft period outright.
   *
   * Refused once it has started — a running or published period is a record
   * of what people were asked, not a mistake to undo — and refused if it
   * somehow already has reviews on it. Both refusals are the API's own
   * sentences.
   */
  deleteCycle: (id: string) =>
    request<{ id: string; deleted: boolean; questionsRemoved: number }>(
      `/performance/cycles/${id}`,
      { method: "DELETE" },
    ),

  /**
   * Start this period's form from another period's.
   *
   * The reason appraisal periods stall: somebody has to write eight questions
   * from nothing, every half, and the questions barely change. This copies
   * them as **this period's own rows** — nothing is shared and nothing locks,
   * so editing one here does not touch the period it came from.
   *
   * Refused on a period that has started, and on one that already has
   * questions. Both refusals are the API's own sentences.
   */
  copyQuestions: (id: string, sourceCycleId: string) =>
    request<QuestionCopy>(`/performance/cycles/${id}/questions/copy`, {
      method: "POST",
      body: { sourceCycleId },
    }),

  /**
   * Move one person's mark, with a reason.
   *
   * Calibration is a **row, not an edit** — the same shape as a payroll
   * exclusion: a figure, a reason, a person, a date. The computed mark is never
   * overwritten; `ScoreRow.computedBp` still reads what the answers produced
   * and `scoreBp` reads what the company decided. "Why is this person's mark
   * different" is the question the row exists to answer, and an edit in place
   * could not answer it.
   */
  calibrate: (
    cycleId: string,
    employeeId: string,
    body: { calibratedBp: number; reason: string },
  ) =>
    request<ApiCalibration>(
      `/performance/cycles/${cycleId}/calibrations/${employeeId}`,
      { method: "PUT", body },
    ),

  /** Put the computed mark back. The row goes; nothing else moves. */
  clearCalibration: (cycleId: string, employeeId: string) =>
    request<{ cycleId: string; employeeId: string; cleared: boolean }>(
      `/performance/cycles/${cycleId}/calibrations/${employeeId}`,
      { method: "DELETE" },
    ),

  /**
   * Sending one person's review back for revision.
   *
   * `MANAGE_SETTINGS`, same as calibration: reopening what somebody's review
   * says is the same kind of act as moving what their mark is. The reason is
   * required — a review sent back with no reason is not feedback.
   */
  revisionRequests: (cycleId: string, signal?: AbortSignal) =>
    request<ApiRevisionRequest[]>(
      `/performance/cycles/${cycleId}/revision-requests`,
      signalOf(signal),
    ),

  requestRevision: (
    cycleId: string,
    body: {
      employeeId: string;
      targetStage: "SELF" | "MANAGER";
      reason: string;
    },
  ) =>
    request<{
      cycleId: string;
      employeeId: string;
      targetStage: string;
      reason: string;
    }>(`/performance/cycles/${cycleId}/revision-requests`, {
      method: "POST",
      body,
    }),

  /**
   * Move a running period on to its next stage.
   *
   * Forward only, and never to `PUBLISHED` — closing is what publishes, and
   * the API refuses the shortcut. A period cannot go back either: people have
   * already answered against where it is now.
   *
   * The endpoint has always been able to do this and nothing ever called it,
   * so every period in the product sat on "self-review" until it was
   * published, whatever was actually happening. This was the missing button.
   */
  advanceCycle: (id: string, stage: ReviewCycleStage) =>
    request<ApiCycle>(`/performance/cycles/${id}`, {
      method: "PATCH",
      body: { stage },
    }),

  /** Refused without at least one question. Creates every review in one go. */
  activateCycle: (id: string) =>
    request<ApiCycleActivated>(`/performance/cycles/${id}/activate`, {
      method: "POST",
    }),

  /** One-way. Every score that can be made final, made final; each person is told. */
  finaliseCycle: (id: string) =>
    request<ApiCycleFinalised>(`/performance/cycles/${id}/finalise`, {
      method: "POST",
    }),

  /** One-way. Everybody's manager review becomes readable by its subject. */
  closeCycle: (id: string) =>
    request<ApiCyclePublished>(`/performance/cycles/${id}/close`, {
      method: "POST",
    }),

  /**
   * Put a period away so it leaves the period list. Nothing else changes: the forms and scores stay,
   * a link to it still opens it. Only a period nobody is running (a draft, or a published one) can be
   * archived; the API refuses a running one and says to end it first.
   */
  archiveCycle: (id: string) =>
    request<ApiCycle>(`/performance/cycles/${id}/archive`, { method: "POST" }),

  /** Take a period back out of the archive. It is exactly the period it was. */
  restoreCycle: (id: string) =>
    request<ApiCycle>(`/performance/cycles/${id}/restore`, { method: "POST" }),

  /** Notifications inside the app, not email. See the note in the store. */
  remindCycle: (id: string) =>
    request<ApiRemindResult>(`/performance/cycles/${id}/remind`, {
      method: "POST",
    }),

  appraisalProgress: (id: string, signal?: AbortSignal) =>
    request<ApiAppraisalProgress>(
      `/performance/cycles/${id}/appraisal-progress`,
      signalOf(signal),
    ),

  /** Remind somebody to send their self review. Once a day; a 409 says why not. */
  nudgePerson: (cycleId: string, employeeId: string) =>
    request<{ nudged: boolean; employeeId: string }>(
      `/performance/cycles/${cycleId}/people/${employeeId}/nudge`,
      { method: "POST" },
    ),

  /**
   * Ask everybody in the period to set their objectives (a notification in
   * the app). Once a day per person; a second press inside the day answers
   * with `notified: 0` and the counts. `askedAt` is optional. A 404 or 410 is
   * an API that does not have it switched on.
   */
  notifyObjectives: (id: string) =>
    request<ApiNotifyObjectives>(
      `/performance/cycles/${id}/notify-objectives`,
      { method: "POST" },
    ),

  participants: (id: string, signal?: AbortSignal) =>
    request<ApiCycleParticipants>(
      `/performance/cycles/${id}/participants`,
      signalOf(signal),
    ),

  /* ------------------------------------------------------ appraiser mapping */

  /** The whole map for a cycle. `EDIT_RECORDS` — an aggregate over everybody. */
  appraiserMap: (
    cycleId: string,
    params: {
      departmentId?: string;
      teamId?: string;
      exceptionsOnly?: boolean;
    } = {},
    signal?: AbortSignal,
  ) =>
    request<ApiAppraiserMap>(`/performance/cycles/${cycleId}/appraisers`, {
      query: {
        departmentId: params.departmentId,
        teamId: params.teamId,
        exceptionsOnly: params.exceptionsOnly ? "true" : undefined,
      },
      ...signalOf(signal),
    }),

  /**
   * Who appraises whom with no period: everybody employed with the appraisers a period starting now would
   * give them, and where each comes from. `EDIT_RECORDS`.
   */
  standingAppraiserMap: (
    params: { departmentId?: string; exceptionsOnly?: boolean } = {},
    signal?: AbortSignal,
  ) =>
    request<ApiStandingMap>("/performance/appraiser-map", {
      query: {
        departmentId: params.departmentId,
        exceptionsOnly: params.exceptionsOnly ? "true" : undefined,
      },
      ...signalOf(signal),
    }),

  /**
   * One person's own setting, kept once for every period: the whole set, replaced. An empty set removes it
   * and they follow the reporting line again. Applied when a period starts. `MANAGE_SETTINGS`.
   */
  setStandingAppraisers: (
    employeeId: string,
    appraisers: ApiAppraiserEntry[],
  ) =>
    request<ApiStandingRow>(`/performance/appraiser-map/${employeeId}`, {
      method: "PUT",
      body: { appraisers },
    }),

  /** Every rule: who appraises everybody in a team, a job role or a department. `EDIT_RECORDS`. */
  appraiserRules: (signal?: AbortSignal) =>
    request<ApiAppraiserRules>(
      "/performance/appraiser-rules",
      signalOf(signal),
    ),

  /**
   * One group's rule, replaced whole. An empty list removes it. Applied when a period starts; a period that
   * is already running keeps what it has. `MANAGE_SETTINGS`.
   */
  setAppraiserRule: (
    kind: AppraiserRuleKind,
    scopeId: string,
    appraisers: ApiAppraiserEntry[],
  ) =>
    request<{
      kind: AppraiserRuleKind;
      scopeId: string;
      removed: boolean;
      rule: ApiAppraiserRule | null;
    }>(`/performance/appraiser-rules/${RULE_PATH[kind]}/${scopeId}`, {
      method: "PUT",
      body: { appraisers },
    }),

  /** One person's appraisers. The subject, their manager, or an appraiser. */
  appraisersOf: (cycleId: string, employeeId: string, signal?: AbortSignal) =>
    request<ApiAppraiserMapRow & { cycleId: string; cycleName: string }>(
      `/performance/cycles/${cycleId}/appraisers/${employeeId}`,
      signalOf(signal),
    ),

  /**
   * The **whole** set for one person, replaced.
   *
   * `PUT` and the whole set, because that is the only shape in which "the
   * weights make 100%" is a rule the API can check. An empty array clears the
   * mapping and the cycle then reports it as a blocker — somebody having no
   * appraiser is a fact about the company, not a malformed request.
   */
  setAppraisers: (
    cycleId: string,
    employeeId: string,
    appraisers: ApiAppraiserEntry[],
  ) =>
    request<ApiAppraisersSet>(
      `/performance/cycles/${cycleId}/appraisers/${employeeId}`,
      { method: "PUT", body: { appraisers } },
    ),

  /** Fill in the obvious mapping for anybody who has none. Idempotent. */
  autoAssignAppraisers: (cycleId: string) =>
    request<ApiAutoAssigned>(`/performance/cycles/${cycleId}/appraisers/auto`, {
      method: "POST",
    }),

  /* ------------------------------------------------------------ the scale */

  /**
   * The five words this company reads a mark in.
   *
   * **No permission on the API, deliberately.** The words are on every
   * appraisal form the reader fills in, so gating them would hide from
   * somebody the scale they are being marked against.
   */
  ratingScale: (signal?: AbortSignal) =>
    request<ApiRatingScale>("/performance/rating-scale", signalOf(signal)),

  /**
   * Set them. The whole set, never one level.
   *
   * Same shape and same reason as `setScoringWeights`: a per-level endpoint
   * could not check that the five words are distinct, so the check would end
   * up in a form and be a suggestion. Two levels sharing a word is not a
   * scale — a reader cannot tell a 2 from a 4 — and it is the one mistake
   * somebody editing five text boxes will actually make.
   *
   * Needs `MANAGE_SETTINGS`. Already-running cycles keep their own frozen
   * copy: a mark from 2026 has to explain itself in 2029, in the words it was
   * given in.
   */
  setRatingScale: (levels: ApiRatingLevel[]) =>
    request<ApiRatingScale>("/performance/rating-scale", {
      method: "PUT",
      body: { levels },
    }),

  /* ---------------------------------------------------------------- scoring */

  /** Open to everybody: a scale you are measured against but cannot read is absurd. */
  scoringWeights: (signal?: AbortSignal) =>
    request<ApiScoringWeights>(
      "/performance/scoring-weights",
      signalOf(signal),
    ),

  /**
   * The **whole** set, replaced, in one write.
   *
   * The company's weights add up to exactly 100% (UAT 23 Nov, L14), and the
   * only place that can be checked is a write of the whole set: the Settings
   * weights editor sends nothing else, and Save stays shut until the total is
   * 100%. The API refuses only a set of zeros, so that check is this side's.
   */
  setScoringWeights: (
    weights: WeightSet,
    /** Renames parts. A part left out keeps its name; "" goes back to the built-in one. */
    labels?: Partial<Record<ScoreComponent, string>>,
    /** Same shape as `labels`: a part left out keeps its description; "" goes back to the built-in one. */
    descriptions?: Partial<Record<ScoreComponent, string>>,
  ) =>
    request<ApiScoringWeightsSaved>("/performance/scoring-weights", {
      method: "PUT",
      body: {
        ...weights,
        ...(labels === undefined ? {} : { labels }),
        ...(descriptions === undefined ? {} : { descriptions }),
      },
    }),

  /**
   * The company's scoring structure. Open to everybody, like the weights. **The first read may
   * write**: it converts a company's old weights once, so a first load is a write as well as a read.
   * A 404 is a server that predates the structure, and the Parts of the score tab then lists the
   * parts as it always did.
   */
  scoringStructure: (signal?: AbortSignal) =>
    request<ApiScoringStructure>(
      "/performance/scoring-structure",
      signalOf(signal),
    ),

  /**
   * What counts towards the score, per appraisal, from the saved structure and the scored questions
   * of the basis period (the newest that is not published). `MANAGE_SETTINGS`; a 403 is a reader who
   * may not see it, a 404 a server that predates question scoring, and neither is "nothing counts".
   */
  scoringPreview: (signal?: AbortSignal, cycleId?: string) =>
    request<ApiScoringPreview>(
      cycleId
        ? `/performance/scoring-preview?cycleId=${encodeURIComponent(cycleId)}`
        : "/performance/scoring-preview",
      signalOf(signal),
    ),

  /**
   * A dry run of Save: the same body, nothing written. Always answers for a well-formed body; the
   * answer is the problems the server would refuse the set for, each in its own sentence.
   */
  checkStructure: (body: ApiStructureBody, signal?: AbortSignal) =>
    request<ApiStructureCheck>("/performance/scoring-structure/check", {
      method: "POST",
      body,
      ...signalOf(signal),
    }),

  /** Replaces the **whole** set. A 422 names the first blocker, and every problem is in `details`. */
  putStructure: (body: ApiStructureBody) =>
    request<ApiScoringStructure>("/performance/scoring-structure", {
      method: "PUT",
      body,
    }),

  /** The company's scoring parts. Open to everybody, like the weights. */
  scoringParts: (signal?: AbortSignal) =>
    request<ApiScoringParts>("/performance/scoring-parts", signalOf(signal)),

  /** Add a part. A second part on a source already used is a 409. */
  createScoringPart: (input: ScoringPartInput) =>
    request<ApiScoringPart>("/performance/scoring-parts", {
      method: "POST",
      body: input,
    }),

  updateScoringPart: (id: string, patch: Partial<ScoringPartInput>) =>
    request<ApiScoringPart>(`/performance/scoring-parts/${id}`, {
      method: "PATCH",
      body: patch,
    }),

  /** Gone for good: its source counts for nothing until a part uses it again. */
  deleteScoringPart: (id: string) =>
    request<{ id: string; name: string }>(`/performance/scoring-parts/${id}`, {
      method: "DELETE",
    }),

  /** Everybody's composite score in one cycle. `EDIT_RECORDS`, as an aggregate is. */
  cycleScores: (
    cycleId: string,
    params: { departmentId?: string; exceptionsOnly?: boolean } = {},
    signal?: AbortSignal,
  ) =>
    request<ApiScoreRegister>(`/performance/cycles/${cycleId}/scores`, {
      query: {
        departmentId: params.departmentId,
        exceptionsOnly: params.exceptionsOnly ? "true" : undefined,
      },
      ...signalOf(signal),
    }),

  /**
   * One person's, component by component, with every exclusion and its reason.
   *
   * The subject may read their own **once it is finalised** and not before — a
   * working figure moves every time somebody records a rating, and showing an
   * employee a provisional mark starts a conversation about a number nobody
   * meant to publish. Before that the API answers 422 with that sentence.
   */
  employeeScore: (cycleId: string, employeeId: string, signal?: AbortSignal) =>
    request<ApiEmployeeScore>(
      `/performance/cycles/${cycleId}/scores/${employeeId}`,
      signalOf(signal),
    ),

  /**
   * The outcome of one cycle: the distribution, what came in, who is left out.
   *
   * A separate request from the register rather than a flag on it, because the
   * two answer different questions — the register is "who is not finished", this
   * is "how did it come out". `EDIT_RECORDS`, as any aggregate over everybody is.
   */
  cycleReport: (cycleId: string, signal?: AbortSignal) =>
    request<ApiCycleReport>(
      `/performance/cycles/${cycleId}/report`,
      signalOf(signal),
    ),

  reviewFlags: (cycleId: string, signal?: AbortSignal) =>
    request<ApiReviewFlags>(
      `/performance/cycles/${cycleId}/review-flags`,
      signalOf(signal),
    ),

  reviewFlag: (cycleId: string, employeeId: string, signal?: AbortSignal) =>
    request<{ flag: ApiReviewFlag; claims: ApiClaims }>(
      `/performance/cycles/${cycleId}/review-flags/${employeeId}`,
      signalOf(signal),
    ),

  flagBreakdown: (cycleId: string, employeeId: string, signal?: AbortSignal) =>
    request<ApiFlagBreakdown>(
      `/performance/cycles/${cycleId}/review-flags/${employeeId}/breakdown`,
      signalOf(signal),
    ),

  flagBreakdownWork: (
    cycleId: string,
    employeeId: string,
    query: {
      objectiveId?: string;
      weekStart?: string;
      limit?: number;
      cursor?: string | null;
    },
    signal?: AbortSignal,
  ) => {
    const params = new URLSearchParams();
    if (query.objectiveId) params.set("objectiveId", query.objectiveId);
    if (query.weekStart) params.set("weekStart", query.weekStart);
    if (query.limit) params.set("limit", String(query.limit));
    if (query.cursor) params.set("cursor", query.cursor);
    const qs = params.toString();
    return request<ApiBreakdownWork>(
      `/performance/cycles/${cycleId}/review-flags/${employeeId}/breakdown/work${qs ? `?${qs}` : ""}`,
      signalOf(signal),
    );
  },

  markStands: (cycleId: string, employeeId: string, note: string | null) =>
    request<{ flag: ApiReviewFlag }>(
      `/performance/cycles/${cycleId}/review-flags/${employeeId}/decision`,
      { method: "POST", body: { note } },
    ),

  reopenFlag: (cycleId: string, employeeId: string) =>
    request<{ flag: ApiReviewFlag }>(
      `/performance/cycles/${cycleId}/review-flags/${employeeId}/decision`,
      { method: "DELETE" },
    ),

  reviewNote: ({
    cycleId,
    employeeId,
  }: {
    cycleId: string;
    employeeId: string;
  }) =>
    request<ApiSuggestOutcome>(
      `/performance/cycles/${cycleId}/review-flags/${employeeId}/note`,
      { method: "POST" },
    ),

  reviewBriefing: ({ cycleId }: { cycleId: string }) =>
    request<ApiSuggestOutcome>(
      `/performance/cycles/${cycleId}/review-flags/briefing`,
      {
        method: "POST",
      },
    ),

  cycleFairness: (
    cycleId: string,
    periods: FairnessPeriods,
    signal?: AbortSignal,
  ) =>
    request<ApiFairness>(
      `/performance/cycles/${cycleId}/fairness?periods=${String(periods)}`,
      signalOf(signal),
    ),

  /**
   * The nine-box for one cycle.
   *
   * `EDIT_RECORDS`, like the report. Deliberately not open to a manager for
   * their own reports: a grid three people wide is three placements out of
   * context, and the value of the exercise is seeing the whole population at
   * once.
   */
  nineBox: (cycleId: string, signal?: AbortSignal) =>
    request<ApiNineBox>(
      `/performance/cycles/${cycleId}/nine-box`,
      signalOf(signal),
    ),

  /** Record or move somebody's potential. The reason is required — see above. */
  setPotential: (
    cycleId: string,
    employeeId: string,
    body: { level: ApiPotentialLevel; reason?: string },
  ) =>
    request<ApiNineBoxPerson>(
      `/performance/cycles/${cycleId}/potential/${employeeId}`,
      { method: "PUT", body },
    ),

  /** Take a placement off. They return to unplaced, never to the bottom row. */
  clearPotential: (cycleId: string, employeeId: string) =>
    request<{ cleared: boolean }>(
      `/performance/cycles/${cycleId}/potential/${employeeId}`,
      { method: "DELETE" },
    ),

  /**
   * One person's mark across cycles.
   *
   * Self, direct report, or `EDIT_RECORDS`. An appraiser assigned to one cycle is
   * deliberately **refused**: that assignment is permission to judge one period,
   * not to read every period, and they read theirs through `employeeScore`.
   *
   * The subject's own reading is narrowed to cycles whose rating is final, with
   * `withheldCycles` and `withheldNote` saying so. Render the note; a period
   * missing with no explanation reads as a period the person was not in.
   */
  scoreHistory: (employeeId: string, signal?: AbortSignal) =>
    request<ApiScoreHistory>(
      `/performance/employees/${employeeId}/score-history`,
      signalOf(signal),
    ),

  /**
   * What somebody finished on the boards. Their own, or somebody they lead
   * (HR, their manager, their department's head); anybody else gets the same
   * 404 a missing employee gets.
   */
  workRecord: (
    employeeId: string,
    params: WorkRecordParams,
    signal?: AbortSignal,
  ) =>
    request<ApiWorkRecord>(`/performance/employees/${employeeId}/work-record`, {
      query: { period: params.period, date: params.date },
      ...signalOf(signal),
    }),

  myWorkRecord: (params: WorkRecordParams, signal?: AbortSignal) =>
    request<ApiWorkRecord>("/performance/work-record/mine", {
      query: { period: params.period, date: params.date },
      ...signalOf(signal),
    }),

  /** A manager or `EDIT_RECORDS`: nobody else knows who a person's peers are. */
  askPeers: (cycleId: string, subjectId: string, peerIds: string[]) =>
    request<{ subjectId: string; asked: number; notified: number }>(
      `/performance/cycles/${cycleId}/peer-reviews`,
      { method: "POST", body: { subjectId, peerIds } },
    ),

  /* -------------------------------------------------------------- questions */

  questions: (cycleId: string, signal?: AbortSignal) =>
    request<ApiQuestion[]>(
      `/performance/cycles/${cycleId}/questions`,
      signalOf(signal),
    ),

  /**
   * The whole form, in the order it should be asked.
   *
   * Every id on the cycle, once each — the API refuses a partial list rather
   * than inferring where the rest go, because a form half in one order and half
   * in another is a form nobody arranged. Returns the questions renumbered, so
   * a caller can render the answer instead of guessing at it.
   */
  reorderQuestions: (cycleId: string, ids: string[]) =>
    request<ApiQuestion[]>(`/performance/cycles/${cycleId}/questions/reorder`, {
      method: "POST",
      body: { ids },
    }),

  addQuestion: (cycleId: string, body: CreateQuestionBody) =>
    request<ApiQuestion>(`/performance/cycles/${cycleId}/questions`, {
      method: "POST",
      body,
    }),

  /**
   * The testing doc's six standard self/manager questions — Key
   * Achievements, Key Challenges, Reason for Rating on the self side,
   * Achievements Observed, Areas for Improvement, Overall Assessment on the
   * manager's — added to a draft cycle in one call. Returns the cycle's
   * whole question list afterwards, the same "bulk write, list back" shape
   * `reorderQuestions` already uses above.
   */
  addStandardQuestions: (cycleId: string) =>
    request<ApiQuestion[]>(
      `/performance/cycles/${cycleId}/standard-questions`,
      {
        method: "POST",
      },
    ),

  /**
   * A manager's own question, on top of HR's set.
   *
   * No permission needed on this call: the API checks the cycle's
   * `managersCanAddQuestions` and scopes the question to the caller's own
   * department, read from their own employee record rather than trusted from
   * the request.
   */
  addManagerQuestion: (cycleId: string, body: CreateQuestionBody) =>
    request<ApiQuestion>(`/performance/cycles/${cycleId}/questions/mine`, {
      method: "POST",
      body,
    }),

  updateQuestion: (id: string, body: UpdateQuestionBody) =>
    request<ApiQuestion>(`/performance/questions/${id}`, {
      method: "PATCH",
      body,
    }),

  removeQuestion: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/performance/questions/${id}`, {
      method: "DELETE",
    }),

  /**
   * Put a directly rated subsection on this period's review form, or change who
   * is asked. **Idempotent**: it creates the question or moves `askedOf`, so one
   * call does both and there is no separate "change".
   *
   * `askedOf` is one or both of the person and their manager. The API refuses
   * colleagues, an empty list, a subsection that is archived or switched off,
   * and a period that has started, each in its own sentence naming the
   * subsection and the period, and those sentences are shown as they come.
   *
   * Answers the question as the period lists it, with `answersSubsection: true`.
   */
  askSubsection: (
    cycleId: string,
    competencyId: string,
    askedOf: SubsectionAudience[],
  ) =>
    request<ApiQuestion>(
      `/performance/cycles/${cycleId}/subsection-questions/${competencyId}`,
      { method: "PUT", body: { askedOf } },
    ),

  /**
   * Stop asking a subsection on this period's review form. Refused once anybody
   * has answered it, with the same rule as removing any other question, and
   * 404 when it was not being asked. The subsection and any rating already
   * recorded on it are untouched.
   */
  stopAskingSubsection: (cycleId: string, competencyId: string) =>
    request<{ id: string; removed: boolean }>(
      `/performance/cycles/${cycleId}/subsection-questions/${competencyId}`,
      { method: "DELETE" },
    ),

  /* --------------------------------------------------------------- sections */

  /* Reading needs nothing: a heading a rating is filed under is not something
     to gate. */
  sections: (signal?: AbortSignal) =>
    request<ApiSection[]>("/performance/sections", signalOf(signal)),

  createSection: (body: SectionBody) =>
    request<ApiSection>("/performance/sections", { method: "POST", body }),

  updateSection: (id: string, body: SectionBody) =>
    request<ApiSection>(`/performance/sections/${id}`, {
      method: "PATCH",
      body,
    }),

  /** The section goes; its competencies stay, just unfiled. */
  deleteSection: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/performance/sections/${id}`, {
      method: "DELETE",
    }),

  /**
   * `scaleMax` is **still required whatever the kind**, and means nothing for a
   * yes or no, a pick and a written answer: send 5. An absent `answerKind` is
   * `RATING`, which is what a body that never mentions it has always meant.
   */
  createCompetency: (body: CreateCompetencyBody) =>
    request<ApiCompetency>("/performance/competencies", {
      method: "POST",
      body,
    }),

  /**
   * A **change of kind** is refused once any rating exists, and when a job role
   * targets a `RATING` subsection. Both refusals arrive as the API's own
   * sentence, naming the subsection, and are shown as they come.
   */
  updateCompetency: (id: string, body: UpdateCompetencyBody) =>
    request<ApiCompetency>(`/performance/competencies/${id}`, {
      method: "PATCH",
      body,
    }),

  /**
   * Replace the whole list of choices of a `CHOICE` subsection.
   *
   * The whole set at once, like the scoring weights: removing one cannot be
   * said as a partial list, and "at least two" is only checkable on the set. A
   * choice that any rating has picked **keeps its score**, so a changed score on
   * one is refused (409) and every such choice is named in the one sentence.
   * Answers with the subsection, its live choices in `sortOrder`.
   */
  setChoiceOptions: (competencyId: string, options: ChoiceOptionBody[]) =>
    request<ApiCompetency>(
      `/performance/competencies/${competencyId}/choice-options`,
      { method: "PUT", body: { options } },
    ),

  /** Archive, not delete: past ratings are the evidence somebody improved. */
  archiveCompetency: (id: string) =>
    request<{
      id: string;
      archived: boolean;
      ratingsKept: number;
      note: string;
    }>(`/performance/competencies/${id}`, { method: "DELETE" }),

  /**
   * Start a new version of a subsection that is answered another way.
   *
   * How a subsection is answered is fixed once any rating exists, in any period,
   * so this is the way through that rule and not around it: the old subsection
   * keeps its ratings and every mark made from them under a retired name, and a
   * new one with the same name and section, answered the way asked, starts empty
   * and is used from now on. Periods that have not started move to the new one
   * and published periods keep the old one.
   *
   * It is refused (409) while a period that is running asks the subsection on its
   * review form, in a sentence naming the period, and shown as it comes. `notes`
   * are the API's own sentences about what moved or was left behind, and are shown
   * as they are: this side cannot work out which draft periods or job roles are
   * affected.
   */
  newCompetencyVersion: (id: string, body: { answerKind: AnswerKind }) =>
    request<NewVersionResult>(`/performance/competencies/${id}/new-version`, {
      method: "POST",
      body,
    }),

  /**
   * Give one KPI to several people, under one objective.
   *
   * Creates a sibling per person rather than one row with many owners — see
   * the API's own note on why one mark shared five ways is the wrong answer.
   * Somebody who already has it is skipped and named in `alreadyHad`.
   */
  assignObjective: (
    parentId: string,
    body: {
      title: string;
      description?: string;
      employeeIds: string[];
      dueQuarter?: string;
      reviewCycleId?: string;
    },
  ) =>
    request<ApiAssignedObjectives>(`/performance/goals/${parentId}/assign`, {
      method: "POST",
      body,
    }),

  /* ------------------------------------------------------------ weekly tasks */

  tasks: (goalId: string, signal?: AbortSignal) =>
    request<ApiTask[]>(`/performance/goals/${goalId}/tasks`, signalOf(signal)),

  /**
   * What still needs a grade. HR sees the company, a manager sees their
   * reports, anybody else gets an empty queue rather than a refusal.
   */
  tasksForGrading: (signal?: AbortSignal) =>
    request<ApiTaskForGrading[]>(
      "/performance/tasks/for-grading",
      signalOf(signal),
    ),

  /**
   * My own tasks and the grades that came back. Empty for a sign-in with no
   * linked staff record, rather than a refusal.
   */
  myTasks: (signal?: AbortSignal) =>
    request<ApiMyTask[]>("/performance/tasks/mine", signalOf(signal)),

  /** Only the goal's own owner may log against it — see the API's own note. */
  submitTask: (
    goalId: string,
    body: { keyResultId?: string; description: string },
  ) =>
    request<ApiTask>(`/performance/goals/${goalId}/tasks`, {
      method: "POST",
      body: { goalId, ...body },
    }),

  /**
   * Their manager, the head of their department, or `EDIT_RECORDS`. The
   * comment is required for `PARTIALLY_COMPLETED` and `REJECTED`.
   */
  gradeTask: (id: string, grade: ApiTaskGrade, note?: string) =>
    request<ApiTask>(`/performance/tasks/${id}/grade`, {
      method: "PATCH",
      body: note ? { grade, note } : { grade },
    }),

  /* ---------------------------------------------------------------- reviews */

  /** What I owe, and what was said about me. The self-service view. */
  myReviews: (signal?: AbortSignal) =>
    request<ApiMyReviews>("/performance/reviews/mine", signalOf(signal)),

  reviews: (
    params: {
      page?: number;
      pageSize?: number;
      q?: string;
      cycleId?: string;
      kind?: ReviewKind;
      subjectId?: string;
      submitted?: boolean;
      finalised?: boolean;
      /** `true` is the HR queue: ratings somebody has to answer. */
      disputed?: boolean;
    } = {},
    signal?: AbortSignal,
  ) =>
    requestPaged<ApiReview>("/performance/reviews", {
      query: listQuery(params),
      ...signalOf(signal),
    }),

  /** 404 rather than 403 when it is not yours to read. That is deliberate. */
  review: (id: string, signal?: AbortSignal) =>
    request<ApiReviewDetail>(`/performance/reviews/${id}`, signalOf(signal)),

  /**
   * Open the evidence somebody attached to one answer.
   *
   * Addressed by review and question, which is what the form already knows —
   * and it means the API checks the gate against the review the file belongs
   * to rather than against an id on its own.
   *
   * Through `fetchBinary`, which carries the token and sets `no-store`.
   * `response.text()` would corrupt it: a PDF decoded as UTF-8 loses every
   * byte above 0x7f and opens in nothing.
   *
   * **The name is the one the answer carries** (`attachment.filename`), not
   * the one read back out of `Content-Disposition`. The API sends the real
   * name percent-encoded in `filename*` and a plain ASCII stand-in in
   * `filename`, and `filenameFrom` reads the first of the two, so a file called
   * "Ọlá's report.pdf" would land in somebody's downloads as "Ola's report.pdf".
   * The two are the same file; the record's own name is the one the person
   * chose and the one the page showed them.
   *
   * There is deliberately no signed URL. A credential-free link to somebody's
   * appraisal evidence is forwardable to anybody — the same reason
   * `saveDocument` fetches rather than links.
   */
  saveEvidence: async (
    reviewId: string,
    questionId: string,
    filename: string,
  ): Promise<void> => {
    const file = await fetchBinary(
      `/performance/reviews/${reviewId}/questions/${questionId}/attachment`,
      filename,
      "",
    );
    downloadBlob(filename.trim() === "" ? file.filename : filename, file.blob);
  },

  /** Saves answers. Nothing is sent yet, and re-answering replaces. */
  respond: (id: string, answers: AnswerBody[]) =>
    request<ApiRespondResult>(`/performance/reviews/${id}/respond`, {
      method: "POST",
      body: { answers },
    }),

  evidenceCheck: (id: string, body: { rating?: number | undefined }) =>
    request<ApiEvidenceCheck>(`/performance/reviews/${id}/evidence-check`, {
      method: "POST",
      body,
    }),

  writingCheck: (
    id: string,
    body: { rating?: number | undefined; summary?: string | undefined },
  ) =>
    request<ApiWritingCheck>(`/performance/reviews/${id}/writing-check`, {
      method: "POST",
      body,
    }),

  /** Refused while a required question is unanswered, and it names them. */
  submitReview: (id: string, body: SubmitReviewBody = {}) =>
    request<ApiReview & { submitted: true }>(
      `/performance/reviews/${id}/submit`,
      {
        method: "POST",
        body,
      },
    ),

  /* --------------------------------------------------------------- sign-off
   *
   * Three writes, in order, each refusing what would leave the trail
   * incomplete: finalise, then acknowledge **or** dispute. Without a stored
   * acknowledgement there is no evidence the employee was ever shown their
   * rating, and a rating nobody can prove was communicated is a liability
   * rather than a record. Nobody else in this market has it.
   */

  /**
   * Make a manager review the rating of record. **One-way.**
   *
   * Only a submitted manager review: a self-review is not a mark anybody is
   * told, and peer feedback reaches its subject as an aggregate nobody signs.
   * The author, the subject's manager, or `EDIT_RECORDS`.
   *
   * HR can add a recommendation as they do it, which is part of what the person
   * is told. **Only HR**: the API refuses it from anybody else and leaves the
   * rating not final, so a caller offers the box to `EDIT_RECORDS` alone. It is
   * sent only when there is something in it, because an empty one is refused and
   * "no recommendation" is the absence of the key.
   */
  finaliseReview: (id: string, recommendation?: string) =>
    request<ApiReviewFinalised>(`/performance/reviews/${id}/finalise`, {
      method: "POST",
      ...(recommendation === undefined ? {} : { body: { recommendation } }),
    }),

  /**
   * "I have seen this." **Not "I agree with it"** — every screen has to keep
   * those apart, because an acknowledgement that reads as consent is worth less
   * than nothing to a company defending a decision.
   *
   * The comment is optional here: somebody with nothing to add should not have
   * to invent something. Only the person the rating is about may send it.
   */
  acknowledgeReview: (id: string, comment?: string) =>
    request<ApiReviewAcknowledged>(`/performance/reviews/${id}/acknowledge`, {
      method: "POST",
      body: comment === undefined ? {} : { comment },
    }),

  /* `disputeReview` was here, wrapping POST /performance/reviews/:id/dispute.
     Removed at the product owner's instruction: an employee can no longer
     raise a dispute from this product.

     **The endpoint is still live and still accepts one.** A wrapper deleted
     here closes nothing — anybody holding a token can call it directly, and
     the reviews this product shows would then carry a dispute nothing in the
     product could have produced. Closing it is the API's to do; the request is
     written up in docs/backend/no-employee-dispute.md.

     The read side is untouched on purpose. `ApiReview.disputed`, `disputedAt`
     and the disputed counts on the register and the cycle report all stay,
     because reviews disputed before this change exist and a record of what
     somebody formally refused to accept is the last thing to stop showing. */
};

export type PagedGoals = Paged<ApiGoal>;

/**
 * What each point on the 1–5 scale is called **when a company has not said**.
 *
 * ## These are the defaults now, not the scale
 *
 * They used to be the scale: one set, mirrored from the API's `scoring.ts`
 * under `npm run verify-rating-scale`. The company can set its own five words
 * now — `RatingScaleLevel` on the API — so the authority for what a 4 is
 * called on any given screen is `GET /performance/rating-scale`, and **this is
 * what that endpoint falls back to.**
 *
 * The gate still holds and still matters: the two sides must agree about the
 * *fallback*, because a company that has never chosen sees this set on the
 * form and the engine freezes that same set onto the cycle. Disagreeing about
 * the default is disagreeing about the scale for every tenant who never
 * visited the settings screen — which is most of them.
 *
 * **Anything rendering a mark on a connected screen should read the company's
 * scale, not these.** `useRatingScale` in `store/performance.ts` is the hook,
 * and `ratingWordsFrom` below turns its levels into the same read-back
 * function `ratingWords` provides for the defaults.
 *
 * This existed before with different words and **zero importers**, alongside a
 * second set in `review-parts.tsx` that read "3: Did what was needed" and was
 * the one actually rendered. So the wording the feedback asked for was already
 * written down twice, in two repos, and shown nowhere.
 */
export const RATING_LABELS: Record<number, string> = {
  5: "Exceptional",
  4: "Exceeds Expectations",
  3: "Meets Expectations",
  2: "Below Expectations",
  1: "Unsatisfactory",
};

/**
 * What each level means, so the words are not left to interpretation.
 *
 * "Exceeds Expectations" with no sentence beside it is read differently by
 * every manager in a company, and a scale everybody reads differently is not a
 * scale — which is the entire problem an appraisal exists to avoid.
 */
export const RATING_MEANING: Record<number, string> = {
  5: "Consistently well beyond what the role asks for, and others learn from how they do it.",
  4: "Delivers more than the role asks for, reliably.",
  3: "Does what the role asks for. The ordinary, good outcome, most people, most periods.",
  2: "Falls short of what the role asks for in ways that need addressing.",
  1: "Well short of what the role asks for.",
};
/** One point on the scale: the number, the word, and what the word means. */
export type ApiRatingLevel = {
  level: number;
  label: string;
  meaning: string;
};

/**
 * The scale this company reads a mark in.
 *
 * `source` is the field to care about. **"has not chosen" and "chose the
 * defaults" are different states**, and they behave differently the day the
 * defaults move: a saved set stays exactly as it was written, and an unsaved
 * one follows whatever the product ships. The settings screen has to be able
 * to say which one somebody is looking at, or "reset to the defaults" is a
 * button with no observable effect.
 */
export type ApiRatingScale = {
  levels: ApiRatingLevel[];
  source: "saved" | "default";
  /** 5 today. Read it rather than assuming — `REVIEW_RATING_MAX` owns it. */
  max: number;
};

/**
 * A rating, in the words the company agreed on, wherever one is **read back**.
 *
 * The standup asked for *"descriptive ratings such as 'below expectation',
 * 'meet expectation' and 'exceed expectation'"* **instead of** numerical
 * values. That landed on the picker — the radio group a manager chooses from
 * shows the words — and nowhere else: every screen that showed a mark somebody
 * had already given still read `3 out of 5`, in eight places, including the
 * confirmation dialog for making a mark final.
 *
 * So the scale was words while you were choosing and a number ever afterwards,
 * which is the worst of the two: the reader has to remember what 3 was called
 * to know whether it is good news, and the number is exactly the thing a
 * defensible appraisal is trying not to be argued in.
 *
 * ## Why the number is dropped rather than shown beside the word
 *
 * `3 · Meets Expectations` reads as a score with a caption, and a reader's eye
 * goes to the digit. The picker keeps its numbers because they are the
 * coordinates people use to talk to each other while marking — "I gave her a
 * four" — and because a radio group with five prose options and no ordering cue
 * is hard to scan. A record is read, not scanned, and it should say what was
 * decided.
 *
 * ## Null in, null out
 *
 * A form whose author put no number on it is not a form marked nought — the
 * rule this codebase states everywhere. Callers render their own sentence for
 * the absence, because "no overall mark" and "the answers were the judgement"
 * are different sentences in different places.
 *
 * A level outside 1–5 cannot be written (`submitReviewSchema` refuses it) and
 * could only arrive on a legacy row. That falls back to the bare figure: it
 * states what is stored without inventing a word for it.
 */
export function ratingWords(level: number | null | undefined): string | null {
  return ratingWordsFrom(null)(level);
}

/**
 * The same read-back, in **this company's** words.
 *
 * Pass the levels from `useRatingScale`; pass null to get the defaults, which
 * is what `ratingWords` above does and what an offline screen has.
 *
 * A separate function rather than an optional second argument on
 * `ratingWords`, because the scale is not a per-call decision: a screen either
 * has the company's words or it does not, and threading `undefined` through
 * eight call sites is how half of them end up quoting the defaults at somebody
 * whose company renamed a 4. Build it once from the hook and pass it down.
 *
 * The fallback for a level outside the scale is deliberately the bare figure.
 * It states what is stored without inventing a word for it — the only way a
 * legacy row outside 1–5 can be rendered honestly.
 */
export function ratingWordsFrom(
  levels: readonly ApiRatingLevel[] | null,
): (level: number | null | undefined) => string | null {
  const words: Record<number, string> = levels
    ? Object.fromEntries(levels.map((entry) => [entry.level, entry.label]))
    : RATING_LABELS;
  const max = levels ? levels.length : Object.keys(RATING_LABELS).length;

  return (level) => {
    if (level === null || level === undefined) return null;
    return words[level] ?? `${level} out of ${max}`;
  };
}

/* -------------------------------------------------------------- the measures */

/**
 * A decimal string as a number, for comparison and bar widths only.
 *
 * Never round-trip a stored value through this. It exists so a screen can ask
 * "is the current value above the target" without reimplementing decimal
 * parsing, and returns 0 for anything unparseable rather than `NaN`, which
 * would render as a blank width and silently break a layout.
 */
export function parseMeasure(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * The number the API takes for a measure: at most 14 digits before the point and
 * 4 after, no thousands commas, no unit. `Decimal(18,4)` is the reason, and the
 * API's own sentence is the one below. A box that checks only "is it empty" sends
 * "abc" and learns about it from a 400 that says "Some fields are not valid"
 * (F17), so every place a person types a figure asks this first.
 */
export const MEASURE_NUMBER_PROBLEM =
  "Use a plain number with at most four decimal places.";

export function isPlainNumber(value: string): boolean {
  return /^-?\d{1,14}(\.\d{1,4})?$/.test(value.trim());
}

/** Is this a done-or-not-done measure? Absent `kind` is a number. */
export function isDoneMeasure(measure: Pick<ApiKeyResult, "kind">): boolean {
  return measure.kind === "DONE";
}

/**
 * Has nobody entered a reading on this measure yet?
 *
 * **True only when the server said so** (`lastReadAt` is null). An absent field
 * is a server that predates the column, and calling those measures unread would
 * tell every user of an older server that nothing they track has been read.
 */
export function isUnread(measure: Pick<ApiKeyResult, "lastReadAt">): boolean {
  return measure.lastReadAt === null;
}

/**
 * Has nothing been recorded on this measure, for a screen that has always said
 * so and has to keep saying it on a server that predates `lastReadAt`?
 *
 * The server's word wins when it gives one. Without it, a figure still equal to
 * where it started is taken as unrecorded, which is the inference the approvals
 * screen was built on: it was the only signal there was. It is no longer exact
 * (a reading of the starting figure is a reading), which is why the field
 * exists, and why this prefers it.
 */
export function hasNoReading(
  measure: Pick<ApiKeyResult, "lastReadAt" | "currentValue" | "startValue">,
): boolean {
  if (measure.lastReadAt !== undefined) return measure.lastReadAt === null;
  return measure.currentValue === measure.startValue;
}

/**
 * How many of a goal's measures have been read, or null when that is not worth
 * saying: no measures, an older server, or every one of them read.
 *
 * Null for "all read" is deliberate. "4 of 4 measures read" on every card is
 * noise that teaches people to skip the line, so the count appears only when it
 * is a warning: some figure on this objective is not a reading.
 */
export function readCount(
  measures: readonly Pick<ApiKeyResult, "lastReadAt">[],
): { read: number; of: number } | null {
  if (measures.length === 0) return null;
  if (measures.some((measure) => measure.lastReadAt === undefined)) return null;
  const read = measures.filter((measure) => measure.lastReadAt !== null).length;
  return read === measures.length ? null : { read, of: measures.length };
}

/**
 * A measure as a person reads it: thousands separated, trailing zeros dropped.
 *
 * Formats the **string**, so nothing that gets stored passes through a float.
 * Four decimal places is the column's ceiling, and a figure somebody reconciles
 * is never abbreviated — `4,233,291.88`, not `4.2M`.
 */
export function formatMeasure(value: string, unit?: string | null): string {
  const trimmed = value.trim();
  const negative = trimmed.startsWith("-");
  const bare = negative ? trimmed.slice(1) : trimmed;
  const [whole = "0", fraction] = bare.split(".");

  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const cleaned = fraction?.replace(/0+$/, "") ?? "";
  const body = `${negative ? "-" : ""}${grouped}${cleaned ? `.${cleaned}` : ""}`;

  if (!unit) return body;
  /* A currency or percent sign reads wrong with a space; a word reads wrong
     without one. */
  return /^[^\w\s]$/.test(unit)
    ? unit === "%"
      ? `${body}%`
      : `${unit}${body}`
    : `${body} ${unit}`;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * `2026-08-31` as `31 Aug 2026`.
 *
 * Split rather than `new Date(iso)`: a bare date string is parsed as UTC and
 * then printed in the viewer's zone, which moves a Lagos deadline to the 30th
 * for anybody west of Greenwich. The API sends a calendar date, and a calendar
 * date has no timezone.
 */
export function dayLabel(iso: string): string {
  const [year, month, day] = iso.split("-");
  const name = MONTHS[Number(month) - 1];
  if (!year || !name || !day) return iso;
  return `${Number(day)} ${name} ${year}`;
}

/**
 * The calendar day of a timestamp: `2026-07-02T09:15:00.000Z` as `2 Jul 2026`.
 *
 * The day, and deliberately no time. `dayLabel` above never puts a bare date
 * through `new Date()`; a timestamp has the opposite problem — it is a real
 * instant, so rendering it in the viewer's zone shows a Lagos finalisation as the
 * previous day for anybody west of Greenwich. What a record needs is "finalised
 * on 2 July"; the minute it happened is not a fact anybody reads off a screen, so
 * this drops it rather than claiming a precision it is not handling.
 */
export function dayOf(timestamp: string): string {
  return dayLabel(timestamp.slice(0, 10));
}

/** "2026-Q1" as "Q1 2026", which is how people say it out loud. */
export function quarterLabel(quarter: string | null): string {
  if (!quarter) return "No quarter set";
  const [year, part] = quarter.split("-");
  return part ? `${part} ${year}` : quarter;
}

/** The current quarter, in the API's `2026-Q1` form. */
export function currentQuarter(today: string): string {
  const [year = "", month = "01"] = today.split("-");
  const quarter = Math.floor((Number(month) - 1) / 3) + 1;
  return `${year}-Q${quarter}`;
}

/* ------------------------------------------------- appraiser weight helpers */

/** The whole mark, in basis points. Integers, for the same reason money is kobo. */
export const FULL_WEIGHT_BP = 10_000;

/**
 * `2500` as `"25%"`, `3333` as `"33.33%"`.
 *
 * The API formats weights inside its own messages; this is for the places the
 * interface renders one on its own. Same rounding, so a refusal quoting "90%"
 * and a table cell reading "90%" agree.
 */
export function weightLabel(bp: number): string {
  return percentOfBp(bp);
}

/** `2500` as `"25%"`, `5833` as `"58.33%"`. The one place bp becomes a percent. */
function percentOfBp(bp: number): string {
  const whole = bp / 100;
  return `${Number.isInteger(whole) ? whole : Number(whole.toFixed(2))}%`;
}

/**
 * A score in basis points as a percentage: `5833` as `"58.33%"`.
 *
 * Takes a `number`, **never `number | null`**, and the signature is the point. A
 * component with nothing recorded against it comes back `null`, and a formatter
 * that accepted null would have to invent a string for an absence — which is how
 * "not rated" becomes "0%" on a screen. Every caller handles the absence itself,
 * in words that fit what is missing on its own screen.
 */
export function scoreLabel(bp: number): string {
  return percentOfBp(bp);
}

/**
 * A score on the forms' 1.0 to 5.0 scale, from basis points (UAT 23 Nov, U88 /
 * PERF-17: a straight 3 read as 50%, which looks like a bare pass).
 *
 * The API's own `outOf5` in `modules/performance/scoring.ts`, line for line: 0
 * is 1.0, the whole score is 5.0, one decimal. It is a change of unit, not a
 * way of working a score out, and it is used only where the API sends a figure
 * in basis points and no `scoreOutOf5` beside it (a department's average, which
 * this side adds up from the register's rows; a calibrated score's original).
 * Pinned against the API's values in `tests/score-out-of-5.test.ts`.
 */
export function outOf5FromBp(bp: number): number {
  return Math.round((1 + (4 * bp) / 10_000) * 10) / 10;
}

/** "3.0": a 1.0 to 5.0 figure, always with its one decimal. */
export function outOf5Label(value: number): string {
  return value.toFixed(1);
}

/** A change on the 1.0 to 5.0 scale, signed: `2250` as "+0.9", `-1250` as "-0.5". */
export function changeOutOf5Label(bp: number): string {
  if (bp === 0) return "No change";
  const value = Math.round(((4 * Math.abs(bp)) / 10_000) * 10) / 10;
  return `${bp > 0 ? "+" : "-"}${value.toFixed(1)}`;
}

/**
 * The outcome of a final review as one line, "Exceeds Expectations · 4.1", or
 * null where the API sent none or sent nothing in it (U36 / PERF-2).
 */
export function outcomeWords(
  outcome:
    { bandLabel: string | null; scoreOutOf5: number | null } | null | undefined,
): string | null {
  if (!outcome) return null;
  const parts = [
    outcome.bandLabel,
    outcome.scoreOutOf5 === null ? null : outOf5Label(outcome.scoreOutOf5),
  ].filter((part): part is string => Boolean(part));
  return parts.length === 0 ? null : parts.join(" · ");
}

/**
 * The rating a person reads for one final review, as one line, or null where there
 * is none to read.
 *
 * The period's score of record when the API sent one ("Meets Expectations · 3.1"):
 * that is the one answer a person is given, and it is what their record says. A
 * review's own `rating` is one appraiser's mark, and announcing it as "your rating"
 * is what made an Overview say "Exceeds Expectations" over a record that said
 * "Meets Expectations" (F42). It is the line only where the API sent no figure to
 * read, which is an API from before the list rows carried `outcome`, and a person
 * nothing was recorded for. The row still says who it is from, beside it.
 */
export function ratingToRead(
  review: Pick<ApiReview, "rating" | "outcome">,
  ratingWords: (level: number | null | undefined) => string | null,
): string | null {
  return outcomeWords(review.outcome) ?? ratingWords(review.rating);
}

/**
 * A score as a person reads it: the company's band word and the 1.0 to 5.0
 * figure, "Meets Expectations · 3.0" (U88 / PERF-17), or null where there is no
 * score. The API's `scoreOutOf5` where it sends one; an older API's basis
 * points are changed to the same scale. Never a percentage.
 */
export function scoreWords(row: {
  scoreBp: number | null;
  scoreOutOf5?: number | null;
  bandLabel?: string | null;
}): string | null {
  const figure =
    typeof row.scoreOutOf5 === "number"
      ? row.scoreOutOf5
      : row.scoreBp === null
        ? null
        : outOf5FromBp(row.scoreBp);
  if (figure === null) return null;
  return row.bandLabel
    ? `${row.bandLabel} · ${outOf5Label(figure)}`
    : outOf5Label(figure);
}

/**
 * A change in a mark, signed: `2264` as `"+22.64%"`, `-5000` as `"-50%"`.
 *
 * Signed on purpose. An unsigned delta beside two marks makes the reader do the
 * subtraction, and the direction is the only thing a trend is for. Takes a
 * `number` and never `null` — a point with nothing to compare against has no
 * change, and every caller says so in its own words.
 */
export function changeLabel(bp: number): string {
  if (bp === 0) return "No change";
  return `${bp > 0 ? "+" : "-"}${percentOfBp(Math.abs(bp))}`;
}

/**
 * What is wrong with a set of **scoring** weights, in the server's own words.
 *
 * Checked here **as well as** on the server, never instead of it. Weights are
 * proportional, so the total need not be 100%: 2, 1 and 1 are 50%, 25% and
 * 25%. The one set the API refuses is every part at zero, which cannot make a
 * mark, and this is worded identically to `assertWeightsUsable` so nobody meets
 * a different sentence on save.
 *
 * Separate from `weightProblem`, which is the appraiser-weights version: that
 * rule still needs exactly 100%, and quietly showing one where the server sends
 * the other is how a screen starts lying about what the API said.
 */
export function scoringWeightProblem(
  entries: readonly { weightBp: number }[],
): string | null {
  const total = entries.reduce((sum, entry) => sum + entry.weightBp, 0);
  if (total > 0) return null;
  return "Give at least one part a weight above 0%, or there is nothing to make a score from.";
}

/**
 * A part's share of a mark when every part has something recorded, in basis
 * points: its weight over the total, since weights are proportional. Zero when
 * the total is. The API sends the same figure as `shareBp` for the saved set;
 * this is for a set still being typed.
 */
export function shareOfTotalBp(weightBp: number, totalBp: number): number {
  return totalBp <= 0 ? 0 : Math.round((weightBp * FULL_WEIGHT_BP) / totalBp);
}

/**
 * Split the whole mark n ways in whole basis points, summing to exactly 10000.
 *
 * The remainder goes to the first rows rather than being dropped: three ways is
 * 3334/3333/3333, which the server accepts, where 3333×3 is 9999 and is refused.
 * This is the entire reason weights are integers — there is no honest way to
 * write "a third" as a percentage with two decimal places.
 */
export function evenWeights(count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(FULL_WEIGHT_BP / count);
  const remainder = FULL_WEIGHT_BP - base * count;
  return Array.from({ length: count }, (_, index) =>
    index < remainder ? base + 1 : base,
  );
}

/**
 * What is wrong with a set of weights, in the API's own words, before sending it.
 *
 * Checked here **as well as** on the server, never instead of it: the server is
 * where the rule is real (`setAppraisers` refuses a set that does not sum to
 * 10000), and this exists so the refusal arrives while the person is still
 * looking at the row. Same wording, so the two never contradict each other.
 */
export function weightProblem(entries: { weightBp: number }[]): string | null {
  if (entries.length === 0) return null;
  const total = entries.reduce((sum, entry) => sum + entry.weightBp, 0);
  if (total === FULL_WEIGHT_BP) return null;
  return total < FULL_WEIGHT_BP
    ? `These add up to ${weightLabel(total)}. Add ${weightLabel(FULL_WEIGHT_BP - total)}.`
    : `These add up to ${weightLabel(total)}. Take off ${weightLabel(total - FULL_WEIGHT_BP)}.`;
}

/**
 * What to say beside a company's weights that do not add up to 100%, or null
 * when they do (UAT 23 Nov, L14 / PERF-39: the weights add up to 100%
 * everywhere, so a part's weight is its share of the score).
 *
 * Nothing on this side saves a set that is not 100%. A set saved before that
 * rule (110%, say) still scores in proportion to its total on the server until
 * somebody changes it, so the sentence says so, and where the set can be
 * changed it says by how much. `canChange` is false for a set nobody here can
 * change (a period that has started): advice nobody can follow is left out.
 */
export function weightTotalNote(
  totalBp: number,
  { canChange = true }: { canChange?: boolean } = {},
): string | null {
  if (!Number.isFinite(totalBp) || totalBp === FULL_WEIGHT_BP) return null;
  const total = weightLabel(totalBp);
  const gap =
    totalBp < FULL_WEIGHT_BP
      ? `add ${weightLabel(FULL_WEIGHT_BP - totalBp)}`
      : `take off ${weightLabel(totalBp - FULL_WEIGHT_BP)}`;
  const meanwhile =
    totalBp > 0
      ? ` Until they do, each part counts for its share of ${total}.`
      : "";
  return canChange
    ? `These add up to ${total}. They have to add up to 100%: change the weights to ${gap}.${meanwhile}`
    : `These add up to ${total}, not 100%.${meanwhile}`;
}

/**
 * The roles, in the order the picker offers them, with a label and one line.
 *
 * **A second copy of labels the API also sends, and deliberately narrow.** The
 * API returns `roleLabel` on every assignment it returns, and that is what every
 * *rendered* assignment uses — see `ApiAppraiser.roleLabel`. This exists for the
 * one case the API cannot serve: a row that does not exist yet, in a picker,
 * before anything has been written. Ordered line-manager-first because that is
 * the answer for almost everybody.
 *
 * If a role is added to the enum, it goes here too — the object is keyed by the
 * union, so `tsc` refuses to build until it is.
 */
export const APPRAISER_ROLES: readonly AppraiserRole[] = [
  "LINE_MANAGER",
  "FUNCTIONAL_MANAGER",
  "PROJECT_LEAD",
  "SKIP_LEVEL",
];

export const APPRAISER_ROLE_LABEL: Record<AppraiserRole, string> = {
  LINE_MANAGER: "Line manager",
  FUNCTIONAL_MANAGER: "Functional manager",
  PROJECT_LEAD: "Project lead",
  SKIP_LEVEL: "Skip-level",
};

/** What the role *is*, not why to pick it. One line each, for the picker. */
export const APPRAISER_ROLE_HELP: Record<AppraiserRole, string> = {
  LINE_MANAGER: "The person's own manager. One at most.",
  FUNCTIONAL_MANAGER: "Owns the craft rather than the reporting line.",
  PROJECT_LEAD: "Ran the work they spent the period on.",
  SKIP_LEVEL: "Their manager's manager, checking the score.",
};

/**
 * The period a screen is about.
 *
 * The running one, or the most recent if none is running — never a draft in
 * preference to a period people are actually answering. `cycles` arrives
 * newest first, so the first match is the newest match.
 *
 * Here rather than in `performance/now.tsx`, where it started, because the
 * dashboard's appraisals card asks the same question. Two definitions of
 * "which period are we in" is how the dashboard comes to report on one period
 * while the performance screen works on another — the same reason `overtimeOn`
 * moved out of the payroll wizard.
 */
export function periodInPlay(
  periods: readonly ApiCycle[],
): ApiCycle | undefined {
  return (
    periods.find(
      (period) => period.stage !== "PUBLISHED" && period.stage !== "DRAFT",
    ) ?? periods[0]
  );
}
