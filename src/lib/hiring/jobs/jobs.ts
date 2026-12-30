import type { StatusTone } from "@/components/ui/ledger";
import {
  EMPLOYMENT_TYPE_LABEL,
  type ApiPosting,
  type ApiPostingTally,
  liveOf,
} from "@/lib/api/careers";
import type { ApiRequisition, RequisitionStatus } from "@/lib/api/recruitment";

/**
 * A job, as the person hiring thinks of it: one thing.
 *
 * The API keeps two: the approved role (`Requisition`) and its public advert
 * (`JobPosting`). Kene decided on 23 Dec 2026 that they are one page and one row,
 * so this is the only place the two are joined. An advert written without a role
 * behind it is still a job with people applying to it, and gets a row of its own.
 */
export type JobRow = {
  key: string;
  href: string;
  title: string;
  /** Department, place and kind of work: what tells two jobs apart. */
  detail: string;
  tone: StatusTone;
  status: string;
  finished: boolean;
  /** Waiting for a first look. */
  fresh: number;
  applied: number;
  /** How many people are wanted. Null when only an advert exists. */
  openings: number | null;
  /** Newest first within its group. */
  since: string;
  rank: number;
};

const ROLE_STATUS: Record<RequisitionStatus, [StatusTone, string]> = {
  DRAFT: ["quiet", "Draft"],
  PENDING_APPROVAL: ["waiting", "Waiting for approval"],
  OPEN: ["good", "Open"],
  ON_HOLD: ["quiet", "On hold"],
  FILLED: ["quiet", "Filled"],
  CANCELLED: ["quiet", "Cancelled"],
};

/** Where a job stands, in one dot and a few words. */
export function jobStatus(
  status: RequisitionStatus,
  advertised: boolean,
): { tone: StatusTone; label: string } {
  const [tone, label] = ROLE_STATUS[status];
  if (status === "OPEN" && !advertised)
    return { tone: "moving", label: "Open, not advertised" };
  return { tone, label };
}

const RANK: Record<RequisitionStatus, number> = {
  PENDING_APPROVAL: 0,
  OPEN: 1,
  DRAFT: 2,
  ON_HOLD: 3,
  FILLED: 4,
  CANCELLED: 5,
};

const words = (...parts: (string | null | undefined)[]): string =>
  parts.filter(Boolean).join(" · ");

export const jobHref = (requisitionId: string): string =>
  `/hiring/requisitions/${requisitionId}`;

/** The page for an advert that has no role behind it. */
export const advertHref = (postingId: string): string =>
  `/hiring/postings/${postingId}`;

export function jobRows(
  requisitions: readonly ApiRequisition[],
  postings: readonly ApiPosting[],
  tallies: readonly ApiPostingTally[],
): JobRow[] {
  const waiting = new Map(tallies.map((t) => [t.postingId, t.waiting]));
  const known = new Set(requisitions.map((r) => r.id));
  const adverts = new Map<string, ApiPosting[]>();
  for (const posting of postings) {
    if (!posting.requisitionId) continue;
    const list = adverts.get(posting.requisitionId) ?? [];
    list.push(posting);
    adverts.set(posting.requisitionId, list);
  }
  const sums = (list: readonly ApiPosting[]) => ({
    fresh: list.reduce((n, p) => n + (waiting.get(p.id) ?? 0), 0),
    applied: list.reduce((n, p) => n + p.applicationCount, 0),
  });

  const fromRoles = requisitions.map((role): JobRow => {
    const mine = adverts.get(role.id) ?? [];
    const { tone, label } = jobStatus(
      role.status,
      mine.some((p) => liveOf(p).state === "LIVE"),
    );
    return {
      key: role.id,
      href: jobHref(role.id),
      title: role.jobTitle,
      detail: words(
        role.departmentName,
        role.location,
        EMPLOYMENT_TYPE_LABEL[role.employmentType],
      ),
      tone,
      status: label,
      finished: role.status === "FILLED" || role.status === "CANCELLED",
      ...sums(mine),
      openings: role.headcount,
      since: role.createdAt,
      rank: RANK[role.status],
    };
  });

  /* An advert whose role this list does not hold: either it never had one, or it
     points at a role outside the page the API returned. Both still open. */
  const alone = postings
    .filter((p) => !p.requisitionId || !known.has(p.requisitionId))
    .map((posting): JobRow => {
      const live = liveOf(posting);
      return {
        key: posting.id,
        href: posting.requisitionId
          ? jobHref(posting.requisitionId)
          : advertHref(posting.id),
        title: posting.title,
        detail: words(
          posting.location,
          EMPLOYMENT_TYPE_LABEL[posting.employmentType],
        ),
        tone: live.state === "LIVE" ? "good" : "quiet",
        status: live.state === "LIVE" ? "Open" : live.label,
        finished: live.state === "CLOSED",
        ...sums([posting]),
        openings: null,
        since: posting.publishedAt ?? posting.createdAt,
        rank: live.state === "LIVE" ? 1 : live.state === "DRAFT" ? 2 : 4,
      };
    });

  return [...fromRoles, ...alone].sort(
    (a, b) =>
      a.rank - b.rank ||
      Number(b.fresh > 0) - Number(a.fresh > 0) ||
      b.since.localeCompare(a.since),
  );
}
