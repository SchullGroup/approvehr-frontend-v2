"use client";

import { useRouter } from "next/navigation";
import {
  Card,
  RowActions,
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
  LedgerSection,
  StatusLine,
  type StatusTone,
} from "@/components/ui/ledger";
import { rowClick } from "@/components/ui/table";
import {
  outOf5Label,
  ratingToRead,
  ratingWordsFrom,
  type ApiPeerFeedback,
} from "@/lib/api/performance";
import { scoreHeadline } from "@/lib/performance/score-wording";
import { useRatingScale } from "@/lib/store/performance";
import { periodWords } from "../review-parts";
import type { OwnPeriod } from "./steps";

function standing(row: OwnPeriod): { words: string; tone: StatusTone } {
  const { main } = row;
  if (main.kind === "SELF") {
    return {
      words:
        row.waitingFor.length === 1
          ? `With ${row.waitingFor[0] ?? "your manager"}`
          : "With your manager",
      tone: "moving",
    };
  }
  if (main.disputed) return { words: "Disputed", tone: "waiting" };
  if (main.acknowledged) return { words: "Acknowledged", tone: "good" };
  if (main.finalised) return { words: "Waiting for you", tone: "waiting" };
  return { words: "Shared", tone: "good" };
}

/** The reader's own record: one row for each period, whoever wrote in it. */
export function YourAppraisals({ rows }: { rows: readonly OwnPeriod[] }) {
  const router = useRouter();
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  if (rows.length === 0) return null;
  const more = rows.some((row) => row.written.length + (row.own ? 1 : 0) > 1);
  return (
    <LedgerSection title="Your appraisals">
      <TableWrap caption="Your appraisals, one row for each period">
        <THead>
          <TH>Period</TH>
          <TH className="hidden sm:table-cell">Where it stands</TH>
          <TH align="right">Score</TH>
          {more && (
            <TH align="right">
              <span className="sr-only">More</span>
            </TH>
          )}
        </THead>
        <TBody>
          {rows.map((row) => {
            const at = standing(row);
            const by = row.written.flatMap((review) =>
              review.authorName ? [review.authorName] : [],
            );
            return (
              <TR
                key={row.cycleId}
                interactive
                onClick={rowClick(() => router.push(row.href))}
              >
                <TDPrimary
                  title={<TextLink href={row.href}>{row.name}</TextLink>}
                  subtitle={
                    <>
                      {by.length > 0
                        ? `By ${by.join(" and ")}`
                        : periodWords(row.main.periodStart, row.main.periodEnd)}
                      {/* On a phone the state sits under the period, so the score has its room. */}
                      <StatusLine tone={at.tone} className="flex sm:hidden">
                        {at.words}
                      </StatusLine>
                    </>
                  }
                />
                <TD className="hidden sm:table-cell">
                  <StatusLine tone={at.tone}>{at.words}</StatusLine>
                </TD>
                <TD align="right" className="text-ink max-sm:px-2">
                  {row.main.kind === "SELF"
                    ? null
                    : scoreHeadline(ratingToRead(row.main, ratingWords) ?? "")}
                </TD>
                {more && (
                  <TD align="right" className="w-px max-sm:pl-0">
                    {row.written.length + (row.own ? 1 : 0) > 1 && (
                      <RowActions
                        label={`More for ${row.name}`}
                        items={[
                          ...row.written.map((review) => ({
                            key: review.id,
                            label: review.authorName
                              ? `Appraisal by ${review.authorName}`
                              : "The appraisal",
                            href: `/performance/reviews/${review.id}`,
                          })),
                          ...(row.own
                            ? [
                                {
                                  label: "Your self-appraisal",
                                  href: `/performance/reviews/${row.own.id}`,
                                },
                              ]
                            : []),
                        ]}
                      />
                    )}
                  </TD>
                )}
              </TR>
            );
          })}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}

/**
 * What colleagues said, one block for each period.
 *
 * No name appears, and there is no "3 of 4 answered": on a team of three, a name
 * plus a count is an attribution.
 */
export function PeerFeedback({
  entries,
}: {
  entries: readonly ApiPeerFeedback[];
}) {
  if (entries.length === 0) return null;
  return (
    <LedgerSection title="What colleagues said">
      <Card className="divide-y divide-line px-5">
        {entries.map((entry) => (
          <PeerBlock key={entry.cycleId} entry={entry} />
        ))}
      </Card>
    </LedgerSection>
  );
}

function PeerBlock({ entry }: { entry: ApiPeerFeedback }) {
  if (entry.withheld) {
    return (
      <div className="py-4">
        <p className="text-body-sm font-medium text-ink">{entry.cycleName}</p>
        <p className="mt-1 text-body-sm text-muted">{entry.note}</p>
      </div>
    );
  }
  return (
    <div className="py-4">
      <p className="text-body-sm font-medium text-ink">{entry.cycleName}</p>
      <p className="mt-0.5 text-meta text-muted">
        {entry.responses === 1
          ? "1 answer, no name attached"
          : `${String(entry.responses)} answers, no names attached`}
      </p>
      <div className="mt-4 flex max-w-prose flex-col gap-4">
        {entry.answers.map((answer) => (
          <div key={answer.questionId}>
            <p className="text-meta font-medium text-muted">{answer.prompt}</p>
            {answer.averageRating !== null && (
              <p className="tabular mt-1 text-body-sm text-ink">
                Average {outOf5Label(answer.averageRating)}, across{" "}
                {answer.answered === 1
                  ? "1 answer"
                  : `${String(answer.answered)} answers`}
              </p>
            )}
            {answer.yeses > 0 && (
              <p className="tabular mt-1 text-body-sm text-ink">
                {answer.yeses} of {answer.answered} said yes
              </p>
            )}
            {answer.choices.length > 0 && (
              <p className="mt-1 text-body-sm text-ink">
                {answer.choices.join(" · ")}
              </p>
            )}
            {answer.texts.length > 0 && (
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {answer.texts.map((text, index) => (
                  <li
                    key={index}
                    className="border-l-2 border-line-strong pl-3 text-body-sm leading-relaxed text-body"
                  >
                    {text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
