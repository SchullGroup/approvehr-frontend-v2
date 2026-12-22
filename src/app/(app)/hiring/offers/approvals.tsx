"use client";

import { formatDay } from "@/lib/time";
import { useMemo, useState } from "react";
import { Check, Info, Lock, ThumbsDown } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Callout,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  DescriptionList,
  EmptyState,
  Field,
  Money,
  Skeleton,
  Textarea,
  TextLink,
  useToast,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { SourceBadge } from "@/components/hiring/source-badge";
import { BandPosition } from "@/app/(app)/payroll/pay-setup/band-position";
import { bandStanding } from "@/lib/grades/band";
import type { OfferBand } from "@/lib/api/hiring";
import { usePermissions } from "@/lib/permissions";
import {
  pipelineSnapshot,
  useOfferBands,
  type OfferBands,
} from "@/lib/store/hiring";
import { fullName, type PipelineCard } from "@/lib/types";
import { useSession } from "@/lib/store/session";
import { RealApprovals } from "./real-approvals";

const BREADCRUMB = [
  { href: "/hiring", label: "Hiring" },
  { href: "/hiring/offers", label: "Offers" },
];

type Decision = "approved" | "declined";

/**
 * Offer approval.
 *
 * ## The band is real now, and that is the point of the screen
 *
 * The approver's question is "is this in band" — and until this change the bar
 * on this screen was drawn between the requisition's own `salaryMin` and
 * `salaryMax`, two seeded numbers with nothing behind them. A meter against
 * those cannot answer the question: move the seed and the band moves with it, so
 * "in band" meant "inside a range somebody typed next to this role", not "inside
 * what this company pays for this work".
 *
 * It now reads the **grade ladder**, which is live whenever the API is up, and
 * draws with `<BandPosition />` — the same component the pay-setup screen uses,
 * so a figure cannot be described one way here and another way there. The marker
 * is allowed to leave the track when an offer is outside the band, because that
 * is the one case worth an approver's attention and the old bar clamped it to
 * the end, which reads as "at the top" — the opposite of the truth.
 *
 * ## The decision is still not recorded anywhere, and the toast says so
 *
 * `Offer` is a Prisma model with `status`, `approvedById`, `approvedAt` and an
 * `outsideBand` flag that routes it to the budget holder — and no module in
 * `approvehr-api` exposes it. So pressing Approve moves a chip on this screen
 * and nothing else, and both the badge and the toast say that plainly. The band
 * beside it is live; the decision is not. Two facts, two badges.
 *
 * ## Gated, like every sibling hiring screen
 *
 * A full name, an exact salary figure and a notice period sit on every card
 * below, so this screen — header included — renders only once `MANAGE_HIRING`
 * has been confirmed. See `candidate-screen.tsx` for the pattern this copies.
 */
export function OfferApprovals() {
  const { can, loading } = usePermissions();

  if (loading) {
    return (
      <>
        <PageHeader breadcrumb={BREADCRUMB} title="Offer approvals" />
        <PageBody>
          <Skeleton className="h-40 w-full" />
          <span className="sr-only-focusable">Loading offers</span>
        </PageBody>
      </>
    );
  }

  if (!can("MANAGE_HIRING") && !can("APPROVE_HIRING")) {
    return (
      <>
        <PageHeader breadcrumb={BREADCRUMB} title="Offer approvals" />
        <PageBody>
          <Card>
            <EmptyState
              plain
              icon={<Lock aria-hidden="true" />}
              title="You cannot see offers"
              description="An offer names the candidate and states their exact salary and notice period, so it is kept to whoever hires or approves hiring. Ask whoever manages access to add one of those to your role."
              action={
                <ButtonLink href="/hiring" variant="secondary" size="sm">
                  Back to hiring
                </ButtonLink>
              }
            />
          </Card>
        </PageBody>
      </>
    );
  }

  return <OfferApprovalsBody />;
}

function OfferApprovalsBody() {
  const { isConnected } = useSession();
  return (
    <>
      <PageHeader
        breadcrumb={BREADCRUMB}
        title="Offer approvals"
        meta={
          !isConnected && (
            <SourceBadge live={false} note="The offers themselves." />
          )
        }
      />
      <PageBody>{isConnected ? <RealApprovals /> : <Approvals />}</PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

function Approvals() {
  const pipeline = pipelineSnapshot();
  const bands = useOfferBands();
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [declining, setDeclining] = useState<PipelineCard | null>(null);
  const [note, setNote] = useState("");
  const toast = useToast();

  /* Only the ones actually waiting on a decision. `offersOut` also carries the
     ones already with the candidate, which nobody has to act on. */
  const awaiting = useMemo(
    () =>
      pipeline.offersOut.filter(
        (card) => card.offer?.status === "pending_approval",
      ),
    [pipeline.offersOut],
  );

  const pending = awaiting.filter((card) => !decisions[card.id]);
  const settled = awaiting.filter((card) => decisions[card.id]);

  function decide(card: PipelineCard, decision: Decision) {
    setDecisions((current) => ({ ...current, [card.id]: decision }));
    toast.push({
      title:
        decision === "approved"
          ? `Offer approved for ${fullName(card.candidate)}`
          : `Offer declined for ${fullName(card.candidate)}`,
      tone: decision === "approved" ? "success" : "info",
      detail:
        "Demo mode: this is shown on this screen only and nothing is saved.",
    });
  }

  if (awaiting.length === 0) {
    return (
      <Card>
        <EmptyState
          mood="caught-up"
          icon={<Check aria-hidden="true" />}
          title="No offers waiting on you"
          description="Offers appear here once a recruiter has prepared one and needs sign-off."
        />
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Why there is no band, when there is no band. Three different facts
          end in an empty ladder — no grades, still loading, or no permission to
          read the pay structure — and `note` is the one that applies. Saying
          "no grades" to somebody who simply cannot see them sends them to build
          a ladder that already exists. */}
      {bands.note && !bands.loading && (
        <Callout
          tone="warning"
          title="These are not being checked against a band"
        >
          {bands.note}
        </Callout>
      )}

      {pending.map((card) => (
        <OfferCard
          key={card.id}
          card={card}
          bands={bands}
          onApprove={() => decide(card, "approved")}
          onDecline={() => {
            setDeclining(card);
            setNote("");
          }}
        />
      ))}

      {settled.length > 0 && (
        <Card>
          <CardHeader
            title="Decided in this session"
            description="Kept in this browser. Nothing was written and nobody was told."
          />
          <CardBody className="flex flex-col gap-2.5">
            {settled.map((card) => (
              <div
                key={card.id}
                className="flex items-center gap-3 rounded-md border border-line p-2.5"
              >
                <Avatar name={fullName(card.candidate)} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-sm font-medium text-ink">
                    {fullName(card.candidate)}
                  </p>
                  <p className="truncate text-meta text-muted">
                    {card.requisition.title}
                  </p>
                </div>
                <Badge
                  tone={
                    decisions[card.id] === "approved" ? "success" : "danger"
                  }
                  size="sm"
                  dot
                >
                  {decisions[card.id] === "approved" ? "Approved" : "Declined"}
                </Badge>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={declining !== null}
        onClose={() => setDeclining(null)}
        onConfirm={() => {
          if (declining) decide(declining, "declined");
          setDeclining(null);
        }}
        title={
          declining
            ? `Decline this offer for ${fullName(declining.candidate)}?`
            : ""
        }
        confirmLabel="Decline offer"
        tone="danger"
        body={
          <div className="flex flex-col gap-4">
            <p className="text-body-sm text-body">
              Your reason stays on this screen. The candidate is not contacted.
            </p>
            <Field
              label="Reason"
              required
              help="The recruiter sees this. Be specific enough to act on."
            >
              <Textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.currentTarget.value)}
                placeholder={
                  bands.on
                    ? "Above band for this level. Bring it under the top of the grade or re-grade the role."
                    : "Higher than we pay for this role. Bring it down and send it again."
                }
              />
            </Field>
          </div>
        }
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function OfferCard({
  card,
  bands,
  onApprove,
  onDecline,
}: {
  card: PipelineCard;
  bands: OfferBands;
  onApprove: () => void;
  onDecline: () => void;
}) {
  const offer = card.offer;
  if (!offer) return null;

  const placement = bands.bandFor(offer.grossMonthly);
  const submitted = card.scorecards.filter((s) => s.submittedAt);
  const avg =
    submitted.length > 0
      ? submitted.reduce(
          (sum, sc) =>
            sum +
            sc.ratings.reduce((a, r) => a + r.score, 0) /
              (sc.ratings.length || 1),
          0,
        ) / submitted.length
      : null;

  return (
    <Card>
      <CardHeader
        title={
          <TextLink href={`/hiring/candidates/${card.id}`}>
            {fullName(card.candidate)}
          </TextLink>
        }
        description={
          <>
            {card.requisition.title} ·{" "}
            <TextLink href={`/hiring/requisitions/${card.requisitionId}`}>
              {card.requisition.reference}
            </TextLink>
          </>
        }
        action={
          <Badge tone="warning" dot>
            Awaiting your approval
          </Badge>
        }
      />
      <CardBody className="flex flex-col gap-5">
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_240px]">
          <div className="flex flex-col gap-4">
            {placement ? (
              <>
                <BandPosition
                  grade={placement.band}
                  offerKobo={placement.offerKobo}
                  gradeLabel={placement.label}
                  label="Offer against the grade"
                />
                <span className="self-start">
                  <SourceBadge
                    live={bands.live}
                    note="The band. The decision below is not recorded anywhere."
                  />
                </span>
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="flex items-baseline gap-2">
                  <Money amount={offer.grossMonthly} decimals size="lg" />
                  <span className="text-body-sm text-muted">a month</span>
                </p>
                {bands.note && (
                  <p className="text-body-sm text-body">{bands.note}</p>
                )}
              </div>
            )}

            {placement && <OutsideBandNote placement={placement} />}
          </div>

          <DescriptionList
            columns={1}
            items={[
              { term: "Start date", value: formatDay(offer.startDate) },
              ...(card.scorecards.length > 0
                ? [
                    {
                      term: "Interview average",
                      value: avg !== null ? `${avg.toFixed(1)} / 5` : "—",
                    },
                    {
                      term: "Scorecards in",
                      value: `${submitted.length} of ${card.scorecards.length}`,
                    },
                  ]
                : []),
              {
                term: "Notice period",
                value: card.candidate.noticePeriodWeeks
                  ? `${card.candidate.noticePeriodWeeks} weeks`
                  : "—",
              },
            ]}
          />
        </div>

        {card.scorecards.length > submitted.length && (
          <Callout tone="warning" icon={<Info aria-hidden="true" />}>
            Not every interviewer has submitted a scorecard. You can still
            approve, but you are deciding on partial evidence.
          </Callout>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant="approve" onClick={onApprove}>
            <Check aria-hidden="true" className="size-4" />
            Approve offer
          </Button>
          <Button variant="secondary" onClick={onDecline}>
            <ThumbsDown aria-hidden="true" className="size-4" />
            Decline
          </Button>
          <TextLink
            href={`/hiring/candidates/${card.id}`}
            className="ml-auto text-body-sm"
          >
            Read the full record
          </TextLink>
        </div>
      </CardBody>
    </Card>
  );
}

/**
 * What approving an out-of-band offer commits the company to.
 *
 * `BandPosition` already draws the marker outside the track and says how far
 * over it is. This adds the consequence, which the meter cannot: an approved
 * offer above the top of a grade becomes the internal reference for that level,
 * and the next person at that level will point at it.
 */
function OutsideBandNote({ placement }: { placement: OfferBand }) {
  const standing = bandStanding(placement.offerKobo, placement.band);
  if (standing === "above") {
    return (
      <Callout tone="warning" title="Above the top of the grade">
        Approving this sets a new internal reference for {placement.label}. The
        next offer at this level will be argued against it.
      </Callout>
    );
  }
  if (standing === "below") {
    return (
      <Callout tone="info" title="Below the bottom of the grade">
        They would start under what {placement.label} pays. That is usually a
        first-year rate rather than a saving: it corrects itself at the first
        review.
      </Callout>
    );
  }
  return null;
}
