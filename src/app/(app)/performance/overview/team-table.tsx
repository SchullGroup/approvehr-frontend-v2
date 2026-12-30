"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AttentionMark,
  Button,
  EmptyState,
  FilterBar,
  Select,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
  useToast,
} from "@/components/ui";
import {
  LedgerSection,
  StatusLine,
  type StatusTone,
} from "@/components/ui/ledger";
import { rowClick } from "@/components/ui/table";
import {
  performanceApi,
  ratingWordsFrom,
  type ApiCycle,
} from "@/lib/api/performance";
import { actionMessage } from "@/lib/use-action";
import { useRatingScale } from "@/lib/store/performance";
import type { TeamRow, TeamStanding } from "./steps";

const STANDING: Record<TeamStanding, { words: string; tone: StatusTone }> = {
  "to-write": { words: "To appraise", tone: "waiting" },
  started: { words: "Started", tone: "waiting" },
  locked: { words: "Waiting on their self-appraisal", tone: "quiet" },
  sent: { words: "Sent", tone: "moving" },
  "to-finalise": { words: "Not final yet", tone: "waiting" },
  final: { words: "Waiting for their answer", tone: "moving" },
  acknowledged: { words: "Acknowledged", tone: "good" },
  disputed: { words: "Disputed", tone: "waiting" },
};

/** How many names before a search box earns its place. */
const SEARCH_FROM = 9;

/**
 * The people one manager appraises in one period: who is waiting first, then
 * the ones already done. A row opens the appraisal.
 */
export function TeamTable({
  period,
  periods,
  rows,
  onPeriod,
}: {
  period: ApiCycle;
  /** Every running period this reader appraises somebody in. */
  periods: readonly ApiCycle[];
  rows: readonly TeamRow[];
  onPeriod: (id: string) => void;
}) {
  const router = useRouter();
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const shown = rows.filter((row) => row.name.toLowerCase().includes(wanted));
  const rated = rows.some((row) => row.rating !== null);

  return (
    <LedgerSection
      title="Your team"
      action={
        periods.length > 1 && (
          <Select
            aria-label="Appraisal period"
            value={period.id}
            onChange={(event) => onPeriod(event.target.value)}
            className="w-auto max-w-56"
          >
            {periods.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </Select>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {rows.length >= SEARCH_FROM && (
          <FilterBar
            search={query}
            onSearchChange={setQuery}
            searchPlaceholder="Find a person"
          />
        )}
        {shown.length === 0 ? (
          <EmptyState compact title="Nobody matches" />
        ) : (
          <TableWrap caption={`The people you appraise in ${period.name}`}>
            <THead>
              <TH>Person</TH>
              <TH>Where it stands</TH>
              {rated && (
                <TH align="right" className="hidden sm:table-cell">
                  Your rating
                </TH>
              )}
              <TH align="right">
                <span className="sr-only">Remind</span>
              </TH>
            </THead>
            <TBody>
              {shown.map((row) => (
                <TR
                  key={row.id}
                  interactive
                  onClick={rowClick(() => router.push(row.href))}
                >
                  <TDPrimary
                    avatar={row.name}
                    avatarTone="auto"
                    personId={row.personId}
                    title={<TextLink href={row.href}>{row.name}</TextLink>}
                    {...(row.progress ? { subtitle: row.progress } : {})}
                  />
                  <TD>
                    <span className="flex items-center">
                      <StatusLine tone={STANDING[row.standing].tone}>
                        {STANDING[row.standing].words}
                      </StatusLine>
                      <AttentionMark
                        text={row.standing === "locked" ? null : row.why}
                        className="ml-1.5"
                      />
                    </span>
                  </TD>
                  {rated && (
                    <TD align="right" className="hidden sm:table-cell">
                      {ratingWords(row.rating)}
                    </TD>
                  )}
                  <TD align="right" className="w-px whitespace-nowrap">
                    {row.standing === "locked" && (
                      <Remind cycleId={period.id} row={row} />
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </TableWrap>
        )}
      </div>
    </LedgerSection>
  );
}

/** Ask one person for their self-appraisal. Once is enough, so it turns into "Reminded". */
export function Remind({
  cycleId,
  row,
}: {
  cycleId: string;
  row: Pick<TeamRow, "personId" | "name">;
}) {
  const toast = useToast();
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  if (state === "sent") {
    return (
      <span role="status" className="text-body-sm text-muted">
        Reminded
      </span>
    );
  }
  return (
    <Button
      size="sm"
      variant="outline"
      loading={state === "busy"}
      aria-label={`Remind ${row.name}`}
      onClick={() => {
        setState("busy");
        performanceApi
          .nudgePerson(cycleId, row.personId)
          .then(() => setState("sent"))
          .catch((caught: unknown) => {
            setState("idle");
            toast.push({
              title: "Not sent",
              tone: "danger",
              detail: actionMessage(caught, "the reminder"),
            });
          });
      }}
    >
      Remind
    </Button>
  );
}
