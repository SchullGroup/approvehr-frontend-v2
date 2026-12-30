"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Disclosure,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { DepartmentField } from "@/components/projects/department-field";
import { PersonPicker } from "@/components/projects/person";
import { ColorChoice } from "@/components/projects/program-parts";
import type { Program } from "@/lib/projects/programs";
import { LEVEL_LABEL, NEW_PROGRAM, PROGRAM } from "@/lib/projects/terms";
import { PROJECT_COLORS } from "@/lib/projects/types";
import { useDepartments } from "@/lib/store/departments";
import { useProgramActions } from "@/lib/store/programs";
import { usePeople, useProjectActor } from "@/lib/store/project-session";

type Seed = "none" | "READ" | "WRITE";

type Draft = {
  name: string;
  description: string;
  color: string;
  leadId: string;
  departmentId: string;
  seed: Seed;
};

const draftOf = (program: Program | undefined, leadId: string): Draft => ({
  name: program?.name ?? "",
  description: program?.description ?? "",
  color: program?.color ?? PROJECT_COLORS[0],
  leadId: program?.leadId ?? leadId,
  departmentId: program?.departmentId ?? "",
  seed: "none",
});

/**
 * A program's details: its name, who leads it and its department, with the
 * description and the colour under More. The same dialog makes one and edits
 * one, so there is one form to know and no settings page.
 *
 * The department link grants nothing by itself. When making one, its people can
 * be let in at once, at one level; people who join the department later are not
 * added, and the form says so beside the choice that does it. The creator leads
 * it unless somebody else is chosen.
 *
 * A name somebody else has (409) is said on the name, anything else beside the
 * button.
 */
export function ProgramDialog({
  open,
  onClose,
  program,
}: {
  open: boolean;
  onClose: () => void;
  /** The one being edited. Left out to make a new one. */
  program?: Program;
}) {
  const router = useRouter();
  const toast = useToast();
  const actions = useProgramActions();
  const people = usePeople();
  const actor = useProjectActor();
  const departments = useDepartments();
  const [justAdded, setJustAdded] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);

  const me = actor.employeeId ?? "";
  const [draft, setDraft] = useState<Draft>(() => draftOf(program, me));
  const [wasOpen, setWasOpen] = useState(open);
  const [busy, setBusy] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>();
  const [leadError, setLeadError] = useState<string | undefined>();
  const [departmentError, setDepartmentError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);

  /* It starts again each time it opens, from the saved program or from blank. */
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(draftOf(program, me));
      setBusy(false);
      setNameError(undefined);
      setLeadError(undefined);
      setDepartmentError(undefined);
      setFailure(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => nameRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  const live = departments.flat.filter((d) => !d.archived);
  /* A department added from the field below is chosen at once, before this
     dialog's own list has reloaded and heard of it; it is used from here until
     then. One archived since it was linked keeps its name. */
  const department: { id: string; name: string } | undefined =
    live.find((d) => d.id === draft.departmentId) ??
    (justAdded?.id === draft.departmentId ? justAdded : undefined) ??
    (program?.departmentId && program.departmentId === draft.departmentId
      ? { id: program.departmentId, name: program.departmentName ?? "" }
      : undefined);
  const inDepartment = department
    ? people.people.filter((p) =>
        p.departmentId
          ? p.departmentId === department.id
          : p.department === department.name,
      )
    : [];
  const others = inDepartment.filter(
    (p) => p.id !== (draft.leadId || actor.employeeId),
  );

  /** Puts a refusal where it belongs: on the name, or beside the button. */
  function refused(message: string, error: unknown) {
    const own =
      error instanceof ApiError
        ? (error.messageFor("name") ??
          (error.status === 409 ? message : undefined))
        : /already called/i.test(message)
          ? message
          : undefined;
    if (own) setNameError(own);
    else setFailure(message);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = draft.name.trim();
    const nameProblem =
      name.length < 2 ? `Give the ${PROGRAM.one} a name.` : undefined;
    const leadProblem = !draft.leadId ? "Choose who will lead it." : undefined;
    setNameError(nameProblem);
    setLeadError(leadProblem);
    /* A program made before every one had a department can still be edited. */
    const departmentProblem =
      department || (program && !program.departmentId)
        ? undefined
        : "Choose a department.";
    setDepartmentError(departmentProblem);
    if (nameProblem || leadProblem || departmentProblem) return;

    setBusy(true);
    setFailure(null);
    if (program) await save(program, name, department);
    else if (department) await make(name, department);
    setBusy(false);
  }

  /* Nothing is said when it works: the page behind already reads the new way. */
  async function save(
    was: Program,
    name: string,
    chosen: { id: string; name: string } | undefined,
  ) {
    const description = draft.description.trim();
    const patch = {
      ...(name !== was.name ? { name } : {}),
      ...(description !== was.description ? { description } : {}),
      ...(draft.color.toLowerCase() !== was.color.toLowerCase()
        ? { color: draft.color }
        : {}),
      ...(chosen && chosen.id !== (was.departmentId ?? "")
        ? { departmentId: chosen.id, departmentName: chosen.name }
        : {}),
      ...(draft.leadId !== was.leadId ? { leadId: draft.leadId } : {}),
    };
    if (Object.keys(patch).length > 0) {
      const result = await actions.updateProgram(was, patch, { quiet: true });
      if (!result.ok) {
        refused(result.message, result.error);
        return;
      }
    }
    onClose();
  }

  async function make(name: string, chosen: { id: string; name: string }) {
    const created = await actions.createProgram(
      {
        name,
        description: draft.description,
        color: draft.color,
        leadId: draft.leadId,
        departmentId: chosen.id,
        departmentName: chosen.name,
      },
      { quiet: true },
    );
    if (!created.ok) {
      refused(created.message, created.error);
      return;
    }
    if (draft.seed !== "none") {
      const seeded = await actions.addDepartment(
        { id: created.value.id, name },
        chosen,
        draft.seed,
        others.map((p) => p.id),
        { quiet: true },
      );
      /* The program is made and opens; only this part has to be said. */
      if (!seeded.ok) {
        toast.push({
          tone: "warning",
          title: `${chosen.name} was not given access`,
          detail: seeded.message,
        });
      }
    }
    onClose();
    router.push(`/projects/programs/${created.value.id}`);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={program ? `Edit ${program.name}` : NEW_PROGRAM}
      size="md"
      footer={
        <>
          {failure && (
            <p role="alert" className="mr-auto text-body-sm text-ink">
              {failure}
            </p>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="accent" loading={busy}>
            {program ? "Save" : `Create ${PROGRAM.one}`}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <Field
          label="Name"
          required
          {...(nameError ? { error: nameError } : {})}
        >
          <Input
            ref={nameRef}
            value={draft.name}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => {
              setDraft((d) => ({ ...d, name: event.target.value }));
              if (nameError) setNameError(undefined);
            }}
          />
        </Field>

        <Field
          label="Lead"
          required
          help="They choose who has access, and manage its projects."
          {...(leadError ? { error: leadError } : {})}
        >
          <PersonPicker
            people={people}
            value={draft.leadId}
            aria-label="Lead"
            onChange={(id) => {
              setDraft((d) => ({ ...d, leadId: id }));
              if (leadError) setLeadError(undefined);
            }}
          />
        </Field>

        <DepartmentField
          onAdded={(made) => {
            setJustAdded(made);
            departments.reload();
          }}
          value={draft.departmentId}
          {...(program ? { help: "It gives nobody access by itself." } : {})}
          error={departmentError}
          onChange={(id) => {
            setDraft((d) => ({ ...d, departmentId: id }));
            setDepartmentError(undefined);
          }}
        />

        {!program && department && others.length > 0 && (
          <div className="space-y-1.5">
            <Field label={`Access for people in ${department.name}`}>
              <Select
                value={draft.seed}
                onChange={(event) =>
                  setDraft((d) => ({ ...d, seed: event.target.value as Seed }))
                }
              >
                <option value="none">None for now</option>
                <option value="READ">{LEVEL_LABEL.READ}</option>
                <option value="WRITE">{LEVEL_LABEL.WRITE}</option>
              </Select>
            </Field>
            {draft.seed !== "none" && (
              <p className="text-meta text-muted" role="status">
                {others.length} {others.length === 1 ? "person" : "people"} now.
                People who join later are not added.
              </p>
            )}
          </div>
        )}

        <Disclosure
          title="More"
          meta={
            <span className="flex items-center gap-2 text-body-sm font-normal text-muted">
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full"
                style={{ backgroundColor: draft.color }}
              />
              Colour, description
            </span>
          }
          dense
          keepMounted
          region={false}
          className="border-0"
          buttonClassName="-mx-2 w-[calc(100%+1rem)] items-center px-2 py-2 [&>svg]:mt-0"
          panelClassName="border-t-0 px-0 pb-0 pt-2"
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <span
                id={`${formId}-colour`}
                className="text-body-sm font-medium text-ink"
              >
                Colour
              </span>
              <ColorChoice
                value={draft.color}
                labelledBy={`${formId}-colour`}
                onChange={(color) => setDraft((d) => ({ ...d, color }))}
              />
            </div>
            <Field label="Description">
              <Textarea
                value={draft.description}
                rows={3}
                onChange={(event) =>
                  setDraft((d) => ({ ...d, description: event.target.value }))
                }
              />
            </Field>
          </div>
        </Disclosure>
      </form>
    </Modal>
  );
}
