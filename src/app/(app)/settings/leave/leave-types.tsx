"use client";

import { useEffect, useState } from "react";
import {
  Button,
  ConfirmDialog,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import { ApiError } from "@/lib/api/client";
import { leaveApi } from "@/lib/api/leave";
import { filesAvailable } from "@/lib/api/leave-files";
import { carryOverLine } from "@/lib/leave-rollover";
import { useCompanySettings } from "@/lib/store/company";
import { useLeaveFileLimits } from "@/lib/store/leave-files";
import { useLeaveRollover } from "@/lib/store/leave-rollover";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { RowMenu } from "../../people/attendance/page-menu";
import { AddLeaveType } from "./add-leave-type";
import {
  ACCRUAL_LABEL,
  answersOf,
  patchFor,
  whoGetsIt,
  type LeaveTypeAnswers,
  type LeaveTypeChange,
} from "./leave-model";
import { LeaveTypeEditor } from "./leave-type-editor";

type OffType = { id: string; name: string; total: number };

/**
 * The company's leave types: a table, and a row opens its editor.
 *
 * This is load-bearing rather than a preferences screen. The days here are what
 * every balance in the product is measured against, so changing Annual from 20
 * to 22 moves every balance on Leave, on each record and in the booking form.
 *
 * A type is switched off rather than deleted once anybody has asked for it:
 * requests and balances point at the row, so the API keeps it and the booking
 * form drops it. Delete is for one added by mistake, and the API refuses the
 * rest in its own words.
 */
export function LeaveTypes({
  adding,
}: {
  /** Opened by the button in the page's header. */
  adding: { open: boolean; key: string; close: () => void };
}) {
  const { settings, updateLeaveType } = useCompanySettings();
  const { isConnected } = useSession();
  const timeZone = useOrgTimezone();
  const { limits } = useLeaveFileLimits();
  const available = filesAvailable(limits);
  const rollover = useLeaveRollover();
  /* The demo has no job to report on. */
  const carryOver =
    isConnected && rollover ? carryOverLine(rollover, timeZone) : null;

  const [fetched, setFetched] = useState<{
    rows: LeaveTypeAnswers[];
    error: string | null;
  } | null>(null);
  const [tick, setTick] = useState(0);
  const reload = () => setTick((t) => t + 1);

  /** Switched off in this visit, with the request count the API answered. */
  const [offNow, setOffNow] = useState<OffType[]>([]);
  /** Null until the server lists them, and from one that cannot. */
  const [offServer, setOffServer] = useState<
    { id: string; name: string }[] | null
  >(null);

  const editing = useOpened<LeaveTypeAnswers>();
  const archiving = useOpened<LeaveTypeAnswers>();
  const deleting = useOpened<LeaveTypeAnswers>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [restoreRefused, setRestoreRefused] = useState<{
    id: string;
    why: string;
  } | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    let cancelled = false;
    leaveApi
      .types()
      .then((rows) => {
        if (!cancelled) setFetched({ rows: rows.map(answersOf), error: null });
      })
      .catch((caught: unknown) => {
        if (!cancelled)
          setFetched({
            rows: [],
            error:
              caught instanceof ApiError
                ? caught.message
                : "The leave types did not load.",
          });
      });
    leaveApi
      .archivedTypes()
      .then((rows) => {
        if (!cancelled) setOffServer(rows);
      })
      .catch(() => {
        if (!cancelled) setOffServer(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isConnected, tick]);

  const types: LeaveTypeAnswers[] = isConnected
    ? (fetched?.rows ?? [])
    : settings.leave.types.map((type) => ({
        id: null,
        name: type.name,
        entitled: type.entitled,
        accrual: type.accrual,
        carryOverMax: type.carryOverMax,
        minNoticeDays: type.minNoticeDays,
        /* The demo keeps neither rule, so it claims neither. */
        attachmentPolicy: "NONE",
        attachmentRequiredOverDays: null,
        reasonRequired: null,
        eligibleGender: type.eligibleGender ?? null,
      }));

  /* The server's list when it has one, with the count from a switch-off made in
     this visit; otherwise this visit's list alone. */
  const off: OffType[] =
    offServer === null
      ? offNow
      : offServer.map((row) => ({
          ...row,
          total: offNow.find((r) => r.id === row.id)?.total ?? 0,
        }));

  const save = async (type: LeaveTypeAnswers, change: LeaveTypeChange) => {
    if (!isConnected) {
      updateLeaveType(type.name, {
        ...(change.entitled !== undefined ? { entitled: change.entitled } : {}),
        ...(change.accrual !== undefined ? { accrual: change.accrual } : {}),
        ...(change.carryOverMax !== undefined
          ? { carryOverMax: change.carryOverMax }
          : {}),
        ...(change.minNoticeDays !== undefined
          ? { minNoticeDays: change.minNoticeDays }
          : {}),
        ...(change.eligibleGender !== undefined
          ? { eligibleGender: change.eligibleGender }
          : {}),
      });
    } else if (type.id) {
      await leaveApi.updateType(type.id, patchFor(change));
      reload();
    }
    editing.close();
  };

  /** Both ends of a type share this: what it did shows in the lists. */
  const run = async (act: () => Promise<void>) => {
    setBusy(true);
    setRefused(null);
    try {
      await act();
      reload();
    } catch (caught) {
      setRefused(reasonOf(caught));
    } finally {
      setBusy(false);
    }
  };

  const archive = (type: LeaveTypeAnswers | null) =>
    run(async () => {
      if (!type?.id) return;
      const id = type.id;
      const result = await leaveApi.archiveType(id);
      setOffNow((rows) => [
        ...rows.filter((row) => row.id !== id),
        { id, name: type.name, total: result.total ?? 0 },
      ]);
      archiving.close();
    });

  const remove = (type: LeaveTypeAnswers | null) =>
    run(async () => {
      if (!type?.id) return;
      await leaveApi.deleteType(type.id);
      deleting.close();
    });

  const restore = async (row: OffType) => {
    setRestoreRefused(null);
    try {
      await leaveApi.restoreType(row.id);
      setOffNow((rows) => rows.filter((r) => r.id !== row.id));
      reload();
    } catch (caught) {
      setRestoreRefused({ id: row.id, why: reasonOf(caught) });
    }
  };

  return (
    <div className="flex flex-col gap-10">
      <LoadState
        loading={isConnected && fetched === null}
        error={isConnected ? (fetched?.error ?? null) : null}
        subject="the leave types"
        onRetry={reload}
        hasData={types.length > 0}
        skeleton="table"
      >
        <div>
          <TableWrap caption="Leave types" className={LEDGER_TABLE}>
            <THead>
              <TH>Leave type</TH>
              <TH className="max-sm:hidden">Who gets it</TH>
              <TH align="right">Days a year</TH>
              <TH align="right" className="max-sm:hidden">
                Carried over
              </TH>
              {isConnected && (
                <TH>
                  <span className="sr-only">More</span>
                </TH>
              )}
            </THead>
            <TBody>
              {types.map((type) => (
                <TR
                  key={type.id ?? type.name}
                  interactive
                  onClick={rowClick(() => editing.show(type))}
                >
                  <TDPrimary
                    title={
                      <button type="button" onClick={() => editing.show(type)}>
                        {type.name}
                      </button>
                    }
                    subtitle={ACCRUAL_LABEL[type.accrual]}
                  />
                  <TD className="max-sm:hidden">{whoGetsIt(type)}</TD>
                  <TD align="right" className="tabular text-ink">
                    {type.entitled}
                  </TD>
                  <TD align="right" className="tabular max-sm:hidden">
                    {type.carryOverMax > 0
                      ? `Up to ${String(type.carryOverMax)}`
                      : "None"}
                  </TD>
                  {isConnected && (
                    <TD align="right" className="w-12">
                      <RowMenu
                        label={`More for ${type.name}`}
                        items={[
                          {
                            label: "Switch off",
                            onSelect: () => {
                              setRefused(null);
                              archiving.show(type);
                            },
                          },
                          {
                            label: "Delete",
                            tone: "danger",
                            onSelect: () => {
                              setRefused(null);
                              deleting.show(type);
                            },
                          },
                        ]}
                      />
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </TableWrap>
          {carryOver && (
            <p className="mt-4 text-body-sm text-muted">{carryOver}</p>
          )}
        </div>
      </LoadState>

      {off.length > 0 && (
        <LedgerSection title="Switched off">
          <ul className="divide-y divide-line border-y border-line">
            {off.map((row) => (
              <li
                key={row.id}
                className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-2 text-body-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{row.name}</p>
                  {row.total > 0 && (
                    <p className="text-muted">
                      {row.total} request{row.total === 1 ? "" : "s"} kept
                    </p>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Turn ${row.name} back on`}
                  onClick={() => void restore(row)}
                >
                  Turn back on
                </Button>
                {restoreRefused?.id === row.id && (
                  <Refusal className="basis-full">{restoreRefused.why}</Refusal>
                )}
              </li>
            ))}
          </ul>
          {offServer === null && (
            <p className="mt-3 text-body-sm text-muted">
              Turn one back on before you leave this page. This server does not
              list them afterwards.
            </p>
          )}
        </LedgerSection>
      )}

      <AddLeaveType
        key={adding.key}
        open={adding.open}
        filesAvailable={available}
        onClose={adding.close}
        onSave={async (input) => {
          await leaveApi.createType(input);
          adding.close();
          reload();
        }}
      />

      {editing.about && (
        <LeaveTypeEditor
          key={editing.key}
          open={editing.open}
          type={editing.about}
          asksForReasons={isConnected}
          offersFile={
            isConnected &&
            (available !== false ||
              editing.about.attachmentPolicy === "REQUIRED")
          }
          onClose={editing.close}
          onSave={(change) =>
            editing.about ? save(editing.about, change) : Promise.resolve()
          }
        />
      )}

      <ConfirmDialog
        open={archiving.open}
        onClose={archiving.close}
        onConfirm={() => void archive(archiving.about)}
        loading={busy}
        notice={refused}
        tone="primary"
        title={`Switch off ${archiving.about?.name ?? "this leave type"}?`}
        confirmLabel="Switch it off"
        body="Nobody can ask for it any more. Leave already asked for stays, decided or not, and you can turn it back on."
      />

      <ConfirmDialog
        open={deleting.open}
        onClose={deleting.close}
        onConfirm={() => void remove(deleting.about)}
        loading={busy}
        notice={refused}
        title={`Delete ${deleting.about?.name ?? "this leave type"}?`}
        confirmLabel="Delete it"
        body="It goes for good, with everybody's balance for it. This cannot be undone. Only a type nobody has ever asked for can be deleted: switch it off instead if somebody has."
      />
    </div>
  );
}
