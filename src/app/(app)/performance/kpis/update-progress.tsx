"use client";

import { useId, useState } from "react";
import { Button, Field, Input, Modal } from "@/components/ui";
import {
  SuggestButton,
  SuggestionPanel,
} from "@/components/performance/suggestions";
import { ApiError } from "@/lib/api/client";
import {
  formatMeasure,
  isPlainNumber,
  isUnread,
  MEASURE_NUMBER_PROBLEM,
  type ApiKeyResult,
} from "@/lib/api/performance";
import { useTaskSummarySuggestion } from "@/lib/store/ai";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";

type Record = (
  measureId: string,
  value: string,
  note?: string,
) => Promise<unknown>;

type Reading = { value: string; note: string };

const recorded = (measure: ApiKeyResult) =>
  isUnread(measure) ? "" : measure.currentValue;

/** The figure somebody typed, or null when it is the one already recorded. */
const changedTo = (measure: ApiKeyResult, reading: Reading | undefined) => {
  if (!reading) return null;
  const value = reading.value.trim();
  if (value === "") return null;
  return isUnread(measure) || value !== measure.currentValue ? value : null;
};

/**
 * The latest number for each target, all at once and saved together. A target
 * that did not move is left alone, and one that is refused keeps what was typed
 * with the reason under it.
 */
export function UpdateProgressDialog(props: {
  open: boolean;
  goalId: string;
  measures: readonly ApiKeyResult[];
  onClose: () => void;
  onRecord: Record;
  onSaved: () => void;
}) {
  const [seen, setSeen] = useState({ open: props.open, session: 0 });
  if (props.open !== seen.open) {
    setSeen({
      open: props.open,
      session: props.open ? seen.session + 1 : seen.session,
    });
  }
  return <Form key={seen.session} {...props} />;
}

function Form({
  open,
  goalId,
  measures,
  onClose,
  onRecord,
  onSaved,
}: {
  open: boolean;
  goalId: string;
  measures: readonly ApiKeyResult[];
  onClose: () => void;
  onRecord: Record;
  onSaved: () => void;
}) {
  const formId = useId();
  const [readings, setReadings] = useState<{ [id: string]: Reading }>({});
  const [problems, setProblems] = useState<{ [id: string]: string }>({});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const changed = measures.flatMap((measure) => {
      const value = changedTo(measure, readings[measure.id]);
      return value === null ? [] : [{ measure, value }];
    });
    const found: { [id: string]: string } = {};
    for (const { measure, value } of changed) {
      if (!isPlainNumber(value)) found[measure.id] = MEASURE_NUMBER_PROBLEM;
    }
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    if (changed.length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    let saved = 0;
    for (const { measure, value } of changed) {
      try {
        await onRecord(
          measure.id,
          value,
          readings[measure.id]?.note.trim() || undefined,
        );
        saved += 1;
      } catch (error) {
        found[measure.id] =
          error instanceof ApiError
            ? (error.messageFor("currentValue") ?? error.message)
            : "Could not save that number. Try again.";
      }
    }
    setSaving(false);
    if (saved > 0) onSaved();
    if (Object.keys(found).length > 0) setProblems(found);
    else onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Update progress"
      size="sm"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={saving}
          >
            Save
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {measures.map((measure) => (
          <ReadingField
            key={measure.id}
            goalId={goalId}
            measure={measure}
            reading={
              readings[measure.id] ?? { value: recorded(measure), note: "" }
            }
            changed={changedTo(measure, readings[measure.id]) !== null}
            problem={problems[measure.id]}
            onChange={(reading) => {
              setReadings((was) => ({ ...was, [measure.id]: reading }));
              setProblems((was) => ({ ...was, [measure.id]: "" }));
            }}
          />
        ))}
      </form>
    </Modal>
  );
}

function ReadingField({
  goalId,
  measure,
  reading,
  changed,
  problem,
  onChange,
}: {
  goalId: string;
  measure: ApiKeyResult;
  reading: Reading;
  changed: boolean;
  problem: string | undefined;
  onChange: (reading: Reading) => void;
}) {
  const timeZone = useOrgTimezone();
  const summary = useTaskSummarySuggestion();
  const unit = measure.unit?.trim();
  const last =
    !isUnread(measure) && measure.lastReadAt
      ? `, last updated ${formatDateShort(measure.lastReadAt, timeZone)}`
      : "";

  return (
    <div className="flex flex-col gap-3">
      <Field label={measure.label} {...(problem ? { error: problem } : {})}>
        <Input
          inputMode="decimal"
          autoComplete="off"
          value={reading.value}
          {...(unit ? { suffix: unit } : {})}
          onChange={(event) =>
            onChange({ ...reading, value: event.target.value })
          }
        />
      </Field>
      <p className="-mt-1.5 text-meta text-muted">
        {measure.lowerIsBetter ? "Bring it down to" : "Target"}{" "}
        {formatMeasure(measure.targetValue, measure.unit)}
        {last}
      </p>
      {changed && (
        <div className="flex flex-col gap-1.5">
          <Input
            aria-label={`What moved ${measure.label}`}
            placeholder="What moved it?"
            value={reading.note}
            onChange={(event) =>
              onChange({ ...reading, note: event.target.value })
            }
          />
          {/* Written up from what they typed, so only once there is something. */}
          {reading.note.trim().length >= 10 && (
            <span className="self-start">
              <SuggestButton
                plain
                loading={summary.loading}
                label="Write this up for me"
                onClick={() =>
                  void summary.ask({ goalId, headline: reading.note.trim() })
                }
              />
            </span>
          )}
          <SuggestionPanel
            compact
            state={summary}
            onDismiss={summary.clear}
            useLabel="Use this"
            onUse={(suggestion) =>
              onChange({
                ...reading,
                note: suggestion.detail || suggestion.title,
              })
            }
          />
        </div>
      )}
    </div>
  );
}
