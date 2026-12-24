"use client";

import { Button, Fact, Facts, LedgerSection } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import type { ApiReminderBreak } from "@/lib/api/wellness";
import { usePush } from "@/lib/store/push";
import { breakText } from "@/lib/wellness/reminders";

/**
 * How a reminder reaches you, and what it does not do.
 *
 * Written from the API's own account of delivery (the wellness reminders
 * handover), and held to what it can promise. The API sends a notification and
 * cannot tell this screen whether a device rang, so nothing here says a reminder
 * was "delivered", and there is no count of reminders, because the design records
 * no act and has none to show. The words to keep out are in
 * `tests/wellness-reminders-delivery.test.tsx`.
 *
 * ## Every line is a limit somebody would otherwise find out by surprise
 *
 * Only while you are at work, only once, only at the clock's minute marks, your
 * own settings first, and nobody at the company can see whether you got one. Each
 * is a thing a person asks about the first time a reminder does not appear, or
 * does, at an odd moment.
 * Each is a few words here with the rest behind its icon, except who can see it:
 * that one is a promise, so it is written out.
 *
 * ## The one live control is turning notifications on in this browser
 *
 * `/settings/notifications` has the same switch, behind the settings permission,
 * so a link there would send an ordinary employee to a refusal. The screen uses
 * the same `usePush` the settings panel does and asks from here, which is the
 * thing a person who has just saved a reminder wants to be able to do. A browser
 * that has blocked notifications is told that only its own site settings can undo
 * it, rather than being offered a button that silently does nothing.
 */

export function ReminderDelivery({
  breaks = [],
}: {
  /** The named breaks in force, if there are any. */
  breaks?: readonly ApiReminderBreak[];
}) {
  return (
    <LedgerSection title="How reminders reach you">
      <Facts>
        {breaks.length > 0 && (
          <Fact label="Named breaks">
            {breaks.map((entry) => (
              <span key={entry.name} className="block">
                {breakText(entry)}
              </span>
            ))}
          </Fact>
        )}
        <Fact label="Sent to">
          <With
            id="wellness-reminder-where"
            label="Where reminders are sent"
            text="Sent as notifications to your phone and browser, where you have allowed them."
          >
            Your phone and browser
          </With>
        </Fact>
        <BrowserStatus />
        <Fact label="Sent">
          <With
            id="wellness-reminder-when"
            label="When reminders are sent"
            text="Inside your company's working hours and, if your company records attendance, only while you are clocked in. Not on rest days, public holidays or approved leave."
          >
            Only while you are at work
          </With>
        </Fact>
        <Fact label="Timing">
          <With
            id="wellness-reminder-once"
            label="About the timing"
            text="Each one comes once, at the minute marks of the clock. A 15-minute reminder arrives at :00, :15, :30 and :45, and a named break arrives when it starts. A missed one is not sent again."
          >
            Once each, on the clock
          </With>
        </Fact>
        <Fact label="If your company has them on">
          <With
            id="wellness-reminder-yours"
            label="About your company's reminders"
            text="Switching reminders off for yourself stops yours, even if your company has them on."
          >
            Your own settings win
          </With>
        </Fact>
      </Facts>
      <p className="mt-4 max-w-prose text-body-sm text-body">
        Nobody at your company can see whether you received or opened a
        reminder, and a reminder never says anything about your health.
      </p>
    </LedgerSection>
  );
}

/** An answer, and the rest of it behind the icon. */
function With({
  id,
  label,
  text,
  children,
}: {
  id: string;
  label: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      {children}
      <InfoTooltip id={id} label={label} text={text} />
    </span>
  );
}

/**
 * Whether this browser is set up, said as a fact about the browser and not about
 * any reminder: an `on` here is a subscription, and the API cannot say a device
 * will ring.
 */
function BrowserStatus() {
  const push = usePush();

  switch (push.state) {
    case "off":
      return (
        <Fact label="This browser">
          <Button
            size="sm"
            variant="outline"
            loading={push.busy}
            onClick={() => void push.enable()}
          >
            Turn on in this browser
          </Button>
          {push.error && (
            <span role="alert" className="mt-2 block font-normal">
              {push.error}
            </span>
          )}
        </Fact>
      );
    case "on":
      return <Fact label="This browser">Set up</Fact>;
    case "blocked":
      return (
        <Fact label="This browser">
          <With
            id="wellness-reminder-blocked"
            label="About blocked notifications"
            text="This browser has blocked notifications for this site. Only the browser's own site settings can change that."
          >
            Blocked
          </With>
        </Fact>
      );
    case "unsupported":
      return <Fact label="This browser">Cannot show notifications</Fact>;
    case "unconfigured":
      return (
        <Fact label="This browser">
          <With
            id="wellness-reminder-server"
            label="About browser notifications"
            text="Browser notifications are not set up on this server yet. Ask your administrator."
          >
            Not available yet
          </With>
        </Fact>
      );
    default:
      /* Still working it out: say nothing rather than guess. */
      return null;
  }
}
