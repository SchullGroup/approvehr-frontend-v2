"use client";

import { useId, useState } from "react";
import { ChevronRight, Plus, X } from "lucide-react";
import {
  Button,
  Field,
  IconButton,
  Input,
  Modal,
  SegmentedControl,
  Select,
  Switch,
  Textarea,
} from "@/components/ui";
import {
  HELPER_MAX,
  LABEL_MAX,
  OPTIONS_MAX,
  OPTION_MAX,
  QUESTION_KINDS,
  QUESTION_KIND_INFO,
  WORD_LIMIT_MAX,
  WORD_LIMIT_MIN,
  blankOption,
  blankQuestion,
  changeKind,
  validateQuestions,
  type FormQuestion,
  type QuestionKind,
} from "@/lib/marketing/apply-form";

/**
 * One question, in a pop-up: the only place a question is written or changed.
 *
 * A new one starts with the kind of answer, because everything after it depends on
 * that: only a choice has options, only a long answer has a word limit, only a yes or
 * no can flag somebody. Nothing here is saved. "Done" puts the question on the form
 * being edited, and the page's own Save is what applicants see.
 */

export const KNOCKOUT_STATEMENT =
  "A knockout flags the application for a person to review. It never turns anyone down.";

/** Whether another file question may be added, and why not. */
export type FileRoom = "yes" | "no-storage" | "full";

type Part = "label" | "helper" | "options" | "limit" | "bounds";

/** Which box a refusal is about. `validateQuestions` looks in this order. */
function partOf(question: FormQuestion): Part {
  const label = question.label.trim();
  if (label === "" || label.length > LABEL_MAX) return "label";
  if (question.helper.length > HELPER_MAX) return "helper";
  if (question.kind === "LONG_TEXT") return "limit";
  if (question.kind === "NUMBER") return "bounds";
  return isChoice(question.kind) ? "options" : "label";
}

const isChoice = (kind: QuestionKind) =>
  kind === "SINGLE_CHOICE" || kind === "MULTI_CHOICE";

export function QuestionDialog({
  question,
  problem = null,
  files,
  onDone,
  onClose,
}: {
  /** Null when a new one is being added. */
  question: FormQuestion | null;
  /** What the API said about it. Shown until something is changed. */
  problem?: string | null;
  files: FileRoom;
  onDone: (question: FormQuestion) => void;
  onClose: () => void;
}) {
  const formId = useId();
  const [draft, setDraft] = useState(question);
  const [touched, setTouched] = useState(false);
  const [pressed, setPressed] = useState(false);

  const title = question ? "Edit question" : "Add a question";

  if (!draft) {
    return (
      <Modal open onClose={onClose} size="sm" title={title}>
        <KindList files={files} onPick={setDraft} />
      </Modal>
    );
  }

  const edit = (change: Partial<FormQuestion>) => {
    setTouched(true);
    setDraft({ ...draft, ...change });
  };

  const wrong = validateQuestions([draft])[draft.id] ?? null;
  const part = partOf(draft);
  const said = (at: Part): string | undefined => {
    if (pressed && wrong) return part === at ? wrong : undefined;
    return at === "label" && !touched ? (problem ?? undefined) : undefined;
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={title}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" type="submit" form={formId}>
            {question ? "Done" : "Add question"}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          setPressed(true);
          if (!wrong) onDone(draft);
        }}
      >
        <Field label="Question" required error={said("label")}>
          <Textarea
            autoFocus={!question}
            rows={2}
            value={draft.label}
            maxLength={LABEL_MAX}
            placeholder={placeholderFor(draft.kind)}
            onChange={(event) =>
              edit({ label: event.target.value.replace(/\s*\n\s*/g, " ") })
            }
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing)
                return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
          />
        </Field>

        <KindField
          question={draft}
          files={files}
          onChange={(kind) => {
            setTouched(true);
            setPressed(false);
            setDraft(changeKind(draft, kind));
          }}
        />

        {isChoice(draft.kind) && (
          <OptionsEditor
            options={draft.options}
            error={said("options")}
            onChange={(options) => edit({ options })}
          />
        )}

        {draft.kind === "LONG_TEXT" && (
          <Field
            label="Word limit"
            optional
            help={`From ${WORD_LIMIT_MIN} to ${WORD_LIMIT_MAX}. Leave it empty for no limit.`}
            error={said("limit")}
          >
            <NumberBox
              value={draft.wordLimit}
              onChange={(wordLimit) => edit({ wordLimit })}
              className="sm:max-w-40"
            />
          </Field>
        )}

        {draft.kind === "NUMBER" && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="Smallest" optional error={said("bounds")}>
              <NumberBox value={draft.min} onChange={(min) => edit({ min })} />
            </Field>
            <Field label="Largest" optional>
              <NumberBox value={draft.max} onChange={(max) => edit({ max })} />
            </Field>
          </div>
        )}

        <Field label="Helper text" optional error={said("helper")}>
          <Input
            value={draft.helper}
            maxLength={HELPER_MAX}
            placeholder="A line under the question"
            onChange={(event) => edit({ helper: event.target.value })}
          />
        </Field>

        <Switch
          label="Required"
          checked={draft.required}
          onChange={(event) => edit({ required: event.target.checked })}
        />

        {draft.kind === "YES_NO" && (
          <div className="flex flex-col gap-4">
            <Switch
              label="Knockout question"
              description={KNOCKOUT_STATEMENT}
              checked={draft.knockout}
              onChange={(event) => edit({ knockout: event.target.checked })}
            />
            {draft.knockout && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <span className="text-body-sm font-medium text-ink">
                  Flag it when the answer is
                </span>
                <SegmentedControl
                  label="Flag it when the answer is"
                  options={[
                    { value: "YES", label: "Yes" },
                    { value: "NO", label: "No" },
                  ]}
                  value={draft.knockoutWhen}
                  onChange={(knockoutWhen) => edit({ knockoutWhen })}
                />
              </div>
            )}
            {draft.knockout && !draft.required && (
              <p className="text-body-sm text-muted">
                It is not required, so somebody can skip it and nothing is
                flagged.
              </p>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

/* ----------------------------------------------------------------- the kinds */

function KindList({
  files,
  onPick,
}: {
  files: FileRoom;
  onPick: (question: FormQuestion) => void;
}) {
  const headingId = useId();
  const kinds = QUESTION_KINDS.filter(
    (kind) => kind !== "FILE" || files === "yes",
  ).map((kind) => ({
    ...QUESTION_KIND_INFO[kind],
    start: () => blankQuestion(kind),
  }));
  /* The commonest file of all, with its question already written. */
  if (files === "yes")
    kinds.push({
      label: "Covering letter",
      hint: "A file, with the question written for you.",
      start: () => ({
        ...blankQuestion("FILE"),
        label: "Your covering letter",
      }),
    });

  return (
    <>
      <p id={headingId} className="mb-2 text-body-sm text-muted">
        How will they answer?
      </p>
      <ul
        aria-labelledby={headingId}
        className="divide-y divide-line border-y border-line"
      >
        {kinds.map((kind) => (
          <li key={kind.label}>
            <button
              type="button"
              onClick={() => onPick(kind.start())}
              className="group flex min-h-13 w-full items-center gap-3 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-body-sm font-medium text-ink underline-offset-4 group-hover:underline">
                  {kind.label}
                </span>
                <span className="block text-body-sm text-muted">
                  {kind.hint}
                </span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted"
              />
            </button>
          </li>
        ))}
      </ul>
      {files !== "yes" && (
        <p className="mt-3 text-body-sm text-muted">
          {files === "full"
            ? "This form already asks for as many files as it can."
            : "Nobody can be asked for a file until file storage is set up."}
        </p>
      )}
    </>
  );
}

function KindField({
  question,
  files,
  onChange,
}: {
  question: FormQuestion;
  files: FileRoom;
  onChange: (kind: QuestionKind) => void;
}) {
  const whyId = useId();
  const answered = question.answered ?? 0;
  return (
    <div className="flex flex-col gap-1.5">
      <Field label="Kind of answer">
        <Select
          value={question.kind}
          disabled={answered > 0}
          {...(answered > 0 ? { "aria-describedby": whyId } : {})}
          onChange={(event) => onChange(event.target.value as QuestionKind)}
        >
          {QUESTION_KINDS.filter(
            (kind) =>
              kind !== "FILE" || files === "yes" || question.kind === "FILE",
          ).map((kind) => (
            <option key={kind} value={kind}>
              {QUESTION_KIND_INFO[kind].label}
            </option>
          ))}
        </Select>
      </Field>
      {answered > 0 && (
        <p id={whyId} className="text-body-sm text-muted">
          {answered === 1
            ? "One application has"
            : `${String(answered)} applications have`}{" "}
          answered this, so its kind cannot change. Those answers keep the
          question as it was asked.
        </p>
      )}
    </div>
  );
}

function placeholderFor(kind: QuestionKind): string {
  switch (kind) {
    case "YES_NO":
      return "Do you have the right to work in Nigeria?";
    case "NUMBER":
      return "How many years have you run payroll?";
    case "URL":
      return "Link to your portfolio";
    case "FILE":
      return "Attach a work sample";
    case "LONG_TEXT":
      return "Why do you want this job?";
    case "SINGLE_CHOICE":
    case "MULTI_CHOICE":
      return "Which of these have you used?";
    default:
      return "What is your current job title?";
  }
}

/* ----------------------------------------------------------------- the boxes */

/** A number, or nothing. */
function NumberBox({
  value,
  onChange,
  className,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
  className?: string;
}) {
  return (
    <Input
      type="number"
      className={className}
      value={value ?? ""}
      onChange={(event) =>
        onChange(event.target.value === "" ? null : Number(event.target.value))
      }
    />
  );
}

/** The choices, one box each. Enter in a filled box starts the next one. */
function OptionsEditor({
  options,
  error,
  onChange,
}: {
  options: FormQuestion["options"];
  error: string | undefined;
  onChange: (options: FormQuestion["options"]) => void;
}) {
  const errorId = useId();
  const [fresh, setFresh] = useState<string | null>(null);

  const add = () => {
    const next = blankOption();
    setFresh(next.id);
    onChange([...options, next]);
  };

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-2"
      aria-describedby={error ? errorId : undefined}
    >
      <legend className="mb-1.5 text-body-sm font-medium text-ink">
        Options
      </legend>
      {options.map((option, index) => (
        <div key={option.id} className="flex items-center gap-2">
          <Input
            aria-label={`Option ${String(index + 1)}`}
            autoFocus={option.id === fresh}
            aria-invalid={
              error !== undefined && option.label.trim() === ""
                ? true
                : undefined
            }
            value={option.label}
            maxLength={OPTION_MAX}
            onChange={(event) =>
              onChange(
                options.map((entry) =>
                  entry.id === option.id
                    ? { ...entry, label: event.target.value }
                    : entry,
                ),
              )
            }
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing)
                return;
              event.preventDefault();
              if (
                index === options.length - 1 &&
                option.label.trim() !== "" &&
                options.length < OPTIONS_MAX
              )
                add();
            }}
          />
          {options.length > 2 && (
            <IconButton
              type="button"
              label={`Remove option ${String(index + 1)}`}
              size="sm"
              onClick={() =>
                onChange(options.filter((entry) => entry.id !== option.id))
              }
            >
              <X aria-hidden="true" className="size-4" />
            </IconButton>
          )}
        </div>
      ))}
      {error && (
        <p id={errorId} role="alert" className="text-body-sm text-danger-text">
          {error}
        </p>
      )}
      {options.length < OPTIONS_MAX && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 self-start max-sm:h-11"
          onClick={add}
        >
          <Plus aria-hidden="true" className="size-4" />
          Add option
        </Button>
      )}
    </fieldset>
  );
}
