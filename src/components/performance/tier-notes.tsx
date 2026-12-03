"use client";

import { weightLabel } from "@/lib/api/performance";
import {
  toTierExplanations,
  type ApiTierExplanation,
} from "@/lib/api/appraiser-tiers";

/**
 * How a person's figures were combined across the tiers of appraiser, in the server's words.
 *
 * One entry for each section (or question) whose split was in force: the sentence the server wrote, and under it
 * each tier's share, what it counted for once a tier that did not answer had dropped out, and how many people in
 * it answered. **Nothing here works out a share or says why a tier is empty.** A tier with nobody answering is a
 * line that says so, never a 0%: its share was spread over the others and the server's sentence says that.
 *
 * Absent where the server sent nothing readable (an older one, or a period that uses no tiers), so a screen says
 * nothing about tiers rather than that there were none.
 */
export function TierNotes({ explanations }: { explanations: unknown }) {
  const list: ApiTierExplanation[] = toTierExplanations(explanations);
  if (list.length === 0) return null;
  return (
    <section aria-label="How the tiers counted" className="flex flex-col gap-3">
      <h3 className="text-body-sm font-semibold text-ink">
        How the tiers counted
      </h3>
      <ul className="flex flex-col gap-3">
        {list.map((one) => (
          <li
            key={`${one.kind}:${one.questionId ?? one.sectionId}`}
            className="flex flex-col gap-1"
          >
            <p className="text-body-sm text-ink">{one.sentence}</p>
            <ul className="flex flex-col gap-0.5 text-meta text-muted">
              {one.lines.map((line) => (
                <li key={line.tier}>
                  {line.label} {weightLabel(line.shareBp)}
                  {line.answers === 0
                    ? " · nobody has answered"
                    : ` · counted for ${weightLabel(line.countedBp)} · ${line.answers} answered`}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
