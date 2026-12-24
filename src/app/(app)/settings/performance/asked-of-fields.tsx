"use client";

import { Checkbox, FieldSet, Radio } from "@/components/ui";
import type {
  AudienceChoice,
  DepartmentChoice,
} from "@/lib/performance/section-audience";

const WHO: readonly { value: AudienceChoice; label: string }[] = [
  { value: "both", label: "The employee and their manager" },
  { value: "person", label: "The employee only" },
  { value: "manager", label: "The manager only" },
];

/**
 * Who is asked about a section or a competency. A competency can narrow its section and
 * never widen it, so what its section does not allow stays in sight, shut, with the reason.
 */
export function WhoField({
  value,
  open,
  reason = null,
  onChange,
}: {
  value: AudienceChoice | null;
  /** The choices that may be made. Absent is all of them. */
  open?: readonly AudienceChoice[];
  reason?: string | null;
  onChange: (value: AudienceChoice) => void;
}) {
  return (
    <FieldSet legend="Who is asked">
      <div className="flex flex-col gap-2.5">
        {WHO.map((one) => (
          <Radio
            key={one.value}
            name="asked-of"
            label={one.label}
            checked={value === one.value}
            disabled={open !== undefined && !open.includes(one.value)}
            onChange={() => onChange(one.value)}
          />
        ))}
        {reason && <p className="text-body-sm text-muted">{reason}</p>}
      </div>
    </FieldSet>
  );
}

/**
 * Which departments are asked. None ticked is all of them. One that is on the list and is
 * no longer offered stays shown and ticked, so saving never drops it unseen.
 */
export function DepartmentsField({
  ticked,
  offered,
  known,
  all,
  reason = null,
  onChange,
}: {
  ticked: readonly string[];
  offered: readonly DepartmentChoice[];
  /** The company's own list, to name one that is no longer offered. */
  known: readonly DepartmentChoice[];
  /** The box that means no limit. */
  all: string;
  reason?: string | null;
  onChange: (ids: readonly string[]) => void;
}) {
  const stray = ticked
    .filter((id) => !offered.some((one) => one.id === id))
    .map((id) => ({
      id,
      name:
        known.find((one) => one.id === id)?.name ??
        "A department that is not listed",
    }));
  return (
    <FieldSet legend="Departments">
      <div className="flex flex-col gap-2.5">
        <Checkbox
          label={all}
          checked={ticked.length === 0}
          onChange={(event) => event.target.checked && onChange([])}
        />
        {[...offered, ...stray].map((one) => (
          <Checkbox
            key={one.id}
            label={one.name}
            checked={ticked.includes(one.id)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...ticked, one.id]
                  : ticked.filter((id) => id !== one.id),
              )
            }
          />
        ))}
        {reason && <p className="text-body-sm text-muted">{reason}</p>}
      </div>
    </FieldSet>
  );
}
