"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  useToast,
} from "@/components/ui";
import { useProject } from "@/components/projects/project-context";
import { TASK, count as countNoun } from "@/lib/projects/terms";

type Props = { open: boolean; onClose: () => void };

/**
 * Archive: "stop showing this", never "take it away". The project and its tasks
 * leave the lists for the Archive and it takes no new ones; it is asked once,
 * and undone without asking from the line that then sits under its name.
 */
export function ArchiveProjectDialog({ open, onClose }: Props) {
  const { project, actions } = useProject();
  const [busy, setBusy] = useState(false);
  async function archive() {
    setBusy(true);
    await actions.archiveProject(true);
    setBusy(false);
    onClose();
  }
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={() => void archive()}
      title={`Archive ${project.name}?`}
      body={`It and its ${TASK.many} move to the Archive. Nothing is deleted, and you can restore it.`}
      confirmLabel="Archive project"
      tone="primary"
      loading={busy}
    />
  );
}

/** Delete, which cannot be undone, so its key is typed first. */
export function DeleteProjectDialog({ open, onClose }: Props) {
  const { project, issues, sprints, actions } = useProject();
  const router = useRouter();
  const toast = useToast();
  const formId = useId();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [refusal, setRefusal] = useState("");
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  /* A fresh box every time it opens. */
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTyped("");
      setError("");
      setRefusal("");
    }
  }

  async function remove(event: React.FormEvent) {
    event.preventDefault();
    if (typed.trim().toUpperCase() !== project.key) {
      setError(`Type ${project.key} to delete it.`);
      return;
    }
    setBusy(true);
    setRefusal("");
    const name = project.name;
    const result = await actions.deleteProject({ quiet: true });
    setBusy(false);
    if (!result.ok) {
      setRefusal(result.message);
      return;
    }
    toast.push({ tone: "success", title: `${name} deleted` });
    onClose();
    router.push("/projects");
  }

  const goes = [
    countNoun(issues.length, "task"),
    ...(sprints.length > 0 ? [countNoun(sprints.length, "cycle")] : []),
    "every comment and file",
  ];
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Delete ${project.name}?`}
      size="sm"
      footer={
        <>
          {refusal && (
            <p role="alert" className="mr-auto text-body-sm text-ink">
              {refusal}
            </p>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={busy}>
            Delete project
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void remove(event)}
        className="space-y-5"
      >
        <p className="text-body-sm leading-relaxed text-body">
          This deletes its {goes.slice(0, -1).join(", ")} and {goes.at(-1)}. It
          cannot be undone.
        </p>
        <Field
          label={`Type ${project.key} to confirm`}
          {...(error ? { error } : {})}
        >
          <Input
            value={typed}
            autoComplete="off"
            onChange={(event) => {
              setTyped(event.target.value);
              setError("");
            }}
          />
        </Field>
      </form>
    </Modal>
  );
}
