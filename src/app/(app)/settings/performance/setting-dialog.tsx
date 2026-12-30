"use client";

import { useId, useState } from "react";
import { Button, Modal } from "@/components/ui";
import { Refusal } from "@/components/settings/setting-rows";
import { actionMessage } from "@/lib/use-action";

/**
 * The one form a setting on Appraisal scoring opens: what it is, when it takes
 * effect, and a Save that can always be pressed.
 *
 * `check` marks what is missing and answers whether there is anything wrong, so a
 * press on an unfinished form says what it needs. A refusal is said beside Save and
 * what was typed stays.
 */
export function SettingDialog({
  open,
  onClose,
  title,
  applies,
  subject = "that setting",
  saveLabel = "Save",
  size = "sm",
  start,
  check,
  save,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** When a change takes effect, and what it leaves alone. Read before saving. */
  applies: string;
  /** What a refusal with no words of its own was about. */
  subject?: string;
  saveLabel?: string;
  size?: "sm" | "md";
  /** A quiet act at the start of the foot, such as putting the built-in names back. */
  start?: React.ReactNode;
  /** Marks what is wrong. False stops the save. */
  check?: () => boolean;
  /** Resolves when it is kept. Null is "nothing changed", and only closes. */
  save: () => Promise<unknown> | null;
  children: React.ReactNode;
}) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setRefused(null);
    if (check && !check()) {
      const form = event.currentTarget;
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    const act = save();
    if (act === null) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await act;
      onClose();
    } catch (caught) {
      setRefused(actionMessage(caught, subject));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={title}
      size={size}
      footer={
        <>
          {start ? <span className="mr-auto">{start}</span> : null}
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="accent" type="submit" form={id} loading={saving}>
            {saveLabel}
          </Button>
        </>
      }
    >
      <form
        id={id}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-5"
      >
        {children}
        <p className="text-body-sm text-muted">{applies}</p>
        {refused && (
          /* A long form scrolls, and a refusal below the fold reads as a dead button. */
          <div ref={(at) => at?.scrollIntoView?.({ block: "nearest" })}>
            <Refusal>{refused}</Refusal>
          </div>
        )}
      </form>
    </Modal>
  );
}
