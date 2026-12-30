"use client";

import { Button, Skeleton, StatusLine } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { LedgerSection } from "@/components/ui/ledger";
import type { ApiPushDevice } from "@/lib/api/push";
import { usePush } from "@/lib/store/push";
import { formatDay } from "@/lib/time";

/**
 * Browser notifications for this device.
 *
 * ## Five states, and none of them is a switch that lies
 *
 * A switch implies on or off. Collapsing the five is how a settings screen ends
 * up showing "off" to somebody who has **blocked** notifications and will press
 * it forever — the browser will not ask again, and only its own site settings
 * can undo that. So `blocked` says what to do instead of offering a control.
 *
 * `unconfigured` is the other one worth keeping separate: the server has no
 * VAPID key, which is not something the person reading can fix. It names what
 * to ask for rather than hiding the section, because a capability that vanishes
 * reads as one the product does not have.
 *
 * ## What a push says, and what it does not
 *
 * A notification is drawn by the operating system, on a screen that may be
 * locked and visible to whoever is holding the phone. So a push carries "a
 * payroll needs approving", never the figure — and the copy below says so,
 * because somebody deciding whether to turn this on is deciding what may appear
 * on their lock screen.
 */
export function PushPanel() {
  const push = usePush();

  return (
    <LedgerSection title="On this device">
      <div className="flex max-w-3xl flex-col gap-3 border-t border-line pt-4 text-body-sm">
        {push.state === "loading" ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="min-w-0 flex-1 basis-64 text-muted">
              {push.state === "unsupported" ? (
                "This browser cannot show notifications. On an iPhone, add ApproveHR to your home screen first."
              ) : push.state === "unconfigured" ? (
                <>
                  Not switched on for this company yet.{" "}
                  <span className="ml-1 inline-flex align-middle">
                    <InfoTooltip
                      label="What the server needs"
                      text="Whoever runs your ApproveHR server has to set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT."
                    />
                  </span>
                </>
              ) : push.state === "blocked" ? (
                "This browser is blocking them. Allow notifications for this site in the browser\u2019s own settings, then come back."
              ) : (
                "It says what needs you and never a figure, and can show on a locked screen."
              )}
            </p>
            {push.state === "on" && (
              <span className="flex items-center gap-4">
                <StatusLine tone="good">On</StatusLine>
                <Button
                  variant="outline"
                  loading={push.busy}
                  onClick={() => void push.disable()}
                >
                  Turn off
                </Button>
              </span>
            )}
            {push.state === "off" && (
              <Button
                variant="outline"
                loading={push.busy}
                onClick={() => void push.enable()}
              >
                Turn on
              </Button>
            )}
          </div>
        )}

        {push.error && (
          <p role="alert" className="text-ink">
            {push.error}
          </p>
        )}

        {push.devices.length > 0 && (
          <ul className="flex flex-col gap-1 text-muted">
            {push.devices.map((device) => (
              <Device key={device.id} device={device} />
            ))}
          </ul>
        )}
      </div>
    </LedgerSection>
  );
}

function Device({ device }: { device: ApiPushDevice }) {
  return (
    <li>
      {browserName(device.userAgent)}, since {formatDay(device.createdAt)}
      {/* Shown rather than quietly dropped: "why did I stop getting these"
          otherwise has no answer on any screen. */}
      {device.gone && ". Stopped receiving"}
    </li>
  );
}

/**
 * A user-agent string as something a person recognises.
 *
 * Deliberately crude and deliberately not a parser: the string is unreliable by
 * design and the only job here is to help somebody tell two of their own
 * devices apart. An unrecognised one shows as "A browser" rather than the raw
 * string, which is unreadable and tells them nothing.
 */
function browserName(userAgent: string | null): string {
  if (!userAgent) return "A browser";
  const mobile = /Mobile|Android|iPhone|iPad/.test(userAgent)
    ? " (phone or tablet)"
    : "";
  if (/Edg\//.test(userAgent)) return `Edge${mobile}`;
  if (/OPR\//.test(userAgent)) return `Opera${mobile}`;
  if (/Firefox\//.test(userAgent)) return `Firefox${mobile}`;
  if (/Chrome\//.test(userAgent)) return `Chrome${mobile}`;
  if (/Safari\//.test(userAgent)) return `Safari${mobile}`;
  return `A browser${mobile}`;
}
