"use client";

import { useState } from "react";
import {
  Button,
  Checkbox,
  Field,
  Modal,
  Radio,
  Select,
  SkeletonText,
  SuccessMoment,
  Textarea,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  ANONYMITY_LIMIT,
  ANONYMITY_PROMISE,
  ATTRIBUTED_NOTICE,
  type AnswerBody,
  type ApiSurveyQuestion,
} from "@/lib/api/surveys";
import { useSurvey, useSurveyActions } from "@/lib/store/surveys";

/**
 * Answer a survey.
 *
 * ## The promise and its limit are shown together, always
 *
 * `ANONYMITY_PROMISE` says what is guaranteed; `ANONYMITY_LIMIT` says what is
 * not. They render in the same callout and neither appears without the other,
 * because a promise that omits its limit is worse than no promise: people write
 * more honestly under it, and it is the free-text answer — their own words
 * about their own situation — that can still identify them however the database
 * is shaped.
 *
 * The attributed case gets its own sentence rather than an absence. "No
 * anonymity badge" is not a claim anybody reads; *"Your name is recorded
 * against your answers on this one"* is.
 */
export function AnswerDialog({
  surveyId,
  onClose,
}: {
  surveyId: string;
  onClose: () => void;
}) {
  const { survey, loading, error } = useSurvey(surveyId);
  const { respond } = useSurveyActions();

  const [answers, setAnswers] = useState<Record<string, AnswerBody>>({});
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  function set(questionId: string, patch: Omit<AnswerBody, "questionId">) {
    setAnswers((current) => ({
      ...current,
      [questionId]: { questionId, ...patch },
    }));
  }

  /* Required questions, checked here as well as at the API, so somebody is
     told before they press rather than by a 422 after. The API still refuses;
     this is a courtesy, never the guard. */
  const missing = (survey?.questions ?? []).filter(
    (q) => q.required && !answered(answers[q.id]),
  );

  async function submit() {
    if (!survey) return;
    setSaving(true);
    setFailure(null);
    try {
      const result = await respond(survey.id, Object.values(answers));
      setSent(
        result.anonymous
          ? "Your answers were sent without your name on them."
          : "Your answers were sent.",
      );
    } catch (e) {
      setFailure(
        e instanceof ApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : "Something went wrong. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (sent) {
    return (
      <Modal
        open
        onClose={onClose}
        title={survey?.title ?? "Survey"}
        footer={
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        }
      >
        <SuccessMoment title="Thank you" lead={sent} align="center" />
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={survey?.title ?? "Survey"}
      {...(survey?.description ? { description: survey.description } : {})}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!survey || missing.length > 0}
            onClick={() => void submit()}
          >
            Send answers
          </Button>
        </div>
      }
    >
      {loading ? (
        <SkeletonText lines={6} />
      ) : error || !survey ? (
        <p role="alert" className="text-body-sm text-ink">
          {error instanceof ApiError
            ? error.message
            : "This survey did not open. Try again in a moment."}
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          <div>
            <p className="font-medium text-ink">
              {survey.anonymous
                ? "Your name is not recorded against this"
                : "Your name is on this one"}
            </p>
            <p className="mt-1 text-body-sm text-body">
              {survey.anonymous ? (
                <>
                  {ANONYMITY_PROMISE} {ANONYMITY_LIMIT}
                </>
              ) : (
                ATTRIBUTED_NOTICE
              )}
            </p>
          </div>

          {survey.questions.map((question) => (
            <QuestionField
              key={question.id}
              question={question}
              answer={answers[question.id]}
              onChange={(patch) => set(question.id, patch)}
            />
          ))}

          {missing.length > 0 && (
            <p className="text-body-sm text-muted">
              {missing.length}{" "}
              {missing.length === 1
                ? "question still needs"
                : "questions still need"}{" "}
              an answer.
            </p>
          )}

          {failure && (
            <p role="alert" className="text-body-sm text-ink">
              {failure}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Whether anything was actually put in. `0` is not a value any kind here uses. */
function answered(answer: AnswerBody | undefined): boolean {
  if (!answer) return false;
  return (
    answer.scaleValue !== undefined ||
    Boolean(answer.choiceValue) ||
    (answer.choiceValues?.length ?? 0) > 0 ||
    Boolean(answer.textValue?.trim()) ||
    answer.boolValue !== undefined
  );
}

function QuestionField({
  question,
  answer,
  onChange,
}: {
  question: ApiSurveyQuestion;
  answer: AnswerBody | undefined;
  onChange: (patch: Omit<AnswerBody, "questionId">) => void;
}) {
  const options = Array.isArray(question.options)
    ? (question.options as string[])
    : [];

  return (
    <Field
      label={question.prompt}
      required={question.required}
      {...(question.helpText ? { help: question.helpText } : {})}
      {...(question.required ? {} : { optional: true })}
    >
      {question.kind === "SCALE" ? (
        <Select
          value={answer?.scaleValue?.toString() ?? ""}
          onChange={(e) => {
            const value = e.currentTarget.value;
            onChange(value ? { scaleValue: Number(value) } : {});
          }}
        >
          {/* The ends say what they mean (UAT 23 Nov, U45, SELF-25): "1 of 5"
              against "The in-office days suit my team" did not say whether 1
              was agreeing or not. See `scaleLabel`. */}
          <option value="">Choose</option>
          {Array.from({ length: question.scaleMax ?? 5 }, (_, i) => i + 1).map(
            (value) => (
              <option key={value} value={value}>
                {scaleLabel(value, question.scaleMax ?? 5)}
              </option>
            ),
          )}
        </Select>
      ) : question.kind === "YES_NO" ? (
        <div className="flex gap-4">
          <Radio
            name={question.id}
            label="Yes"
            checked={answer?.boolValue === true}
            onChange={() => onChange({ boolValue: true })}
          />
          <Radio
            name={question.id}
            label="No"
            checked={answer?.boolValue === false}
            onChange={() => onChange({ boolValue: false })}
          />
        </div>
      ) : question.kind === "CHOICE" ? (
        <div className="flex flex-col gap-2">
          {options.map((option) => (
            <Radio
              key={option}
              name={question.id}
              label={option}
              checked={answer?.choiceValue === option}
              onChange={() => onChange({ choiceValue: option })}
            />
          ))}
        </div>
      ) : question.kind === "MULTI_CHOICE" ? (
        <div className="flex flex-col gap-2">
          {options.map((option) => {
            const chosen = answer?.choiceValues ?? [];
            return (
              <Checkbox
                key={option}
                label={option}
                checked={chosen.includes(option)}
                onChange={(e) =>
                  onChange({
                    choiceValues: e.currentTarget.checked
                      ? [...chosen, option]
                      : chosen.filter((c) => c !== option),
                  })
                }
              />
            );
          })}
        </div>
      ) : (
        <Textarea
          rows={3}
          value={answer?.textValue ?? ""}
          onChange={(e) => onChange({ textValue: e.currentTarget.value })}
        />
      )}
    </Field>
  );
}

/** The words on a five-point scale, from the lowest to the highest. */
const FIVE_POINT = [
  "Strongly disagree",
  "Disagree",
  "Neither agree nor disagree",
  "Agree",
  "Strongly agree",
] as const;

/**
 * One option on a rating question. A five-point scale is words at every point;
 * any other names its two ends and numbers the points between them, so a 4
 * still says which way it leans.
 */
export function scaleLabel(value: number, max: number): string {
  if (max === FIVE_POINT.length) return `${value} · ${FIVE_POINT[value - 1]}`;
  if (value === 1) return `1 · ${FIVE_POINT[0]}`;
  if (value === max) return `${max} · ${FIVE_POINT[FIVE_POINT.length - 1]}`;
  return `${value} of ${max}`;
}
