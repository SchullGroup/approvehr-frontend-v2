"use client";

import { useId, useRef, useState } from "react";
import { Button, Checkbox } from "@/components/ui";
import {
  CandidateCard,
  FreshCard,
  firstColumnTakesApplicants,
  isActive,
  type CardActions,
  type FreshApplicants,
} from "@/components/hiring/board/candidate-card";
import { MoreFresh } from "@/components/hiring/kanban-board";
import { cn } from "@/lib/cn";
import type { BulkSelection } from "@/lib/hiring/pipeline/use-bulk-selection";
import type { Board } from "@/lib/hiring/pipeline/use-board";
import { TabStrip, tabPanelProps } from "./tab-strip";

/**
 * The board on a phone: one stage at a time.
 *
 * Seven columns side by side at 375px is a strip of card edges, so a phone picks a
 * stage from a row of them, or swipes to the next. Same cards, same menu, no
 * dragging: a finger on a card is a scroll.
 */

/** How far a finger has to travel, and how much more across than down. */
const SWIPE_MIN = 64;
const SWIPE_RATIO = 1.6;

const FRESH = "fresh";

export function PhoneStages({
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
  fresh?: FreshApplicants | undefined;
}) {
  const baseId = useId();
  const columns = board.columns;
  const order = columns.map((view) => view.column);
  const [picked, setPicked] = useState<string | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const waiting = fresh && fresh.total > 0 ? fresh : undefined;
  const joined = firstColumnTakesApplicants(order[0]);
  const freshTargets = joined
    ? actions.moveTargets.filter((target) => target.key !== order[0]?.key)
    : actions.moveTargets;

  const tabs = [
    ...(waiting && !joined
      ? [{ id: FRESH, label: "New", count: waiting.total }]
      : []),
    ...columns.map((view, index) => ({
      id: view.column.key,
      label: view.column.label,
      count:
        (view.total ?? view.cards.length) +
        (joined && index === 0 ? (waiting?.total ?? 0) : 0),
    })),
  ];

  /* The stage somebody picked, or the first with anybody to work on. A stage a
     filter or a refresh has since removed falls back to that too, instead of
     leaving a blank panel under a dead tab. */
  const busy =
    (waiting ? tabs[0]?.id : undefined) ??
    columns.find((view) => view.cards.some(isActive))?.column.key ??
    tabs[0]?.id;
  const currentKey = tabs.some((tab) => tab.id === picked) ? picked : busy;
  if (!currentKey) return null;

  const index = tabs.findIndex((tab) => tab.id === currentKey);
  const view = columns.find((v) => v.column.key === currentKey);
  const showFresh =
    waiting &&
    (currentKey === FRESH || (joined && currentKey === order[0]?.key));
  const cards = view?.cards ?? [];
  const ids = cards.map((card) => card.id);
  const label = tabs[index]?.label ?? "";
  const total = tabs[index]?.count ?? 0;
  const left = Math.max(0, (view?.total ?? cards.length) - cards.length);

  return (
    <div
      aria-busy={board.settling}
      className={cn(board.settling && "opacity-60")}
    >
      <TabStrip
        label="Stages"
        prefix={baseId}
        value={currentKey}
        onChange={(key) => setPicked(key)}
        items={tabs}
        variant="pills"
        className="-mx-5 px-5"
      />

      <div
        {...tabPanelProps(baseId, currentKey)}
        className="touch-pan-y pt-4 focus-visible:outline-none"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          swipe.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={(event) => {
          const start = swipe.current;
          swipe.current = null;
          const touch = event.changedTouches[0];
          if (!start || !touch) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) < SWIPE_MIN) return;
          if (Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO) return;
          const next = tabs[dx < 0 ? index + 1 : index - 1];
          if (next) setPicked(next.id);
        }}
      >
        <section
          aria-label={`${label}, ${String(total)} ${total === 1 ? "person" : "people"}`}
        >
          {canManage && cards.length > 1 && selection.size > 0 && (
            <label className="mb-2 flex min-h-11 cursor-pointer items-center gap-2.5 text-body-sm text-ink">
              <Checkbox
                hiddenLabel={`Select everyone shown in ${label}`}
                checked={selection.allOf(ids)}
                indeterminate={selection.someOf(ids)}
                disabled={Boolean(selection.everyone)}
                onChange={() => selection.toggleMany(ids)}
              />
              Select everyone here
            </label>
          )}

          {total === 0 ? (
            <p className="py-6 text-body-sm text-muted">Nobody here.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {showFresh && (
                <>
                  {waiting.rows.map((row) => (
                    <li key={row.id}>
                      <FreshCard
                        row={row}
                        canManage={canManage}
                        today={today}
                        timeZone={timeZone}
                        targets={freshTargets}
                        fresh={waiting}
                      />
                    </li>
                  ))}
                  <MoreFresh fresh={waiting} />
                </>
              )}
              {cards.map((card) => (
                <li key={card.id}>
                  <CandidateCard
                    card={card}
                    order={order}
                    canManage={canManage}
                    today={today}
                    timeZone={timeZone}
                    selection={selection}
                    actions={actions}
                  />
                </li>
              ))}
            </ul>
          )}

          {view && (view.hasMore || view.moreError) && (
            <div className="mt-3 flex flex-col gap-2">
              {view.moreError && (
                <p role="alert" className="text-meta text-muted">
                  {view.moreError.message}
                </p>
              )}
              <Button
                variant="secondary"
                block
                loading={view.loadingMore}
                disabled={view.loadingMore}
                onClick={() => board.loadMore(view.column.key)}
                className="h-11"
              >
                {view.moreError
                  ? "Try again"
                  : `Load more${left > 0 ? ` (${String(left)} left)` : ""}`}
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
