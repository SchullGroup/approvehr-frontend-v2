"use client";

import { useState } from "react";
import { Field, Input, Select, Switch } from "@/components/ui";
import type {
  ApiCompetency,
  ApiSection,
  UpdateCompetencyBody,
} from "@/lib/api/performance";
import {
  ALL_DEPARTMENTS,
  MANAGERS_ONLY_MEANING,
  allowedUnder,
  audienceChoiceOf,
  audienceOf,
  departmentScopeOf,
  limitedBy,
  limitedByDepartments,
  offeredDepartments,
  sameDepartments,
  type DepartmentChoice,
} from "@/lib/performance/section-audience";
import { DepartmentsField, WhoField } from "./asked-of-fields";
import { SettingDialog } from "./setting-dialog";

/**
 * One competency on one short form: its name, the section it is in, and who is asked
 * about it. The same form adds one to a section and edits one there already.
 *
 * A competency can narrow its section and never widen it. What its section does not allow
 * is shut, with the reason, and the choices follow the section picked here: moved under a
 * section that asks fewer people, it is asked of whom that section asks.
 *
 * Only what changed is sent, in one request, and a new one says only what is not its
 * section's own. A server one deploy behind sends no audience and no departments: absent
 * is not "everybody", so each is left off the form where it is absent.
 */
export function CompetencyDialog({
  open,
  competency,
  startsIn,
  sections,
  departments,
  onClose,
  onSave,
}: {
  open: boolean;
  /** Null to add one. */
  competency: ApiCompetency | null;
  /** The section it is in, or is being added to. */
  startsIn: string | null;
  sections: readonly ApiSection[];
  /** The company's live departments. Null while they are not in. */
  departments: readonly DepartmentChoice[] | null;
  onClose: () => void;
  onSave: (body: UpdateCompetencyBody) => Promise<unknown>;
}) {
  const [name, setName] = useState(competency?.name ?? "");
  const [sectionId, setSectionId] = useState(startsIn);
  const [marked, setMarked] = useState(false);
  const short = name.trim().length < 2;

  const section = sections.find((one) => one.id === sectionId) ?? null;
  const parent = section ? audienceChoiceOf(section.askedOf) : null;

  /* A new one starts as its section is. */
  const was = competency ? audienceChoiceOf(competency.askedOf) : parent;
  const [picked, setPicked] = useState(was);
  const moved = sectionId !== startsIn;
  const allowed = allowedUnder(parent);
  const who =
    moved && picked !== null && !allowed.includes(picked) ? parent : picked;

  const only = competency ? competency.managersOnly : section?.managersOnly;
  const [managersOnly, setManagersOnly] = useState(
    competency?.managersOnly ?? false,
  );
  /* Under a section that is only for people who lead others, it can say nothing else. */
  const asksOnly =
    only !== undefined && (managersOnly || section?.managersOnly !== true);

  const scope = departmentScopeOf(
    competency ? competency.departmentIds : section?.departmentIds && [],
  );
  const [ticked, setTicked] = useState<readonly string[]>(scope ?? []);
  const limit = section
    ? limitedByDepartments(section.name, section.departmentIds, departments)
    : null;

  const body: UpdateCompetencyBody = {};
  if (name.trim() !== competency?.name) body.name = name.trim();
  if (moved || !competency) body.sectionId = sectionId;
  if (who !== null && who !== was) body.askedOf = audienceOf(who);
  if (
    only !== undefined &&
    managersOnly !== (competency?.managersOnly ?? false)
  )
    body.managersOnly = managersOnly;
  if (scope !== null && !sameDepartments(ticked, scope))
    body.departmentIds = [...ticked];

  return (
    <SettingDialog
      open={open}
      onClose={onClose}
      title={
        competency
          ? "Edit competency"
          : `Add to ${section?.name ?? "the section"}`
      }
      applies="Periods that have already started keep the competencies they started with."
      subject="the competency"
      {...(competency ? {} : { saveLabel: "Add competency" })}
      check={() => {
        setMarked(short);
        return !short;
      }}
      save={() => (Object.keys(body).length === 0 ? null : onSave(body))}
    >
      <Field
        label="Name"
        {...(marked && short ? { error: "Give the competency a name." } : {})}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      {competency && (
        <div className="flex flex-col gap-1.5">
          <Field label="Section">
            <Select
              value={sectionId ?? ""}
              onChange={(event) => setSectionId(event.target.value || null)}
            >
              {sections.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
              <option value="">No section</option>
            </Select>
          </Field>
          {sectionId === null && (
            <p className="text-body-sm text-muted">
              With no section it counts towards no part of the score.
            </p>
          )}
        </div>
      )}
      {was !== null && (
        <WhoField
          value={who}
          open={allowed}
          reason={section ? limitedBy(section.name, parent) : null}
          onChange={setPicked}
        />
      )}
      {asksOnly && (
        <Switch
          label="Only for people who lead others"
          help={MANAGERS_ONLY_MEANING}
          checked={managersOnly}
          onChange={(event) => setManagersOnly(event.target.checked)}
        />
      )}
      {scope !== null && departments !== null && (
        <DepartmentsField
          ticked={ticked}
          offered={offeredDepartments(departments, section?.departmentIds)}
          known={departments}
          all={limit === null ? ALL_DEPARTMENTS : "All of the section's"}
          reason={limit}
          onChange={setTicked}
        />
      )}
    </SettingDialog>
  );
}
