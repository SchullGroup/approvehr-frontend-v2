"use client";

import { useState } from "react";
import {
  Button,
  Field,
  Input,
  LedgerSection,
  LoadState,
  Modal,
  Textarea,
  useToast,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { Refusal } from "@/components/settings/setting-rows";
import {
  TEMPLATE_LIMITS,
  type ApiQueryTemplate,
  type MergeField,
  type TemplateBody,
} from "@/lib/api/query-ties";
import { counter } from "@/lib/queries/draft";
import { useQueryActions, useQueryTemplates } from "@/lib/store/queries";
import { actionMessage } from "@/lib/use-action";
import { RowMenu } from "../../people/attendance/page-menu";

/**
 * The company's own letter templates.
 *
 * There is no wording of ours. Counsel has not read any, so the list starts
 * empty and nothing is offered as an example. The line the server sends beside
 * the list says whose words they are and that counsel should read them.
 *
 * The merge fields are the server's list, each shown by its own label and
 * inserted as its stored token. They are filled in when a draft is started, and
 * the draft is then ordinary text: changing a template changes no draft that
 * already exists. A template is archived and never deleted, and an archived name
 * is free again.
 *
 * The list shows names and subject lines only. The wording is read in the
 * dialog that edits it.
 */
export function LetterTemplates({ editable }: { editable: boolean }) {
  const [archived, setArchived] = useState(false);
  const templates = useQueryTemplates(archived);
  const toast = useToast();
  const actions = useQueryActions();
  const editing = useOpened<ApiQueryTemplate | "new">();
  const [refused, setRefused] = useState<string | null>(null);

  async function toggle(row: ApiQueryTemplate) {
    setRefused(null);
    try {
      if (row.archived) await actions.restoreTemplate(row.id);
      else {
        await actions.archiveTemplate(row.id);
        toast.push({
          tone: "info",
          title: `${row.name} is archived`,
          detail:
            "Drafts already started from it are unchanged. Nothing was deleted.",
        });
      }
      templates.reload();
    } catch (error) {
      /* The server's own sentence, including its refusal to restore a name that
         is now taken. */
      setRefused(actionMessage(error, "that template"));
    }
  }

  const rows = (templates.data?.rows ?? []).filter(
    (row) => row.archived === archived,
  );

  return (
    <LedgerSection
      title={archived ? "Archived letter templates" : "Letter templates"}
      action={
        editable ? (
          <div className="flex items-center gap-2">
            {!archived && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => editing.show("new")}
              >
                Add a template
              </Button>
            )}
            <RowMenu
              label="More for letter templates"
              items={[
                {
                  label: archived
                    ? "Show the ones in use"
                    : "Show archived templates",
                  onSelect: () => {
                    setRefused(null);
                    setArchived((was) => !was);
                  },
                },
              ]}
            />
          </div>
        ) : undefined
      }
    >
      <p className="mb-3 text-body-sm text-muted">
        {templates.data?.note ??
          "These are your company's own words. Have counsel read them before they are used."}
      </p>
      <LoadState
        loading={templates.loading}
        error={templates.error}
        subject="the templates"
        onRetry={templates.reload}
        hasData={templates.data !== null}
        skeleton="list"
      >
        {rows.length === 0 ? (
          <p className="border-t border-line py-4 text-body-sm text-muted">
            {archived ? "No archived templates" : "No templates yet"}
          </p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {rows.map((row) => {
              const words = (
                <>
                  <span className="block font-medium break-words text-ink">
                    {row.name}
                  </span>
                  <span className="block break-words text-muted">
                    {row.subjectLine}
                  </span>
                </>
              );
              return (
                <li
                  key={row.id}
                  className="flex items-center gap-3 text-body-sm"
                >
                  {editable && !row.archived ? (
                    <button
                      type="button"
                      onClick={() => editing.show(row)}
                      className="min-w-0 flex-1 py-3 text-left transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                    >
                      {words}
                    </button>
                  ) : (
                    <div className="min-w-0 flex-1 py-3">{words}</div>
                  )}
                  {editable && (
                    <RowMenu
                      label={`More for ${row.name}`}
                      items={[
                        {
                          label: "Edit",
                          onSelect: () => editing.show(row),
                          available: !row.archived,
                        },
                        {
                          label: row.archived ? "Restore" : "Archive",
                          onSelect: () => void toggle(row),
                        },
                      ]}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </LoadState>
      <Refusal className="mt-3">{refused}</Refusal>

      {editable && editing.about && (
        <TemplateForm
          key={editing.key}
          open={editing.open}
          template={editing.about === "new" ? null : editing.about}
          mergeFields={templates.data?.mergeFields ?? []}
          onClose={editing.close}
          onSaved={templates.reload}
        />
      )}
    </LedgerSection>
  );
}

type Target = "subjectLine" | "whatHappened" | "rulesRelied" | "question";

function TemplateForm({
  open,
  template,
  mergeFields,
  onClose,
  onSaved,
}: {
  open: boolean;
  template: ApiQueryTemplate | null;
  mergeFields: MergeField[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const actions = useQueryActions();
  const [name, setName] = useState(template?.name ?? "");
  const [subjectLine, setSubjectLine] = useState(template?.subjectLine ?? "");
  const [whatHappened, setWhatHappened] = useState(
    template?.whatHappened ?? "",
  );
  const [rulesRelied, setRulesRelied] = useState(template?.rulesRelied ?? "");
  const [question, setQuestion] = useState(template?.question ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /* The box a chip writes into: the last one the person was in. */
  const [target, setTarget] = useState<Target>("whatHappened");

  /* A chip inserts the stored token, and the form keeps showing the token in the box: it is the
     text the server fills in when a draft is started, and the chip is only a readable way to type
     it. */
  function insert(token: string) {
    const add = (value: string) => `${value}${token}`;
    if (target === "subjectLine") setSubjectLine(add);
    else if (target === "rulesRelied") setRulesRelied(add);
    else if (target === "question") setQuestion(add);
    else setWhatHappened(add);
  }

  const L = TEMPLATE_LIMITS;
  const within = (value: string, min: number, max: number) =>
    value.trim().length >= min && value.trim().length <= max;
  const valid =
    within(name, L.name.min, L.name.max) &&
    within(subjectLine, L.subjectLine.min, L.subjectLine.max) &&
    whatHappened.trim().length <= L.whatHappened.max &&
    rulesRelied.trim().length <= L.rulesRelied.max &&
    question.trim().length <= L.question.max;

  async function save() {
    const body: TemplateBody = {
      name: name.trim(),
      subjectLine: subjectLine.trim(),
      whatHappened: whatHappened.trim(),
      rulesRelied: rulesRelied.trim() === "" ? null : rulesRelied.trim(),
      question: question.trim(),
    };
    setBusy(true);
    setProblem(null);
    try {
      if (template) await actions.updateTemplate(template.id, body);
      else await actions.createTemplate(body);
      onSaved();
      onClose();
    } catch (error) {
      /* The server's own sentence: a name that is taken, or a {{field}} it does not know and the
         ones it does. */
      setProblem(actionMessage(error, "the template"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={template ? template.name : "Add a template"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void save()}
            disabled={!valid}
            loading={busy}
          >
            {template ? "Save" : "Add the template"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="text-body-sm text-body">
          Write it in your company&apos;s own words. Have counsel read it before
          it is used with real staff.
        </p>
        <Field
          label="Template name"
          help="Only people choosing a template read this."
        >
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Subject line">
          <Input
            value={subjectLine}
            onFocus={() => setTarget("subjectLine")}
            onChange={(event) => setSubjectLine(event.target.value)}
          />
        </Field>
        {mergeFields.length > 0 && (
          <div
            role="group"
            aria-label="Fill in from the person"
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-body-sm text-muted">Insert:</span>
            {mergeFields.map((field) => (
              <Button
                key={field.token}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => insert(field.token)}
              >
                {field.label}
              </Button>
            ))}
          </div>
        )}
        <Field label="What happened" optional>
          <Textarea
            rows={5}
            value={whatHappened}
            onFocus={() => setTarget("whatHappened")}
            onChange={(event) => setWhatHappened(event.target.value)}
          />
          <CounterLine value={whatHappened} max={L.whatHappened.max} />
        </Field>
        <Field label="Rules or policies relied on" optional>
          <Textarea
            rows={3}
            value={rulesRelied}
            onFocus={() => setTarget("rulesRelied")}
            onChange={(event) => setRulesRelied(event.target.value)}
          />
          <CounterLine value={rulesRelied} max={L.rulesRelied.max} />
        </Field>
        <Field label="The question" optional>
          <Textarea
            rows={3}
            value={question}
            onFocus={() => setTarget("question")}
            onChange={(event) => setQuestion(event.target.value)}
          />
          <CounterLine value={question} max={L.question.max} />
        </Field>
        <Refusal>{problem}</Refusal>
      </div>
    </Modal>
  );
}

function CounterLine({ value, max }: { value: string; max: number }) {
  const text = counter(value, max);
  if (!text) return null;
  const over = value.trim().length > max;
  return (
    <span
      className={over ? "text-meta text-danger-text" : "text-meta text-muted"}
    >
      {text}
    </span>
  );
}
