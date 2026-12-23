"use client";

import { useState } from "react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  LedgerSection,
  Modal,
  RowActions,
  Select,
  useToast,
} from "@/components/ui";
import { PeopleEditor } from "@/components/hiring/people-editor";
import type { ApiStage } from "@/lib/api/recruitment";
import { usePanelPeople } from "@/lib/hiring/access/use-panel-people";
import type { EmailCatalog, StageSetting } from "@/lib/hiring/comms/model";
import { seatKey, splitSeats } from "@/lib/hiring/comms/seats";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import type { PipelineGateway } from "@/lib/hiring/pipeline/gateway";
import {
  canRequireScorecards,
  isTerminalType,
  STAGE_TYPE_LABEL,
  type StageType,
} from "@/lib/hiring/pipeline/stage-types";
import {
  moveRefusal,
  removalRefusal,
  typesStillAvailable,
  type TemplateStage,
} from "@/lib/hiring/pipeline/template-rules";

/**
 * One job's own stages: a line each, and everything about a stage behind its menu.
 *
 * The rules are the ones templates follow (`template-rules`): Applied stays first,
 * an ending stays last, and whether somebody is in a stage is the API's to say. What
 * cannot be done to a stage is left out of its menu.
 *
 * The email a stage offers and who interviews at it used to be a second list of the
 * same stages under this one, with a form open for every stage. They are two more
 * lines in the same dialog.
 */

export type JobStage = Pick<
  ApiStage,
  "id" | "name" | "order" | "requiresScorecards"
> & { type?: StageType; currentCount: number };

const asRule = (stage: JobStage): TemplateStage => ({
  id: stage.id,
  name: stage.name,
  type: stage.type ?? "SCREENING",
  requiresScorecards: stage.requiresScorecards,
});

export type StageBody = {
  name?: string;
  type?: StageType;
  requiresScorecards?: boolean;
};

/** Changing the stages themselves. Left out where the store keeps none to change. */
export type StageEdits = {
  onAdd: (body: {
    name: string;
    type: StageType;
    requiresScorecards: boolean;
  }) => Promise<boolean>;
  onUpdate: (stageId: string, body: StageBody) => Promise<boolean>;
  onMove: (stageId: string, delta: -1 | 1) => Promise<void>;
  onRemove: (stageId: string) => Promise<void>;
};

/** What a stage sends and who sits on it. Left out until it has loaded. */
export type StageExtras = {
  requisitionId: string;
  gateway: PipelineGateway;
  settings: readonly StageSetting[];
  catalog: EmailCatalog;
  onChanged: () => void;
};

export function StageEditor({
  stages,
  canManage,
  busy,
  edits,
  extras,
}: {
  stages: readonly JobStage[];
  canManage: boolean;
  busy: boolean;
  edits?: StageEdits | undefined;
  extras?: StageExtras | undefined;
}) {
  /** A stage's id, `"new"`, or nothing open. */
  const [open, setOpen] = useState<string | null>(null);

  const ordered = [...stages].sort((a, b) => a.order - b.order);
  const rules = ordered.map(asRule);
  /* Every stage has a type or none does: they come from the same deployment. One
     that does not send it cannot be given one, so the field is not offered. */
  const typed = ordered.some((stage) => stage.type !== undefined);
  const editing = ordered.find((stage) => stage.id === open) ?? null;

  const lineOf = (stage: JobStage): string => {
    const setting = extras?.settings.find((s) => s.stageId === stage.id);
    const email = extras?.catalog.templates.find(
      (t) => t.id === setting?.emailTemplateId && !t.archived,
    );
    const kind = stage.type ? STAGE_TYPE_LABEL[stage.type] : null;
    const panel = setting?.panel ?? [];
    return [
      kind && kind.toLowerCase() !== stage.name.toLowerCase() ? kind : null,
      stage.currentCount > 0
        ? stage.currentCount === 1
          ? "1 person here"
          : `${String(stage.currentCount)} people here`
        : null,
      stage.requiresScorecards ? "Needs a scorecard" : null,
      email ? `Email: ${email.name}` : null,
      panel.length > 0
        ? panel.length > 2
          ? `${String(panel.length)} interviewers`
          : panel.map((person) => person.name).join(" and ")
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <LedgerSection
      title="Stages"
      action={
        canManage && edits ? (
          <Button
            size="sm"
            variant="outline"
            className="max-sm:h-11"
            onClick={() => setOpen("new")}
          >
            Add stage
          </Button>
        ) : undefined
      }
    >
      <ul className="divide-y divide-line border-y border-line">
        {ordered.map((stage, index) => {
          const line = lineOf(stage);
          return (
            <li
              key={stage.id}
              className="flex min-h-13 items-center justify-between gap-3 py-2"
            >
              <span className="min-w-0">
                <span className="block text-body-sm font-medium text-ink">
                  {stage.name}
                </span>
                {line && (
                  <span className="tabular block text-body-sm text-muted">
                    {line}
                  </span>
                )}
              </span>
              {canManage && (
                <RowActions
                  label={`Actions for ${stage.name}`}
                  disabled={busy}
                  items={[
                    {
                      label: "Edit stage",
                      onSelect: () => setOpen(stage.id),
                    },
                    {
                      label: "Move up",
                      available:
                        edits !== undefined &&
                        index !== 0 &&
                        moveRefusal(rules, stage.id, -1) === null,
                      onSelect: () => void edits?.onMove(stage.id, -1),
                    },
                    {
                      label: "Move down",
                      available:
                        edits !== undefined &&
                        index !== ordered.length - 1 &&
                        moveRefusal(rules, stage.id, 1) === null,
                      onSelect: () => void edits?.onMove(stage.id, 1),
                    },
                    "separator",
                    {
                      label: "Remove stage",
                      tone: "danger",
                      available:
                        edits !== undefined &&
                        removalRefusal(rules, stage.id) === null,
                      onSelect: () => void edits?.onRemove(stage.id),
                    },
                  ]}
                />
              )}
            </li>
          );
        })}
      </ul>

      {open !== null && (open === "new" || editing) && (
        <StageDialog
          key={open}
          stage={editing}
          types={
            typed || (editing === null && ordered.length === 0)
              ? editing
                ? typesStillAvailable(rules, editing.id)
                : typesStillAvailable(rules).filter((t) => !isTerminalType(t))
              : []
          }
          edits={edits}
          extras={extras}
          onClose={() => setOpen(null)}
        />
      )}
    </LedgerSection>
  );
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((key) => b.includes(key));

function StageDialog({
  stage,
  types,
  edits,
  extras,
  onClose,
}: {
  /** Null when a new one is being added. */
  stage: JobStage | null;
  types: readonly StageType[];
  edits: StageEdits | undefined;
  extras: StageExtras | undefined;
  onClose: () => void;
}) {
  const toast = useToast();
  const setting = extras?.settings.find((s) => s.stageId === stage?.id);
  const live = extras?.catalog.templates.filter((t) => !t.archived) ?? [];
  const had = {
    email: live.some((t) => t.id === setting?.emailTemplateId)
      ? (setting?.emailTemplateId ?? "")
      : "",
    seats: (setting?.panel ?? []).map(seatKey),
  };

  const [name, setName] = useState(stage?.name ?? "");
  const [type, setType] = useState<StageType>(stage?.type ?? "SCREENING");
  const [scored, setScored] = useState(stage?.requiresScorecards ?? false);
  const [email, setEmail] = useState(had.email);
  const [seats, setSeats] = useState(had.seats);
  const [busy, setBusy] = useState(false);

  /* The people already on the panel count as choices, so a name is always known
     even for somebody the staff list does not hold. */
  const directory = usePanelPeople(
    extras?.requisitionId ?? "",
    setting?.panel != null,
  );
  const nameOf = (key: string): string =>
    setting?.panel?.find((member) => seatKey(member) === key)?.name ??
    directory.people.find((person) => person.id === key)?.name ??
    "";

  async function save() {
    const wants = canRequireScorecards(type) && scored;
    setBusy(true);
    try {
      if (!stage) {
        const ok = await edits?.onAdd({
          name: name.trim(),
          type,
          requiresScorecards: wants,
        });
        if (ok) onClose();
        return;
      }
      const body: StageBody = {};
      if (name.trim() !== stage.name) body.name = name.trim();
      if (types.length > 0 && type !== (stage.type ?? "SCREENING"))
        body.type = type;
      if (wants !== stage.requiresScorecards) body.requiresScorecards = wants;
      if (Object.keys(body).length > 0) {
        const ok = await edits?.onUpdate(stage.id, body);
        if (!ok) return;
      }
      if (extras) {
        const { gateway, requisitionId } = extras;
        const emailMoved = email !== had.email;
        const seatsMoved = !same(seats, had.seats);
        if (emailMoved)
          await gateway.stages.setEmail(
            requisitionId,
            stage.id,
            email === "" ? null : email,
          );
        if (seatsMoved)
          await gateway.stages.setPanel(
            requisitionId,
            stage.id,
            splitSeats(seats),
          );
        if (emailMoved || seatsMoved || body.type) extras.onChanged();
      }
      onClose();
    } catch (error) {
      toast.push({
        title: "Not saved",
        tone: "danger",
        detail: sentenceOf(error),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={stage ? `Edit ${stage.name}` : "Add a stage"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={name.trim() === ""}
            onClick={() => void save()}
          >
            {stage ? "Save" : "Add stage"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {edits && (
          <>
            <Field label="Name">
              <Input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Technical interview"
              />
            </Field>
            {types.length > 0 && (
              <Field label="What happens here">
                <Select
                  value={type}
                  onChange={(event) =>
                    setType(event.target.value as StageType)
                  }
                >
                  {types.map((t) => (
                    <option key={t} value={t}>
                      {STAGE_TYPE_LABEL[t]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {canRequireScorecards(type) && (
              <Checkbox
                label="Needs a scorecard before moving on"
                checked={scored}
                onChange={(event) => setScored(event.target.checked)}
              />
            )}
          </>
        )}

        {setting && !isTerminalType(setting.type) && live.length > 0 && (
          <Field
            label="Email to offer"
            help="You are asked before it is sent."
          >
            <Select
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            >
              <option value="">No email</option>
              {live.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </Select>
          </Field>
        )}

        {setting?.panel != null && (
          <div className="flex flex-col gap-2">
            <p className="text-body-sm font-medium text-ink">Interviewers</p>
            <PeopleEditor
              label="Interviewers"
              empty="Nobody yet."
              members={seats.map((key) => ({ id: key, name: nameOf(key) }))}
              people={directory.people}
              loading={directory.loading}
              addPlaceholder="Add an interviewer"
              onAdd={(person) => setSeats((now) => [...now, person.id])}
              onRemove={(person) =>
                setSeats((now) => now.filter((key) => key !== person.id))
              }
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
