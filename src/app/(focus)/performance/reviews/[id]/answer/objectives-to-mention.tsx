"use client";

import { useKpis } from "@/lib/store/performance";
import { objectivesNotMentioned } from "@/lib/performance/not-mentioned";

/** On the last page of a self-appraisal: the objectives it says nothing about, if any. */
export function ObjectivesToMention({
  cycleId,
  written,
  onAdd,
}: {
  cycleId: string;
  written: string[];
  onAdd: () => void;
}) {
  const { goals } = useKpis("mine");
  const missing = objectivesNotMentioned(
    goals
      .filter((goal) => !goal.companyWide && goal.reviewCycleId === cycleId)
      .map((goal) => goal.title),
    written,
  );
  if (missing.length === 0) return null;

  return (
    <section
      aria-labelledby="not-mentioned"
      className="flex flex-col gap-1.5 text-body-sm"
    >
      <h2 id="not-mentioned" className="text-body-md font-medium text-ink">
        {missing.length === 1
          ? "You have not mentioned one of your objectives"
          : `You have not mentioned ${String(missing.length)} of your objectives`}
      </h2>
      <ul className="text-body">
        {missing.map((title) => (
          <li key={title}>{title}</li>
        ))}
      </ul>
      <p>
        <button
          type="button"
          onClick={onAdd}
          className="cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline"
        >
          Add a line about {missing.length === 1 ? "it" : "them"}
        </button>
      </p>
    </section>
  );
}
