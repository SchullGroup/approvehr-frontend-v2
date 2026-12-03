import type { ChoiceDraft } from "@/lib/performance/answer-kind";
import { scoringOfNew } from "@/lib/performance/question-scoring";
import { sidesOfNew } from "@/lib/performance/question-sides";
import {
  commentChoiceBody,
  kindOffersComments,
  type CommentChoice,
} from "@/lib/performance/answer-comments";
import type {
  ApiCompetency,
  ApiQuestion,
  ApiSection,
  CreateQuestionBody,
  QuestionSides,
} from "@/lib/api/performance";
import {
  allowedUnder,
  audienceChoiceOf,
  type AudienceChoice,
} from "@/lib/performance/section-audience";
import {
  audienceOf,
  type Answer,
  type Who,
} from "@/lib/performance/question-groups";

/**
 * The pages of the Add questions step: one for each section, and a first one for the questions that sit
 * in no section.
 *
 * Pure: which question is on which page, who a question may be asked of on it, whether it is managers
 * only, and what a new question sends. It works out **no rule of the product**. A section narrows who is
 * asked and a subsection narrows it further, and the API refuses a wider question in its own sentence;
 * what is decided here is which choices are drawn, so a person is not offered one whose only outcome is
 * that refusal. This replaces the five fixed groups (self, manager, and one per scored part): a company's
 * sections are its own, so the pages are too.
 *
 * A question under no section is **general**: asked and read, and never scored.
 */

export const GENERAL_PAGE = "general";

/**
 * A draft period's questions as they are listed while Use subsections is on or off.
 *
 * Off, the company has said it does not use subsections, so a question that only asks a competency of
 * the form is not listed: nobody wrote it here, and a list that shows it says the setting is not
 * honoured. The server does not create one for a new period while the setting is off, and takes them off
 * a draft when it is switched off; this is for one that is still there, such as a period made on a server
 * that has not been updated, so a screen never says "off" beside a competency it lists. Nothing is
 * deleted, and a period that has started keeps what it started with (its list does not go through this).
 */
export function listedQuestions<Q extends { answersSubsection?: boolean }>(
  questions: readonly Q[],
  subsectionsOn: boolean,
): Q[] {
  return subsectionsOn
    ? questions.slice()
    : questions.filter((question) => question.answersSubsection !== true);
}

export type QuestionPage = {
  /** The section's id, or `general`. */
  key: string;
  /** The page's title: the section's name, or "General questions". */
  title: string;
  section: ApiSection | null;
};

/** The pages, general first, then each section by its own order and then its name. */
export function pagesOf(sections: readonly ApiSection[]): QuestionPage[] {
  const ordered = [...sections].sort(
    (a, b) =>
      a.order - b.order ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
  return [
    { key: GENERAL_PAGE, title: "General questions", section: null },
    ...ordered.map((section) => ({
      key: section.id,
      title: section.name,
      section,
    })),
  ];
}

/**
 * The page a question is on: its own section, else the section of the subsection it is filed under,
 * else general. A section the company no longer has is general too, so a question is never on no page.
 * A server one deploy behind sends no section on a question, and then only the subsection decides.
 */
export function pageOfQuestion(
  question: Pick<ApiQuestion, "competencyId" | "sectionId">,
  competencies: readonly Pick<ApiCompetency, "id" | "sectionId">[],
  sections: readonly Pick<ApiSection, "id">[],
): string {
  const own =
    question.sectionId ??
    competencies.find((one) => one.id === question.competencyId)?.sectionId ??
    null;
  return own !== null && sections.some((one) => one.id === own)
    ? own
    : GENERAL_PAGE;
}

/** The narrowest audience the parents of a question allow: its subsection's, else its section's. */
export function parentAudience(
  section: Pick<ApiSection, "askedOf"> | null,
  subsection: Pick<ApiCompetency, "askedOf"> | null,
): AudienceChoice | null {
  return (
    (subsection ? audienceChoiceOf(subsection.askedOf) : null) ??
    (section ? audienceChoiceOf(section.askedOf) : null)
  );
}

const WHO_OF_CHOICE: Record<AudienceChoice, Who> = {
  person: "EMPLOYEE",
  manager: "MANAGER",
  both: "BOTH",
};

/**
 * Who answers a question may be set to. Under a parent asked of one audience only that one is open; with
 * no parent, or one asked of both (or one the server did not say anything about), all three are.
 */
export function whoChoicesFor(
  section: Pick<ApiSection, "askedOf"> | null,
  subsection: Pick<ApiCompetency, "askedOf"> | null,
): Who[] {
  return allowedUnder(parentAudience(section, subsection)).map(
    (choice) => WHO_OF_CHOICE[choice],
  );
}

/** Who answers a new question to begin with: both where that is open, else the one audience left. */
export function defaultWhoFor(choices: readonly Who[]): Who {
  return choices.includes("BOTH") ? "BOTH" : (choices[0] ?? "BOTH");
}

/** Keeps a chosen value where it is still open, and otherwise falls back to the default. */
export function whoWithin(who: Who, choices: readonly Who[]): Who {
  return choices.includes(who) ? who : defaultWhoFor(choices);
}

/**
 * Whether a question is managers only because its section or its subsection is. Then the checkbox is
 * ticked and cannot be cleared here: the API makes the effective flag any of the three, so an unticked
 * box over a managers-only section would be a claim the form does not keep.
 */
export function managersOnlyFromParents(
  section: Pick<ApiSection, "managersOnly"> | null,
  subsection: Pick<ApiCompetency, "managersOnly"> | null,
): boolean {
  return section?.managersOnly === true || subsection?.managersOnly === true;
}

/** What a new question sends: only what was chosen, so a server that does not know a field never hears it. */
export function createQuestionBody(input: {
  prompt: string;
  answer: Answer;
  who: Who;
  required: boolean;
  sectionId: string | null;
  competencyId: string | null;
  managersOnly: boolean;
  departmentIds: readonly string[] | null;
  /** The answer counts towards the score. Only ever true for a kind that can, filed under a section. */
  counts?: boolean;
  /** The choices of a pick question, with the scores typed beside them where it counts. */
  choices?: readonly ChoiceDraft[];
  /** Whose answer counts (`BOTH`, `MANAGER` or `NONE`) and who rates a written answer. */
  countsFor?: QuestionSides;
  ratedBy?: QuestionSides;
  /** The question's own say on comments. Follow the period sends nothing at all. */
  comments?: CommentChoice;
}): CreateQuestionBody {
  return {
    prompt: input.prompt.trim(),
    kind: input.answer,
    askedOf: audienceOf(input.who),
    required: input.required,
    ...scoringOfNew(input.answer, input.counts === true, input.choices ?? []),
    ...sidesOfNew({
      answer: input.answer,
      who: input.who,
      countsFor: input.countsFor ?? "NONE",
      ratedBy: input.ratedBy ?? "NONE",
    }),
    /* Only an override, and only for a kind that can take a comment: following the period is the server's
       own default, so it is not restated, and a server that does not know the field is never sent one. */
    ...(input.comments !== undefined &&
    input.comments !== "follow" &&
    kindOffersComments(input.answer)
      ? { allowComment: commentChoiceBody(input.comments) }
      : {}),
    ...(input.competencyId ? { competencyId: input.competencyId } : {}),
    /* With a subsection the section is the subsection's own and the API files it there; sent alone
       it is the section a general-in-a-section question sits in. Never `null` on a create: a general
       question simply sends no section. */
    ...(input.sectionId ? { sectionId: input.sectionId } : {}),
    ...(input.managersOnly ? { managersOnly: true } : {}),
    ...(input.departmentIds && input.departmentIds.length > 0
      ? { departmentIds: [...input.departmentIds] }
      : {}),
  };
}
