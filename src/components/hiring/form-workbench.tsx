"use client";

import { useState } from "react";
import {
  ConfirmDialog,
  LoadState,
  SegmentedControl,
  Skeleton,
  useToast,
} from "@/components/ui";
import { FormBuilder } from "@/components/hiring/form-builder";
import { FormPreview } from "@/components/hiring/form-preview";
import { SaveBar } from "@/components/hiring/save-bar";
import { sameDefinition } from "@/lib/hiring/form-wire";
import {
  validateDefinition,
  type FormDefinition,
} from "@/lib/marketing/apply-form";
import { usePostingForm } from "@/lib/store/careers-form";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";

/**
 * An advert's application form: edit it, see it, save it.
 *
 * ## Explicit save, and a guard on the way out
 *
 * Nothing is written while somebody is editing. The form is a public statement that
 * applicants are answering right now, and a half-made change is not something to
 * publish on a keystroke. So Save and Discard appear once there is something to save,
 * and leaving the page asks first (`useUnsavedGuard`).
 *
 * ## The preview is not a picture of the form
 *
 * It is the applicant's own form component, given the draft as it stands this
 * moment: see `form-preview.tsx`. Side by side on a wide screen; on a phone, a switch
 * between Edit and Preview.
 *
 * ## A live form can be edited
 *
 * The API allows it and makes it safe: an answer keeps the question as it was asked, a
 * question that has been answered is archived rather than deleted when it comes off
 * the form, and its kind is fixed. Each is said where it matters: at the kind of a
 * question somebody answered, and beside Undo when one is taken off.
 */

const NONE = { questions: {} as Record<string, string>, form: null };

export function FormWorkbench({
  postingId,
  roleTitle,
  company,
}: {
  postingId: string;
  roleTitle: string;
  company: string;
}) {
  const form = usePostingForm(postingId);
  const toast = useToast();
  const [draft, setDraft] = useState<FormDefinition | null>(null);
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState<{
    questions: Record<string, string>;
    form: string | null;
  }>(NONE);
  const [open, setOpen] = useState<string | null>(null);
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const [discarding, setDiscarding] = useState(false);
  /** Goes up when the draft is dropped, so an Undo from before it is gone too. */
  const [round, setRound] = useState(0);

  const saved = form.definition;
  const effective = draft ?? saved;
  const dirty =
    draft !== null && saved !== null && !sameDefinition(draft, saved);
  useUnsavedGuard(dirty);

  if (!effective || !saved) {
    return (
      <LoadState
        loading={!form.error}
        error={form.error}
        subject="this form"
        onRetry={form.reload}
        skeleton={<Skeleton className="h-64 w-full max-w-3xl" />}
      >
        {null}
      </LoadState>
    );
  }

  const settle = () => {
    setDraft(null);
    setProblems(NONE);
    setRound((was) => was + 1);
  };

  /** Said on the row of the question it is about, and that question opened. */
  const refuse = (
    found: { questions: Record<string, string>; form: string | null },
    message: string | null,
  ) => {
    const first = draft?.questions.find((question) =>
      Boolean(found.questions[question.id]),
    );
    setProblems({
      questions: found.questions,
      form:
        found.form ??
        (first ? "Not saved. One of your questions needs fixing." : message),
    });
    setPane("edit");
    if (first) setOpen(first.id);
  };

  async function save() {
    if (!draft) return;
    const checked = validateDefinition(draft);
    if (checked.form || Object.keys(checked.questions).length > 0) {
      refuse(checked, null);
      return;
    }
    setSaving(true);
    const result = await form.save(draft);
    setSaving(false);
    if (!result.ok) {
      refuse(result.problems, result.message);
      return;
    }
    settle();
    toast.push({
      title:
        DEMO_ENABLED && form.local
          ? "Form saved in this browser"
          : "Form saved",
      tone: "success",
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {DEMO_ENABLED && form.local && (
        <p className="text-body-sm text-muted">
          Demo data, this browser only. Nothing here is published.
        </p>
      )}

      <div className="lg:hidden">
        <SegmentedControl
          label="Show the editor or the preview"
          options={[
            { value: "edit", label: "Edit" },
            { value: "preview", label: "Preview" },
          ]}
          value={pane}
          onChange={setPane}
        />
      </div>

      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2 lg:items-start">
        <div className={pane === "preview" ? "hidden lg:block" : undefined}>
          <FormBuilder
            key={round}
            value={effective}
            onChange={(next) => {
              setDraft(next);
              setProblems(NONE);
            }}
            open={open}
            onOpen={setOpen}
            problems={problems.questions}
            filesAvailable={form.filesAvailable}
          />
        </div>
        <section
          aria-labelledby="form-preview-title"
          className={
            pane === "edit"
              ? "hidden lg:sticky lg:top-20 lg:block"
              : "lg:sticky lg:top-20"
          }
        >
          <h2
            id="form-preview-title"
            className="mb-2 flex min-h-9 items-center text-body-md font-semibold text-ink max-lg:sr-only"
          >
            Preview
          </h2>
          <FormPreview
            definition={effective}
            company={company}
            roleTitle={roleTitle}
            filesAvailable={form.filesAvailable}
          />
        </section>
      </div>

      <SaveBar
        dirty={dirty}
        saving={saving}
        refused={problems.form}
        onSave={() => void save()}
        onDiscard={() => setDiscarding(true)}
      />

      <ConfirmDialog
        open={discarding}
        onClose={() => setDiscarding(false)}
        title="Throw away your changes?"
        confirmLabel="Discard changes"
        tone="danger"
        body="The form goes back to how it was when you last saved it."
        onConfirm={() => {
          settle();
          setDiscarding(false);
        }}
      />
    </div>
  );
}
