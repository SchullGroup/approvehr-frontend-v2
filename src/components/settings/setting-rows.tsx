"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Switch } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

/**
 * The lines of a settings page: what it is on the left, the answer on the right.
 *
 * Three kinds of line and nothing else. `SettingRow` opens something (or, with
 * nothing to open, only says its answer), `SettingSwitch` is changed where it
 * stands, and a line that is neither is a `SettingRow` with no `onOpen`. A
 * setting shown on two pages is the same component with the same words.
 */
export function SettingRows({ children }: { children: React.ReactNode }) {
  return (
    <ul className="divide-y divide-line border-y border-line">{children}</ul>
  );
}

const LINE = "flex min-h-12 w-full items-center gap-4 py-3 text-left";
const PRESS =
  " transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text";

export function SettingRow({
  label,
  note,
  value,
  href,
  onOpen,
  stack = false,
}: {
  label: string;
  /** Under the label, and only for what the answer cannot say. */
  note?: string | undefined;
  value?: React.ReactNode;
  href?: string;
  onOpen?: (() => void) | undefined;
  /** On a phone the answer goes under the name, for a row whose note is a
      sentence: side by side, each was a few words wide. */
  stack?: boolean;
}) {
  const inside = (
    <>
      <span className="min-w-0 flex-1 text-body-sm">
        <span className="block font-medium text-ink">{label}</span>
        {stack && <span className="mt-0.5 block sm:hidden">{value}</span>}
        {note && <span className="mt-0.5 block text-muted">{note}</span>}
      </span>
      {value !== undefined && (
        <span
          className={`tabular max-w-[60%] text-right text-body-sm text-body${stack ? " max-sm:hidden" : ""}`}
        >
          {value}
        </span>
      )}
      {(href || onOpen) && (
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted"
        />
      )}
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className={LINE + PRESS}>
          {inside}
        </Link>
      ) : onOpen ? (
        <button type="button" onClick={onOpen} className={LINE + PRESS}>
          {inside}
        </button>
      ) : (
        <div className={LINE}>{inside}</div>
      )}
    </li>
  );
}

/** Why something was not done, said beside what was pressed. */
export function Refusal({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  if (!children) return null;
  return (
    <p role="alert" className={`text-body-sm text-ink ${className}`}>
      {children}
    </p>
  );
}

/** The API's own sentence where it gave one. */
export function reasonOf(
  caught: unknown,
  otherwise = "That did not save. Try again.",
): string {
  return caught instanceof ApiError ? caught.message : otherwise;
}

/**
 * A setting that saves as it is pressed. The switch moving is the answer, so
 * only a refusal is said, under it.
 */
export function SettingSwitch({
  label,
  description,
  help,
  checked,
  busy = false,
  save,
}: {
  label: string;
  description?: React.ReactNode;
  /** What it does, behind the info icon, when the name does not say. */
  help?: string | undefined;
  checked: boolean;
  busy?: boolean;
  /** Reject to refuse. Resolving says nothing: the switch has moved. */
  save: (next: boolean) => Promise<unknown>;
}) {
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const change = async (next: boolean) => {
    setSaving(true);
    setRefused(null);
    try {
      await save(next);
    } catch (caught) {
      setRefused(reasonOf(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full">
      <Switch
        label={label}
        description={description}
        {...(help ? { help } : {})}
        checked={checked}
        disabled={busy || saving}
        onChange={(event) => void change(event.target.checked)}
      />
      <Refusal className="mt-2">{refused}</Refusal>
    </div>
  );
}

/** A `SettingSwitch` as one line of `SettingRows`. */
export function SettingSwitchRow(
  props: React.ComponentProps<typeof SettingSwitch>,
) {
  return (
    <li className="flex min-h-12 items-center py-3">
      <SettingSwitch {...props} />
    </li>
  );
}
