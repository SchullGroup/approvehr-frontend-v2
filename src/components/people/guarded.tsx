"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/**
 * A NIN, a bank account, a pension PIN, a TIN, an NHF number.
 *
 * Masked until somebody asks for it, on HR's page and on the person's own. The
 * API redacts exactly these fields by name in the audit trail — `SENSITIVE_EMPLOYEE_FIELDS` in
 * `approvehr-api/src/lib/audit.ts` records that an account number *changed* and
 * never what it changed to, so the log does not become a second copy of the
 * data. A record page that prints them permanently on a monitor in an open
 * office undoes that at the one place it matters.
 *
 * The last four digits are enough to confirm you have the right account. The
 * rest is one click away for whoever has to read it out to a bank.
 *
 * Without the permission there is no button, rather than a disabled one or a
 * sentence explaining the refusal — the same choice `RecordHistory` makes for
 * the audit panel. A control that cannot work is worse present than absent, and
 * the masked value still answers the question somebody usually has, which is
 * "is this the right account".
 */
export function Guarded({
  value,
  canReveal,
}: {
  value: string;
  /** `VIEW_SALARIES`, or their own record. The API is asked the same. */
  canReveal: boolean;
}) {
  const [shown, setShown] = useState(false);
  const masked =
    value.length > 4 ? `•••• ${value.slice(-4)}` : "•".repeat(value.length);
  const revealed = shown && canReveal;

  return (
    <span className="inline-flex items-center gap-2">
      <span className="tabular">{revealed ? value : masked}</span>
      {!revealed && (
        <span className="sr-only">
          , hidden. Only the last four characters are shown.
        </span>
      )}
      {canReveal && (
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          className="inline-flex items-center gap-1 rounded-xs text-meta font-medium text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
        >
          {shown ? (
            <EyeOff aria-hidden="true" className="size-3" />
          ) : (
            <Eye aria-hidden="true" className="size-3" />
          )}
          {shown ? "Hide" : "Show"}
        </button>
      )}
    </span>
  );
}
