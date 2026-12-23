"use client";

import { GripVertical } from "lucide-react";
import {
  Checkbox,
  RowActions,
  StatusLine,
  TextLink,
  type RowActionItem,
} from "@/components/ui";
import { DeletionLine } from "@/components/hiring/card-bits";
import { cn } from "@/lib/cn";
import type { ScreeningRow } from "@/lib/api/hiring";
import { candidateHref } from "@/lib/hiring/candidate-href";
import {
  ageWords,
  daysSince,
  STALE_AFTER_DAYS,
} from "@/lib/hiring/pipeline/age";
import { columnKeyOf } from "@/lib/hiring/pipeline/columns";
import { channelLabel } from "@/lib/hiring/pipeline/filters";
import type { BoardCard, BoardColumn } from "@/lib/hiring/pipeline/model";
import type { BulkSelection } from "@/lib/hiring/pipeline/use-bulk-selection";

/**
 * One person on a job's board, drawn the same on a desktop column, a phone's
 * stage and wherever else the board goes.
 *
 * The card is a name and what tells this person apart. Everything that can be
 * done to them is one menu, and the tick box and the grip only show themselves
 * when a pointer is near: a board of thirty people used to be ninety controls.
 */

export const isActive = (card: BoardCard): boolean =>
  card.outcome === "IN_PROGRESS" || card.outcome === "OFFER_MADE";

export type CardActions = {
  /** The stages somebody can be moved into, in order. */
  moveTargets: readonly BoardColumn[];
  onMove: (card: BoardCard, stageId: string) => void;
  onRejectRequest: (card: BoardCard) => void;
  onEditTags: (card: BoardCard) => void;
};

/** What can be done to a person who is on the board. */
export function cardMenu(
  card: BoardCard,
  order: readonly BoardColumn[],
  { moveTargets, onMove, onRejectRequest, onEditTags }: CardActions,
): RowActionItem[] {
  const active = isActive(card);
  const here = columnKeyOf(card, order);
  return [
    ...(active
      ? moveTargets
          .filter((target) => target.key !== here && target.stageId !== null)
          .map((target) => ({
            key: target.key,
            label: `Move to ${target.label}`,
            onSelect: () => onMove(card, target.stageId!),
          }))
      : []),
    "separator",
    { label: "Tags and talent pool", onSelect: () => onEditTags(card) },
    ...(active
      ? [
          {
            label: "Turn down",
            tone: "danger" as const,
            onSelect: () => onRejectRequest(card),
          },
        ]
      : []),
  ];
}

/** How they scored and where they heard about it, in words. */
function facts(card: BoardCard, stale: string | null): string {
  const fit = card.screening?.fit;
  return [
    fit?.status === "SCORED" && fit.score !== null
      ? `Fit ${String(fit.score)}`
      : null,
    card.screening?.assessment !== null &&
    card.screening?.assessment !== undefined
      ? `Test ${String(card.screening.assessment)}%`
      : null,
    card.score !== null && card.score !== undefined
      ? `Interview ${card.score.toFixed(1)} of 5`
      : null,
    card.source ? channelLabel(card.source) : null,
    stale,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Shown while a pointer is on the card, and always where there is no pointer. */
const ON_APPROACH =
  "opacity-0 transition-opacity group-hover/card:opacity-100 group-focus-within/card:opacity-100 [@media(pointer:coarse)]:opacity-100";

/** On a card the menu is dots, not a box with dots in it. */
const QUIET_TRIGGER =
  "bg-transparent text-muted hover:bg-sunken hover:text-ink";

const SHELL =
  "group/card relative rounded-lg border border-line bg-surface py-3 pr-2 pl-3.5 transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-xs focus-within:border-line-strong";

function Grip({
  onGrab,
}: {
  onGrab: (event: React.PointerEvent<HTMLElement>) => void;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onPointerDown={onGrab}
      className={cn(
        "absolute inset-y-0 left-0 flex w-3.5 cursor-grab touch-none items-center justify-center text-faint active:cursor-grabbing [@media(pointer:coarse)]:hidden",
        ON_APPROACH,
      )}
    >
      <GripVertical aria-hidden="true" className="size-3.5" />
    </button>
  );
}

export function CandidateCard({
  card,
  order,
  canManage,
  today,
  timeZone,
  selection,
  actions,
  onGrab,
}: {
  card: BoardCard;
  order: readonly BoardColumn[];
  canManage: boolean;
  today: string;
  timeZone: string;
  selection: BulkSelection;
  actions: CardActions;
  /** From `useDragInto`. Left out where nothing is dragged. */
  onGrab?: (event: React.PointerEvent<HTMLElement>) => void;
}) {
  const active = isActive(card);
  const days = daysSince(card.stageEnteredAt, today, timeZone);
  const line = facts(
    card,
    active && days >= STALE_AFTER_DAYS ? `${ageWords(days)} here` : null,
  );
  const knockouts = card.screening?.knockoutCount ?? 0;
  const ticking = selection.size > 0 || Boolean(selection.everyone);
  const tags = card.tags.slice(0, 2).map((tag) => tag.name);
  const more = card.tags.length - tags.length;

  return (
    <article data-card-id={card.id} className={SHELL}>
      {onGrab && canManage && active && <Grip onGrab={onGrab} />}
      <div className="flex items-start gap-1">
        <TextLink
          href={candidateHref(card.id, "application")}
          className="min-w-0 flex-1 py-0.5 text-body-sm font-medium break-words text-ink max-sm:text-body-md"
        >
          {card.name}
        </TextLink>
        {canManage && (
          <span className="flex shrink-0 items-center">
            <span
              className={cn(
                "flex size-8 items-center justify-center [@media(pointer:coarse)]:size-11",
                !ticking && ON_APPROACH,
              )}
            >
              <Checkbox
                hiddenLabel={`Select ${card.name}`}
                checked={selection.isSelected(card.id)}
                disabled={Boolean(selection.everyone)}
                onChange={() => selection.toggle(card.id)}
              />
            </span>
            <RowActions
              label={`Actions for ${card.name}`}
              triggerClassName={QUIET_TRIGGER}
              items={cardMenu(card, order, actions)}
            />
          </span>
        )}
      </div>

      {line && <p className="tabular text-meta text-muted">{line}</p>}

      {(card.flagged ||
        card.duplicate ||
        card.screening?.belowPassMark === true) && (
        <ul className="mt-2 flex flex-col gap-1">
          {card.flagged && (
            <li>
              <StatusLine tone="waiting" className="text-meta">
                {knockouts > 1
                  ? `Needs a look: ${String(knockouts)} answers`
                  : "Needs a look"}
              </StatusLine>
            </li>
          )}
          {card.screening?.belowPassMark === true && (
            <li>
              <StatusLine tone="quiet" className="text-meta">
                Below the pass mark
              </StatusLine>
            </li>
          )}
          {card.duplicate && (
            <li>
              <StatusLine tone="quiet" className="text-meta">
                Possible duplicate
              </StatusLine>
            </li>
          )}
        </ul>
      )}

      {(tags.length > 0 || card.talentPool) && (
        <p className="mt-1.5 text-meta break-words text-muted">
          {[
            ...tags,
            ...(more > 0 ? [`${String(more)} more`] : []),
            ...(card.talentPool ? ["Talent pool"] : []),
          ].join(", ")}
        </p>
      )}

      {!active && card.rejectionReason && (
        <p className="mt-1.5 text-meta text-muted">{card.rejectionReason}</p>
      )}
      {!active && (
        <DeletionLine
          day={card.scheduledDeletionOn}
          className="mt-1 text-meta text-muted"
        />
      )}
    </article>
  );
}

/* ------------------------------------------------------------ new applicants */

/** People who applied through the advert and nobody has looked at. */
export type FreshApplicants = {
  rows: readonly ScreeningRow[];
  /** How many there are, which can be more than are loaded. */
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  moreError: string | null;
  loadMore: () => void;
  onMove: (row: ScreeningRow, stageId: string) => void;
  onTurnDown: (row: ScreeningRow) => void;
};

export function FreshCard({
  row,
  canManage,
  today,
  timeZone,
  targets,
  fresh,
  onGrab,
}: {
  row: ScreeningRow;
  canManage: boolean;
  today: string;
  timeZone: string;
  targets: readonly BoardColumn[];
  fresh: FreshApplicants;
  onGrab?: (event: React.PointerEvent<HTMLElement>) => void;
}) {
  const days = daysSince(`${row.appliedOn}T12:00:00Z`, today, timeZone);
  return (
    <article data-card-id={row.id} className={SHELL}>
      {onGrab && canManage && <Grip onGrab={onGrab} />}
      <div className="flex items-start gap-1">
        <TextLink
          href={candidateHref(row.id, "applicant")}
          className="min-w-0 flex-1 py-0.5 text-body-sm font-medium break-words text-ink max-sm:text-body-md"
        >
          {row.name}
        </TextLink>
        {canManage && (
          <RowActions
            label={`Actions for ${row.name}`}
            triggerClassName={QUIET_TRIGGER}
            items={[
              ...targets
                .filter((target) => target.stageId !== null)
                .map((target) => ({
                  key: target.key,
                  label: `Move to ${target.label}`,
                  onSelect: () => fresh.onMove(row, target.stageId!),
                })),
              "separator" as const,
              {
                label: "Turn down",
                tone: "danger" as const,
                onSelect: () => fresh.onTurnDown(row),
              },
            ]}
          />
        )}
      </div>
      <StatusLine tone="moving" className="text-meta">
        {days === 0 ? "New today" : `New, ${ageWords(days).toLowerCase()} ago`}
      </StatusLine>
    </article>
  );
}

/* --------------------------------------------------------------- which column */

const FIRST_STAGE = /^(applied|applicants?|applications?|new|sourced)$/i;

/**
 * Whether the board's first column is where applicants land.
 *
 * It usually is, and then the new ones belong at the top of it. On a job whose
 * first stage is already work ("Phone screen"), putting somebody there who has
 * only applied would say they are being screened, so they get a column of their
 * own instead.
 */
export const firstColumnTakesApplicants = (
  first: BoardColumn | undefined,
): boolean =>
  first !== undefined &&
  first.ends === null &&
  (first.type === "APPLIED" || FIRST_STAGE.test(first.label.trim()));
