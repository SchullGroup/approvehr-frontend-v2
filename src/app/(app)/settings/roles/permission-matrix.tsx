"use client";

import { useMemo } from "react";
import { Checkbox, Select } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import type { Catalogue, MatrixCell, MatrixRow } from "@/lib/api/permissions";
import {
  hasPermission,
  type PermissionAction,
  type PermissionKey,
  type PermissionSet,
} from "@/lib/permissions";

/**
 * What a role can do, as a list of areas with the acts of each beside it.
 *
 * ## An act an area does not have is absent, not off
 *
 * `cells` only carries the squares that exist, so nothing renders for the rest.
 * An unticked box says "you could turn this on", and there is no turning on
 * *delete a payroll run*.
 *
 * ## Scope is one choice, not three checkboxes
 *
 * Where an act has scopes, the permissions behind it are not independent grants:
 * `VIEW_EQUIPMENT_ALL` already implies the department and own tiers on the server
 * (`SCOPE_IMPLIES`). Separate boxes would let somebody tick a combination that
 * means nothing. So it is one list with **No** first: how far this reaches, or not
 * at all. A role that stores several tiers reads as the widest, which is what it
 * can really do.
 *
 * ## The escalation guard is on the control
 *
 * Nobody may hand out a permission they do not hold themselves, or "Manage
 * access" quietly equals every permission. Blocked only in the granting
 * direction: taking access away is not escalation, and the API does not gate it
 * either. The API refuses the same thing if this is ever out of date.
 */

export function PermissionMatrix({
  catalogue,
  draft,
  setDraft,
  held,
  readOnly,
}: {
  catalogue: Catalogue;
  draft: PermissionKey[];
  setDraft: (next: PermissionKey[]) => void;
  /** What the person editing holds. Drives the escalation guard. */
  held: PermissionSet;
  readOnly: boolean;
}) {
  /**
   * Which separation-of-duties note to hang under which module.
   *
   * The flat editor hangs a rule's note under the later of its two switches.
   * Here the two can sit in different modules — preparing payroll and editing
   * people, for one of the seeded rules — so the note goes on the module
   * holding the later permission, which is the block the reader most recently
   * touched.
   */
  const notes = useMemo(() => {
    const order = catalogue.permissions.map((entry) => entry.key);
    const moduleOf = new Map(
      catalogue.permissions.map((entry) => [entry.key, entry.module]),
    );
    const map = new Map<string, string[]>();
    for (const rule of catalogue.separationOfDuties) {
      if (!rule.permissions.every((key) => draft.includes(key))) continue;
      const anchor = [...rule.permissions].sort(
        (a, b) => order.indexOf(b) - order.indexOf(a),
      )[0];
      if (!anchor) continue;
      const moduleKey = moduleOf.get(anchor);
      if (!moduleKey) continue;
      map.set(moduleKey, [...(map.get(moduleKey) ?? []), rule.message]);
    }
    return map;
  }, [catalogue, draft]);

  const sections = catalogue.sections
    .map((section) => ({
      title: section.title,
      rows: catalogue.matrix.rows.filter(
        (row) =>
          row.section === section.key && Object.keys(row.cells).length > 0,
      ),
    }))
    .filter((section) => section.rows.length > 0);

  return (
    <div className="flex flex-col gap-8">
      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <h3 className="text-body-md font-semibold text-ink">
            {section.title}
          </h3>
          <div className="flex flex-col divide-y divide-line border-y border-line">
            {section.rows.map((row) => (
              <ModuleBlock
                key={row.key}
                row={row}
                columns={catalogue.matrix.columns}
                draft={draft}
                setDraft={setDraft}
                held={held}
                readOnly={readOnly}
                notes={notes.get(row.key) ?? []}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ModuleBlock({
  row,
  columns,
  draft,
  setDraft,
  held,
  readOnly,
  notes,
}: {
  row: MatrixRow;
  columns: { key: PermissionAction; title: string }[];
  draft: PermissionKey[];
  setDraft: (next: PermissionKey[]) => void;
  held: PermissionSet;
  readOnly: boolean;
  notes: string[];
}) {
  /* Column order, so two areas with the same acts read the same way down the
     page rather than in whatever order the object happened to be built. */
  const present = columns.filter(
    (column) => row.cells[column.key] !== undefined,
  );

  return (
    <div
      role="group"
      aria-label={row.title}
      className="grid gap-x-6 gap-y-3 py-3.5 sm:grid-cols-[10rem_1fr]"
    >
      <p className="text-body-sm font-medium text-ink">{row.title}</p>
      <div className="flex min-w-0 flex-col gap-3">
        {present.map((column) => (
          <Square
            key={column.key}
            title={column.title}
            cell={row.cells[column.key]!}
            draft={draft}
            setDraft={setDraft}
            held={held}
            readOnly={readOnly}
          />
        ))}
        {notes.map((note) => (
          <p key={note} role="status" className="text-body-sm text-muted">
            {note}
          </p>
        ))}
      </div>
    </div>
  );
}

const NOT_YOURS = "You do not hold this, so you cannot give it out.";

function Square({
  title,
  cell,
  draft,
  setDraft,
  held,
  readOnly,
}: {
  title: string;
  cell: MatrixCell;
  draft: PermissionKey[];
  setDraft: (next: PermissionKey[]) => void;
  held: PermissionSet;
  readOnly: boolean;
}) {
  if (cell.kind === "one") {
    const on = draft.includes(cell.permission);
    /* Blocked only in the granting direction. */
    const blocked = !on && !hasPermission(held, cell.permission);
    const about = cell.sensitive
      ? `Handle with care. ${cell.description}`
      : cell.description;
    return (
      <div className="flex items-start gap-1.5">
        <Checkbox
          checked={on}
          disabled={readOnly || blocked}
          onChange={(e) =>
            setDraft(
              e.target.checked
                ? [...draft, cell.permission]
                : draft.filter((key) => key !== cell.permission),
            )
          }
          label={cell.label}
          {...(blocked ? { description: NOT_YOURS } : {})}
        />
        <InfoTooltip text={about} label={`${cell.label}: ${about}`} />
      </div>
    );
  }

  /* Scoped: exactly one of No / …widening tiers. Choosing a tier stores that one
     permission and clears the others in the group: the narrower ones are implied
     by the wider on the server, so storing them too would be two records of one
     decision. The widest held is the one shown. */
  const chosen = [...cell.scopes]
    .reverse()
    .find((scope) => draft.includes(scope.permission));
  const groupKeys = cell.scopes.map((scope) => scope.permission);
  const withoutGroup = () => draft.filter((key) => !groupKeys.includes(key));
  const beyondYou = cell.scopes.filter(
    (scope) =>
      scope.permission !== chosen?.permission &&
      !hasPermission(held, scope.permission),
  );

  return (
    <label className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body-sm text-ink">
      <span className="min-w-20">{title}</span>
      <Select
        value={chosen?.permission ?? ""}
        disabled={readOnly}
        className="w-auto min-w-44"
        onChange={(event) => {
          const next = cell.scopes.find(
            (scope) => scope.permission === event.target.value,
          );
          setDraft(
            next ? [...withoutGroup(), next.permission] : withoutGroup(),
          );
        }}
      >
        <option value="">No</option>
        {cell.scopes.map((scope) => (
          <option
            key={scope.permission}
            value={scope.permission}
            disabled={beyondYou.includes(scope)}
          >
            {scope.title}
          </option>
        ))}
      </Select>
      {beyondYou.length > 0 && !readOnly && (
        <span className="text-muted">
          You can only give out what you hold yourself.
        </span>
      )}
    </label>
  );
}
