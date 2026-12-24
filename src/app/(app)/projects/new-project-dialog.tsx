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
  Switch,
  Textarea,
} from "@/components/ui";
import type { ProjectType } from "@/lib/projects/types";
import { keyProblem, normaliseKey, suggestKey } from "@/lib/projects/keys";
import { useDepartments } from "@/lib/store/departments";
import { useCreateProject } from "@/lib/store/projects";
import {
  usePeople,
  useProjectActor,
  type Person,
} from "@/lib/store/project-session";
import { ApiError } from "@/lib/api/client";
import { BoardTypeChoice } from "@/components/projects/board-type-choice";
import { DepartmentField } from "@/components/projects/department-field";
import { PersonPicker } from "@/components/projects/person";
import { NEW_PROJECT, PROGRAM, PROJECT_TYPE_LABEL } from "@/lib/projects/terms";
import { useProgramList } from "@/lib/store/programs";

type Draft = {
  /** Only asked of a sign-in with no staff record, which cannot lead anything itself. */
  leadId: string;
  name: string;
  key: string;
  /** Once the person has typed in the key, it stops following the name. */
  keyTouched: boolean;
  type: ProjectType;
  departmentId: string;
  /** Add everybody in the department as members. On, as choosing one always did. */
  seedDepartment: boolean;
  description: string;
  /** The program it starts in; empty for none. */
  programId: string;
};

const BLANK: Draft = {
  leadId: "",
  name: "",
  key: "",
  keyTouched: false,
  /* A simple board, so the first task shows on the board the moment it is
     made. On cycles it waited in Later, and a new project looked broken. */
  type: "KANBAN",
  departmentId: "",
  seedDepartment: true,
  description: "",
  programId: "",
};

/** People in a department, by id where the directory has it and by name where it only has that. */
function inDepartment(
  people: readonly Person[],
  department: { id: string; name: string },
): Person[] {
  return people.filter((p) =>
    p.departmentId
      ? p.departmentId === department.id
      : p.department === department.name,
  );
}

/**
 * New project: a name, the program it goes in when there is one to choose, and
 * its department. The key, the board type and what it is for sit under More,
 * already answered.
 *
 * Only programs that will take the project are offered; the picker is absent
 * when there are none.
 *
 * The key follows the name until the person types in it: "Checkout Revamp"
 * suggests CR. It cannot change later, so what it is now is written beside More,
 * and a key that will not do opens it. Choosing a department adds its people as
 * members, said on the form with the number, because adding forty people to a
 * project should not be a surprise. The creator is always the lead and a member.
 *
 * It stays mounted and starts blank every time it opens. A refusal from the API
 * (a key somebody else has) is shown on the key.
 */
export function NewProjectDialog({
  open,
  onClose,
  takenKeys,
  defaultProgramId = null,
}: {
  open: boolean;
  onClose: () => void;
  takenKeys: readonly string[];
  /** The program the person came from, which the new project starts in. */
  defaultProgramId?: string | null;
}) {
  const router = useRouter();
  const create = useCreateProject();
  const people = usePeople();
  const actor = useProjectActor();
  const departments = useDepartments();
  const [justAdded, setJustAdded] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const programList = useProgramList();
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);

  const [draft, setDraft] = useState<Draft>(BLANK);
  const [wasOpen, setWasOpen] = useState(open);
  const [busy, setBusy] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>();
  const [keyError, setKeyError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | undefined>();
  const [departmentError, setDepartmentError] = useState<string | undefined>();
  const [more, setMore] = useState(false);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft({ ...BLANK, programId: defaultProgramId ?? "" });
      setBusy(false);
      setNameError(undefined);
      setKeyError(undefined);
      setLeadError(undefined);
      setDepartmentError(undefined);
      setFailure(null);
      setMore(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => nameRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  const programs = (programList.data?.programs ?? []).filter(
    (p) => p.canCreateProject && !p.archived,
  );
  const liveDepartments = departments.flat.filter((d) => !d.archived);
  /* A department added from the field below is chosen at once, before this
     dialog's own list has reloaded and heard of it; it is used from here until then. */
  const department: { id: string; name: string } | undefined =
    liveDepartments.find((d) => d.id === draft.departmentId) ??
    (justAdded?.id === draft.departmentId ? justAdded : undefined);
  const seeded =
    department && draft.seedDepartment
      ? inDepartment(people.people, department)
      : [];
  /* An account with no staff record behind it has nobody to be the lead. */
  const needsLead = actor.employeeId === null;
  /* Who the creator is already counts as a member, so say how many are *added*. */
  const added = seeded.filter(
    (p) => p.id !== (draft.leadId || actor.employeeId),
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = draft.name.trim();
    const key = draft.key.trim().toUpperCase();
    const nameProblem = name ? undefined : "Give the project a name.";
    const keyIssue = keyProblem(key, takenKeys) ?? undefined;
    const leadProblem =
      needsLead && !draft.leadId ? "Choose who will lead it." : undefined;
    setNameError(nameProblem);
    setKeyError(keyIssue);
    /* With a name, a key that will not do is the person's to put right. Without
       one there is nothing for it to follow yet, and the name says so. */
    if (keyIssue && !nameProblem) setMore(true);
    setLeadError(leadProblem);
    const departmentProblem = department ? undefined : "Choose a department.";
    setDepartmentError(departmentProblem);
    if (nameProblem || keyIssue || leadProblem || !department) return;

    setBusy(true);
    setFailure(null);
    const result = await create(
      {
        name,
        key,
        type: draft.type,
        departmentId: department.id,
        description: draft.description.trim(),
        seedMembersFromDepartment: draft.seedDepartment,
        memberIds: seeded.map((p) => p.id),
        ...(needsLead ? { leadId: draft.leadId } : {}),
        programId: draft.programId || null,
      },
      { quiet: true },
    );
    setBusy(false);
    if (!result.ok) {
      /* A key somebody else has (409), or one the API finds malformed, says so
         beside the key; anything else goes under the form. */
      const error = result.error;
      const keyMessage =
        error instanceof ApiError
          ? (error.messageFor("key") ??
            (error.status === 409 ? result.message : undefined))
          : /key/i.test(result.message)
            ? result.message
            : undefined;
      if (keyMessage) {
        setKeyError(keyMessage);
        setMore(true);
      } else setFailure(result.message);
      return;
    }
    onClose();
    router.push(`/projects/${result.value.id}`);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={NEW_PROJECT}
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
            Create project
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
              const name = event.target.value;
              setDraft((d) => ({
                ...d,
                name,
                key: d.keyTouched ? d.key : suggestKey(name),
              }));
              if (nameError) setNameError(undefined);
              if (keyError && !draft.keyTouched) setKeyError(undefined);
            }}
          />
        </Field>

        {programs.length > 0 && (
          <Field
            label={PROGRAM.One}
            help={`People with access to the ${PROGRAM.one} can see this project.`}
          >
            <Select
              value={draft.programId}
              onChange={(event) =>
                setDraft((d) => ({ ...d, programId: event.target.value }))
              }
            >
              <option value="">No {PROGRAM.one}</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <DepartmentField
          onAdded={(made) => {
            setJustAdded(made);
            departments.reload();
          }}
          value={draft.departmentId}
          error={departmentError}
          onChange={(id) => {
            setDraft((d) => ({ ...d, departmentId: id }));
            setDepartmentError(undefined);
          }}
        />
        {department && (
          <Switch
            checked={draft.seedDepartment}
            onChange={(event) =>
              setDraft((d) => ({ ...d, seedDepartment: event.target.checked }))
            }
            label={`Add everyone in ${department.name} as members`}
            description={
              draft.seedDepartment
                ? added.length > 0
                  ? `${added.length} other ${added.length === 1 ? "person" : "people"} will be added.`
                  : `Nobody else is in it, so it starts with ${needsLead ? "its lead" : "you"} alone.`
                : `It starts with ${needsLead ? "its lead" : "you"} alone. You can add people later.`
            }
          />
        )}

        {needsLead && (
          <Field
            label="Project lead"
            required
            help="This sign-in is not linked to a staff record, so somebody else has to lead the project."
            {...(leadError ? { error: leadError } : {})}
          >
            <PersonPicker
              people={people}
              value={draft.leadId}
              placeholder="Choose a person"
              aria-label="Project lead"
              onChange={(id) => {
                setDraft((d) => ({ ...d, leadId: id }));
                if (leadError) setLeadError(undefined);
              }}
            />
          </Field>
        )}

        <Disclosure
          title="More"
          meta={
            <span className="text-body-sm font-normal text-muted">
              {[draft.key && `Key ${draft.key}`, PROJECT_TYPE_LABEL[draft.type]]
                .filter(Boolean)
                .join(", ")}
            </span>
          }
          open={more}
          onToggle={() => setMore((m) => !m)}
          dense
          keepMounted
          region={false}
          className="border-0"
          buttonClassName="-mx-2 w-[calc(100%+1rem)] items-center px-2 py-2 [&>svg]:mt-0"
          panelClassName="border-t-0 px-0 pb-0 pt-2"
        >
          <div className="space-y-4">
            <Field
              label="Key"
              required
              help="2 to 6 letters or digits. It starts every task number, and cannot change later."
              {...(keyError ? { error: keyError } : {})}
            >
              <Input
                value={draft.key}
                maxLength={6}
                autoComplete="off"
                spellCheck={false}
                className="uppercase"
                onChange={(event) => {
                  setDraft((d) => ({
                    ...d,
                    key: normaliseKey(event.target.value),
                    keyTouched: true,
                  }));
                  if (keyError) setKeyError(undefined);
                }}
              />
            </Field>

            <BoardTypeChoice
              value={draft.type}
              onChange={(type) => setDraft((d) => ({ ...d, type }))}
            />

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
