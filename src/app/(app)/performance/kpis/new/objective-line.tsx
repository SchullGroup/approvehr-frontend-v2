"use client";

import { forwardRef, useState } from "react";
import { X } from "lucide-react";
import {
  Field,
  FieldRow,
  IconButton,
  Input,
  Select,
  Textarea,
} from "@/components/ui";
import type {
  ObjectiveDraft,
  StepProblems,
  TargetEdit,
} from "@/lib/performance/objective-wizard";
import { WizardLink } from "@/components/performance/wizard-shell";

/** What one line of the form holds. The rest of a draft is asked once, below. */
export type LineProblems = Pick<StepProblems, "title" | "label" | "value">;

/**
 * One objective: its title, and its target when somebody has one to hand.
 * Enter goes to a new line and pasting a list makes one line for each, so ten
 * objectives are ten lines and not ten forms.
 */
export const ObjectiveLine = forwardRef<
  HTMLInputElement,
  {
    n: number;
    line: ObjectiveDraft;
    problems: LineProblems;
    /** Already written: nothing left to change here. */
    saved: boolean;
    only: boolean;
    /** The example shown in an empty box; only the first line has one. */
    example: boolean;
    onChange: (patch: Partial<ObjectiveDraft>) => void;
    onEnter: () => void;
    onPasteList: (titles: string[]) => void;
    onRemove: () => void;
  }
>(function ObjectiveLine(
  {
    n,
    line,
    problems,
    saved,
    only,
    example,
    onChange,
    onEnter,
    onPasteList,
    onRemove,
  },
  ref,
) {
  const [detailed, setDetailed] = useState(line.description.trim() !== "");
  const targeted = line.target === "NUMBER" || line.target === "DONE";
  const started = line.title.trim() !== "";
  const label = only ? "Objective" : `Objective ${String(n)}`;

  return (
    <li className="flex flex-col gap-2">
      <div className="flex items-start gap-2">
        <Field
          label={label}
          hideLabel
          className="flex-1"
          {...(problems.title ? { error: problems.title } : {})}
        >
          <Input
            ref={ref}
            value={line.title}
            disabled={saved}
            autoComplete="off"
            {...(example
              ? { placeholder: "Fill the two Lagos engineering roles" }
              : {})}
            onChange={(event) => onChange({ title: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                onEnter();
              }
              if (event.key === "Backspace" && line.title === "" && !only) {
                event.preventDefault();
                onRemove();
              }
            }}
            onPaste={(event) => {
              const titles = listOf(event.clipboardData.getData("text"));
              if (titles.length < 2) return;
              event.preventDefault();
              onPasteList(titles);
            }}
          />
        </Field>
        {!only && !saved && (
          <IconButton
            type="button"
            label={`Remove objective ${String(n)}`}
            onClick={onRemove}
          >
            <X aria-hidden="true" className="size-4" />
          </IconButton>
        )}
      </div>

      {targeted && (
        <TargetFields
          target={{ ...line, kind: line.target === "DONE" ? "DONE" : "NUMBER" }}
          problems={{
            ...(problems.label ? { label: problems.label } : {}),
            ...(problems.value ? { target: problems.value } : {}),
          }}
          disabled={saved}
          onKind={(kind) => onChange({ target: kind })}
          onChange={onChange}
          onRemove={() =>
            onChange({
              target: null,
              label: "",
              start: "0",
              value: "",
              unit: "",
            })
          }
        />
      )}
      {detailed && (
        <Field label="Detail">
          <Textarea
            rows={2}
            disabled={saved}
            value={line.description}
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </Field>
      )}
      {(started || problems.title) && !saved && (!targeted || !detailed) && (
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {!targeted && (
            <WizardLink onClick={() => onChange({ target: "NUMBER" })}>
              Add a target
            </WizardLink>
          )}
          {!detailed && (
            <WizardLink onClick={() => setDetailed(true)}>
              Add detail
            </WizardLink>
          )}
        </div>
      )}
    </li>
  );
});

/** A target to reach, or something that is done or not done. */
export function TargetFields({
  target,
  problems,
  disabled = false,
  onKind,
  onChange,
  onRemove,
}: {
  target: Pick<TargetEdit, "kind" | "label" | "start" | "value" | "unit">;
  problems: { label?: string; target?: string } | undefined;
  disabled?: boolean;
  /** Left out for a target that already exists: its kind is settled. */
  onKind?: (kind: "NUMBER" | "DONE") => void;
  onChange: (
    patch: Partial<Pick<TargetEdit, "label" | "start" | "value" | "unit">>,
  ) => void;
  onRemove?: () => void;
}) {
  const done = target.kind === "DONE";
  return (
    <div className="flex flex-col gap-3 border-l-2 border-line py-1 pl-4">
      <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
        {onKind && (
          <Field label="Target">
            <Select
              value={target.kind}
              disabled={disabled}
              onChange={(event) =>
                onKind(event.target.value as "NUMBER" | "DONE")
              }
            >
              <option value="NUMBER">A number to reach</option>
              <option value="DONE">Done or not done</option>
            </Select>
          </Field>
        )}
        <Field
          label={done ? "What does done mean?" : "What is counted?"}
          {...(onKind ? {} : { className: "sm:col-span-2" })}
          {...(problems?.label ? { error: problems.label } : {})}
        >
          <Input
            value={target.label}
            disabled={disabled}
            placeholder={done ? "Both engineers hired" : "Offers accepted"}
            onChange={(event) => onChange({ label: event.target.value })}
          />
        </Field>
      </div>
      {!done && (
        <FieldRow cols={3} phone="pair" className="sm:max-w-md">
          <Field label="From">
            <Input
              inputMode="decimal"
              value={target.start}
              disabled={disabled}
              onChange={(event) => onChange({ start: event.target.value })}
            />
          </Field>
          <Field label="To">
            <Input
              inputMode="decimal"
              value={target.value}
              disabled={disabled}
              {...(problems?.target ? { "aria-invalid": true } : {})}
              onChange={(event) => onChange({ value: event.target.value })}
            />
          </Field>
          <Field label="Unit">
            <Input
              value={target.unit}
              disabled={disabled}
              placeholder="₦, %, days"
              onChange={(event) => onChange({ unit: event.target.value })}
            />
          </Field>
        </FieldRow>
      )}
      {!done && problems?.target && (
        <p role="alert" className="text-body-sm text-danger-text">
          {problems.target}
        </p>
      )}
      {onRemove && !disabled && (
        <div>
          <WizardLink onClick={onRemove}>Remove the target</WizardLink>
        </div>
      )}
    </div>
  );
}

/** The lines of a pasted list, without the bullets and numbers in front. */
export function listOf(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, "").trim())
    .filter((line) => line !== "");
}
