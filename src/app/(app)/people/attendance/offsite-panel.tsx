"use client";

import { useEffect, useState } from "react";
import { Ship } from "lucide-react";
import {
  Avatar,
  Button,
  ConfirmDialog,
  EmptyState,
  LoadState,
  Money,
  StatusLine,
} from "@/components/ui";
import { PersonName } from "@/components/people/person-name";
import { ApiError } from "@/lib/api/client";
import {
  offsiteApi,
  type ApiOffsite,
  type ApiOffsiteStay,
} from "@/lib/api/offsite";
import { naira } from "@/lib/api/payroll";
import { useSession } from "@/lib/store/session";
import { formatDay, formatDayRange } from "@/lib/time";
import { daysBetween, stayPhase, type StayPhase } from "./offsite-days";
import { OffsiteDialog } from "./offsite-dialog";
import { RowMenu } from "./page-menu";
import { useOpened } from "./use-opened";

const HEADING: Record<StayPhase, ["good" | "quiet", string]> = {
  now: ["good", "Away now"],
  next: ["quiet", "Going"],
  past: ["quiet", "Back"],
};

/** Earlier stays shown before "Show all". */
const PAST = 10;

/**
 * Who is working away, such as offshore, where there is nowhere to clock in.
 *
 * Each set of dates counts as days at work, and pays its bonus by itself. Offline there is no
 * company to read, so the list is simply empty.
 */
export function OffsitePanel({ today }: { today: string }) {
  const { isConnected } = useSession();
  const [data, setData] = useState<ApiOffsite | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tick, setTick] = useState(0);
  const [allPast, setAllPast] = useState(false);
  const editing = useOpened<ApiOffsiteStay | "new">();
  const removing = useOpened<ApiOffsiteStay>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    const controller = new AbortController();
    offsiteApi.list(controller.signal).then(
      (found) => {
        setData(found);
        setError(null);
      },
      (caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError ? caught : null);
        setData((was) => was ?? { stays: [], approvedThrough: null });
      },
    );
    return () => controller.abort();
  }, [isConnected, tick]);

  const reload = () => setTick((t) => t + 1);
  const stays = isConnected ? (data?.stays ?? null) : [];
  const add = (
    <Button variant="accent" onClick={() => editing.show("new")}>
      Add dates
    </Button>
  );

  async function remove(stay: ApiOffsiteStay) {
    setBusy(true);
    setRefused(null);
    try {
      await offsiteApi.remove(stay.id);
      removing.hide();
      reload();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Working away">
      <LoadState
        loading={stays === null && error === null}
        error={error}
        subject="who is working away"
        onRetry={reload}
        skeleton="list"
        hasData={stays !== null}
      >
        {stays !== null &&
          (stays.length === 0 ? (
            <EmptyState
              plain
              icon={<Ship aria-hidden="true" />}
              title="Nobody is working away"
              description="Add the dates somebody is offshore or on a site with no clock-in. They count as at work."
              action={isConnected ? add : undefined}
            />
          ) : (
            <div className="flex flex-col gap-8">
              <div className="flex justify-end">{add}</div>
              {(["now", "next", "past"] as const).map((phase) => {
                const all = stays.filter(
                  (stay) => stayPhase(stay, today) === phase,
                );
                if (all.length === 0) return null;
                const list =
                  phase === "past" && !allPast ? all.slice(0, PAST) : all;
                const [tone, label] = HEADING[phase];
                return (
                  <section key={phase} aria-label={label}>
                    <h2 className="flex items-center gap-2 border-b border-line pb-3">
                      <StatusLine tone={tone} strong>
                        {label}
                      </StatusLine>
                      <span className="tabular text-body-sm text-muted">
                        {all.length}
                      </span>
                    </h2>
                    <ul className="divide-y divide-line">
                      {list.map((stay) => (
                        <Stay
                          key={stay.id}
                          stay={stay}
                          today={today}
                          onEdit={() => editing.show(stay)}
                          onRemove={() => {
                            setRefused(null);
                            removing.show(stay);
                          }}
                        />
                      ))}
                    </ul>
                    {list.length < all.length && (
                      <button
                        type="button"
                        onClick={() => setAllPast(true)}
                        className="mt-2 min-h-10 cursor-pointer text-body-sm font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {`Show all ${String(all.length)}`}
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          ))}
      </LoadState>

      {editing.value && (
        <OffsiteDialog
          key={editing.key}
          open={editing.open}
          stay={editing.value === "new" ? null : editing.value}
          approvedThrough={data?.approvedThrough ?? null}
          lastPlace={stays?.[0]?.place ?? null}
          onClose={editing.hide}
          onSaved={() => {
            editing.hide();
            reload();
          }}
        />
      )}
      {removing.value && (
        <ConfirmDialog
          open={removing.open}
          onClose={removing.hide}
          onConfirm={() => void remove(removing.value!)}
          tone="danger"
          loading={busy}
          confirmLabel="Remove these dates"
          cancelLabel="Keep them"
          title={`Remove ${removing.value.name}'s dates?`}
          body={
            <p>{`${removing.value.place}, ${datesOf(removing.value)}. Days they did not clock in will show as absent.`}</p>
          }
          {...(refused ? { notice: refused } : {})}
        />
      )}
    </section>
  );
}

const datesOf = (stay: ApiOffsiteStay) =>
  stay.endDate
    ? formatDayRange(stay.startDate, stay.endDate)
    : `from ${formatDay(stay.startDate)}`;

function Stay({
  stay,
  today,
  onEdit,
  onRemove,
}: {
  stay: ApiOffsiteStay;
  today: string;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const days = daysBetween(stay.startDate, stay.endDate ?? today);
  return (
    <li className="flex items-center gap-3 py-3.5">
      <Avatar
        name={stay.name}
        employeeId={stay.employeeId}
        size="sm"
        tone="accent"
      />
      <div className="min-w-0 flex-1">
        <PersonName
          id={stay.employeeId}
          name={stay.name}
          className="truncate text-body-sm font-medium text-ink"
        />
        <p className="text-meta text-muted">
          {`${stay.place}, ${datesOf(stay)}`}
        </p>
      </div>
      <div className="shrink-0 text-right text-body-sm">
        {days > 0 && (
          <p className="tabular text-ink">
            {`${String(days)} ${days === 1 ? "day" : "days"}`}
            {!stay.endDate && " so far"}
          </p>
        )}
        {stay.dailyBonusKobo !== null && (
          <p className="text-meta text-muted">
            <Money amount={naira(stay.dailyBonusKobo)} size="inherit" /> a day
          </p>
        )}
      </div>
      <RowMenu
        label={`Actions for ${stay.name}`}
        items={[
          { label: "Change dates", onSelect: onEdit },
          {
            label: "Remove",
            onSelect: onRemove,
            tone: "danger",
            available: stay.paidDays === 0,
          },
        ]}
      />
    </li>
  );
}
