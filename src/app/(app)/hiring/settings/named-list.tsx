"use client";

import { useState, type ReactNode } from "react";
import { Button, Field, Input } from "@/components/ui";

/** Adding one more to a list of names, with the list under it. */
export function AddName({
  label,
  placeholder,
  maxLength,
  button,
  busy,
  onAdd,
}: {
  label: string;
  placeholder: string;
  maxLength: number;
  button: string;
  busy: boolean;
  /** Answers whether it was added: a refused name stays in the box. */
  onAdd: (name: string) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const clean = name.trim();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (clean === "") return;
        void onAdd(clean).then((ok) => {
          if (ok) setName("");
        });
      }}
    >
      <Field label={label} className="min-w-56 flex-1 sm:max-w-sm">
        <Input
          value={name}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Button
        type="submit"
        variant="accent"
        disabled={clean === ""}
        loading={busy && clean !== ""}
      >
        {button}
      </Button>
    </form>
  );
}

/** Changing one of them where it stands. */
export function RenameRow({
  name,
  maxLength,
  busy,
  onSave,
  onCancel,
}: {
  name: string;
  maxLength: number;
  busy: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(name);
  return (
    <form
      className="flex min-w-56 flex-1 flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft.trim());
      }}
    >
      <Input
        value={draft}
        maxLength={maxLength}
        aria-label={`Rename ${name}`}
        className="min-w-48 flex-1"
        onChange={(event) => setDraft(event.target.value)}
      />
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={draft.trim() === "" || busy}
      >
        Save
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}

/** What the last press was refused for, beside the list it was about. */
export function Refusal({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-body-sm font-medium text-ink">
      {children}
    </p>
  );
}
