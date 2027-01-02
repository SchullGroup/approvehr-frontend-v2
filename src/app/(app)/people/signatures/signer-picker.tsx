"use client";

import { useState } from "react";
import { Checkbox, Input, SegmentedControl } from "@/components/ui";
import type { SignatureAudience } from "@/lib/api/signatures";
import { useDepartments, type DepartmentNode } from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useDebounced } from "@/lib/use-debounced";

/** Who a document goes to. Names are kept for what is said about them afterwards. */
export type Signers = {
  audience: SignatureAudience;
  departmentIds: string[];
  people: ReadonlyMap<string, string>;
};

/* Named people first: a contract is the common case, and a form that opens on
   "Everybody" is one press from sending it to the whole company. */
export const NOBODY: Signers = {
  audience: "PEOPLE",
  departmentIds: [],
  people: new Map(),
};

export function hasSigners(signers: Signers): boolean {
  if (signers.audience === "EVERYONE") return true;
  return signers.audience === "DEPARTMENTS"
    ? signers.departmentIds.length > 0
    : signers.people.size > 0;
}

/** What the Send button says, so the size of it is read before it is pressed. */
export function sendLabel(signers: Signers): string {
  const count =
    signers.audience === "DEPARTMENTS"
      ? signers.departmentIds.length
      : signers.people.size;
  if (signers.audience === "EVERYONE") return "Send to everybody";
  if (count === 0 || (count === 1 && signers.audience === "PEOPLE"))
    return "Send it";
  const noun = signers.audience === "DEPARTMENTS" ? "department" : "people";
  return `Send to ${String(count)} ${noun}${noun === "department" && count > 1 ? "s" : ""}`;
}

export function SignerPicker({
  value,
  onChange,
}: {
  value: Signers;
  onChange: (next: Signers) => void;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <SegmentedControl<SignatureAudience>
        label="Who signs it"
        options={[
          { value: "PEOPLE", label: "Named people" },
          { value: "DEPARTMENTS", label: "Departments" },
          { value: "EVERYONE", label: "Everybody" },
        ]}
        value={value.audience}
        onChange={(audience) => onChange({ ...value, audience })}
      />
      {value.audience === "PEOPLE" && (
        <PeopleList
          chosen={value.people}
          onChange={(people) => onChange({ ...value, people })}
        />
      )}
      {value.audience === "DEPARTMENTS" && (
        <DepartmentList
          chosen={value.departmentIds}
          onChange={(departmentIds) => onChange({ ...value, departmentIds })}
        />
      )}
    </div>
  );
}

/** As many as the API gives at once. Past it, a search finds the rest. */
const AT_ONCE = 200;

function PeopleList({
  chosen,
  onChange,
}: {
  chosen: ReadonlyMap<string, string>;
  onChange: (next: ReadonlyMap<string, string>) => void;
}) {
  const [typed, setTyped] = useState("");
  const q = useDebounced(typed.trim(), 250);
  const { employees, people, total, loading, error } = useEmployeeDirectory({
    ...(q ? { q } : {}),
    pageSize: AT_ONCE,
  });
  const full = new Map(employees.map((each) => [each.id, each]));
  /* Somebody who has left cannot sign, so is not offered. */
  const shown = people.filter(
    (each) => full.get(each.id)?.status !== "inactive",
  );
  const all = shown.length > 0 && shown.every((each) => chosen.has(each.id));

  const set = (rows: typeof shown, on: boolean) => {
    const next = new Map(chosen);
    for (const row of rows) {
      if (on) next.set(row.id, row.fullName);
      else next.delete(row.id);
    }
    onChange(next);
  };

  return (
    <div className="flex w-full flex-col gap-2">
      <Input
        value={typed}
        placeholder="Search by name or staff number"
        aria-label="Search for people"
        onChange={(event) => setTyped(event.target.value)}
      />
      <div className="flex items-center justify-between gap-3 text-body-sm text-muted">
        <button
          type="button"
          className="text-ink underline-offset-2 hover:underline disabled:text-faint disabled:no-underline"
          disabled={shown.length === 0}
          onClick={() => set(shown, !all)}
        >
          {all ? "Clear" : "Select all"}
        </button>
        <span aria-live="polite">{`${String(chosen.size)} chosen`}</span>
      </div>
      <ul
        aria-label="People"
        className="max-h-64 divide-y divide-line overflow-y-auto border-y border-line"
      >
        {shown.length === 0 ? (
          <li className="py-3 text-body-sm text-muted">
            {loading
              ? "Loading…"
              : error
                ? "The staff list did not load. Try again."
                : q
                  ? `Nobody matches “${q}”.`
                  : "Nobody on the staff list yet."}
          </li>
        ) : (
          shown.map((person) => {
            const access = full.get(person.id)?.access?.state;
            return (
              <li key={person.id} className="py-2.5">
                <Checkbox
                  label={person.fullName}
                  description={[
                    person.jobTitle,
                    access === "NONE" || access === "DISABLED"
                      ? "No sign-in"
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  checked={chosen.has(person.id)}
                  onChange={(event) => set([person], event.target.checked)}
                />
              </li>
            );
          })
        )}
      </ul>
      {total > people.length && shown.length > 0 && (
        <p className="text-body-sm text-muted">
          {`Showing ${String(people.length)} of ${String(total)}. Search to find the rest.`}
        </p>
      )}
    </div>
  );
}

function DepartmentList({
  chosen,
  onChange,
}: {
  chosen: string[];
  onChange: (next: string[]) => void;
}) {
  const { tree, loading } = useDepartments();
  const live = tree.filter((each) => !each.archived);
  if (live.length === 0) {
    return (
      <p className="text-body-sm text-muted">
        {loading ? "Loading…" : "There are no departments yet."}
      </p>
    );
  }
  return (
    <div className="flex max-h-64 w-full flex-col gap-2 overflow-y-auto">
      {live.map((each) => (
        <Department
          key={each.id}
          node={each}
          covered={false}
          chosen={chosen}
          onChange={onChange}
        />
      ))}
    </div>
  );
}

/** A department and the teams in it. Choosing it takes its teams too, so they say so. */
function Department({
  node,
  covered,
  chosen,
  onChange,
}: {
  node: DepartmentNode;
  covered: boolean;
  chosen: string[];
  onChange: (next: string[]) => void;
}) {
  const on = covered || chosen.includes(node.id);
  return (
    <>
      <Checkbox
        label={node.name}
        checked={on}
        disabled={covered}
        onChange={(event) =>
          onChange(
            event.target.checked
              ? [...chosen, node.id]
              : chosen.filter((id) => id !== node.id),
          )
        }
      />
      {node.children.some((each) => !each.archived) && (
        <div className="flex flex-col gap-2 pl-7">
          {node.children
            .filter((each) => !each.archived)
            .map((each) => (
              <Department
                key={each.id}
                node={each}
                covered={on}
                chosen={chosen}
                onChange={onChange}
              />
            ))}
        </div>
      )}
    </>
  );
}
