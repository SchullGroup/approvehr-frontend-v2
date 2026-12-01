"use client";

import { useId } from "react";
import { ProgressMeter } from "@/components/ui/progress";
import type { ApiSectionScores } from "@/lib/api/performance";
import {
  sectionLinesOf,
  type SectionLine,
  type SubsectionLine,
} from "@/lib/performance/section-scores";
import { partScoreWords } from "./score-parts";

/**
 * A person's score by section, under the parts of the score.
 *
 * Two lists and they are never mixed: what the manager recorded about the person,
 * and what the person answered themselves. Each lists the company's sections in
 * the order the settings give them, and under a section its subsections only where
 * the company uses subsections (the server sends them or sends `null`).
 *
 * ## Display only, and the server's sentences
 *
 * Every figure is the server's and moves nothing: the parts above this list are
 * what the mark is made of, and a section's figure is a closer look at one of
 * them. A section that is not asked, or has nothing recorded, is a line of the
 * server's own sentence and **no figure**: never 0%, and never a sentence written
 * here. A written subsection says it is read and never counts, in the server's
 * words, the same way.
 *
 * Absent where the server did not send the sections (an older one) or sent none,
 * so a screen says nothing about sections rather than that there are none.
 */
export function SectionScores({
  sections,
}: {
  sections: ApiSectionScores | undefined;
}) {
  if (!sections) return null;
  const manager = sectionLinesOf(sections.manager);
  const self = sectionLinesOf(sections.self);
  if (manager.length === 0 && self.length === 0) return null;

  return (
    <section aria-label="Score by section" className="flex flex-col gap-4">
      <h3 className="text-body-sm font-semibold text-ink">Score by section</h3>
      <Side title="Recorded by the manager" lines={manager} />
      <Side title="Answered by the employee" lines={self} />
    </section>
  );
}

function Side({
  title,
  lines,
}: {
  title: string;
  lines: readonly SectionLine[];
}) {
  const heading = useId();
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <h4 id={heading} className="text-meta font-medium text-muted">
        {title}
      </h4>
      <ul aria-labelledby={heading} className="flex flex-col gap-4">
        {lines.map((line) => (
          <li key={line.key} className="flex flex-col gap-2">
            {line.scoreBp !== null ? (
              <ProgressMeter
                size="sm"
                label={line.name}
                value={line.scoreBp}
                max={10000}
                valueLabel={
                  <>
                    <span className="text-ink">
                      {partScoreWords(line.scoreBp)}
                    </span>
                    {line.counted && (
                      <span className="ml-2 text-meta text-faint">
                        {line.counted}
                      </span>
                    )}
                  </>
                }
              />
            ) : (
              <div className="flex flex-col gap-0.5">
                <p className="text-body-sm font-medium text-body">
                  {line.name}
                </p>
                {line.note && (
                  <p className="text-meta text-muted">{line.note}</p>
                )}
              </div>
            )}
            {line.subsections && line.subsections.length > 0 && (
              <ul className="ml-3 flex flex-col gap-1.5 border-l border-line pl-3">
                {line.subsections.map((sub) => (
                  <SubsectionRow key={sub.key} line={sub} />
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SubsectionRow({ line }: { line: SubsectionLine }) {
  return (
    <li className="flex flex-col gap-0.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-meta text-body">{line.name}</span>
        {line.scoreBp !== null && (
          <span className="tabular shrink-0 text-meta text-ink">
            {partScoreWords(line.scoreBp)}
            {line.counted && (
              <span className="ml-2 text-faint">{line.counted}</span>
            )}
          </span>
        )}
      </div>
      {line.scoreBp === null && line.note && (
        <p className="text-meta text-muted">{line.note}</p>
      )}
    </li>
  );
}
