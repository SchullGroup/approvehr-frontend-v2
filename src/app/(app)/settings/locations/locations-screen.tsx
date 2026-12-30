"use client";

import { useState } from "react";
import { Eye, EyeOff, Pencil, Plus, Power, RotateCcw } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  LoadState,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useOpened } from "@/components/payroll/use-opened";
import type { ApiWorkLocation } from "@/lib/api/attendance";
import { usePermissions } from "@/lib/permissions";
import {
  useWorkLocationList,
  useWorkLocationMutations,
} from "@/lib/store/work-locations";
import { refusalText } from "../setting-rows";
import { LocationForm, type LocationDraft } from "./location-form";

/**
 * Work locations: every place people clock in at, and how near they have to be.
 *
 * ## The geofence is a per-location decision, not a company one
 *
 * Deliberately. A head office where everybody badges in and a site crew who
 * clock in from a gate two hundred metres away do not want the same rule, and a
 * company-wide radius would be set to whichever site is loosest.
 *
 * A fence that is set while staff may clock in from anywhere does nothing, so the
 * row says "From anywhere" and names the radius under it as not used.
 *
 * ## Off, not gone
 *
 * Switching off hides a location; nothing is deleted. `AttendanceEntry` and
 * `Employee` both point here, so a delete either strands a timesheet or fails on
 * the constraint. The confirm dialog says how many people are still assigned
 * rather than refusing: somebody pointed at a closed branch is a thing HR needs
 * told, not a reason to block the edit.
 */

/**
 * The form's draft as a create body.
 *
 * `null` becomes absence, because the create schema has no way to say "no
 * fence" other than not mentioning one — every field on it is optional and none
 * of them is nullable. On a patch the nulls are load-bearing and go through
 * untouched, which is the whole reason those two shapes are different types.
 */
function toCreateInput(draft: LocationDraft) {
  return {
    name: draft.name,
    remoteAllowed: draft.remoteAllowed,
    ...(draft.addressLine === null ? {} : { addressLine: draft.addressLine }),
    ...(draft.latitude === null ? {} : { latitude: draft.latitude }),
    ...(draft.longitude === null ? {} : { longitude: draft.longitude }),
    ...(draft.radiusMetres === null
      ? {}
      : { radiusMetres: draft.radiusMetres }),
  };
}

/* A space that does not break, so the unit is never alone on a line. */
const metres = (value: number): string =>
  `${value.toLocaleString("en-NG")}\u00a0m`;

/** Where a clock-in here is accepted from. */
function ClockingIn({ row }: { row: ApiWorkLocation }) {
  if (row.geofenceEnforced && row.radiusMetres !== null)
    return <>Within {metres(row.radiusMetres)}</>;
  return (
    <>
      From anywhere
      {row.radiusMetres !== null && (
        <span className="block text-meta text-muted">
          {metres(row.radiusMetres)} limit not used
        </span>
      )}
    </>
  );
}

export function LocationsScreen() {
  const { can, loading: permissionsLoading } = usePermissions();
  const [showArchived, setShowArchived] = useState(false);
  const list = useWorkLocationList(showArchived);
  const mutations = useWorkLocationMutations();

  /* `null` is the add form; a location is the edit form for it. */
  const form = useOpened<{ location: ApiWorkLocation | null }>();
  const archiving = useOpened<ApiWorkLocation>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const canManage = !permissionsLoading && can("MANAGE_SETTINGS");
  const edit = (location: ApiWorkLocation) => form.show({ location });

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      list.reload();
      return true;
    } catch (caught) {
      setRefused(refusalText(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const add = (
    <Button variant="accent" onClick={() => form.show({ location: null })}>
      <Plus aria-hidden="true" className="size-4" />
      Add a location
    </Button>
  );
  const assigned = archiving.about?.assigned ?? 0;

  return (
    <>
      <PageHeader
        title="Work locations"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        action={
          <>
            {canManage && add}
            <RowActions
              label="More for work locations"
              items={[
                {
                  label: showArchived
                    ? "Hide switched-off locations"
                    : "Show switched-off locations",
                  icon: showArchived ? (
                    <EyeOff aria-hidden="true" />
                  ) : (
                    <Eye aria-hidden="true" />
                  ),
                  onSelect: () => setShowArchived((was) => !was),
                },
              ]}
            />
          </>
        }
      />

      <PageBody className="flex flex-col gap-4">
        {/* The one honest gap in demo mode, stated rather than left to be
            discovered by wondering why a fence let somebody in. */}
        {DEMO_ENABLED && list.source === "demo" && (
          <p className="text-body-sm text-muted">
            In the demo a clock-in is accepted from anywhere, whatever is set
            here.
          </p>
        )}
        {refused && !archiving.open && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}

        <LoadState
          loading={list.loading}
          error={list.error}
          subject="your work locations"
          onRetry={list.reload}
          hasData={list.locations.length > 0}
          skeleton="table"
        >
          {list.locations.length === 0 ? (
            <EmptyState
              title="No work locations yet"
              description="Add the first place people clock in at."
              action={canManage ? add : undefined}
            />
          ) : (
            <TableWrap caption="Work locations, and where people may clock in from">
              <THead>
                <TH>Location</TH>
                <TH>Clocking in</TH>
                <TH align="right" className="max-sm:hidden">
                  People
                </TH>
                {canManage && (
                  <TH align="right">
                    <span className="sr-only">Actions</span>
                  </TH>
                )}
              </THead>
              <TBody>
                {list.locations.map((row) => {
                  const off = row.archivedAt !== null;
                  const opens = canManage && !off;
                  return (
                    <TR
                      key={row.id}
                      {...(opens
                        ? {
                            interactive: true,
                            onClick: rowClick(() => edit(row)),
                          }
                        : {})}
                    >
                      <TDPrimary
                        title={
                          opens ? (
                            <button
                              type="button"
                              onClick={() => edit(row)}
                              className="text-left font-medium text-ink underline-offset-4 hover:underline"
                            >
                              {row.name}
                            </button>
                          ) : (
                            row.name
                          )
                        }
                        subtitle={row.addressLine ?? undefined}
                      />
                      <TD>
                        {off ? (
                          <StatusLine tone="quiet">Switched off</StatusLine>
                        ) : (
                          <ClockingIn row={row} />
                        )}
                      </TD>
                      {/* Blank in the demo, where nothing joins a person to a
                          location and 0 would read as "nobody works here". */}
                      <TD align="right" className="tabular max-sm:hidden">
                        {row.assigned}
                      </TD>
                      {canManage && (
                        <TD align="right" className="w-px">
                          <RowActions
                            label={`More for ${row.name}`}
                            disabled={busy}
                            items={[
                              {
                                label: "Edit",
                                icon: <Pencil aria-hidden="true" />,
                                available: !off,
                                onSelect: () => edit(row),
                              },
                              {
                                label: "Switch off",
                                icon: <Power aria-hidden="true" />,
                                available: !off,
                                tone: "danger",
                                onSelect: () => {
                                  setRefused(null);
                                  archiving.show(row);
                                },
                              },
                              {
                                label: "Turn back on",
                                icon: <RotateCcw aria-hidden="true" />,
                                available: off,
                                onSelect: () =>
                                  void run(() => mutations.restore(row.id)),
                              },
                            ]}
                          />
                        </TD>
                      )}
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>
          )}
        </LoadState>
      </PageBody>

      {form.about && (
        <LocationForm
          key={form.key}
          open={form.open}
          {...(form.about.location ? { location: form.about.location } : {})}
          onClose={form.close}
          onSave={async (draft) => {
            const location = form.about?.location;
            /* An edit takes the draft as it is: a patch is the one shape that
               can say "no fence" out loud, and clearing one is exactly what
               three nulls are for. */
            await (location
              ? mutations.update(location.id, draft)
              : mutations.create(toCreateInput(draft)));
            list.reload();
            form.close();
          }}
        />
      )}

      <ConfirmDialog
        open={archiving.open}
        onClose={archiving.close}
        loading={busy}
        notice={refused}
        title={`Switch off ${archiving.about?.name ?? "this location"}?`}
        confirmLabel="Switch it off"
        onConfirm={() => {
          const target = archiving.about;
          if (!target) return;
          void run(() => mutations.archive(target.id)).then((ok) => {
            if (ok) archiving.close();
          });
        }}
        body={
          <>
            Nobody can clock in there or be given it on their record.
            {assigned > 0 &&
              ` ${assigned === 1 ? "1 person still has" : `${String(assigned)} people still have`} it as their location, and will keep it until you change them.`}{" "}
            Past clock-ins are kept.
          </>
        }
      />
    </>
  );
}
