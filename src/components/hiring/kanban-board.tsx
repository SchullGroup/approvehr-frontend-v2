"use client";

import { useCallback } from "react";
import { Button, Checkbox } from "@/components/ui";
import { DragGhost, useDragInto } from "@/components/ui/drag-into";
import {
  CandidateCard,
  FreshCard,
  firstColumnTakesApplicants,
  isActive,
  type CardActions,
  type FreshApplicants,
} from "@/components/hiring/board/candidate-card";
import { cn } from "@/lib/cn";
import { columnKeyOf } from "@/lib/hiring/pipeline/columns";
import type { BoardCard } from "@/lib/hiring/pipeline/model";
import type { BulkSelection } from "@/lib/hiring/pipeline/use-bulk-selection";
import type { Board, ColumnView } from "@/lib/hiring/pipeline/use-board";

/**
 * A job's people, a column per stage.
 *
 * The columns have no boxes: a heading, a hairline and the people. New applicants
 * from the advert sit at the top of the first column with a dot, so looking at
 * somebody and deciding is one place, not a queue on another page and then a board.
 *
 * Dragging is a shortcut for the menu on every card, never the only way.
 */

/** Its own column's key, on a job whose first stage is already work. */
const FRESH_COLUMN = "fresh";

export function KanbanBoard({
  board,
  canManage,
  today,
  timeZone,
  selection,
  actions,
  fresh,
}: {
  board: Board;
  canManage: boolean;
  today: string;
  timeZone: string;
  selection: BulkSelection;
  actions: CardActions;
  /** Left out while the board is narrowed: a filter is not asked of them. */
  fresh?: FreshApplicants | undefined;
}) {
  const findCard = useCallback(
    (id: string): BoardCard | undefined => {
      for (const column of board.columns) {
        const found = column.cards.find((card) => card.id === id);
        if (found) return found;
      }
      return undefined;
    },
    [board.columns],
  );

  const order = board.columns.map((view) => view.column);
  const joined = firstColumnTakesApplicants(order[0]);
  const freshTargets = joined
    ? actions.moveTargets.filter((target) => target.key !== order[0]?.key)
    : actions.moveTargets;

  const canDrop = (moved: { id: string; kind: string }, targetKey: string) => {
    if (!canManage) return false;
    const target = order.find((column) => column.key === targetKey);
    /* Nobody is dragged into Hired: an accepted offer puts them there. */
    if (!target || target.ends === "HIRED") return false;
    if (moved.kind === "fresh") {
      return (
        target.ends === "REJECTED" ||
        freshTargets.some((stage) => stage.key === targetKey)
      );
    }
    const card = findCard(moved.id);
    if (!card || !isActive(card)) return false;
    return columnKeyOf(card, order) !== targetKey;
  };

  const onDrop = (moved: { id: string; kind: string }, targetKey: string) => {
    const target = order.find((column) => column.key === targetKey);
    if (!target) return;
    if (moved.kind === "fresh") {
      const row = fresh?.rows.find((r) => r.id === moved.id);
      if (!row || !fresh) return;
      if (target.ends === "REJECTED") fresh.onTurnDown(row);
      else if (target.stageId) fresh.onMove(row, target.stageId);
      return;
    }
    const card = findCard(moved.id);
    if (!card) return;
    if (target.ends === "REJECTED") actions.onRejectRequest(card);
    else if (target.stageId) actions.onMove(card, target.stageId);
  };

  const { drag, start } = useDragInto({ onDrop, canDrop });
  const held =
    drag?.kind === "fresh"
      ? fresh?.rows.find((row) => row.id === drag.id)?.name
      : drag
        ? findCard(drag.id)?.name
        : undefined;

  const freshList = fresh && fresh.total > 0 && (
    <>
      {fresh.rows.map((row) => (
        <li
          key={row.id}
          className={cn(
            "ahr-sortable-row",
            drag?.id === row.id && "ahr-sortable-lifted relative z-10",
          )}
        >
          <FreshCard
            row={row}
            canManage={canManage}
            today={today}
            timeZone={timeZone}
            targets={freshTargets}
            fresh={fresh}
            onGrab={start(row.id, "fresh")}
          />
        </li>
      ))}
      <MoreFresh fresh={fresh} />
    </>
  );

  return (
    <div
      aria-busy={board.settling}
      className={cn(
        /* `relative` is load-bearing: the checkboxes carry `sr-only` text, which is
           absolutely positioned, and without a positioned ancestor inside the
           scroller its containing block is the page, so it escapes the board's
           clipping and widens the whole document. */
        "scroll-x relative -mx-5 snap-x snap-proximity px-5 pb-4 sm:-mx-7 sm:px-7",
        "transition-opacity",
        board.settling && "opacity-60",
      )}
    >
      <div className="flex min-w-max items-stretch gap-5">
        {freshList && !joined && (
          <Lane
            id={FRESH_COLUMN}
            label="New"
            total={fresh.total}
            over={false}
            quiet={false}
          >
            {freshList}
          </Lane>
        )}
        {board.columns.map((view, index) => {
          const extra = joined && index === 0 && freshList ? fresh.total : 0;
          const ids = view.cards.map((card) => card.id);
          return (
            <Lane
              key={view.column.key}
              id={view.column.key}
              label={view.column.label}
              total={(view.total ?? view.cards.length) + extra}
              over={drag?.over === view.column.key}
              quiet={view.column.ends !== null}
              select={
                canManage && ids.length > 0 ? (
                  <Checkbox
                    hiddenLabel={`Select everyone shown in ${view.column.label}`}
                    checked={selection.allOf(ids)}
                    indeterminate={selection.someOf(ids)}
                    disabled={Boolean(selection.everyone)}
                    onChange={() => selection.toggleMany(ids)}
                  />
                ) : undefined
              }
              selecting={selection.size > 0 || Boolean(selection.everyone)}
              footer={
                <LoadMoreCards
                  view={view}
                  onLoadMore={() => board.loadMore(view.column.key)}
                />
              }
            >
              {extra > 0 && freshList}
              {view.cards.map((card) => (
                <li
                  key={card.id}
                  className={cn(
                    "ahr-sortable-row",
                    drag?.id === card.id && "ahr-sortable-lifted relative z-10",
                  )}
                >
                  <CandidateCard
                    card={card}
                    order={order}
                    canManage={canManage}
                    today={today}
                    timeZone={timeZone}
                    selection={selection}
                    actions={actions}
                    onGrab={start(card.id, "candidate")}
                  />
                </li>
              ))}
            </Lane>
          );
        })}
      </div>

      {drag && held && (
        <DragGhost x={drag.x} y={drag.y}>
          {held}
        </DragGhost>
      )}
    </div>
  );
}

function Lane({
  id,
  label,
  total,
  over,
  quiet,
  select,
  selecting = false,
  footer,
  children,
}: {
  id: string;
  label: string;
  total: number;
  over: boolean;
  /** Hired and Rejected: where people leave the board. */
  quiet: boolean;
  select?: React.ReactNode;
  selecting?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={`${label}, ${String(total)} ${total === 1 ? "person" : "people"}`}
      data-drop-id={id}
      className={cn(
        "group/lane -m-1.5 flex min-h-64 w-64 shrink-0 snap-start scroll-ml-7 flex-col rounded-xl p-1.5 transition-colors",
        over && "bg-accent-soft",
      )}
    >
      <header className="mb-3 flex h-9 items-center gap-2 border-b border-line pb-1">
        <h3
          className={cn(
            "min-w-0 truncate text-body-sm font-semibold",
            quiet ? "text-muted" : "text-ink",
          )}
        >
          {label}
        </h3>
        <span className="tabular text-body-sm text-muted">{total}</span>
        {select && (
          <span
            className={cn(
              "ml-auto transition-opacity",
              !selecting &&
                "opacity-0 group-hover/lane:opacity-100 focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100",
            )}
          >
            {select}
          </span>
        )}
      </header>
      <ul className="flex flex-col gap-2">{children}</ul>
      {footer}
    </section>
  );
}

function LoadMoreCards({
  view,
  onLoadMore,
}: {
  view: ColumnView;
  onLoadMore: () => void;
}) {
  if (!view.hasMore && !view.moreError) return null;
  const left = Math.max(
    0,
    (view.total ?? view.cards.length) - view.cards.length,
  );
  return (
    <div className="mt-2 flex flex-col gap-1">
      {view.moreError && (
        <p role="alert" className="text-meta text-muted">
          {view.moreError.message}
        </p>
      )}
      <Button
        variant="ghost"
        size="sm"
        block
        loading={view.loadingMore}
        disabled={view.loadingMore}
        onClick={onLoadMore}
      >
        {view.moreError
          ? "Try again"
          : `Load more${left > 0 ? ` (${String(left)} left)` : ""}`}
      </Button>
    </div>
  );
}

export function MoreFresh({ fresh }: { fresh: FreshApplicants }) {
  if (!fresh.hasMore && !fresh.moreError) return null;
  return (
    <li className="flex flex-col gap-1">
      {fresh.moreError && (
        <p role="alert" className="text-meta text-muted">
          {fresh.moreError}
        </p>
      )}
      <Button
        variant="ghost"
        size="sm"
        block
        loading={fresh.loadingMore}
        disabled={fresh.loadingMore}
        onClick={fresh.loadMore}
      >
        {fresh.moreError ? "Try again" : "More new applicants"}
      </Button>
    </li>
  );
}

