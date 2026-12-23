"use client";

import { useId, useState } from "react";
import {
  Button,
  Field,
  Input,
  LoadState,
  Modal,
  Switch,
  Textarea,
} from "@/components/ui";
import type { ApiPolicy } from "@/lib/api/conduct";
import { usePolicyText } from "@/lib/store/conduct";
import { DialogActions, refusalText } from "../setting-rows";

/**
 * Writing a section, editing one, and changing the words of one people accepted.
 *
 * Changing the words under an acceptance means somebody accepted text that no
 * longer exists, so the API refuses it on an edit. The rule is enforced by the shape
 * of the forms rather than explained by them: a published section's edit form has a
 * **button** where the wording would be, and it opens the one form that publishes a
 * new version and asks everybody again.
 */
const MIN_BODY = 20;
const MIN_TITLE = 3;

const titleProblem = (title: string) =>
  title.trim().length < MIN_TITLE
    ? "Give it a title of at least three characters."
    : undefined;
const wordingProblem = (wording: string) =>
  wording.trim().length < MIN_BODY ? "Write a sentence or two." : undefined;

/** What publishing this one is about to do. */
export function publishLine(policy: ApiPolicy): string {
  if (!policy.published) {
    return policy.requiresAcknowledgement
      ? "Everybody will be asked to accept it."
      : "It goes into the handbook for people to read.";
  }
  if (!policy.requiresAcknowledgement) {
    return `The new wording replaces version ${String(policy.version)}.`;
  }
  if (policy.acceptedCount === 0) {
    return `Everybody will be asked to accept version ${String(policy.version + 1)}.`;
  }
  return `The ${
    policy.acceptedCount === 1
      ? "person"
      : `${String(policy.acceptedCount)} people`
  } who accepted version ${String(policy.version)} will be asked again.`;
}

/** The title, the group it sits in, and whether people are asked to accept it. */
function Basics({
  title,
  onTitle,
  titleError,
  category,
  onCategory,
  groups,
}: {
  title: string;
  onTitle: (next: string) => void;
  titleError: string | undefined;
  category: string;
  onCategory: (next: string) => void;
  /** The groups already in the handbook, offered as somebody types. */
  groups: readonly string[];
}) {
  const listId = useId();
  return (
    <>
      <Field label="Title" required error={titleError}>
        <Input
          value={title}
          placeholder="Working hours and pay day"
          onChange={(event) => onTitle(event.target.value)}
        />
      </Field>
      <Field optional label="Group">
        <Input
          value={category}
          list={listId}
          placeholder="Company"
          onChange={(event) => onCategory(event.target.value)}
        />
      </Field>
      <datalist id={listId}>
        {groups.map((group) => (
          <option key={group} value={group} />
        ))}
      </datalist>
    </>
  );
}

function MustAccept({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <Switch
      label="People have to accept this"
      help="Off means it is there to read, and nobody is asked."
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

export type NewSection = {
  title: string;
  category?: string;
  body: string;
  requiresAcknowledgement: boolean;
  publish?: boolean;
};

export function WriteSectionModal({
  open,
  groups,
  onClose,
  onSave,
}: {
  open: boolean;
  groups: readonly string[];
  onClose: () => void;
  /** Throws what the API said. */
  onSave: (body: NewSection) => Promise<unknown>;
}) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [wording, setWording] = useState("");
  const [mustAccept, setMustAccept] = useState(true);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<"save" | "publish" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const submit = async (publish: boolean) => {
    setTried(true);
    if (titleProblem(title) || wordingProblem(wording)) return;
    setBusy(publish ? "publish" : "save");
    setRefused(null);
    try {
      await onSave({
        title: title.trim(),
        ...(category.trim() ? { category: category.trim() } : {}),
        body: wording.trim(),
        requiresAcknowledgement: mustAccept,
        ...(publish ? { publish: true } : {}),
      });
      onClose();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Write a section"
      size="lg"
      footer={
        <>
          <p
            role={refused ? "alert" : undefined}
            className={`mr-auto min-w-48 flex-1 text-body-sm ${refused ? "text-ink" : "text-muted"}`}
          >
            {refused ??
              (mustAccept
                ? "Publishing asks everybody to accept it."
                : "Publishing puts it in the handbook to read.")}
          </p>
          <Button
            variant="outline"
            loading={busy === "save"}
            disabled={busy === "publish"}
            onClick={() => void submit(false)}
          >
            Save as a draft
          </Button>
          <Button
            variant="accent"
            loading={busy === "publish"}
            disabled={busy === "save"}
            onClick={() => void submit(true)}
          >
            Publish now
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Basics
          title={title}
          onTitle={setTitle}
          titleError={tried ? titleProblem(title) : undefined}
          category={category}
          onCategory={setCategory}
          groups={groups}
        />
        <Field
          label="Wording"
          required
          error={tried ? wordingProblem(wording) : undefined}
        >
          <Textarea
            rows={10}
            value={wording}
            placeholder="Write it the way you would say it to a new starter."
            onChange={(event) => setWording(event.target.value)}
          />
        </Field>
        <MustAccept checked={mustAccept} onChange={setMustAccept} />
      </div>
    </Modal>
  );
}

export type SectionEdit = {
  title?: string;
  category?: string | null;
  body?: string;
  requiresAcknowledgement?: boolean;
};

export function EditSectionModal({
  policy,
  open,
  groups,
  onClose,
  onSave,
  onReword,
}: {
  policy: ApiPolicy;
  open: boolean;
  groups: readonly string[];
  onClose: () => void;
  /** Throws what the API said. */
  onSave: (body: SectionEdit) => Promise<unknown>;
  onReword: () => void;
}) {
  const draft = usePolicyText(policy.published ? null : policy.id);
  const [title, setTitle] = useState(policy.title);
  const [category, setCategory] = useState(policy.category ?? "");
  const [mustAccept, setMustAccept] = useState(policy.requiresAcknowledgement);
  const [typed, setTyped] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* The stored wording arrives after this opens, so the box shows it until
     somebody types, at which point the typed value takes over. */
  const wording = typed ?? draft.policy?.body ?? "";
  const wordingWrong = typed !== null ? wordingProblem(typed) : undefined;

  const save = async () => {
    setTried(true);
    if (titleProblem(title) || wordingWrong) return;
    setBusy(true);
    setRefused(null);
    try {
      await onSave({
        ...(title.trim() !== policy.title ? { title: title.trim() } : {}),
        category: category.trim() === "" ? null : category.trim(),
        ...(mustAccept !== policy.requiresAcknowledgement
          ? { requiresAcknowledgement: mustAccept }
          : {}),
        ...(!policy.published && typed !== null ? { body: typed.trim() } : {}),
      });
      onClose();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Edit ${policy.title}`}
      size={policy.published ? "md" : "lg"}
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          onCancel={onClose}
          onSave={() => void save()}
        />
      }
    >
      <div className="flex flex-col gap-5">
        <Basics
          title={title}
          onTitle={setTitle}
          titleError={tried ? titleProblem(title) : undefined}
          category={category}
          onCategory={setCategory}
          groups={groups}
        />
        {policy.published ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-body-sm">
            <p className="font-medium text-ink">
              Wording{" "}
              <span className="font-normal text-muted">
                version {policy.version}
              </span>
            </p>
            <Button variant="outline" size="sm" onClick={onReword}>
              Change the wording
            </Button>
          </div>
        ) : (
          <LoadState
            loading={draft.loading}
            error={draft.error}
            subject="the wording"
            skeleton="list"
          >
            <Field
              label="Wording"
              required
              error={tried ? wordingWrong : undefined}
            >
              <Textarea
                rows={10}
                value={wording}
                onChange={(event) => setTyped(event.target.value)}
              />
            </Field>
          </LoadState>
        )}
        <MustAccept checked={mustAccept} onChange={setMustAccept} />
      </div>
    </Modal>
  );
}

export function RewordModal({
  policy,
  open,
  onClose,
  onPublish,
}: {
  policy: ApiPolicy;
  open: boolean;
  onClose: () => void;
  /** `undefined` publishes the stored wording unchanged. Throws what the API said. */
  onPublish: (wording?: string) => Promise<unknown>;
}) {
  const current = usePolicyText(policy.id);
  const [typed, setTyped] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const stored = current.policy?.body ?? "";
  const wording = typed ?? stored;
  const changed = typed !== null && typed.trim() !== stored;

  const publish = async () => {
    setTried(true);
    if (wordingProblem(wording)) return;
    setBusy(true);
    setRefused(null);
    try {
      await onPublish(changed ? wording.trim() : undefined);
      onClose();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`New wording for ${policy.title}`}
      description={publishLine(policy)}
      size="lg"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          disabled={current.policy === null}
          label={`Publish version ${String(policy.version + 1)}`}
          onCancel={onClose}
          onSave={() => void publish()}
        />
      }
    >
      <LoadState
        loading={current.loading}
        error={current.error}
        subject="the wording"
        skeleton="list"
      >
        <Field
          label="Wording"
          required
          help="Publish it unchanged to ask everybody again."
          error={tried ? wordingProblem(wording) : undefined}
        >
          <Textarea
            rows={12}
            value={wording}
            onChange={(event) => setTyped(event.target.value)}
          />
        </Field>
      </LoadState>
    </Modal>
  );
}
