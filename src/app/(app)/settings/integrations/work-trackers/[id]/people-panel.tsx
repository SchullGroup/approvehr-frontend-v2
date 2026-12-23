"use client";

import { useMemo, useState } from "react";
import {
  LEDGER_TABLE,
  LoadState,
  Picker,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import {
  workTrackersApi,
  type ApiTrackerIdentity,
} from "@/lib/api/work-trackers";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import type { ListRead } from "@/lib/store/work-trackers";
import { RowMenu } from "../../../../people/attendance/page-menu";
import type { Terms } from "./terms";

/** Who each person in the tool is here. Somebody not matched has no ticket stored. */
export function PeoplePanel({
  connectionId,
  terms,
  identities,
  onChanged,
}: {
  connectionId: string;
  terms: Terms;
  identities: ListRead<ApiTrackerIdentity>;
  onChanged: () => void;
}) {
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const [refused, setRefused] = useState<string | null>(null);

  const options = useMemo(
    () =>
      directory.people.map((person) => ({
        value: person.id,
        label: person.fullName,
        hint: person.jobTitle,
      })),
    [directory.people],
  );

  /* Unmatched first: they are the ones to act on. */
  const sorted = [...(identities.items ?? [])].sort(
    (a, b) =>
      Number(Boolean(a.employeeId) || a.ignored) -
      Number(Boolean(b.employeeId) || b.ignored),
  );

  async function update(
    identity: ApiTrackerIdentity,
    body: { employeeId?: string | null; ignored?: boolean },
  ) {
    setRefused(null);
    try {
      await workTrackersApi.updateIdentity(connectionId, identity.id, body);
      onChanged();
    } catch (caught) {
      setRefused(reasonOf(caught));
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body-sm text-muted">
        {terms.emails
          ? "Matched by work email. Tickets of somebody not matched are left out, and come in once they are."
          : "This tool does not share emails, so match each person once. Their tickets come in after that."}
      </p>
      <LoadState
        loading={identities.items === null && !identities.error}
        error={identities.error}
        subject="the people in this tool"
        onRetry={identities.reload}
        hasData={sorted.length > 0}
        skeleton="table"
      >
        {sorted.length === 0 ? (
          <div className="border-t border-line py-4 text-body-sm">
            <p className="font-medium text-ink">Nobody yet</p>
            <p className="text-muted">People appear after the first sync.</p>
          </div>
        ) : (
          <TableWrap caption="People in the tool" className={LEDGER_TABLE}>
            <THead>
              <TH>In the tool</TH>
              <TH>Here</TH>
              <TH align="right">
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {sorted.map((identity) => (
                <TR key={identity.id}>
                  <TDPrimary
                    title={identity.displayName}
                    subtitle={
                      <>
                        {identity.externalEmail ?? "Email hidden by the tool"}
                        {identity.matchedBy === "EMAIL" && ", matched by email"}
                      </>
                    }
                  />
                  <TD>
                    {identity.ignored ? (
                      <span className="text-muted">Left out</span>
                    ) : (
                      <Picker
                        aria-label={`Employee for ${identity.displayName}`}
                        value={identity.employeeId ?? ""}
                        options={options}
                        loading={directory.loading}
                        placeholder="Choose somebody"
                        onChange={(employeeId) =>
                          void update(identity, { employeeId })
                        }
                      />
                    )}
                  </TD>
                  <TD align="right">
                    <RowMenu
                      label={`More for ${identity.displayName}`}
                      items={[
                        {
                          label: identity.ignored
                            ? "Stop leaving out"
                            : "Not one of ours, leave out",
                          onSelect: () =>
                            void update(identity, {
                              ignored: !identity.ignored,
                            }),
                        },
                      ]}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </TableWrap>
        )}
      </LoadState>
      <Refusal>{refused}</Refusal>
    </div>
  );
}
