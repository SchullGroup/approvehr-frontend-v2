"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Field, useFieldControl } from "@/components/ui";
import { tidy } from "@/lib/hiring/screening/criteria";

/**
 * One box that holds chips: type and press Enter, and the word becomes one.
 *
 * A comma ends a chip too, and a pasted list makes one for each line, comma or
 * semicolon. Leaving the box keeps what was typed rather than losing it. While
 * something is typed there is an Add button inside the box, for a phone keyboard with
 * no easy Enter.
 *
 * What a chip is belongs to the caller: `ChipInput` for skills, `PlaceInput` for places.
 */
export function TagField({
  label,
  help,
  error,
  placeholder,
  onCommit,
  children,
}: {
  label: string;
  help?: string | undefined;
  error?: string | undefined;
  placeholder?: string | undefined;
  /** Text that became chips. May hold several, separated. */
  onCommit: (text: string) => void;
  /** The chips so far, each a `Tag`. */
  children: React.ReactNode[];
}) {
  return (
    <Field
      label={label}
      {...(help ? { help } : {})}
      {...(error ? { error } : {})}
    >
      <Box
        label={label}
        placeholder={children.length === 0 ? placeholder : undefined}
        invalid={Boolean(error)}
        onCommit={onCommit}
      >
        {children}
      </Box>
    </Field>
  );
}

function Box({
  label,
  placeholder,
  invalid,
  onCommit,
  children,
}: {
  label: string;
  placeholder: string | undefined;
  invalid: boolean;
  onCommit: (text: string) => void;
  children: React.ReactNode[];
}) {
  const field = useFieldControl();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");

  const commit = (text: string) => {
    setTyped("");
    if (tidy(text) !== "") onCommit(text);
  };

  return (
    <div
      onClick={(event) => {
        if (event.target === event.currentTarget) input.current?.focus();
      }}
      className={cn(
        "flex min-h-10 cursor-text flex-wrap items-center gap-1.5 rounded-md border bg-surface px-2 py-1.5 transition-[border-color,box-shadow] duration-150",
        "has-[input:focus]:border-accent-text has-[input:focus]:ring-3 has-[input:focus]:ring-accent/25",
        invalid ? "border-danger-text" : "border-field-line",
      )}
    >
      {children.length > 0 && (
        <ul role="list" aria-label={label} className="contents">
          {children}
        </ul>
      )}
      <input
        {...field}
        ref={input}
        value={typed}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="done"
        /* Kept clear of the Save bar, which sits over the foot of the page. */
        className="h-7 min-w-20 flex-1 scroll-mb-24 bg-transparent px-1 text-body-sm text-ink placeholder:text-muted focus:outline-none pointer-coarse:text-body-md"
        onChange={(event) => {
          const text = event.target.value;
          if (/[,;\n]/.test(text)) commit(text);
          else setTyped(text);
        }}
        onPaste={(event) => {
          /* A text box drops the line breaks of a pasted list, running its words
             together, so a list is read here before that happens. */
          const text = event.clipboardData.getData("text");
          if (!/\n/.test(text.trim())) return;
          event.preventDefault();
          commit(`${typed}${text}`);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          commit(typed);
        }}
        onBlur={() => commit(typed)}
      />
      {tidy(typed) !== "" && (
        <button
          type="button"
          /* Keeps the box focused, so the next word can be typed straight away. */
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => commit(typed)}
          className="min-h-7 rounded-sm px-2 text-body-sm font-medium text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-accent-text pointer-coarse:min-h-9"
        >
          Add <span className="sr-only">to {label}</span>
        </button>
      )}
    </div>
  );
}

/** One chip. With `onOpen` its words are a button. */
export function Tag({
  name,
  detail,
  onOpen,
  onRemove,
}: {
  name: string;
  /** A quiet word after the name. */
  detail?: string | null;
  onOpen?: () => void;
  onRemove: () => void;
}) {
  const words = (
    <>
      {name}
      {detail && <span className="font-normal text-muted"> {detail}</span>}
    </>
  );
  return (
    <li className="inline-flex max-w-full items-center rounded-full bg-sunken text-body-sm font-medium text-ink">
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Edit ${name}`}
          className="min-h-7 min-w-0 rounded-l-full pr-1 pl-3 text-left underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-accent-text pointer-coarse:min-h-9"
        >
          {words}
        </button>
      ) : (
        <span className="min-w-0 py-1 pr-1 pl-3 leading-5 [overflow-wrap:anywhere]">
          {words}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${name}`}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-text pointer-coarse:size-9"
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </li>
  );
}
