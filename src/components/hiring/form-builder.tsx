"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/cn";
import {
  Button,
  LedgerSection,
  RowActions,
  SegmentedControl,
  Sortable,
  SortableHandle,
  TextLink,
} from "@/components/ui";
import {
  QuestionDialog,
  type FileRoom,
} from "@/components/hiring/question-dialog";
import {
  FILE_QUESTIONS_MAX,
  QUESTIONS_MAX,
  QUESTION_KIND_INFO,
  fileQuestions,
  moveQuestion,
  removeQuestion,
  updateQuestion,
  type FormDefinition,
  type FormQuestion,
  type Presence,
} from "@/lib/marketing/apply-form";

/**
 * The editor for an advert's application form: what everyone is asked, then the
 * advert's own questions, a line each.
 *
 * Controlled: it holds no form of its own, only what is needed to undo a removal. The
 * page above owns the value, the saving, the unsaved-changes guard and which question
 * is open, so that a refused save can open the question it is about.
 *
 * Questions are put in order by dragging the handle, with the keyboard on that same
 * handle, or with Move up and Move down in a question's menu.
 */

const PRESENCE_OPTIONS: { value: Presence; label: string }[] = [
  { value: "OFF", label: "Off" },
  { value: "OPTIONAL", label: "Optional" },
  { value: "REQUIRED", label: "Required" },
];

const nameOf = (question: FormQuestion): string =>
  question.label.trim() || "Question with no words yet";

/** "Yes or no · Required · Flags No". */
function lineOf(question: FormQuestion): string {
  return [
    QUESTION_KIND_INFO[question.kind].label,
    question.required ? "Required" : "Optional",
    question.kind === "YES_NO" && question.knockout
      ? `Flags ${question.knockoutWhen === "YES" ? "Yes" : "No"}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function FormBuilder({
  value,
  onChange,
  open,
  onOpen,
  problems = {},
  filesAvailable = true,
}: {
  value: FormDefinition;
  onChange: (next: FormDefinition) => void;
  /** The question being edited, `"new"` for one being added, or null. */
  open: string | null;
  onOpen: (next: string | null) => void;
  /** One sentence per question id, shown on its row and in its pop-up. */
  problems?: Record<string, string>;
  /** False when no bucket is set up, so a file box would not work yet. */
  filesAvailable?: boolean;
}) {
  const [removed, setRemoved] = useState<{
    question: FormQuestion;
    index: number;
  } | null>(null);

  const { questions } = value;
  const editing = questions.find((question) => question.id === open) ?? null;
  const full = questions.length >= QUESTIONS_MAX;
  const files: FileRoom = !filesAvailable
    ? "no-storage"
    : fileQuestions(questions).length >= FILE_QUESTIONS_MAX
      ? "full"
      : "yes";

  const setStandard = (key: keyof FormDefinition["standard"], next: Presence) =>
    onChange({ ...value, standard: { ...value.standard, [key]: next } });

  const setQuestions = (next: FormQuestion[]) => {
    setRemoved(null);
    onChange({ ...value, questions: next });
  };

  return (
    <div className="flex flex-col gap-10">
      <LedgerSection title="What everyone is asked">
        <div className="divide-y divide-line border-y border-line">
          <Row label="Name and email">
            <span className="text-body-sm text-muted">Always asked</span>
          </Row>
          <Row label="Phone">
            <SegmentedControl
              label="Phone number"
              options={PRESENCE_OPTIONS}
              value={value.standard.phone}
              onChange={(next) => setStandard("phone", next)}
            />
          </Row>
          <Row
            label="CV"
            note={
              filesAvailable
                ? undefined
                : "File storage is not set up yet, so nobody can attach one."
            }
          >
            <SegmentedControl
              label="CV upload"
              options={PRESENCE_OPTIONS}
              value={value.standard.cv}
              onChange={(next) => setStandard("cv", next)}
            />
          </Row>
          <Row label="A note">
            <SegmentedControl
              label="A note"
              options={PRESENCE_OPTIONS}
              value={value.standard.coverNote}
              onChange={(next) => setStandard("coverNote", next)}
            />
          </Row>
          <Row label="Privacy notice">
            <span
              data-testid="consent-state"
              className="text-body-sm text-muted"
            >
              {value.consent.enabled ? "On" : "Off"} for every advert ·{" "}
              <TextLink href="/hiring/postings/settings">Change</TextLink>
            </span>
          </Row>
        </div>
      </LedgerSection>

      <LedgerSection
        title="Your questions"
        action={
          !full && (
            <Button
              size="sm"
              variant="outline"
              className="max-sm:h-11"
              onClick={() => onOpen("new")}
            >
              Add a question
            </Button>
          )
        }
      >
        {questions.length === 0 ? (
          <p className="border-t border-line pt-4 text-body-sm text-muted">
            None yet.
          </p>
        ) : (
          <Sortable
            items={questions}
            keyOf={(question) => question.id}
            labelOf={nameOf}
            gap={0}
            className="divide-y divide-line border-y border-line"
            onReorder={(ids) =>
              setQuestions(
                ids.flatMap(
                  (id) =>
                    questions.find((question) => question.id === id) ?? [],
                ),
              )
            }
          >
            {(question, { handleProps, position, total }) => (
              <QuestionRow
                question={question}
                problem={problems[question.id]}
                handle={
                  <SortableHandle
                    handleProps={handleProps}
                    className="-ml-1.5 max-sm:size-11"
                  />
                }
                first={position === 1}
                last={position === total}
                onOpen={() => onOpen(question.id)}
                onMove={(direction) =>
                  setQuestions(moveQuestion(questions, question.id, direction))
                }
                onRemove={() => {
                  setQuestions(removeQuestion(questions, question.id));
                  setRemoved({ question, index: position - 1 });
                }}
              />
            )}
          </Sortable>
        )}

        {full && (
          <p className="mt-3 text-body-sm text-muted">
            {QUESTIONS_MAX} questions is the most a form can hold.
          </p>
        )}

        {removed && (
          <p
            role="status"
            className="mt-3 flex flex-wrap items-center gap-x-1 text-body-sm text-muted"
          >
            <span className="min-w-0">
              Removed “{nameOf(removed.question)}”.
              {(removed.question.answered ?? 0) > 0 &&
                " Answers already given are kept."}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const next = [...questions];
                next.splice(removed.index, 0, removed.question);
                setQuestions(next);
              }}
            >
              Undo
            </Button>
          </p>
        )}
      </LedgerSection>

      {(open === "new" || editing) && (
        <QuestionDialog
          key={open}
          question={editing}
          problem={editing ? problems[editing.id] : null}
          files={files}
          onClose={() => onOpen(null)}
          onDone={(question) => {
            setQuestions(
              editing
                ? updateQuestion(questions, editing.id, question)
                : [...questions, question],
            );
            onOpen(null);
          }}
        />
      )}
    </div>
  );
}

function Row({
  label,
  note,
  children,
}: {
  label: string;
  note?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-13 items-center justify-between gap-x-4 gap-y-2 py-2 max-sm:flex-wrap">
      <span className="min-w-0">
        <span className="block text-body-sm font-medium text-ink">{label}</span>
        {note && <span className="block text-body-sm text-muted">{note}</span>}
      </span>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function QuestionRow({
  question,
  problem,
  handle,
  first,
  last,
  onOpen,
  onMove,
  onRemove,
}: {
  question: FormQuestion;
  problem: string | undefined;
  handle: React.ReactNode;
  first: boolean;
  last: boolean;
  onOpen: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const problemId = useId();
  const name = nameOf(question);
  return (
    <div
      data-testid="form-question"
      className="flex min-h-13 items-center gap-1.5 bg-surface"
    >
      {handle}
      <button
        type="button"
        onClick={onOpen}
        aria-describedby={problem ? problemId : undefined}
        className="group min-w-0 flex-1 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
      >
        <span
          className={cn(
            "block text-body-sm underline-offset-4 group-hover:underline",
            question.label.trim() ? "font-medium text-ink" : "text-muted",
          )}
        >
          {name}
        </span>
        <span className="block text-body-sm text-muted">
          {lineOf(question)}
        </span>
        {problem && (
          <span id={problemId} className="block text-body-sm text-danger-text">
            {problem}
          </span>
        )}
      </button>
      <RowActions
        label={`Actions for ${name}`}
        items={[
          { label: "Edit question", onSelect: onOpen },
          {
            label: "Move up",
            available: !first,
            onSelect: () => onMove(-1),
          },
          {
            label: "Move down",
            available: !last,
            onSelect: () => onMove(1),
          },
          "separator",
          { label: "Delete question", tone: "danger", onSelect: onRemove },
        ]}
      />
    </div>
  );
}
