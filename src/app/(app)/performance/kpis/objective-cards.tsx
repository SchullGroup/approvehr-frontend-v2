import Link from "next/link";
import { Avatar } from "@/components/ui";
import { DepartmentCard } from "@/components/ui/department-card";
import { StatusLine } from "@/components/ui/ledger";
import { cn } from "@/lib/cn";
import type { ApiGoal } from "@/lib/api/performance";
import type { DepartmentTally } from "@/lib/performance/objectives-by-department";
import { goalFacts } from "../goal-facts";
import { ownerWords, standingWords } from "./list";

export const objectiveHref = (goal: Pick<ApiGoal, "id">) =>
  `/performance/kpis/${goal.id}`;

/** One large card a department: its name, how many objectives, three faces. */
export function DepartmentGrid({
  cards,
  members,
  onOpen,
}: {
  cards: readonly DepartmentTally[];
  /** Who is in each department, by card key. */
  members: ReadonlyMap<string, readonly { id: string; name: string }[]>;
  onOpen: (key: string) => void;
}) {
  return (
    <ul className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <li key={card.key} className="min-w-0">
          <DepartmentCard
            name={card.name}
            onClick={() => onOpen(card.key)}
            line={
              card.count === 0
                ? "No objectives yet"
                : card.count === 1
                  ? "1 objective"
                  : `${String(card.count)} objectives`
            }
            members={members.get(card.key) ?? []}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * One objective as a card: what it is and how far along, whose it is and where
 * it stands. The whole card opens it. One nobody has measured says so rather
 * than 0%.
 */
export function ObjectiveCard({ goal }: { goal: ApiGoal }) {
  const { progress, reads, done } = goalFacts(goal);
  const standing = standingWords(goal);
  const said =
    goal.approval === "NEEDS_REVISION" || goal.approval === "REJECTED"
      ? goal.approvalNote
      : null;
  return (
    <Link
      href={objectiveHref(goal)}
      className={cn(
        "flex h-full flex-col gap-4 rounded-xl border border-line bg-surface p-5 transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        done && "bg-sunken",
      )}
    >
      <span className="flex items-start justify-between gap-4">
        <span className="min-w-0 text-body-md font-semibold text-ink">
          {goal.title}
        </span>
        {reads?.read === 0 ? (
          <span className="shrink-0 pt-0.5 text-meta text-muted">
            No reading yet
          </span>
        ) : (
          <span className="tabular shrink-0 text-body-md font-semibold text-ink">
            {progress}%
          </span>
        )}
      </span>
      {said && (
        <span className="line-clamp-2 text-body-sm text-body">{said}</span>
      )}
      <span className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="flex min-w-0 items-center gap-2 text-body-sm text-muted">
          {goal.ownerName && (
            <Avatar
              name={goal.ownerName}
              employeeId={goal.ownerId}
              size="xs"
              tone="auto"
            />
          )}
          <span className="truncate">{ownerWords(goal)}</span>
        </span>
        <StatusLine tone={standing.tone}>{standing.words}</StatusLine>
      </span>
    </Link>
  );
}

export function ObjectiveGrid({ goals }: { goals: readonly ApiGoal[] }) {
  return (
    <ul className="grid gap-4 md:grid-cols-2 min-[1600px]:grid-cols-3">
      {goals.map((goal) => (
        <li key={goal.id} className="min-w-0">
          <ObjectiveCard goal={goal} />
        </li>
      ))}
    </ul>
  );
}
