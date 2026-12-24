"use client";

import { useState } from "react";
import {
  Checkbox,
  Field,
  FieldSet,
  Input,
  Radio,
  Switch,
} from "@/components/ui";
import type { ApiSection, SectionBody } from "@/lib/api/performance";
import {
  ALL_DEPARTMENTS,
  MANAGERS_ONLY_MEANING,
  audienceChoiceOf,
  audienceOf,
  departmentScopeOf,
  sameDepartments,
  type AudienceChoice,
  type DepartmentChoice,
} from "@/lib/performance/section-audience";
import { SettingDialog } from "./setting-dialog";

const WHO: readonly { value: AudienceChoice; label: string }[] = [
  { value: "both", label: "The employee and their manager" },
  { value: "person", label: "The employee only" },
  { value: "manager", label: "The manager only" },
];

/**
 * One section on one short form: its name, who is asked about it, and in which
 * departments.
 *
 * Only what changed is sent, so a change to one never rewrites another. What is
 * allowed is the server's: a section narrowed under a competency that is wider is
 * refused in its own sentence, beside Save, and what was chosen stays.
 *
 * A server one deploy behind sends no audience, no managers only and no departments.
 * Absent is not "everybody", so each is left off the form where it is absent.
 */
export function SectionDialog({
  open,
  section,
  departments,
  onClose,
  onSave,
}: {
  open: boolean;
  section: ApiSection;
  /** The company's live departments. Null while they are not in. */
  departments: readonly DepartmentChoice[] | null;
  onClose: () => void;
  onSave: (body: SectionBody) => Promise<unknown>;
}) {
  const asked = audienceChoiceOf(section.askedOf);
  const scope = departmentScopeOf(section.departmentIds);
  const [name, setName] = useState(section.name);
  const [who, setWho] = useState(asked);
  const [managersOnly, setManagersOnly] = useState(section.managersOnly);
  const [ticked, setTicked] = useState<readonly string[]>(scope ?? []);
  const [marked, setMarked] = useState(false);
  const short = name.trim().length < 2;

  const body: SectionBody = {};
  if (name.trim() !== section.name) body.name = name.trim();
  if (who !== null && who !== asked) body.askedOf = audienceOf(who);
  if (managersOnly !== undefined && managersOnly !== section.managersOnly)
    body.managersOnly = managersOnly;
  if (scope !== null && !sameDepartments(ticked, scope))
    body.departmentIds = [...ticked];

  /* On the list already but no longer in the company's: it stays shown and ticked, so
     saving never drops it unseen. */
  const stray = (scope ?? []).filter(
    (id) => !(departments ?? []).some((one) => one.id === id),
  );
  const box = (id: string, label: string) => (
    <Checkbox
      key={id}
      label={label}
      checked={ticked.includes(id)}
      onChange={(event) =>
        setTicked(
          event.target.checked
            ? [...ticked, id]
            : ticked.filter((one) => one !== id),
        )
      }
    />
  );

  return (
    <SettingDialog
      open={open}
      onClose={onClose}
      title="Edit section"
      applies="Periods that have already started keep the sections they started with."
      check={() => {
        setMarked(short);
        return !short;
      }}
      save={() => (Object.keys(body).length === 0 ? null : onSave(body))}
    >
      <Field
        label="Name"
        {...(marked && short ? { error: "Give the section a name." } : {})}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      {asked !== null && (
        <FieldSet legend="Who is asked">
          <div className="flex flex-col gap-2.5">
            {WHO.map((one) => (
              <Radio
                key={one.value}
                name="section-who"
                label={one.label}
                checked={who === one.value}
                onChange={() => setWho(one.value)}
              />
            ))}
          </div>
        </FieldSet>
      )}
      {managersOnly !== undefined && (
        <Switch
          label="Only for people who lead others"
          help={MANAGERS_ONLY_MEANING}
          checked={managersOnly}
          onChange={(event) => setManagersOnly(event.target.checked)}
        />
      )}
      {scope !== null && departments !== null && (
        <FieldSet legend="Departments">
          <div className="flex flex-col gap-2.5">
            <Checkbox
              label={ALL_DEPARTMENTS}
              checked={ticked.length === 0}
              onChange={(event) => event.target.checked && setTicked([])}
            />
            {departments.map((one) => box(one.id, one.name))}
            {stray.map((id) => box(id, "A department that is not listed"))}
          </div>
        </FieldSet>
      )}
    </SettingDialog>
  );
}
