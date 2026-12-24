"use client";

import { Clock3, Lock } from "lucide-react";
import {
  Fact,
  Facts,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import type {
  ApiChallenge,
  ApiIndividualResults,
  ApiTeamResults,
  WellnessMetric,
} from "@/lib/api/wellness";
import { useChallengeResults } from "@/lib/store/wellness";
import { amountText } from "@/lib/wellness/format";

/**
 * Results: what whoever runs the programme may see of a challenge.
 *
 * Counts and totals, above a floor, with nothing shaped like a person: no name,
 * no list, no single figure. A **board** (`board.tsx`) is for people who joined
 * and shows them each other. A role never opens a board, and a board never opens
 * for a role. Results stay sober on purpose: no podium, nothing ranked.
 */
export function Results({ challenge }: { challenge: ApiChallenge }) {
  const results = useChallengeResults(challenge.id);
  const r = results.data;
  return (
    <LedgerSection
      title="Results"
      action={
        r && (
          <span className="inline-flex items-center gap-2 text-body-sm text-muted">
            Shown from {r.floor} people
            <InfoTooltip
              id="wellness-results-rule"
              label="About these results"
              text="Counts and totals only. Nobody's own figures are ever shown here. A number appears once enough people have joined, and a total only once enough have logged something and a week after the challenge ends."
            />
          </span>
        )
      }
    >
      <LoadState
        loading={results.loading}
        error={results.error}
        onRetry={results.reload}
        hasData={r !== null}
        subject="the results"
        skeleton="list"
      >
        {r &&
          (r.participation === null ? (
            <TeamResults results={r} metric={challenge.metric} />
          ) : (
            <IndividualResults results={r} metric={challenge.metric} />
          ))}
      </LoadState>
    </LedgerSection>
  );
}

/* The two states are different facts, so they read differently: the floor
   stopped it, or the time has not come. */
const heldBack = (
  <span className="inline-flex items-center gap-1.5 font-normal text-muted">
    <Lock aria-hidden="true" className="size-4" />
    Held back
  </span>
);
const notYet = (
  <span className="inline-flex items-center gap-1.5 font-normal text-muted">
    <Clock3 aria-hidden="true" className="size-4" />
    Not yet
  </span>
);

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-3 text-body-sm text-muted">{children}</p>
);

function IndividualResults({
  results,
  metric,
}: {
  results: ApiIndividualResults;
  metric: WellnessMetric;
}) {
  const { participation, totals } = results;
  const figure = (value: number | null): React.ReactNode =>
    !totals.released
      ? notYet
      : totals.withheld || value === null
        ? heldBack
        : amountText(metric, value);
  const notes = new Set(
    [participation.note, totals.note].filter((note) => note !== null),
  );

  return (
    <>
      <Facts>
        <Fact label="Taking part">
          {participation.withheld
            ? heldBack
            : participation.participants.toLocaleString("en-NG")}
        </Fact>
        <Fact label="Total">{figure(totals.total)}</Fact>
        <Fact label="Average per person">{figure(totals.average)}</Fact>
      </Facts>
      {[...notes].map((note) => (
        <Note key={note}>{note}</Note>
      ))}
    </>
  );
}

function TeamResults({
  results,
  metric,
}: {
  results: ApiTeamResults;
  metric: WellnessMetric;
}) {
  const { totals } = results;
  const cell = (value: number | null, withheld: boolean): React.ReactNode =>
    !totals.released
      ? notYet
      : withheld || value === null
        ? heldBack
        : amountText(metric, value);

  return (
    <>
      {totals.teams.length === 0 ? (
        <p className="border-t border-line pt-3 text-body-sm text-body">
          No team is shown yet.
        </p>
      ) : (
        <TableWrap className={LEDGER_TABLE} caption="Team results">
          <THead>
            <TH>Team</TH>
            <TH align="right">Taking part</TH>
            <TH align="right">Total</TH>
            <TH align="right">Average</TH>
          </THead>
          <TBody>
            {totals.teams.map((team) => (
              <TR key={team.teamId}>
                <TDPrimary title={team.name} />
                <TD align="right" className="tabular">
                  {team.participants}
                </TD>
                <TD align="right" className="tabular whitespace-nowrap">
                  {cell(team.total, team.withheld)}
                </TD>
                <TD align="right" className="tabular whitespace-nowrap">
                  {cell(team.average, team.withheld)}
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      )}
      <Note>{totals.note}</Note>
    </>
  );
}
