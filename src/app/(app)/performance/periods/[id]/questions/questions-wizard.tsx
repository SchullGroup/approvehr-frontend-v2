"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Checkbox,
  Field,
  Input,
  RowActions,
  Select,
} from "@/components/ui";

import { LoadState } from "@/components/ui/load-state";
import { NoticeLine } from "@/components/portal/notice-line";
import { NOTHING_COUNTS_WAY_OUT } from "@/lib/performance/nothing-counts";
import { useCan } from "@/lib/permissions";
import { DepartmentScope } from "@/components/performance/department-scope";
import { QuestionTierSplit } from "@/components/performance/question-tier-split";
import { ReadyMadeQuestions } from "@/components/performance/ready-made-questions";
import {
  ManagerWordingField,
  ManagerWordingLine,
} from "@/components/performance/manager-wording-field";
import {
  CountsField,
  QuestionChoices,
} from "@/components/performance/question-scoring-fields";
import {
  CountsForField,
  RatedByField,
} from "@/components/performance/question-sides-fields";
import { CommentsField } from "@/components/performance/question-comments-field";
import {
  commentChoiceBody,
  commentChoiceOf,
  commentsOffer,
  commentsTag,
  type CommentChoice,
} from "@/lib/performance/answer-comments";
import { WizardLink, WizardShell } from "@/components/performance/wizard-shell";
import { EVIDENCE_BUILDER_NOTE } from "@/lib/performance/evidence";
import { actionMessage } from "@/lib/use-action";
import type {
  ApiCompetency,
  ApiQuestion,
  ApiSection,
  QuestionSides,
  CreateQuestionBody,
  UpdateQuestionBody,
} from "@/lib/api/performance";
import {
  ANSWER_LABEL,
  WHO_LABEL,
  answerOf,
  audienceOf,
  countWords,
  whoOf,
  type Answer,
  type Who,
} from "@/lib/performance/question-groups";
import {
  QUESTION_MAX_LENGTH,
  questionCounter,
  questionWordingProblem,
} from "@/lib/performance/question-limits";
import {
  EMPLOYEE_WORDING_LABEL,
  MANAGER_WORDING_NOT_SAVED,
  keepsWording,
  managerPromptOfNew,
  managerPromptPatch,
  managerWordingProblem,
  savedManagerWording,
  wordingNotKept,
  wordingOffered,
} from "@/lib/performance/manager-wording";
import type { ChoiceDraft } from "@/lib/performance/answer-kind";
import {
  COUNTS_LABEL,
  blankChoiceRows,
  choiceRowProblems,
  choiceRowsOf,
  COUNTS_CHOOSE_ANSWER,
  countsOffer,
  scoringPatch,
} from "@/lib/performance/question-scoring";
import {
  countsAtAll,
  countsForOf,
  countsForOffer,
  ratedByOf,
  ratedByOffer,
  ratedByWithin,
  sidesKnown,
  sidesPatch,
  sidesWords,
} from "@/lib/performance/question-sides";
import {
  GENERAL_PAGE,
  createQuestionBody,
  defaultWhoFor,
  listedQuestions,
  managersOnlyFromParents,
  pageOfQuestion,
  pagesOf,
  whoChoicesFor,
  whoWithin,
  type QuestionPage,
} from "@/lib/performance/section-pages";
import {
  MANAGERS_ONLY_MEANING,
  askedOfDepartmentsWords,
  audienceChoiceOf,
  audienceWords,
  departmentScopeOf,
  limitedByDepartments,
  offeredDepartments,
  sameDepartments,
  type DepartmentChoice,
} from "@/lib/performance/section-audience";
import { useDepartments } from "@/lib/store/departments";
import { useShowsSubsections } from "@/lib/store/features";
import {
  useAppraisals,
  useCycleMutations,
  useCycleQuestions,
  useFramework,
  useNothingCounts,
  useSections,
} from "@/lib/store/performance";

/** The questions before this: which period, when it is due, who it is for, and how it runs. */
const BEFORE = 6;

/**
 * Add questions: the step after a period is created, on its own full page like the steps before it.
 *
 * ## One page for each section
 *
 * The pages are the company's own sections, in their order, behind one for the questions that sit in no
 * section ("General questions": asked and read, never scored). It used to be five fixed groups (self,
 * manager, and one for each scored part), which a company that wrote its own sections could not see
 * itself in. A question is filed under the section of its page, and under a subsection of it too while the
 * company uses subsections; the form can also move it to another section (the page then follows it, so a
 * question never vanishes from the page it was just added on).
 *
 * Each page offers **Who answers** only as far as its section (and subsection) allows, a **Managers only**
 * checkbox that is ticked, and cannot be cleared, where the section is for managers only, and, where the
 * server has department scope, the departments it is asked of, limited to its section's. None of these is
 * a rule worked out here: the API holds them and refuses a wider question in its own sentence, shown as it
 * comes. The last screen counts each page and Finish lands on the period. A period that has started is
 * read only, and goes to its Questions tab.
 */
export function QuestionsWizard({ cycleId }: { cycleId: string }) {
  const router = useRouter();
  const { cycles } = useAppraisals();
  const period = cycles.find((one) => one.id === cycleId) ?? null;
  const editable = period !== null && period.stage === "DRAFT";
  const {
    questions: loaded,
    loading,
    error,
    reload,
  } = useCycleQuestions(cycleId);
  /* Use subsections off: a competency the period asks on its form is not listed here (see
     `listedQuestions`). A server that has not said reads as on. */
  const showSubsections = useShowsSubsections();
  const questions = useMemo(
    () => listedQuestions(loaded, showSubsections),
    [loaded, showSubsections],
  );
  /* A section with a weight and nothing counting towards it, said beside the section while a question can
     still be switched on. The server's preview says which; it is read only for somebody who may change the
     settings and only while the questions can still change. */
  const canManage = useCan("MANAGE_SETTINGS");
  const nothingCounts = useNothingCounts(
    cycleId,
    editable && canManage && !loading,
    questions,
  );
  const { competencies } = useFramework();
  const { sections, loading: sectionsLoading } = useSections();
  /* The company's live departments, `null` until they are in so a list is never named from nothing. */
  const {
    flat: departmentList,
    loading: departmentsLoading,
    error: departmentsError,
  } = useDepartments();
  const known: readonly DepartmentChoice[] | null =
    departmentsLoading || departmentsError ? null : departmentList;

  const [step, setStep] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  /* A question is open to write. Its own buttons are then the only ones: Continue beside them left the
     page and took what had been typed with it. */
  const [writing, setWriting] = useState(false);
  /* The answer type of the last question added, so the next one starts on it. Every new question used to
     start on a written answer, which cannot count, so after a rating the next form opened with a shut
     switch. Held here and not in a page, which is made again for each section. */
  const [lastAnswer, setLastAnswer] = useState<Answer>("TEXT");

  const pages = pagesOf(sections);
  const total = BEFORE + pages.length + 1;
  const page = pages[step] ?? null;
  const onPage = (which: QuestionPage) =>
    questions.filter(
      (q) => pageOfQuestion(q, competencies, sections) === which.key,
    );
  /* The server has department scope when any section says so. Without it the control is not drawn: it
     would look saved and change nothing. */
  const hasDepartments = sections.some(
    (section) => departmentScopeOf(section.departmentIds) !== null,
  );

  const finish = () => router.push(`/performance/periods/${cycleId}`);

  /* A period that has started has nothing to step through: go to its
     Questions tab, where they are read. Not a dead end with a sentence. */
  const started = period !== null && period.stage !== "DRAFT";
  useEffect(() => {
    if (started) {
      router.replace(`/performance/periods/${cycleId}?tab=questions`);
    }
  }, [started, router, cycleId]);
  if (started) return null;
  const last = step >= pages.length;

  return (
    <WizardShell
      open
      onClose={finish}
      name={period?.name ?? "New appraisal period"}
      step={BEFORE + step}
      total={total}
      title={page ? page.title : "Review and finish"}
      {...(page && pageLead(page.section)
        ? { lead: pageLead(page.section) }
        : {})}
      onBack={step > 0 && !writing ? () => setStep(step - 1) : undefined}
      hideNext={writing}
      onNext={last ? finish : () => setStep(step + 1)}
      nextLabel={last ? "Finish" : "Continue"}
      links={
        !last && !writing ? (
          <WizardLink onClick={finish}>Use the defaults and finish</WizardLink>
        ) : undefined
      }
      error={failed}
    >
      <LoadState
        loading={loading || sectionsLoading || period === null}
        error={error}
        subject="the questions"
        onRetry={reload}
        hasData={loaded.length > 0}
        skeleton="list"
      >
        {page ? (
          <PageStep
            key={page.key}
            page={page}
            pages={pages}
            editable={editable}
            questions={onPage(page)}
            all={questions}
            sides={sidesKnown(questions, period)}
            nothingCounts={
              /* Only once the section has a question: an empty page is somebody about to write one, and a
                 warning there says nothing they do not already know. */
              page.section && onPage(page).length > 0
                ? nothingCounts.get(page.section.id)
                : undefined
            }
            cycleId={cycleId}
            lastAnswer={lastAnswer}
            onAnswerAdded={setLastAnswer}
            sections={sections}
            competencies={competencies.filter(
              (one) => !one.archived && one.active,
            )}
            showSubsections={showSubsections}
            hasDepartments={hasDepartments}
            known={known}
            periodSays={period?.allowAnswerComments}
            reload={reload}
            onError={setFailed}
            onWriting={setWriting}
            onMoved={(key) => {
              const at = pages.findIndex((one) => one.key === key);
              if (at >= 0) setStep(at);
            }}
          />
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {pages.map((which, at) => (
              <li
                key={which.key}
                className="flex items-center justify-between gap-3 py-3 text-body-sm"
              >
                <span className="font-medium text-ink">{which.title}</span>
                <span className="flex items-center gap-4 text-muted">
                  {countWords(onPage(which).length)}
                  <WizardLink onClick={() => setStep(at)}>
                    Change
                    <span className="sr-only">: {which.title}</span>
                  </WizardLink>
                </span>
              </li>
            ))}
          </ul>
        )}
      </LoadState>
    </WizardShell>
  );
}

/** One line about who a section asks, from what the server says of it. Nothing where it says nothing. */
function pageLead(section: ApiSection | null): string | null {
  if (section === null) return null;
  const parts: string[] = [];
  const choice = audienceChoiceOf(section.askedOf);
  if (choice !== null && choice !== "both")
    parts.push(`Asked of ${audienceWords(choice)} only.`);
  if (section.managersOnly === true)
    parts.push("Only people who lead others are asked.");
  return parts.length > 0 ? parts.join(" ") : null;
}

function PageStep({
  page,
  pages,
  editable,
  questions,
  all,
  sides,
  nothingCounts,
  cycleId,
  sections,
  competencies,
  showSubsections,
  hasDepartments,
  known,
  periodSays,
  lastAnswer,
  onAnswerAdded,
  reload,
  onError,
  onWriting,
  onMoved,
}: {
  page: QuestionPage;
  pages: QuestionPage[];
  editable: boolean;
  questions: ApiQuestion[];
  all: ApiQuestion[];
  /** The server speaks of whose answer counts and who rates a written answer: see `sidesKnown`. */
  sides: boolean;
  /** The server's sentences for this section having a weight and nothing counting towards it. */
  nothingCounts: readonly string[] | undefined;
  cycleId: string;
  sections: ApiSection[];
  competencies: ApiCompetency[];
  showSubsections: boolean;
  hasDepartments: boolean;
  known: readonly DepartmentChoice[] | null;
  /** The period's comment setting as the server says it, or undefined when it does not. */
  periodSays: boolean | undefined;
  /** The answer type of the last question added: what a new one starts on. */
  lastAnswer: Answer;
  onAnswerAdded: (answer: Answer) => void;
  reload: () => void;
  onError: (message: string | null) => void;
  /** A question's form has opened or closed. */
  onWriting: (writing: boolean) => void;
  onMoved: (pageKey: string) => void;
}) {
  const mutations = useCycleMutations();
  const [adding, setAddingHere] = useState(false);
  const [editing, setEditingHere] = useState<ApiQuestion | null>(null);
  const setAdding = (next: boolean) => {
    setAddingHere(next);
    onWriting(next);
  };
  const setEditing = (next: ApiQuestion | null) => {
    setEditingHere(next);
    onWriting(next !== null);
  };
  const run = async (act: () => Promise<unknown>, what: string) => {
    onError(null);
    try {
      await act();
      reload();
    } catch (caught) {
      onError(actionMessage(caught, what));
    }
  };

  /* A question moves past its neighbour on this page, not past whatever the whole period holds next to
     it, which may be on another page and would change nothing the person can see. */
  const move = (question: ApiQuestion, by: -1 | 1) => {
    const here = questions.map((q) => q.id);
    const neighbour = here[here.indexOf(question.id) + by];
    if (!neighbour) return;
    const order = all.map((q) => q.id);
    const from = order.indexOf(question.id);
    const to = order.indexOf(neighbour);
    if (from < 0 || to < 0) return;
    const next = [...order];
    next[from] = neighbour;
    next[to] = question.id;
    void run(() => mutations.reorderQuestions(cycleId, next), "the order");
  };

  const formProps = {
    page,
    pages,
    sections,
    competencies,
    showSubsections,
    hasDepartments,
    known,
    /* Whether the server speaks of whose answer counts and who rates a written answer: an older one does
       not, and then neither control is drawn. */
    sides,
    /* Whether this server keeps a second wording at all: read from the questions it sent. */
    keepsWording: keepsWording(all),
    periodSays,
    /* A new question starts on the type of the last one added; a saved one keeps its own. */
    defaultAnswer: lastAnswer,
  };

  return (
    <div className="flex flex-col gap-5">
      {nothingCounts !== undefined && nothingCounts.length > 0 && (
        /* One line for each appraisal that lists the section, then the way out, so a long sentence said twice
           reads as two short ones. */
        <NoticeLine tone="warning" className="flex-col items-start">
          {nothingCounts.map((line) => (
            <span key={line}>{line}</span>
          ))}
          <span>{NOTHING_COUNTS_WAY_OUT}</span>
        </NoticeLine>
      )}
      {questions.length === 0 ? (
        !adding && (
          <p className="text-body-sm text-muted">No questions here yet.</p>
        )
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {questions.map((question, at) => (
            <li key={question.id} className="flex items-start gap-3 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-medium break-words text-ink">
                  {question.prompt}
                </p>
                <ManagerWordingLine question={question} />
                <p className="mt-0.5 text-body-sm text-muted">
                  {[
                    ANSWER_LABEL[answerOf(question.kind)],
                    WHO_LABEL[whoOf(question.askedOf)],
                    question.required ? "Must be answered" : "Optional",
                    question.managersOnly === true ? "Managers only" : null,
                    question.countsTowardsScore === true ? COUNTS_LABEL : null,
                    ...sidesWords(question),
                    commentsTag(question, periodSays),
                    askedOfDepartmentsWords(question.departmentIds, known),
                    question.competencyName ?? null,
                    question.answersSection === true
                      ? "Overall rating of the section"
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <QuestionTierSplit
                  question={question}
                  editable={editable}
                  onChanged={reload}
                />
              </div>
              {editable &&
                !question.answersSubsection &&
                !question.answersSection && (
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setAdding(false);
                        setEditing(question);
                      }}
                    >
                      Edit
                    </Button>
                    <RowActions
                      label={`More for: ${question.prompt}`}
                      items={[
                        {
                          label: "Move up",
                          available: at > 0,
                          onSelect: () => move(question, -1),
                        },
                        {
                          label: "Move down",
                          available: at < questions.length - 1,
                          onSelect: () => move(question, 1),
                        },
                        {
                          label: "Remove",
                          tone: "danger",
                          onSelect: () =>
                            void run(
                              () => mutations.removeQuestion(question.id),
                              "the question",
                            ),
                        },
                      ]}
                    />
                  </div>
                )}
            </li>
          ))}
        </ul>
      )}

      {editable && editing && (
        <QuestionForm
          key={editing.id}
          {...formProps}
          initial={editing}
          submitLabel="Save question"
          onCancel={() => setEditing(null)}
          onSubmit={async (value) => {
            const original = page.key;
            onError(null);
            const body: UpdateQuestionBody = {
              prompt: value.prompt.trim(),
              required: value.required,
              askedOf: audienceOf(value.who),
              /* The second wording, only when it moved: a new one, a changed one, or `null` to take a saved
                 one off (the switch is off, or who answers no longer has two sides). */
              ...managerPromptPatch({
                offered: true,
                on: value.managerWording,
                text: value.managerPrompt,
                saved: savedManagerWording(editing),
              }),
              /* Only what changed, so a server that does not know a field is never sent one. */
              ...(value.sectionKey !== original
                ? {
                    sectionId:
                      value.sectionKey === GENERAL_PAGE
                        ? null
                        : value.sectionKey,
                  }
                : {}),
              ...(value.managersOnly !== (editing.managersOnly === true)
                ? { managersOnly: value.managersOnly }
                : {}),
              ...(value.departmentIds !== null &&
              !sameDepartments(value.departmentIds, editing.departmentIds)
                ? { departmentIds: value.departmentIds }
                : {}),
              /* Only what moved about its scoring: the flag, and the choices of a pick question. */
              ...scoringPatch({
                initial: editing,
                counts: value.counts,
                rows: editing.kind === "CHOICE" ? value.choices : null,
              }),
              /* Whose answer counts, and who rates a written answer: only what moved. */
              ...sidesPatch({
                initial: editing,
                who: value.who,
                countsFor: value.countsFor,
                ratedBy: value.ratedBy,
                kind: editing.kind,
              }),
              /* Only a change to its own say on comments. */
              ...(value.comments !== commentChoiceOf(editing)
                ? { allowComment: commentChoiceBody(value.comments) }
                : {}),
            };
            const reply = await mutations.updateQuestion(editing.id, body);
            setEditing(null);
            reload();
            /* An older server drops a field it does not know and still answers: say so, never claim it
               was kept. */
            if (wordingNotKept(body, reply)) onError(MANAGER_WORDING_NOT_SAVED);
            if (value.sectionKey !== original) onMoved(value.sectionKey);
          }}
        />
      )}
      {editable && adding && !editing && (
        <QuestionForm
          {...formProps}
          submitLabel="Add question"
          onCancel={() => setAdding(false)}
          onSubmit={async (value) => {
            onError(null);
            const body: CreateQuestionBody = {
              ...createQuestionBody({
                prompt: value.prompt,
                answer: value.answer,
                who: value.who,
                required: value.required,
                sectionId:
                  value.sectionKey === GENERAL_PAGE ? null : value.sectionKey,
                competencyId: value.competencyId || null,
                managersOnly: value.managersOnly,
                departmentIds: value.departmentIds,
                counts: value.counts,
                choices: value.choices,
                countsFor: value.countsFor,
                ratedBy: value.ratedBy,
                comments: value.comments,
              }),
              /* A second wording for the manager, only when one is typed. */
              ...managerPromptOfNew({
                offered: true,
                on: value.managerWording,
                text: value.managerPrompt,
              }),
            };
            const reply = await mutations.addQuestion(cycleId, body);
            /* Only once the server has taken it: a question that was refused or cancelled changes nothing. */
            /* A file is asked for once, not by every question after it, so it is not the next one's start. */
            if (value.answer !== "FILE") onAnswerAdded(value.answer);
            setAdding(false);
            reload();
            if (wordingNotKept(body, reply)) onError(MANAGER_WORDING_NOT_SAVED);
            if (value.sectionKey !== page.key) onMoved(value.sectionKey);
          }}
        />
      )}
      {editable && !adding && !editing && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => setAdding(true)}
        >
          Add a question
        </Button>
      )}
    </div>
  );
}

type FormValue = {
  prompt: string;
  answer: Answer;
  who: Who;
  required: boolean;
  /** The section it is filed under: a section's id, or `general`. */
  sectionKey: string;
  /** The subsection, or "" for directly under the section. */
  competencyId: string;
  /** Its own flag. Ticked and fixed where its section or subsection is managers only. */
  managersOnly: boolean;
  /** Its departments, or `null` where the server has no department scope. */
  departmentIds: string[] | null;
  /** Its answer counts towards the score. Already false where it cannot: see `countsOffer`. */
  counts: boolean;
  /** The choices of a pick question, with a score beside each where it counts. */
  choices: ChoiceDraft[];
  /** Whose answer counts, for a question asked of both: `BOTH`, `MANAGER` or `NONE`. Follows `counts`. */
  countsFor: QuestionSides;
  /** Who rates a written answer. Already `NONE` where it cannot be: see `ratedByOffer`. */
  ratedBy: QuestionSides;
  /** A second wording for the manager is in use. Already false where it is not offered. */
  managerWording: boolean;
  /** The manager's wording as typed, kept while the switch is off so flipping it back loses nothing. */
  managerPrompt: string;
  /** Its own say on comments with answers; follow the period unless it says otherwise. */
  comments: CommentChoice;
};

function QuestionForm({
  page,
  pages,
  sections,
  competencies,
  showSubsections,
  hasDepartments,
  known,
  sides,
  keepsWording: serverKeepsWording,
  periodSays,
  defaultAnswer,
  initial,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  page: QuestionPage;
  pages: QuestionPage[];
  sections: ApiSection[];
  competencies: ApiCompetency[];
  showSubsections: boolean;
  hasDepartments: boolean;
  known: readonly DepartmentChoice[] | null;
  /** The server speaks of whose answer counts and who rates a written answer. */
  sides: boolean;
  /** The server has a place to keep a second wording: see `keepsWording`. */
  keepsWording: boolean;
  /** The period's comment setting as the server says it, or undefined when it does not. */
  periodSays: boolean | undefined;
  /** The answer type a new question starts on. A saved question ignores it. */
  defaultAnswer: Answer;
  initial?: ApiQuestion;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (value: FormValue) => Promise<void>;
}) {
  const [value, setValue] = useState<FormValue>({
    prompt: initial?.prompt ?? "",
    answer: initial ? answerOf(initial.kind) : defaultAnswer,
    who: initial
      ? whoOf(initial.askedOf)
      : defaultWhoFor(whoChoicesFor(page.section, null)),
    required: initial?.required ?? true,
    sectionKey: page.key,
    competencyId: initial?.competencyId ?? "",
    managersOnly: initial?.managersOnly === true,
    departmentIds: hasDepartments ? (initial?.departmentIds ?? []) : null,
    /* A new question counts unless somebody switches it off; a saved one keeps what it has. It only takes
       effect where the switch is offered: a general question, or one answered in words, never counts. */
    counts: initial ? initial.countsTowardsScore === true : true,
    choices: initial ? choiceRowsOf(initial) : blankChoiceRows(),
    countsFor: initial ? countsForOf(initial) : "BOTH",
    ratedBy: initial ? ratedByOf(initial) : "NONE",
    managerWording: savedManagerWording(initial) !== null,
    managerPrompt: savedManagerWording(initial) ?? "",
    comments: initial ? commentChoiceOf(initial) : "follow",
  });
  const [tried, setTried] = useState(false);
  const [wordingTried, setWordingTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const counter = questionCounter(value.prompt);
  const promptRef = useRef<HTMLInputElement>(null);

  /* What the chosen section and subsection allow, read on every render so changing either narrows the
     rest at once: a value that is no longer open falls back to what is. */
  const section = sections.find((one) => one.id === value.sectionKey) ?? null;
  const subsectionsHere = showSubsections
    ? competencies.filter(
        (one) => section !== null && one.sectionId === section.id,
      )
    : [];
  const subsection =
    subsectionsHere.find((one) => one.id === value.competencyId) ?? null;
  const whoChoices = whoChoicesFor(section, subsection);
  const who = whoWithin(value.who, whoChoices);
  /* A second wording is for a question asked of the manager and of somebody else, which here is
     "Both". Changing who answers so it no longer has two sides hides the box, and a saved wording is
     then taken off in the same save. */
  const wordingOn =
    serverKeepsWording &&
    wordingOffered(audienceOf(who), initial?.source ?? "HR");
  const useWording = wordingOn && value.managerWording;
  const wordingProblem =
    useWording && wordingTried
      ? managerWordingProblem(value.managerPrompt)
      : null;
  const forced = managersOnlyFromParents(section, subsection);
  const managersOnly = forced || value.managersOnly;
  /* A question can be asked of the departments its subsection (else its section) is, and of fewer. */
  const departmentParent = subsection ?? section;
  const departmentScope = value.departmentIds;
  const offered = offeredDepartments(
    known ?? [],
    departmentParent?.departmentIds,
  );

  /* What the answer is, and so whether it may count. An existing question keeps its kind here; a new
     one has the one chosen. A general question (no section) is never scored, so its box is not drawn. */
  const kind = initial ? initial.kind : value.answer;
  const isPick = kind === "CHOICE";
  const offer = countsOffer({
    kind,
    filedUnderSection: value.sectionKey !== GENERAL_PAGE,
    started: false,
  });
  const counting = offer.state === "offered" && value.counts;
  /* Whose answer counts, for a question asked of both, as three choices; and who rates a written answer. */
  const sidesOffer = countsForOffer({
    switchState: offer.state,
    who,
    started: false,
    known: sides,
  });
  const threeWay = sidesOffer.state === "offered" ? sidesOffer : null;
  const ratedOffer = ratedByOffer({
    written: kind === "TEXT",
    filedUnderSection: value.sectionKey !== GENERAL_PAGE,
    who,
    started: false,
    known: sides,
  });
  const ratedBy = ratedByWithin(value.ratedBy, ratedOffer);
  /* "Manager only" only means something while the question is asked of both. */
  const countsFor: QuestionSides = !counting
    ? "NONE"
    : who === "BOTH"
      ? value.countsFor
      : "BOTH";
  const choiceProblems = isPick
    ? choiceRowProblems(value.choices, counting)
    : [];
  /* Whether its own say on comments is drawn: a kind that takes one, and a server that says so. */
  const commentsFor = commentsOffer({
    kind,
    periodSays,
    questionSays: initial?.allowComment,
    started: false,
  });

  const submit = async () => {
    const wording = questionWordingProblem(value.prompt);
    if (wording) return setProblem(wording);
    if (useWording && managerWordingProblem(value.managerPrompt)) {
      setWordingTried(true);
      return;
    }
    if (choiceProblems.length > 0) {
      setTried(true);
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit({
        ...value,
        who,
        managersOnly,
        counts: counting,
        countsFor,
        ratedBy,
        competencyId: subsection ? subsection.id : "",
        managerWording: useWording,
      });
    } catch (caught) {
      setProblem(actionMessage(caught, "the question"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="group"
      aria-label={initial ? "Edit the question" : "New question"}
      className="flex flex-col gap-5 border-t border-line pt-5"
    >
      {/* Section first, then the subsection that depends on it: what the question is filed under
          decides who may answer it and which departments it can be asked of, so it is chosen before
          the words. The cursor still starts in the Question box (autoFocus below), because the section is
          already the one of the screen this form was opened from. */}
      {pages.length > 1 && (
        <Field label="Section">
          <Select
            value={value.sectionKey}
            onChange={(event) =>
              /* Another section has its own subsections, so the one chosen under the last is dropped. */
              setValue({
                ...value,
                sectionKey: event.target.value,
                competencyId: "",
              })
            }
          >
            {pages.map((one) => (
              <option key={one.key} value={one.key}>
                {one.key === GENERAL_PAGE
                  ? "None, a general question"
                  : one.title}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {subsectionsHere.length > 0 && (
        <Field label="Subsection">
          <Select
            value={subsection ? subsection.id : ""}
            onChange={(event) =>
              setValue({ ...value, competencyId: event.target.value })
            }
          >
            <option value="">None, directly under the section</option>
            {subsectionsHere.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {/* Ready-made written questions (Challenges, Recommendations): they only fill the box below and
          set a written answer, so a new question only, and the cursor goes back to the words. */}
      {!initial && (
        <ReadyMadeQuestions
          prompt={value.prompt}
          onPick={(ready) => {
            setValue({ ...value, prompt: ready.prompt, answer: ready.answer });
            setProblem(null);
            promptRef.current?.focus();
          }}
        />
      )}
      <Field
        label={useWording ? EMPLOYEE_WORDING_LABEL : "Question"}
        {...(counter ? { help: counter } : {})}
        {...(problem ? { error: problem } : {})}
      >
        <Input
          ref={promptRef}
          value={value.prompt}
          onChange={(event) =>
            setValue({ ...value, prompt: event.target.value })
          }
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.stopPropagation();
              void submit();
            }
          }}
          autoFocus
        />
      </Field>
      {!initial && (
        <Field
          label="Answer type"
          {...(kind === "FILE" ? { help: EVIDENCE_BUILDER_NOTE } : {})}
        >
          <Select
            value={value.answer}
            onChange={(event) =>
              setValue({ ...value, answer: event.target.value as Answer })
            }
          >
            {(Object.keys(ANSWER_LABEL) as Answer[]).map((key) => (
              <option key={key} value={key}>
                {ANSWER_LABEL[key]}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {initial && kind === "FILE" && (
        <p className="text-meta text-muted">{EVIDENCE_BUILDER_NOTE}</p>
      )}
      {/* A written answer that somebody can rate has no switch of its own to show: its reason would say
          the words have no score, which is true and not the point beside "Rated by". */}
      {offer.state !== "hidden" &&
        !(kind === "TEXT" && ratedOffer.state !== "hidden") &&
        (threeWay ? (
          <CountsForField
            offer={threeWay}
            value={countsFor}
            onChange={(next) =>
              setValue({ ...value, counts: countsAtAll(next), countsFor: next })
            }
          />
        ) : (
          <CountsField
            offer={offer}
            checked={counting}
            /* Only a new question can still change its answer type, which is the way out of a shut switch. */
            {...(initial ? {} : { wayOut: COUNTS_CHOOSE_ANSWER })}
            onChange={(next) =>
              setValue({
                ...value,
                counts: next,
                countsFor: next ? "BOTH" : "NONE",
              })
            }
          />
        ))}
      {isPick && (
        <QuestionChoices
          rows={value.choices}
          onChange={(choices) => setValue({ ...value, choices })}
          scored={counting}
          problems={tried ? choiceProblems : []}
        />
      )}
      <Field label="Who answers">
        <Select
          value={who}
          onChange={(event) =>
            setValue({ ...value, who: event.target.value as Who })
          }
        >
          {whoChoices.map((key) => (
            <option key={key} value={key}>
              {WHO_LABEL[key]}
            </option>
          ))}
        </Select>
      </Field>
      {wordingOn && (
        <ManagerWordingField
          on={value.managerWording}
          onToggle={(next) => setValue({ ...value, managerWording: next })}
          text={value.managerPrompt}
          onText={(next) => setValue({ ...value, managerPrompt: next })}
          problem={wordingProblem}
          onEnter={() => void submit()}
          disabled={saving}
        />
      )}
      {ratedOffer.state !== "hidden" && (
        <RatedByField
          offer={ratedOffer}
          value={ratedBy}
          onChange={(next) => setValue({ ...value, ratedBy: next })}
        />
      )}
      {departmentScope !== null && (
        <div className="flex flex-col gap-1 text-body-sm text-ink">
          <DepartmentScope
            name="this question"
            value={departmentScope}
            offered={offered}
            known={known}
            disabled={known === null}
            reason={
              departmentParent
                ? limitedByDepartments(
                    departmentParent.name,
                    departmentParent.departmentIds,
                    known,
                  )
                : null
            }
            onSave={async (ids) => {
              setValue({ ...value, departmentIds: ids });
              return null;
            }}
          />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <Checkbox
          label="Managers only"
          checked={managersOnly}
          disabled={forced}
          onChange={(event) =>
            setValue({ ...value, managersOnly: event.target.checked })
          }
        />
        <p className="text-meta text-muted">
          {forced
            ? "Its section is for managers only, so this one is too."
            : MANAGERS_ONLY_MEANING}
        </p>
      </div>
      <Checkbox
        label="Must be answered"
        checked={value.required}
        onChange={(event) =>
          setValue({ ...value, required: event.target.checked })
        }
      />
      {/* Last: a rarely used override of the period, below who answers and what is required. */}
      <CommentsField
        offer={commentsFor}
        choice={value.comments}
        periodSays={periodSays}
        onChange={(comments) => setValue({ ...value, comments })}
      />
      <div className="flex gap-2">
        <Button
          type="button"
          variant="accent"
          loading={saving}
          onClick={() => void submit()}
        >
          {submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <p className="sr-only">{QUESTION_MAX_LENGTH} characters at most</p>
    </div>
  );
}
