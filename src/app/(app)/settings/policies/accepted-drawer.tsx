"use client";

import { useState } from "react";
import { Drawer, LoadState, SegmentedControl } from "@/components/ui";
import type { ApiPolicy } from "@/lib/api/conduct";
import {
  acceptanceLabel,
  dayLabel,
  useAcknowledgements,
} from "@/lib/store/conduct";
import { CopyButton } from "../webhooks";

/**
 * Who has accepted a section, and who has not.
 *
 * **There is no reminder transport.** Publishing notifies every account through the
 * notifications module; there is no "remind the outstanding" endpoint. So the useful
 * thing here is the list itself: copy the names and message them, which is what
 * actually happens in a Nigerian small business.
 *
 * TODO(reminders): when a transport exists, the adapter goes in the API's
 * notifications module as a "notify these employees about this policy" call, and
 * this button posts to it instead of writing to the clipboard.
 */
export function AcceptedDrawer({
  policy,
  open,
  onClose,
}: {
  policy: ApiPolicy;
  open: boolean;
  onClose: () => void;
}) {
  const [state, setState] = useState<"outstanding" | "accepted">(
    policy.outstandingCount > 0 ? "outstanding" : "accepted",
  );
  const list = useAcknowledgements(policy.id, state);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={policy.title}
      description={`Version ${String(policy.version)}, ${acceptanceLabel(policy).toLowerCase()}`}
      size="lg"
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label="Who to show"
            value={state}
            onChange={setState}
            options={[
              {
                value: "outstanding",
                label: `Not accepted (${String(policy.outstandingCount)})`,
              },
              {
                value: "accepted",
                label: `Accepted (${String(policy.acceptedCount)})`,
              },
            ]}
          />
          {list.rows.length > 0 && (
            <CopyButton
              value={list.rows.map((row) => row.name).join(", ")}
              label="Copy the names"
            />
          )}
        </div>

        {!list.available ? (
          <p className="text-body-sm text-muted">
            Who has accepted is kept on the server.
          </p>
        ) : (
          <LoadState
            loading={list.loading}
            error={list.error}
            subject="who has accepted"
            hasData={list.rows.length > 0}
            skeleton="list"
          >
            {list.rows.length === 0 ? (
              <p className="text-body-sm text-muted">
                {state === "outstanding"
                  ? "Everybody has accepted this version."
                  : "Nobody has accepted this version yet."}
              </p>
            ) : (
              <>
                <ul className="divide-y divide-line border-y border-line text-body-sm">
                  {list.rows.map((row) => (
                    <li
                      key={row.employeeId}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-ink">
                          {row.name}
                        </span>
                        <span className="block text-muted">
                          {[row.employeeNo, row.jobTitle]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </span>
                      <span className="tabular text-muted sm:text-right">
                        {row.accepted ? (
                          <>
                            {dayLabel(row.acceptedAt?.slice(0, 10) ?? null)}
                            {row.ipAddress && (
                              <span className="block">
                                from {row.ipAddress}
                              </span>
                            )}
                          </>
                        ) : (
                          row.previouslyAcceptedVersion !== null &&
                          `Accepted version ${String(row.previouslyAcceptedVersion)}`
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                {list.total > list.rows.length && (
                  <p className="text-body-sm text-muted">
                    Showing {list.rows.length} of {list.total}.
                  </p>
                )}
                {state === "accepted" && (
                  <p className="text-body-sm text-muted">
                    A click and an IP address, not a signature.
                  </p>
                )}
              </>
            )}
          </LoadState>
        )}
      </div>
    </Drawer>
  );
}
