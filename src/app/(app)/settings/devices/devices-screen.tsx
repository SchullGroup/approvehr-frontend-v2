"use client";

import { useState } from "react";
import { Cpu } from "lucide-react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  LEDGER_TABLE,
  LoadState,
  Modal,
  Skeleton,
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
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import type {
  ApiAttendanceDevice,
  ApiDeviceSecret,
  ApiWorkLocation,
} from "@/lib/api/attendance";
import { usePermissions } from "@/lib/permissions";
import {
  useAttendanceDevices,
  useDeviceMutations,
} from "@/lib/store/attendance-devices";
import { useOrgTimezone } from "@/lib/store/session";
import { useWorkLocationList } from "@/lib/store/work-locations";
import { PageMenu, RowMenu } from "../../people/attendance/page-menu";
import { DeviceForm, type DeviceDraft } from "./device-form";
import { DeviceStatus, useNow } from "./device-status";
import { EnrolmentsDrawer } from "./enrolments-drawer";
import { SecretPanel } from "./secret-panel";

const HEADING = {
  title: "Biometric terminals",
  breadcrumb: [{ href: "/settings", label: "Settings" }],
};

/**
 * Biometric terminals: the machines on the wall that clock people in.
 *
 * A list, with when each was last heard from, and a row opens the terminal: who
 * its numbers mean, and what it is. Adding one goes name and serial number, then
 * its secret, which is shown once, then who uses it.
 *
 * Reading the list needs the same permission as adding to it, so somebody
 * without it is told so and nothing is asked for on their behalf.
 */
export function DevicesScreen() {
  const { can, loading } = usePermissions();
  if (!loading && can("MANAGE_SETTINGS")) return <Terminals />;
  return (
    <>
      <PageHeader {...HEADING} />
      <PageBody>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <NoAccess
            title="You cannot change terminals"
            what="Adding a terminal that can record attendance"
            permission="MANAGE_SETTINGS"
          />
        )}
      </PageBody>
    </>
  );
}

/**
 * The office, in words. The API names it; offline nothing does, so the list the
 * form picks from is asked. An office switched off since is said as that, and
 * never as "Not set", which would be a wrong claim about a choice somebody made.
 */
function officeName(
  row: ApiAttendanceDevice,
  locations: ApiWorkLocation[],
): string | null {
  if (row.workLocationId === null) return null;
  return (
    row.workLocationName ??
    locations.find((location) => location.id === row.workLocationId)?.name ??
    "An office that is switched off"
  );
}

function Terminals() {
  const [showOff, setShowOff] = useState(false);
  const list = useAttendanceDevices(showOff, true);
  const { locations } = useWorkLocationList(false);
  const mutations = useDeviceMutations();
  const timeZone = useOrgTimezone();
  const now = useNow();

  const form = useOpened<ApiAttendanceDevice | "new">();
  const people = useOpened<string>();
  const secret = useOpened<{ result: ApiDeviceSecret; rotated: boolean }>();
  const renewing = useOpened<ApiAttendanceDevice>();
  const switchingOff = useOpened<ApiAttendanceDevice>();
  const [explaining, setExplaining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* The drawer reads the row out of the list, so its switch and its facts are
     what the server last said. A new terminal may not be listed yet. */
  const opened =
    list.devices.find((row) => row.id === people.about) ??
    (secret.about?.result.id === people.about ? secret.about?.result : null);

  async function save(draft: DeviceDraft) {
    if (form.about === "new") {
      const result = await mutations.register({
        serialNumber: draft.serialNumber,
        label: draft.label,
        ...(draft.workLocationId === null
          ? {}
          : { workLocationId: draft.workLocationId }),
      });
      list.reload();
      form.close();
      /* The only time the plaintext exists anywhere a person can read it. */
      secret.show({ result, rotated: false });
      return;
    }
    if (!form.about) return;
    await mutations.update(form.about.id, {
      label: draft.label,
      workLocationId: draft.workLocationId,
      active: draft.active,
    });
    list.reload();
    form.close();
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      list.reload();
    } catch (caught) {
      setRefused(reasonOf(caught));
    } finally {
      setBusy(false);
    }
  }

  const add = () => form.show("new");
  const ask = (
    about: ApiAttendanceDevice,
    dialog: { show: (row: ApiAttendanceDevice) => void },
  ) => {
    setRefused(null);
    dialog.show(about);
  };
  const asking = renewing.open || switchingOff.open;
  /* Only the ones still in use: a terminal switched off is on the list because
     somebody asked to see it. */
  const waiting = list.devices.filter(
    (row) => row.archivedAt === null && (row.unmappedPunches ?? 0) > 0,
  );

  return (
    <>
      <PageHeader
        {...HEADING}
        action={
          <>
            {list.devices.length > 0 && (
              <Button variant="accent" onClick={add}>
                Add a terminal
              </Button>
            )}
            <PageMenu
              label="More for terminals"
              items={[
                {
                  label: showOff
                    ? "Hide switched-off terminals"
                    : "Show switched-off terminals",
                  onSelect: () => setShowOff((was) => !was),
                },
                {
                  label: "How taps are counted",
                  onSelect: () => setExplaining(true),
                },
              ]}
            />
          </>
        }
      />

      <PageBody>
        <LoadState
          loading={list.loading}
          error={list.error}
          subject="your terminals"
          onRetry={list.reload}
          hasData={list.devices.length > 0}
          skeleton="table"
        >
          {list.devices.length === 0 ? (
            <EmptyState
              icon={<Cpu aria-hidden="true" />}
              title="No terminals yet"
              action={
                <Button variant="accent" onClick={add}>
                  Add a terminal
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-4">
              {/* One line and one button, for the first of them. */}
              {waiting[0] && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-body-sm text-body">
                    {waiting.length === 1
                      ? `Some taps on ${waiting[0].label} belong to nobody yet.`
                      : `Some taps on ${String(waiting.length)} terminals belong to nobody yet.`}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => people.show(waiting[0]!.id)}
                  >
                    Say whose they are
                  </Button>
                </div>
              )}
              <TableWrap caption="Biometric terminals" className={LEDGER_TABLE}>
                <THead>
                  <TH>Terminal</TH>
                  <TH className="max-md:hidden">Office</TH>
                  <TH align="right" className="max-md:hidden">
                    People
                  </TH>
                  <TH className="max-sm:hidden">Status</TH>
                  <TH align="right">
                    <span className="sr-only">Actions</span>
                  </TH>
                </THead>
                <TBody>
                  {list.devices.map((row) => {
                    const off = row.archivedAt !== null;
                    const office = officeName(row, locations);
                    const status = (
                      <DeviceStatus
                        device={row}
                        now={now}
                        timeZone={timeZone}
                      />
                    );
                    return (
                      <TR
                        key={row.id}
                        interactive
                        onClick={rowClick(() => people.show(row.id))}
                      >
                        <TDPrimary
                          title={
                            <button
                              type="button"
                              onClick={() => people.show(row.id)}
                              className="text-left"
                            >
                              {row.label}
                            </button>
                          }
                          subtitle={
                            <>
                              <span className="block">
                                {row.provider === "TUYA"
                                  ? row.entryOnly
                                    ? "Smart Life, door entry only"
                                    : "Smart Life"
                                  : row.serialNumber}
                              </span>
                              <span className="mt-1 block sm:hidden">
                                {status}
                              </span>
                            </>
                          }
                        />
                        <TD className="max-md:hidden">
                          {office ?? (
                            <span className="text-muted">Not set</span>
                          )}
                        </TD>
                        <TD align="right" className="max-md:hidden">
                          {row.enrolments}
                        </TD>
                        <TD className="max-sm:hidden">{status}</TD>
                        <TD align="right">
                          <RowMenu
                            label={`More actions for ${row.label}`}
                            items={[
                              {
                                label: "Edit",
                                onSelect: () => form.show(row),
                                available: !off,
                              },
                              /* A Smart Life door has no secret to renew. */
                              {
                                label: "New secret",
                                onSelect: () => ask(row, renewing),
                                available: !off && row.provider !== "TUYA",
                              },
                              {
                                label: "Switch off",
                                tone: "danger",
                                onSelect: () => ask(row, switchingOff),
                                available: !off,
                              },
                              {
                                label: "Turn back on",
                                onSelect: () =>
                                  void run(async () => {
                                    await mutations.restore(row.id);
                                  }),
                                available: off,
                              },
                            ]}
                          />
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </TableWrap>
              {!asking && <Refusal>{refused}</Refusal>}
            </div>
          )}
        </LoadState>
      </PageBody>

      {form.about && (
        <DeviceForm
          key={form.key}
          open={form.open}
          device={form.about === "new" ? null : form.about}
          locations={locations}
          onClose={form.close}
          onSave={save}
        />
      )}

      {opened && (
        <EnrolmentsDrawer
          key={people.key}
          open={people.open}
          device={opened}
          office={officeName(opened, locations) ?? "Not set"}
          canManage={opened.archivedAt === null}
          onClose={people.close}
          onChanged={list.reload}
        />
      )}

      {secret.about && (
        <SecretPanel
          key={secret.key}
          open={secret.open}
          result={secret.about.result}
          rotated={secret.about.rotated}
          onClose={() => {
            secret.close();
            /* The last step of adding one: who uses it. */
            if (!secret.about?.rotated && secret.about)
              people.show(secret.about.result.id);
          }}
        />
      )}

      <Modal
        open={explaining}
        onClose={() => setExplaining(false)}
        size="md"
        title="How taps are counted"
        footer={
          <Button variant="accent" onClick={() => setExplaining(false)}>
            Done
          </Button>
        }
      >
        <ul className="flex flex-col gap-3 text-body-sm text-body">
          <li>
            The first tap of the day is in and the last is out. One tap alone is
            a day still open.
          </li>
          <li>A tap beats somebody&rsquo;s own clock-in.</li>
          <li>
            It never beats a correction somebody made. A late tap is kept with
            its reason, and the day is left alone.
          </li>
          <li>
            A terminal that loses its network keeps its own record and sends it
            all later. The taps land on the right days, and sending them twice
            changes nothing.
          </li>
          <li>
            A tap counts at the terminal&rsquo;s office.{" "}
            <ButtonLink href="/settings/locations" variant="ghost" size="sm">
              See your offices
            </ButtonLink>
          </li>
        </ul>
      </Modal>

      <ConfirmDialog
        open={renewing.open}
        onClose={renewing.close}
        loading={busy}
        notice={renewing.open ? refused : null}
        tone="danger"
        title={`New secret for ${renewing.about?.label ?? "this terminal"}?`}
        confirmLabel="Issue a new one"
        onConfirm={() =>
          void run(async () => {
            if (!renewing.about) return;
            const result = await mutations.rotateSecret(renewing.about.id);
            renewing.close();
            secret.show({ result, rotated: true });
          })
        }
        body="The current secret stops working at once, and everything the terminal sends is refused until the agent beside it has the new one. Nothing is lost: it keeps its own record and sends it then. The new secret is shown once."
      />

      <ConfirmDialog
        open={switchingOff.open}
        onClose={switchingOff.close}
        loading={busy}
        notice={switchingOff.open ? refused : null}
        tone="danger"
        title={`Switch off ${switchingOff.about?.label ?? "this terminal"}?`}
        confirmLabel="Switch it off"
        onConfirm={() =>
          void run(async () => {
            if (!switchingOff.about) return;
            await mutations.archive(switchingOff.about.id);
            switchingOff.close();
          })
        }
        body="Everything it sends from now on is refused, which is what to do about a stolen terminal. Every tap already sent stays, and so does the attendance it produced. You can turn it back on at any time."
      />
    </>
  );
}
