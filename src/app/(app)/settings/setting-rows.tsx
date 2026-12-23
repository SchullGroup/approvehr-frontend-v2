"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Button, Skeleton, StatusLine, Switch } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/cn";

/**
 * How a settings page reads: one line for each setting, its name on the left and
 * what it is set to on the right.
 *
 * `SettingRow` opens something (its own page, or a pop-up); `SwitchRow` is changed
 * where it stands. Both go inside `SettingRows`. A row that cannot be opened by
 * this person is the same line without the arrow.
 */
export function SettingRows({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <ul className={cn("divide-y divide-line border-y border-line", className)}>
      {children}
    </ul>
  );
}

export type SettingAnswer = {
  text: string;
  /** Something is missing and somebody has to act: said with a dot. */
  waiting?: boolean;
};

const ROW =
  "group flex min-h-12 w-full items-center gap-4 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text";

export function SettingRow({
  label,
  answer,
  loading = false,
  href,
  onOpen,
}: {
  label: string;
  /** What it is set to, in a few words. Left out when it is not known. */
  answer?: SettingAnswer | string | null | undefined;
  loading?: boolean;
  /** Its own page. */
  href?: string;
  /** Or a pop-up on this one. */
  onOpen?: (() => void) | undefined;
}) {
  const said = typeof answer === "string" ? { text: answer } : answer;
  const inside = (
    <>
      <span className="min-w-0 flex-1 text-body-sm font-medium text-ink underline-offset-4 group-hover:underline">
        {label}
      </span>
      {loading ? (
        <Skeleton className="h-4 w-24" />
      ) : (
        said && (
          <span className="tabular min-w-0 text-right text-body-sm text-muted">
            {said.waiting ? (
              <StatusLine tone="waiting" className="whitespace-normal">
                {said.text}
              </StatusLine>
            ) : (
              said.text
            )}
          </span>
        )
      )}
      {(href !== undefined || onOpen) && (
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-faint"
        />
      )}
    </>
  );
  return (
    <li>
      {href !== undefined ? (
        <Link href={href} className={ROW}>
          {inside}
        </Link>
      ) : onOpen ? (
        <button type="button" onClick={onOpen} className={ROW}>
          {inside}
        </button>
      ) : (
        <div className="flex min-h-12 items-center gap-4 py-2.5">{inside}</div>
      )}
    </li>
  );
}

/** The sentence for a change the server refused. */
export const refusalText = (caught: unknown): string =>
  caught instanceof ApiError || caught instanceof Error
    ? caught.message
    : "Something went wrong. Try again.";

/**
 * A setting that is on or off, saved the moment it is pressed.
 *
 * The switch moving is the answer, so nothing else is said when it worked. When
 * it did not, the reason is under the row it belongs to.
 */
export function SwitchRow({
  label,
  detail,
  help,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  /** Only what somebody must read before pressing it. */
  detail?: string | undefined;
  /** What it does, behind the info icon, when the name does not say. */
  help?: string | undefined;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => Promise<unknown>;
}) {
  /* Shows what was pressed while it saves, and goes back if it was refused. */
  const [pressed, setPressed] = useState<boolean | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const said = useId();
  return (
    <li className="flex min-h-12 flex-col justify-center py-2.5">
      <Switch
        label={label}
        {...(detail ? { description: detail } : {})}
        {...(help ? { help } : {})}
        checked={pressed ?? checked}
        disabled={disabled}
        aria-busy={pressed !== null}
        {...(refused ? { "aria-describedby": said } : {})}
        onChange={(event) => {
          if (pressed !== null) return;
          const next = event.target.checked;
          setPressed(next);
          setRefused(null);
          onChange(next)
            .catch((caught: unknown) => setRefused(refusalText(caught)))
            .finally(() => setPressed(null));
        }}
      />
      {refused && (
        <p id={said} role="alert" className="mt-1 text-body-sm text-ink">
          {refused}
        </p>
      )}
    </li>
  );
}

/**
 * The end of every settings pop-up: why it was refused, if it was, beside the
 * two buttons.
 */
export function DialogActions({
  refused,
  busy,
  disabled = false,
  label = "Save",
  cancelLabel = "Cancel",
  onCancel,
  onSave,
}: {
  refused: string | null;
  busy: boolean;
  disabled?: boolean;
  label?: string;
  cancelLabel?: string;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <>
      {refused && (
        <p
          role="alert"
          className="mr-auto min-w-48 flex-1 text-body-sm text-ink"
        >
          {refused}
        </p>
      )}
      <Button variant="ghost" disabled={busy} onClick={onCancel}>
        {cancelLabel}
      </Button>
      <Button
        variant="accent"
        loading={busy}
        disabled={disabled}
        onClick={onSave}
      >
        {label}
      </Button>
    </>
  );
}
