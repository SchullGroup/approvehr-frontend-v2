"use client";

import { naira, recruitmentApi, type ApiOffer } from "@/lib/api/recruitment";
import { candidateHref } from "@/lib/hiring/candidate-href";
import { pipelineSnapshot } from "@/lib/store/hiring";
import { useSession } from "@/lib/store/session";
import { fullName, type PipelineCard } from "@/lib/types";
import { useLoaded } from "@/lib/use-loaded";

/**
 * Every offer that is not settled, each with the one thing it is waiting for.
 *
 * The API's list of offers names nobody, so each offer's application is read for the
 * person and the job. An accepted offer is not here: that person is on the Hired list.
 */

/** Where an offer stands, which is also what has to happen next. */
export type OfferStep =
  "draft" | "approval" | "approved" | "sent" | "declined" | "withdrawn";

export type OfferRow = {
  id: string;
  applicationId: string;
  requisitionId: string;
  href: string;
  name: string;
  email: string | null;
  job: string;
  /** Naira a month. */
  gross: number;
  startDate: string;
  outsideBand: boolean;
  approved: boolean;
  /** The candidate has been rejected since, usually because the job was filled. */
  turnedAway: boolean;
  step: OfferStep;
  /** The practice record behind it, for what only a practice offer shows. */
  card?: PipelineCard;
};

const stepOf = (offer: ApiOffer): OfferStep | null => {
  switch (offer.status) {
    case "DRAFT":
      return "draft";
    case "PENDING_APPROVAL":
      return offer.approvedAt ? "approved" : "approval";
    case "SENT":
      return "sent";
    case "DECLINED":
      return "declined";
    case "WITHDRAWN":
      return "withdrawn";
    default:
      return null;
  }
};

/** The API's own largest page is 200; a list this long is not one anybody reads. */
const PAGE = 100;

async function fromApi(
  statuses: readonly ApiOffer["status"][],
  signal: AbortSignal,
): Promise<OfferRow[]> {
  const pages = await Promise.all(
    statuses.map((status) =>
      recruitmentApi.listOffers({ status, pageSize: PAGE }, signal),
    ),
  );
  const offers = pages.flatMap((page) => page.data);
  return Promise.all(
    offers.flatMap((offer) => {
      const step = stepOf(offer);
      if (!step) return [];
      return [
        recruitmentApi
          .getApplication(offer.applicationId, signal)
          .then((application) => ({
            id: offer.id,
            applicationId: offer.applicationId,
            requisitionId: application.requisitionId,
            href: candidateHref(offer.applicationId, "application"),
            name: application.candidateName,
            email: application.candidateEmail,
            job: application.requisitionJobTitle,
            gross: naira(offer.grossMonthlyKobo),
            startDate: offer.startDate,
            outsideBand: offer.outsideBand,
            approved: offer.approvedAt !== null,
            turnedAway: application.outcome === "REJECTED",
            step,
          })),
      ];
    }),
  );
}

const fromPractice = (): OfferRow[] =>
  pipelineSnapshot().offersOut.flatMap((card) =>
    card.offer
      ? [
          {
            id: card.id,
            applicationId: card.id,
            requisitionId: card.requisitionId,
            href: `/hiring/candidates/${card.id}`,
            name: fullName(card.candidate),
            email: null,
            job: card.requisition.title,
            gross: card.offer.grossMonthly,
            startDate: card.offer.startDate,
            outsideBand: false,
            approved: card.offer.status === "sent",
            turnedAway: false,
            step: card.offer.status === "sent" ? "sent" : "approval",
            card,
          },
        ]
      : [],
  );

/** What needs somebody first: a decision, then sending, then an answer. */
const ORDER: OfferStep[] = [
  "approval",
  "approved",
  "sent",
  "draft",
  "declined",
  "withdrawn",
];
const inOrder = (rows: OfferRow[]): OfferRow[] =>
  [...rows].sort(
    (a, b) =>
      ORDER.indexOf(a.step) - ORDER.indexOf(b.step) ||
      a.startDate.localeCompare(b.startDate),
  );

export function useOfferRows() {
  const { isConnected } = useSession();
  const open = useLoaded(
    `offers-open:${String(isConnected)}`,
    true,
    async (signal) =>
      inOrder(
        isConnected
          ? await fromApi(["PENDING_APPROVAL", "SENT", "DRAFT"], signal)
          : fromPractice(),
      ),
  );
  const closed = useLoaded("offers-closed", isConnected, async (signal) =>
    inOrder(await fromApi(["DECLINED", "WITHDRAWN"], signal)),
  );
  return {
    rows: open.data ?? [],
    closed: closed.data ?? [],
    loading: open.loading,
    error: open.error,
    reload: () => {
      open.reload();
      closed.reload();
    },
  };
}
