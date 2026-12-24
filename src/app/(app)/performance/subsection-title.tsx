import { Badge } from "@/components/ui";
import type { AnswerKind } from "@/lib/api/performance";
import { KIND_BADGE } from "@/lib/performance/answer-kind";

/**
 * The word in front of a subsection's name that says how it is answered: **Rated**
 * (a level), **Yes or no**, **Pick one** or **Written** (in their own words).
 *
 * In front and not after the name, so two subsections that read alike (a company
 * that has two "Teamwork"s, one a level and one a yes or no) are told apart before
 * anybody reads the name to the end. A fixed width, so the names start in one
 * column and a list of them scans down instead of stepping with the length of the
 * word.
 *
 * Every row carries it, level or not, unlike the Subsection picker in the question
 * form, which tags only the exceptions: a dropdown is read one option at a time
 * and a tag on every option says the same thing down the whole list, while a row is
 * the place somebody comes to see how each one is answered.
 */
export function KindTag({ kind }: { kind: AnswerKind }) {
  return (
    <Badge tone="neutral" size="sm" className="min-w-[4.5rem]">
      {KIND_BADGE[kind]}
    </Badge>
  );
}
