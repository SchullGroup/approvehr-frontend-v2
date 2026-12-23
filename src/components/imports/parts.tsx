"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/imports/spec";
import { fieldOf } from "./questions";

/** A press that reads as a link, for the end of a line. */
export function LineButton({
  className,
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "min-h-8 shrink-0 rounded-sm text-body-sm font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text",
        className,
      )}
      {...props}
    />
  );
}

/**
 * One step of the import, alone on the page: what it is, what is needed, one main button.
 *
 * It arrives in place of the step before it, so focus moves to its heading: a keyboard or screen-reader
 * user was on a button that is gone.
 */
export function Step({
  title,
  line,
  after,
  children,
  back,
  actions,
  error,
}: {
  title: string;
  /** One quiet line under the title. */
  line?: React.ReactNode;
  /** How much is left, when there is more to come. */
  after?: string | undefined;
  children?: React.ReactNode;
  back?: { label: string; onSelect: () => void } | undefined;
  /** The main button, last. */
  actions: React.ReactNode;
  /** Why the last press did not work, beside the button that was pressed. */
  error?: string | null | undefined;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    /* Absent in jsdom. */
    window.scrollTo?.({ top: 0 });
  }, [title]);

  return (
    <section aria-labelledby={id} className="max-w-[44rem]">
      <h2
        ref={heading}
        id={id}
        tabIndex={-1}
        className="text-h4 text-balance text-ink outline-none"
      >
        {title}
      </h2>
      {line && <div className="mt-1 text-body-sm text-muted">{line}</div>}
      {children && <div className="mt-5">{children}</div>}

      <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-3">
        {actions}
        {back && (
          <Button variant="ghost" onClick={back.onSelect}>
            {back.label}
          </Button>
        )}
        {after && <p className="text-body-sm text-muted sm:ml-auto">{after}</p>}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-body-sm text-ink">
          {error}
        </p>
      )}
    </section>
  );
}

/** One thing to answer: what it is on the left, the box on the right, stacked on a phone. */
export function AnswerRow({
  title,
  detail,
  children,
}: {
  title: React.ReactNode;
  detail?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-x-6 gap-y-2 border-b border-line py-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-medium break-words text-ink">{title}</p>
        {detail && (
          <div className="text-body-sm break-words text-muted">{detail}</div>
        )}
      </div>
      {children && <div className="w-full shrink-0 sm:w-64">{children}</div>}
    </li>
  );
}

/**
 * The right value for a cell.
 *
 * It holds what is being typed itself. The import keeps corrections trimmed, and a box that showed the
 * trimmed one back swallowed every space as it was typed: "Site Manager" came out "SiteManager".
 */
export function FixInput({
  dictionary,
  heading,
  label,
  value,
  onFix,
}: {
  dictionary: Dictionary<string>;
  /** The column's heading, for its example and its list of values. */
  heading: string;
  label: string;
  value: string;
  onFix: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  /* The same answer given to every row arrives from outside. */
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (text.trim() !== value) setText(value);
  }
  const listId = useId();
  const field = fieldOf(dictionary, heading);
  const spec = field === null ? undefined : dictionary.byField.get(field);
  const choices = spec?.dropdown;
  return (
    <>
      <Input
        aria-label={label}
        value={text}
        autoComplete="off"
        {...(choices ? { list: listId } : {})}
        placeholder={spec?.example ? `Such as ${spec.example}` : ""}
        onChange={(event) => {
          setText(event.target.value);
          onFix(event.target.value);
        }}
      />
      {choices && (
        <datalist id={listId}>
          {choices.map((choice) => (
            <option key={choice} value={choice} />
          ))}
        </datalist>
      )}
    </>
  );
}
