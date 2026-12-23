"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  Button,
  Callout,
  Checkbox,
  Field,
  IconButton,
  Input,
  Modal,
  Select,
} from "@/components/ui";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import type { PipelineTemplate } from "@/lib/hiring/pipeline/model";
import {
  canRequireScorecards,
  isTerminalType,
  STAGE_TYPE_LABEL,
  type StageType,
} from "@/lib/hiring/pipeline/stage-types";
import {
  freshStageName,
  insertionIndex,
  isValid,
  moveRefusal,
  moveStage,
  removalRefusal,
  typesStillAvailable,
  validateTemplate,
  withType,
  type TemplateStage,
} from "@/lib/hiring/pipeline/template-rules";

/**
 * Making or changing a set of stages.
 *
 * A job copies one **when it is made**. Changing the set afterwards never touches a job
 * that is already open: people are partway through those, and moving the stages under them
 * is not something a settings page should be able to do. The dialog says so once, because
 * it is the first thing somebody editing one wonders.
 *
 * Stages are reordered with buttons that name the stage they move: dragging is faster for
 * some people and impossible for others.
 *
 * One Applied stage, first. An ending (Hired or Rejected), last. A problem appears under
 * the stage that causes it. The API still has the last word, and what it says is shown.
 */

/** Why this one stays, in a few words. */
const staysBecause = (stage: TemplateStage): string =>
  stage.type === "APPLIED"
    ? "New candidates land here, so it stays."
    : "A job has to end somewhere, so this one stays.";

let local = 0;
const localId = (): string => {
  local += 1;
  return `new-x${String(local)}`;
};

/** Fixed ids: this runs while rendering, where a counter would not be pure. */
const BLANK_STAGES = (): TemplateStage[] => [
  { id: "new-a", name: "Applied", type: "APPLIED", requiresScorecards: false },
  {
    id: "new-b",
    name: "Interview",
    type: "INTERVIEW",
    requiresScorecards: true,
  },
  { id: "new-c", name: "Hired", type: "HIRED", requiresScorecards: false },
  {
    id: "new-d",
    name: "Rejected",
    type: "REJECTED",
    requiresScorecards: false,
  },
];

export function TemplateEditor({
  open,
  onClose,
  template,
  emailOptions = [],
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  /** The template being changed, or `null` for a new one. */
  template: PipelineTemplate | null;
  /**
   * The emails a stage can be set to send. Empty, or absent, and the stages offer
   * no choice about email: a server that sends none has nothing to choose from.
   */
  emailOptions?: readonly { id: string; label: string }[];
  /** Rejects with the API's sentence. */
  onSave: (draft: {
    id: string | null;
    name: string;
    stages: TemplateStage[];
  }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [stages, setStages] = useState<TemplateStage[]>([]);
  const [wasOpen, setWasOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  /** Stages whose email choice has been opened. One that has an email is always open. */
  const [emailOpen, setEmailOpen] = useState<readonly string[]>([]);

  /* Each time it opens it starts from the template, or from a sensible blank.
     Derived while rendering rather than in an effect, so there is no frame that
     shows the last template's stages. */
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(template?.name ?? "");
      setStages(
        template ? template.stages.map((s) => ({ ...s })) : BLANK_STAGES(),
      );
      setRefused(null);
      setTried(false);
      setSaving(false);
      setEmailOpen([]);
    }
  }

  const problems = validateTemplate(name, stages);
  const ok = isValid(problems);
  /* A problem with a box is said under it. The foot says only what has no box. */
  const stopped =
    refused ??
    (tried && !ok ? (problems.list ?? "Fix what is marked above.") : null);

  const patch = (id: string, change: Partial<TemplateStage>) =>
    setStages((list) =>
      list.map((s) => (s.id === id ? { ...s, ...change } : s)),
    );

  const add = () =>
    setStages((list) => {
      const at = insertionIndex(list);
      const next = [...list];
      next.splice(at, 0, {
        id: localId(),
        name: freshStageName(list),
        type: "SCREENING",
        requiresScorecards: false,
      });
      return next;
    });

  async function save() {
    setTried(true);
    if (!ok) return;
    setSaving(true);
    setRefused(null);
    try {
      await onSave({ id: template?.id ?? null, name: name.trim(), stages });
    } catch (error) {
      setRefused(sentenceOf(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={template ? `Edit ${template.name}` : "New set of stages"}
      description="A job copies these when it is made. Jobs already open do not change."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="accent" loading={saving} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field
          label="Name"
          {...(tried && problems.name ? { error: problems.name } : {})}
        >
          <Input
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            placeholder="Standard hiring"
          />
        </Field>

        <ol
          className="divide-y divide-line border-y border-line"
          aria-label="Stages, in order"
        >
          {stages.map((stage, index) => {
            const called = stage.name || "this stage";
            const stageProblem = problems.stages[stage.id];
            const stay = removalRefusal(stages, stage.id);
            const up = moveRefusal(stages, stage.id, -1);
            const down = moveRefusal(stages, stage.id, 1);
            const available = typesStillAvailable(stages, stage.id);
            const canEmail =
              emailOptions.length > 0 && !isTerminalType(stage.type);
            const showEmail =
              canEmail &&
              (Boolean(stage.emailTemplateId) || emailOpen.includes(stage.id));
            return (
              <li key={stage.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-start gap-2">
                  <Field
                    label={`Name of stage ${String(index + 1)}`}
                    hideLabel
                    className="min-w-40 flex-1"
                    {...(tried && stageProblem ? { error: stageProblem } : {})}
                  >
                    <Input
                      value={stage.name}
                      maxLength={80}
                      onChange={(event) =>
                        patch(stage.id, { name: event.target.value })
                      }
                    />
                  </Field>
                  <Field
                    label={`What ${stage.name || `stage ${String(index + 1)}`} is for`}
                    hideLabel
                    className="w-36"
                  >
                    <Select
                      value={stage.type}
                      onChange={(event) =>
                        setStages((list) =>
                          list.map((s) =>
                            s.id === stage.id
                              ? withType(s, event.target.value as StageType)
                              : s,
                          ),
                        )
                      }
                    >
                      {available.map((type) => (
                        <option key={type} value={type}>
                          {STAGE_TYPE_LABEL[type]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <span className="flex min-h-10 shrink-0 items-center gap-1">
                    <IconButton
                      label={`Move ${called} up`}
                      size="sm"
                      disabled={up !== null}
                      onClick={() =>
                        setStages((list) => moveStage(list, stage.id, -1))
                      }
                    >
                      <ArrowUp aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Move ${called} down`}
                      size="sm"
                      disabled={down !== null}
                      onClick={() =>
                        setStages((list) => moveStage(list, stage.id, 1))
                      }
                    >
                      <ArrowDown aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Remove ${called}`}
                      size="sm"
                      disabled={stay !== null}
                      onClick={() =>
                        setStages((list) =>
                          list.filter((s) => s.id !== stage.id),
                        )
                      }
                    >
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </span>
                </div>

                {stay && (
                  <p className="text-body-sm text-muted">
                    {staysBecause(stage)}
                  </p>
                )}

                {canRequireScorecards(stage.type) && (
                  <Checkbox
                    label="Everybody on the panel hands in a scorecard before a candidate moves on"
                    checked={stage.requiresScorecards}
                    onChange={(event) =>
                      patch(stage.id, {
                        requiresScorecards: event.target.checked,
                      })
                    }
                  />
                )}

                {showEmail && (
                  <Field
                    label={`Email when somebody is moved into ${called}`}
                    className="max-w-sm"
                    help="Whoever moves a candidate here is asked whether to send it."
                  >
                    <Select
                      value={stage.emailTemplateId ?? ""}
                      onChange={(event) => {
                        /* Kept open once chosen here, or picking "No email" would
                           take the list away from under the person. */
                        setEmailOpen((ids) =>
                          ids.includes(stage.id) ? ids : [...ids, stage.id],
                        );
                        patch(stage.id, {
                          emailTemplateId: event.target.value || null,
                        });
                      }}
                    >
                      <option value="">No email</option>
                      {emailOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                {canEmail && !showEmail && (
                  <button
                    type="button"
                    aria-label={`Add an email to ${called}`}
                    className="self-start text-body-sm font-medium text-accent-text underline-offset-2 hover:underline"
                    onClick={() => setEmailOpen((ids) => [...ids, stage.id])}
                  >
                    Add an email
                  </button>
                )}
              </li>
            );
          })}
        </ol>

        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={add}
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Add a stage
        </Button>

        {stopped && <Callout tone="danger">{stopped}</Callout>}
      </div>
    </Modal>
  );
}
