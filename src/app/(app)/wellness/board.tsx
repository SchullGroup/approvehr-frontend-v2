"use client";

import { LedgerSection } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import {
  Podium,
  WellnessArt,
  artFor,
  cleanName,
  moodFor,
  ordinal,
  rankWords,
  tiedRanks,
  type RankedPerson,
} from "@/components/wellness";
import {
  METRIC_LABEL,
  type ApiBoard,
  type ApiBoardTeam,
  type ApiChallengeDetail,
  type ApiIndividualBoard,
  type ApiTeamBoard,
} from "@/lib/api/wellness";
import { cn } from "@/lib/cn";
import { shortDate } from "@/lib/today";
import { amountText } from "@/lib/wellness/format";

/**
 * The board of one challenge, for somebody who joined it.
 *
 * ## What is on it, and what is deliberately not
 *
 * An individual board is the people who joined, by name, ranked by the
 * challenge's own measure (steps or millilitres, exactly as the API gives it).
 * They agreed to appear to each other when they joined, and nobody else is ever
 * sent it. A team board is teams ranked by their average, and never carries a
 * person's number but your own. There is no points system, no company-wide table
 * and no "just now" feed: a board belongs to one challenge.
 *
 * ## You first
 *
 * The page leads with your own place, from the API's `me` block, so it is there
 * even when you are further down than the list the API sent.
 *
 * ## Kind about the quiet states
 *
 * Fewer than three people, a team that is not shown yet, a board nobody has
 * logged on: none of these is an error, so none is drawn as one. Nobody is
 * ranked first with nothing logged.
 */

export function BoardView({
  board,
  challenge,
}: {
  board: ApiBoard;
  challenge: ApiChallengeDetail;
}) {
  return board.mode === "INDIVIDUAL" ? (
    <PeopleBoard board={board} challenge={challenge} />
  ) : (
    <TeamBoard board={board} challenge={challenge} />
  );
}

/** The mascot, the one figure and a line under it. */
function Lead({
  challenge,
  label,
  accessibleLabel,
  figure,
  unit,
  line,
}: {
  challenge: ApiChallengeDetail;
  label: string;
  accessibleLabel: string;
  figure: string;
  unit?: string | undefined;
  line: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={accessibleLabel}
      className="flex items-center gap-5"
    >
      <WellnessArt
        name={artFor(challenge)}
        mood={moodFor(challenge.status, true)}
        size={92}
        className="max-sm:size-18"
      />
      <div className="min-w-0">
        <p className="text-body-sm font-medium text-muted">{label}</p>
        <p className="flex flex-wrap items-baseline gap-x-2.5">
          <span className="tabular text-h1 text-ink">{figure}</span>
          {unit && <span className="text-body-md text-body">{unit}</span>}
        </p>
        <div className="mt-1 text-body-sm text-muted">{line}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- people */

/** The people the API listed, ready for the podium and the rows. */
function peopleOf(board: ApiIndividualBoard): RankedPerson[] {
  return board.entries.map((entry, index) => ({
    key: `${String(index)}-${entry.name}`,
    rank: entry.rank,
    name: entry.name,
    total: amountText(board.metric, entry.total),
    mine: entry.mine,
  }));
}

function PeopleBoard({
  board,
  challenge,
}: {
  board: ApiIndividualBoard;
  challenge: ApiChallengeDetail;
}) {
  const people = peopleOf(board);
  const tied = tiedRanks(people.map((person) => person.rank));
  const started = board.entries.some((entry) => entry.total > 0);
  const rest = started ? people.slice(3) : people;
  const open = challenge.status === "ACTIVE" || challenge.status === "UPCOMING";
  const joinUntil = open
    ? `Others can join until ${shortDate(challenge.endsOn)}.`
    : "The challenge is over.";
  const meTied = tied.has(board.me.rank);

  const whoSees = (
    <InfoTooltip
      id="wellness-board-who"
      label="Who sees this board"
      text="Only people who joined this challenge see it, and they agreed to appear to each other. Leave and you disappear from it."
    />
  );

  return (
    <>
      {started ? (
        <Lead
          challenge={challenge}
          label="Your place"
          accessibleLabel={`Your place: ${rankWords(board.me.rank, meTied)}, ${amountText(board.metric, board.me.total)}`}
          figure={ordinal(board.me.rank)}
          unit={meTied ? "shared place" : undefined}
          line={amountText(board.metric, board.me.total)}
        />
      ) : (
        <Lead
          challenge={challenge}
          label="You are in"
          accessibleLabel="You are in"
          figure={amountText(board.metric, board.me.total)}
          line={
            challenge.status === "UPCOMING"
              ? `It counts from ${shortDate(challenge.startsOn)}.`
              : "Nobody has logged anything yet."
          }
        />
      )}

      <LedgerSection
        title="The board"
        action={
          <span className="inline-flex items-center gap-2 text-body-sm text-muted">
            {board.participants} taking part
            {whoSees}
          </span>
        }
      >
        {started && (
          <Podium
            people={people.slice(0, 3)}
            tied={tied}
            label={people.length === 1 ? "Top place" : "Top three"}
            className="py-6"
          />
        )}
        {board.participants < 3 && (
          <p className="text-center text-body-sm text-muted">
            {board.participants === 1
              ? "You are the first one here. "
              : "Room for one more. "}
            {joinUntil}
          </p>
        )}
        {rest.length > 0 && (
          <ol
            aria-label={
              started
                ? `${METRIC_LABEL[board.metric]} board, from fourth place`
                : "People taking part"
            }
            className="divide-y divide-line border-y border-line"
          >
            {rest.map((person) =>
              started ? (
                <RankedRow
                  key={person.key}
                  rank={person.rank}
                  tied={tied.has(person.rank)}
                  name={cleanName(person.name)}
                  mine={person.mine ? "you" : null}
                  figure={person.total}
                />
              ) : (
                <li
                  key={person.key}
                  className={cn(
                    "py-3 text-body-sm text-ink",
                    person.mine && "font-semibold",
                  )}
                >
                  {cleanName(person.name)}
                  {person.mine && (
                    <span className="font-normal text-muted">, you</span>
                  )}
                </li>
              ),
            )}
          </ol>
        )}
        {board.participants > people.length && (
          <p className="mt-3 text-body-sm text-muted">
            The top {people.length} are shown.
          </p>
        )}
      </LedgerSection>
    </>
  );
}

/** A place, who holds it and what they have, on one line. */
function RankedRow({
  rank,
  tied,
  name,
  mine,
  detail,
  figure,
  figureWord,
}: {
  rank: number;
  tied: boolean;
  name: string;
  /** What to call the viewer's own row, or null for anybody else's. */
  mine: string | null;
  detail?: string;
  figure: string;
  /** Read out, and drawn after the figure: `average`. */
  figureWord?: string;
}) {
  return (
    <li className="flex items-center gap-4 py-3 text-body-sm">
      <span className="sr-only">
        {rankWords(rank, tied)}: {name}, {figureWord ? `${figureWord} ` : ""}
        {figure}
        {detail ? `, ${detail}` : ""}
        {mine ? `, ${mine}` : ""}.
      </span>
      <span
        aria-hidden="true"
        className="tabular w-10 shrink-0 text-muted sm:w-24"
      >
        {tied ? `Joint ${ordinal(rank)}` : ordinal(rank)}
      </span>
      <span aria-hidden="true" className="min-w-0 flex-1">
        <span
          className={cn(
            "block text-ink [overflow-wrap:anywhere]",
            mine ? "font-semibold" : "font-medium",
          )}
        >
          {name}
          {mine && <span className="font-normal text-muted">, {mine}</span>}
        </span>
        {detail && (
          <span className="tabular block text-meta text-muted">{detail}</span>
        )}
      </span>
      <span
        aria-hidden="true"
        className="tabular shrink-0 text-right font-medium text-ink"
      >
        {figure}
        {figureWord && (
          <span className="block text-meta font-normal text-muted">
            {figureWord}
          </span>
        )}
      </span>
    </li>
  );
}

/* --------------------------------------------------------------------- teams */

type ShownTeam = Extract<ApiBoardTeam, { withheld: false }>;
type WithheldTeam = Extract<ApiBoardTeam, { withheld: true }>;

/** Teams share a rank when their averages match; the next rank skips. */
function rankTeams(
  teams: readonly ShownTeam[],
): (ShownTeam & { rank: number })[] {
  return teams.map((team) => ({
    ...team,
    rank: teams.findIndex((other) => other.average === team.average) + 1,
  }));
}

function TeamBoard({
  board,
  challenge,
}: {
  board: ApiTeamBoard;
  challenge: ApiChallengeDetail;
}) {
  const shown = rankTeams(
    board.teams.filter((team): team is ShownTeam => !team.withheld),
  );
  const withheld = board.teams.filter(
    (team): team is WithheldTeam => team.withheld,
  );
  const tied = tiedRanks(shown.map((team) => team.rank));
  const three = shown.length >= 3;
  const rest = shown.slice(three ? 3 : 0);
  const total = amountText(board.metric, board.mine.total);
  const explain = `Teams appear once at least ${String(board.floor)} of their members have joined and logged something. Nobody is shown anyone else's own number.`;

  return (
    <>
      <Lead
        challenge={challenge}
        label="Your total"
        accessibleLabel={`Your total, ${total}`}
        figure={total}
        line={
          challenge.team
            ? `For ${challenge.team.name}. Only you see this number.`
            : "Only you see this number."
        }
      />

      <LedgerSection
        title="The board"
        action={
          shown.length > 0 && (
            <span className="inline-flex items-center gap-2 text-body-sm text-muted">
              By average per person who joined
              <InfoTooltip
                id="wellness-team-board"
                label="About this board"
                text={explain}
              />
            </span>
          )
        }
      >
        {shown.length === 0 && (
          <div className="border-t border-line py-4">
            <p className="text-body-sm font-medium text-ink">
              No team is on the board yet
            </p>
            <p className="mt-1 max-w-prose text-body-sm text-muted">
              {explain}
            </p>
          </div>
        )}
        {three && (
          <Podium
            people={shown.slice(0, 3).map((team) => ({
              key: team.teamId,
              rank: team.rank,
              name: team.name,
              total: `${team.average.toLocaleString("en-NG")} average`,
              mine: team.mine,
            }))}
            tied={tied}
            label="Top three teams, by average"
            mineLabel="your team"
            className="py-6"
          />
        )}
        {rest.length > 0 && (
          <ol
            aria-label={`Teams, ranked by average ${METRIC_LABEL[board.metric].toLowerCase()}`}
            className="divide-y divide-line border-y border-line"
          >
            {rest.map((team) => (
              <RankedRow
                key={team.teamId}
                rank={team.rank}
                tied={tied.has(team.rank)}
                name={team.name}
                mine={team.mine ? "your team" : null}
                detail={`${String(team.participants)} taking part, ${amountText(board.metric, team.total)} in all`}
                figure={amountText(board.metric, team.average)}
                figureWord="average"
              />
            ))}
          </ol>
        )}
        {withheld.length > 0 && (
          <ul
            aria-label="Teams not shown yet"
            className={cn(
              "divide-y divide-line border-b border-line",
              rest.length === 0 && "border-t",
            )}
          >
            {withheld.map((team) => (
              <li key={team.teamId} className="py-3 text-body-sm">
                <p
                  className={cn(
                    "text-ink [overflow-wrap:anywhere]",
                    team.mine ? "font-semibold" : "font-medium",
                  )}
                >
                  {team.name}
                  {team.mine && (
                    <span className="font-normal text-muted">, your team</span>
                  )}
                </p>
                <p className="text-muted">{team.note}</p>
              </li>
            ))}
          </ul>
        )}
      </LedgerSection>
    </>
  );
}
