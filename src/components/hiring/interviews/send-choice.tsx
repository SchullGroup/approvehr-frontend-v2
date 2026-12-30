"use client";

import { useId } from "react";
import { Switch, TextLink } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import type { EmailReadiness } from "@/lib/hiring/comms/model";
import { whyNotSent } from "@/lib/hiring/comms/why-not-sent";
import type { InviteExplainer } from "@/lib/hiring/interviews/model";
import { senderLine } from "@/lib/hiring/interviews/words";

/**
 * Asking, before an interview is booked, changed or cancelled, whether to email the
 * message about it.
 *
 * ## Nothing is sent unless somebody chose it
 *
 * The switch is off when the dialog opens. While it is off nothing is said about email
 * at all, except what leaving it off costs somebody who was already told.
 *
 * ## If email cannot leave, that is said here and nowhere else
 *
 * One quiet line at the moment somebody chooses to send: what is missing, and that the
 * interview is saved all the same. Several reasons are given one at a time.
 *
 * ## Who is told what is the API's to say
 *
 * It is behind the information icon, in the API's own words, so this screen cannot
 * promise more than the server does.
 */

/** What stops an email leaving, and what happens instead. Nothing when it can go. */
export function WhyNot({
  readiness,
  instead,
}: {
  readiness: EmailReadiness | null;
  /** "The interview is booked all the same, so tell them yourself." */
  instead: string;
}) {
  const why = whyNotSent(readiness);
  if (!why) return null;
  return (
    <p>
      It will not be emailed. {why.text}{" "}
      {why.fix && (
        <>
          <TextLink href={why.fix.href}>{why.fix.label}</TextLink>.{" "}
        </>
      )}
      {instead}
    </p>
  );
}

export function WhoIsTold({ explainer }: { explainer: InviteExplainer }) {
  const id = useId();
  return (
    <InfoTooltip
      id={id}
      label="What each person is sent"
      text={`The candidate: ${explainer.candidate} Each panelist: ${explainer.panelist}`}
    />
  );
}

export function SendChoice({
  label,
  value,
  onChange,
  readiness,
  explainer,
  whileOff,
  instead,
  disabled = false,
  children,
}: {
  /** "Email Chioma the invitation". */
  label: string;
  value: boolean;
  onChange: (send: boolean) => void;
  readiness: EmailReadiness | null;
  /** The API's account of who is told what. `null` where it does not give one. */
  explainer: InviteExplainer | null;
  /** Only where not sending leaves somebody with the wrong idea. */
  whileOff?: string | null;
  /** What happens when the email cannot leave. */
  instead: string;
  disabled?: boolean;
  /** Said while it is on: what they will see, or what is odd about this one. */
  children?: React.ReactNode;
}) {
  const sender = readiness?.sender ?? null;
  const blocked = whyNotSent(readiness) !== null;
  return (
    <div className="flex min-w-0 flex-col gap-1.5 border-t border-line pt-4 text-body-sm text-muted first:border-t-0 first:pt-0">
      <Switch
        label={label}
        checked={value}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      {!value && whileOff && <p>{whileOff}</p>}
      {value && (
        <>
          {blocked ? (
            <WhyNot readiness={readiness} instead={instead} />
          ) : (
            <>
              {children}
              {sender && (
                <p>
                  {senderLine(sender)}{" "}
                  {explainer && <WhoIsTold explainer={explainer} />}
                </p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
