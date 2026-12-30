"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Button,
  ConfirmDialog,
  Drawer,
  Fact,
  Facts,
  Field,
  Input,
  LedgerSection,
  LoadState,
  Select,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import {
  Refusal,
  SettingSwitch,
  reasonOf,
} from "@/components/settings/setting-rows";
import {
  deviceUserLabel,
  type ApiAttendanceDevice,
  type ApiDeviceEnrolment,
} from "@/lib/api/attendance";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import {
  useDeviceEnrolments,
  useDeviceMutations,
} from "@/lib/store/attendance-devices";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateTimeShort } from "@/lib/time";

/**
 * One terminal: where it stands, and who its own numbers mean.
 *
 * A terminal knows a person as "user 47". Until somebody says who 47 is, every
 * tap it sends is stored against nobody, and kept: it is still evidence that
 * somebody was at the gate.
 *
 * Matching a number goes back for everything it has already sent, which changes
 * attendance nobody asked about in those words. So the API's own sentence, with
 * how many taps and days it took in, is shown under the form.
 *
 * Taking somebody off does not touch the taps already attributed. They are a
 * record of who we believed was at the gate, and attendance rests on them.
 *
 * Numbers are strings and are never parsed. `0047` and `47` are two people to a
 * terminal that uses both.
 */
export function EnrolmentsDrawer({
  device,
  office,
  canManage,
  open,
  onClose,
  onChanged,
}: {
  device: ApiAttendanceDevice;
  /** Where it stands, in words. */
  office?: string;
  canManage: boolean;
  open: boolean;
  onClose: () => void;
  /** So the list behind the drawer can re-read. */
  onChanged: () => void;
}) {
  const timeZone = useOrgTimezone();
  const mutations = useDeviceMutations();
  const { employees, loading: loadingPeople } = useEmployeeDirectory({
    pageSize: 200,
  });

  /* So the demo rows can name a person. Connected, the API does, and this is
     never called. */
  const nameOf = useCallback(
    (employeeId: string) => {
      const person = employees.find((row) => row.id === employeeId);
      return person
        ? {
            name: `${person.firstName} ${person.lastName}`,
            employeeNo: person.employeeNo,
          }
        : null;
    },
    [employees],
  );

  const list = useDeviceEnrolments(device.id, nameOf);

  const [deviceUserId, setDeviceUserId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /** What the last match took in, in the API's words. */
  const [matched, setMatched] = useState<string | null>(null);
  const removing = useOpened<ApiDeviceEnrolment>();
  const [removeRefused, setRemoveRefused] = useState<string | null>(null);

  const mapped = useMemo(
    () => new Set(list.enrolments.map((row) => row.employeeId)),
    [list.enrolments],
  );

  async function match() {
    const person = employees.find((row) => row.id === employeeId);
    setBusy(true);
    setRefused(null);
    setMatched(null);
    try {
      const result = await mutations.map(
        device.id,
        { deviceUserId: deviceUserId.trim(), employeeId },
        person ? `${person.firstName} ${person.lastName}` : undefined,
      );
      setMatched(result.note);
      setDeviceUserId("");
      setEmployeeId("");
      list.reload();
      onChanged();
    } catch (caught) {
      setRefused(reasonOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!removing.about) return;
    setBusy(true);
    setRemoveRefused(null);
    try {
      await mutations.unmap(device.id, removing.about.id);
      list.reload();
      onChanged();
      removing.close();
    } catch (caught) {
      setRemoveRefused(reasonOf(caught));
    } finally {
      setBusy(false);
    }
  }

  const waiting = device.unmappedPunches ?? 0;

  return (
    <Drawer open={open} onClose={onClose} size="md" title={device.label}>
      <div className="flex flex-col gap-10">
        {/* The drawer's own title line is the first rule. */}
        <div className="-mt-3 [&>dl]:border-t-0">
          <Facts>
            <Fact label="Last seen">
              {device.lastSeenAt === null
                ? "Nothing yet"
                : formatDateTimeShort(device.lastSeenAt, timeZone)}
            </Fact>
            {office && <Fact label="Office">{office}</Fact>}
            <Fact label="Serial number">{device.serialNumber}</Fact>
          </Facts>
          {device.syncStale && (
            <p className="mt-4 text-body-sm text-ink">
              Not synced for 5 days. Scans older than 7 days are lost.
            </p>
          )}
          {device.provider === "TUYA" &&
            device.archivedAt === null &&
            canManage && (
              <div className="mt-4">
                <SettingSwitch
                  label="Door entry only"
                  description="Every scan is an arrival, never a clock-out."
                  checked={device.entryOnly}
                  save={async (next) => {
                    await mutations.update(device.id, { entryOnly: next });
                    onChanged();
                  }}
                />
              </div>
            )}
        </div>

        {canManage && (
          <LedgerSection title="Say who a number is">
            <div className="flex flex-col gap-5 border-t border-line pt-4">
              {waiting > 0 && (
                <p className="text-body-sm text-body">
                  {waiting === 1
                    ? "One tap has come from a number nobody is matched to. It is kept, and counts once you say whose it is."
                    : `${String(waiting)} taps have come from numbers nobody is matched to. They are kept, and count once you say whose they are.`}
                </p>
              )}
              {list.unmapped.length > 0 && (
                <ul className="divide-y divide-line border-y border-line">
                  {list.unmapped.map((row) => (
                    <li
                      key={row.deviceUserId}
                      className="flex items-center justify-between gap-3 py-2.5 text-body-sm"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-ink">
                          {deviceUserLabel(row.deviceUserId)}
                        </span>
                        <span className="block text-muted">
                          {[
                            row.deviceUserName,
                            row.punches === 1
                              ? "1 scan"
                              : `${String(row.punches)} scans`,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Use ${deviceUserLabel(row.deviceUserId)}`}
                        onClick={() => setDeviceUserId(row.deviceUserId)}
                      >
                        Use this one
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <Field
                label="Number on the terminal"
                help="Exactly as the terminal shows it, with any zeros in front."
              >
                <Input
                  value={deviceUserId}
                  placeholder="0047"
                  onChange={(e) => setDeviceUserId(e.target.value)}
                />
              </Field>
              <Field label="Who that is">
                <Select
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                >
                  <option value="">
                    {loadingPeople ? "Loading" : "Choose somebody"}
                  </option>
                  {employees.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.firstName} {person.lastName}, {person.jobTitle}
                      {mapped.has(person.id) ? " (already on it)" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button
                  variant="accent"
                  disabled={deviceUserId.trim() === "" || employeeId === ""}
                  loading={busy && !removing.open}
                  onClick={() => void match()}
                >
                  Match them
                </Button>
                <Refusal>{refused}</Refusal>
              </div>
              {matched && (
                <p role="status" className="text-body-sm text-body">
                  {matched}
                </p>
              )}
            </div>
          </LedgerSection>
        )}

        <LedgerSection title="Who uses it">
          <LoadState
            loading={list.loading}
            error={list.error}
            subject="who uses this terminal"
            onRetry={list.reload}
            hasData={list.enrolments.length > 0}
            skeleton="list"
          >
            {list.enrolments.length === 0 ? (
              <p className="border-t border-line py-4 text-body-sm text-muted">
                Nobody yet. Taps are kept, and reach no timesheet until their
                number is matched.
              </p>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {list.enrolments.map((row) => (
                  <li
                    key={row.id}
                    className="flex min-h-14 items-center justify-between gap-3 py-2 text-body-sm"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">
                        {row.employeeName}
                      </span>
                      <span className="block text-muted">
                        {numberWords(row.deviceUserId)}
                      </span>
                    </span>
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Take ${row.employeeName} off`}
                        onClick={() => {
                          setRemoveRefused(null);
                          removing.show(row);
                        }}
                      >
                        Take off
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </LoadState>
        </LedgerSection>
      </div>

      <ConfirmDialog
        open={removing.open}
        onClose={removing.close}
        onConfirm={() => void remove()}
        loading={busy}
        notice={removeRefused}
        tone="primary"
        title={`Take ${removing.about?.employeeName ?? "this person"} off ${device.label}?`}
        confirmLabel="Take off"
        body="Taps already collected stay theirs. New taps from this number belong to nobody until it is matched again."
      />
    </Drawer>
  );
}

const numberWords = (id: string): string =>
  id.includes(":") ? deviceUserLabel(id) : `Number ${id}`;
