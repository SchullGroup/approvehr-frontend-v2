"use client";

import { useRouter } from "next/navigation";
import {
  Button,
  Checkbox,
  LEDGER_TABLE,
  RowActions,
  rowClick,
  StatusLine,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
} from "@/components/ui";
import {
  cardMenu,
  type CardActions,
  type FreshApplicants,
} from "@/components/hiring/board/candidate-card";
import { candidateHref } from "@/lib/hiring/candidate-href";
import {
  ageWords,
  daysSince,
  STALE_AFTER_DAYS,
} from "@/lib/hiring/pipeline/age";
import { channelLabel } from "@/lib/hiring/pipeline/filters";
import type { BoardCard } from "@/lib/hiring/pipeline/model";
import type { BulkSelection } from "@/lib/hiring/pipeline/use-bulk-selection";
import type { Board } from "@/lib/hiring/pipeline/use-board";

/**
 * The board as one list, for reading down rather than across: who, which stage,
 * how they scored, how long they have been there. The same people, the same menu
 * and the same selection as the columns.
 */

const scoreOf = (card: BoardCard): string => {
  const fit = card.screening?.fit;
  if (fit?.status === "SCORED" && fit.score !== null) return String(fit.score);
  return "";
};

export function PipelineTable({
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
  const router = useRouter();
  const order = board.columns.map((view) => view.column);
  const rows = board.columns.flatMap((view) =>
    view.cards.map((card) => ({ card, stage: view.column })),
  );
  const ids = rows.map(({ card }) => card.id);
  const scored = rows.some(({ card }) => scoreOf(card) !== "");
  const more = board.columns.filter((view) => view.hasMore || view.moreError);

  return (
    <div
      aria-busy={board.settling}
      className={board.settling ? "opacity-60 transition-opacity" : undefined}
    >
      <TableWrap className={LEDGER_TABLE} caption="Candidates for this job">
        <THead>
          {canManage && (
            <TH className="w-9">
              <Checkbox
                hiddenLabel="Select everyone shown"
                checked={selection.allOf(ids)}
                indeterminate={selection.someOf(ids)}
                disabled={Boolean(selection.everyone) || ids.length === 0}
                onChange={() => selection.toggleMany(ids)}
              />
            </TH>
          )}
          <TH>Candidate</TH>
          <TH>Stage</TH>
          {scored && <TH align="right">Fit</TH>}
          <TH>Heard via</TH>
          <TH align="right">In this stage</TH>
          {canManage && (
            <TH>
              <span className="sr-only">Actions</span>
            </TH>
          )}
        </THead>
        <TBody>
          {fresh?.rows.map((row) => (
            <TR
              key={row.id}
              interactive
              onClick={rowClick(() =>
                router.push(candidateHref(row.id, "applicant")),
              )}
            >
              {canManage && <TD> </TD>}
              <TDPrimary
                title={
                  <TextLink
                    className="text-ink"
                    href={candidateHref(row.id, "applicant")}
                  >
                    {row.name}
                  </TextLink>
                }
              />
              <TD>
                <StatusLine tone="moving">New</StatusLine>
              </TD>
              {scored && <TD> </TD>}
              <TD>{row.source ? channelLabel(row.source) : ""}</TD>
              <TD align="right" className="tabular">
                {ageWords(
                  daysSince(`${row.appliedOn}T12:00:00Z`, today, timeZone),
                )}
              </TD>
              {canManage && (
                <TD align="right">
                  <RowActions
                    label={`Actions for ${row.name}`}
                    items={[
                      ...actions.moveTargets.map((target) => ({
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
                </TD>
              )}
            </TR>
          ))}
          {rows.map(({ card, stage }) => {
            const days = daysSince(card.stageEnteredAt, today, timeZone);
            const live = stage.ends === null;
            return (
              <TR
                key={card.id}
                interactive
                onClick={rowClick(() =>
                  router.push(candidateHref(card.id, "application")),
                )}
              >
                {canManage && (
                  <TD>
                    <Checkbox
                      hiddenLabel={`Select ${card.name}`}
                      checked={selection.isSelected(card.id)}
                      disabled={Boolean(selection.everyone)}
                      onChange={() => selection.toggle(card.id)}
                    />
                  </TD>
                )}
                <TDPrimary
                  title={
                    <TextLink
                      className="text-ink"
                      href={candidateHref(card.id, "application")}
                    >
                      {card.name}
                    </TextLink>
                  }
                  subtitle={
                    [
                      card.flagged && "Needs a look",
                      card.duplicate && "Possible duplicate",
                      ...card.tags.map((tag) => tag.name),
                    ]
                      .filter(Boolean)
                      .join(" · ") || undefined
                  }
                />
                <TD>
                  {live ? (
                    stage.label
                  ) : (
                    <StatusLine
                      tone={stage.ends === "HIRED" ? "good" : "quiet"}
                    >
                      {stage.label}
                    </StatusLine>
                  )}
                </TD>
                {scored && (
                  <TD align="right" className="tabular">
                    {scoreOf(card)}
                  </TD>
                )}
                <TD>{card.source ? channelLabel(card.source) : ""}</TD>
                <TD align="right" className="tabular">
                  {live && days >= STALE_AFTER_DAYS ? (
                    <StatusLine tone="waiting">{ageWords(days)}</StatusLine>
                  ) : (
                    ageWords(days)
                  )}
                </TD>
                {canManage && (
                  <TD align="right">
                    <RowActions
                      label={`Actions for ${card.name}`}
                      items={cardMenu(card, order, actions)}
                    />
                  </TD>
                )}
              </TR>
            );
          })}
        </TBody>
      </TableWrap>

      {(more.length > 0 || fresh?.hasMore) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {fresh?.hasMore && (
            <Button
              variant="ghost"
              size="sm"
              loading={fresh.loadingMore}
              onClick={fresh.loadMore}
            >
              More new applicants
            </Button>
          )}
          {more.map((view) => {
            const left = Math.max(
              0,
              (view.total ?? view.cards.length) - view.cards.length,
            );
            return (
              <Button
                key={view.column.key}
                variant="ghost"
                size="sm"
                loading={view.loadingMore}
                disabled={view.loadingMore}
                onClick={() => board.loadMore(view.column.key)}
              >
                {view.moreError
                  ? `Try ${view.column.label} again`
                  : `More in ${view.column.label}${left > 0 ? ` (${String(left)})` : ""}`}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
