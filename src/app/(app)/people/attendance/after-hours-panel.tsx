"use client";

import { useEffect, useState } from "react";
import { DoorOpen } from "lucide-react";
import {
  Avatar,
  Button,
  EmptyState,
  Field,
  LoadState,
  Modal,
  Textarea,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { attendanceApi, type ApiAfterHoursScan } from "@/lib/api/attendance";
import { useCan } from "@/lib/permissions";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatTime } from "@/lib/time";
import { shortDate } from "@/lib/today";
import { useOpened } from "./use-opened";

const NOTE_MIN = 3;
const NOTE_MAX = 300;

/**
 * Door scans outside working hours, waiting for HR.
 *
 * A scan at 21:40 might be somebody working late or somebody collecting a
 * forgotten bag, and the door cannot tell. So nothing outside working hours
 * reaches a timesheet until a person says so here.
 *
 * - **Dismiss** needs no reason: the scan stays on record and the day is left
 *   alone.
 * - **Count as extra hours** changes somebody's pay, so it asks for a note
 *   (3–300 characters) that is kept with the correction.
 *
 * Either way the row leaves the list, which is the answer. A 409 means somebody
 * else decided it first, so the row goes and the line above the list says so.
 *
 * Offline there is no door to scan, so the list is simply empty.
 */
export function AfterHoursPanel() {
  const allowed = useCan("EDIT_RECORDS");
  const { isConnected } = useSession();
  const timeZone = useOrgTimezone();

  const [scans, setScans] = useState<ApiAfterHoursScan[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tick, setTick] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const counting = useOpened<ApiAfterHoursScan>();
  /** Why the last decision was turned down. */
  const [refused, setRefused] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const ask = allowed && isConnected;

  useEffect(() => {
    if (!ask) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        const rows = await attendanceApi.afterHours(
          { status: "PENDING" },
          controller.signal,
        );
        if (!cancelled) {
          setScans(rows);
          setError(null);
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (!cancelled) {
          setScans([]);
          setError(e instanceof ApiError ? e : null);
        }
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [ask, tick]);

  if (!allowed) return null;

  const rows = ask ? scans : [];

  const leave = (id: string) =>
    setScans((current) => (current ?? []).filter((r) => r.punchId !== id));

  async function decide(id: string, action: () => Promise<unknown>) {
    setBusyId(id);
    setRefused(null);
    try {
      await action();
      leave(id);
      counting.hide();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        leave(id);
        counting.hide();
      }
      setRefused(
        e instanceof ApiError ? e.message : "Something went wrong. Try again.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const about = counting.value;
  const trimmed = note.trim();
  const noteOk = trimmed.length >= NOTE_MIN && trimmed.length <= NOTE_MAX;

  return (
    <section aria-label="After hours">
      <LoadState
        loading={rows === null && error === null}
        error={error}
        subject="the after-hours scans"
        onRetry={() => setTick((t) => t + 1)}
        skeleton="list"
        hasData={rows !== null}
      >
        {refused && !counting.open && (
          <p role="alert" className="mb-3 text-body-sm text-body">
            {refused}
          </p>
        )}
        {rows !== null &&
          (rows.length === 0 ? (
            <EmptyState
              plain
              icon={<DoorOpen aria-hidden="true" />}
              title="No late scans to decide"
            />
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {rows.map((scan) => {
                const busy = busyId === scan.punchId;
                return (
                  <li
                    key={scan.punchId}
                    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        name={scan.employeeName}
                        employeeId={scan.employeeId}
                        size="sm"
                        tone="accent"
                      />
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium text-ink">
                          {scan.employeeName}
                        </p>
                        <p className="flex flex-wrap gap-x-3 text-meta text-muted">
                          <span className="tabular">
                            {`${shortDate(scan.workDate)}, ${formatTime(scan.punchedAt, timeZone)}`}
                          </span>
                          <span>{scan.deviceLabel}</span>
                          {scan.nonWorkingDay && (
                            <span>weekend or holiday</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId !== null}
                        loading={busy && !counting.open}
                        onClick={() =>
                          void decide(scan.punchId, () =>
                            attendanceApi.dismissAfterHours(scan.punchId, {}),
                          )
                        }
                      >
                        Dismiss
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId !== null}
                        onClick={() => {
                          setRefused(null);
                          setNote("");
                          counting.show(scan);
                        }}
                      >
                        Count as extra hours
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ))}
      </LoadState>

      {about && (
        <Modal
          open={counting.open}
          size="sm"
          onClose={counting.hide}
          title={`Count ${about.employeeName}'s extra hours`}
          description={`${shortDate(about.workDate)}, ${formatTime(about.punchedAt, timeZone)}, ${about.deviceLabel}`}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busyId !== null}
                onClick={counting.hide}
              >
                Cancel
              </Button>
              <Button
                variant="accent"
                disabled={!noteOk || busyId !== null}
                loading={busyId !== null}
                onClick={() =>
                  void decide(about.punchId, () =>
                    attendanceApi.countAfterHours(about.punchId, {
                      note: trimmed,
                    }),
                  )
                }
              >
                Count it
              </Button>
            </>
          }
        >
          <Field
            label="Note"
            required
            help="Why this counts. It is kept with the correction."
            {...(refused ? { error: refused } : {})}
          >
            <Textarea
              rows={3}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </Modal>
      )}
    </section>
  );
}
