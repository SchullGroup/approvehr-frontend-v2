"use client";

import { useState } from "react";
import { Button, LoadState } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { WellnessArt } from "@/components/wellness";
import type { ApiReminderPolicy } from "@/lib/api/wellness";
import { useMyReminders } from "@/lib/store/wellness";
import { SOURCE_LABEL, intervalsText } from "@/lib/wellness/reminders";
import { ReminderDelivery } from "./reminders-delivery";
import { ReminderPolicyDialog } from "./reminder-policy-dialog";
import { WellnessAction } from "./wellness-shell";

/**
 * Reminders: when to be told to take a break, and which breaks have a name.
 *
 * ## Yours replaces the company's, as a whole
 *
 * A person's settings are written whole and deleted whole. Inheriting field by
 * field would let a change to the company default quietly alter the reminders of
 * somebody who had said what they wanted, so the cost is that their own settings
 * do not follow later changes to the default. The info icon beside whose they are
 * says so, once, where somebody who set their own would look.
 *
 * ## Nobody else's are shown to anybody
 *
 * That a person turned reminders off is itself a wellness fact, so there is no
 * list of who has their own and no way to read one. The company default is the
 * only policy more than one person can see.
 *
 * ## Nothing is sent until something is saved
 *
 * The API sends reminders from a scheduler, and only for a **saved** policy: a
 * person's own, else the company's. Before either exists the API still answers
 * with the built-in 15 and 30 minutes (`source: "DEFAULT"`) so the form has
 * something to start from, and this screen used to draw that answer exactly as it
 * draws a saved one, "Reminders: On, every 15 and 30 minutes", for somebody who
 * would never be sent one. A policy that has not been saved is now drawn as
 * suggestions, says nothing is being sent, and its button is the call to action
 * ("Set up reminders", and then Save).
 *
 * The company's own default is a setting, so it is on the Settings tab for the
 * people who may change it. What delivery looks like, and its limits, is in
 * `reminders-delivery.tsx`.
 */

export function RemindersScreen() {
  const mine = useMyReminders();
  const [editing, setEditing] = useState(false);
  const policy = mine.data;
  /* The built-in answer is a starting point and not a policy: nothing is sent
     for it. Every other source has been saved by somebody. */
  const saved = policy !== null && policy.source !== "DEFAULT";

  return (
    <LoadState
      loading={mine.loading}
      error={mine.error}
      onRetry={mine.reload}
      hasData={policy !== null}
      subject="your reminders"
      skeleton="list"
    >
      {policy && (
        <div className="flex flex-col gap-12">
          <WellnessAction>
            <Button
              variant={saved ? "outline" : "accent"}
              onClick={() => setEditing(true)}
            >
              {saved ? "Edit reminders" : "Set up reminders"}
            </Button>
          </WellnessAction>
          <YourReminders policy={policy} saved={saved} />
          <ReminderDelivery
            breaks={saved && policy.enabled ? policy.breaks : []}
          />
        </div>
      )}

      {editing && policy && (
        <ReminderPolicyDialog
          scope="personal"
          policy={policy}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            mine.reload();
          }}
        />
      )}
    </LoadState>
  );
}

function YourReminders({
  policy,
  saved,
}: {
  policy: ApiReminderPolicy;
  saved: boolean;
}) {
  const on = saved && policy.enabled;
  return (
    <section
      aria-labelledby="your-reminders"
      className="flex items-center gap-5"
    >
      <WellnessArt
        name="drop"
        mood={on ? "happy" : "sleepy"}
        size={92}
        className="max-sm:size-18"
      />
      <div className="min-w-0">
        <h2 id="your-reminders" className="text-body-sm font-medium text-muted">
          Your reminders
        </h2>
        <p className="text-h3 text-ink sm:text-h2">
          {!saved
            ? "Not set up"
            : on
              ? `Every ${intervalsText(policy.intervals)}`
              : "Off"}
        </p>
        <p className="mt-1 text-body-sm text-muted">
          {saved ? (
            <span className="inline-flex items-center gap-2">
              {SOURCE_LABEL[policy.source]}
              {policy.source === "PERSONAL" && (
                <InfoTooltip
                  id="wellness-own-reminders"
                  label="About your own settings"
                  text="Your own settings replace the company default as a whole, and do not follow later changes to it."
                />
              )}
            </span>
          ) : (
            `Nothing is sent to you until you save reminders. Suggested: every ${intervalsText(policy.intervals)}.`
          )}
        </p>
      </div>
    </section>
  );
}
