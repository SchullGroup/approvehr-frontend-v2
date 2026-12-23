"use client";

import { useState } from "react";
import {
  Callout,
  EmptyState,
  Input,
  LoadState,
  Pagination,
  RowActions,
  Switch,
} from "@/components/ui";
import { Search } from "lucide-react";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { employees as employeesApi } from "@/lib/api/endpoints";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { useCan } from "@/lib/permissions";
import {
  useEmployeeDirectory,
  useEmployeeMutations,
} from "@/lib/store/employees-api";
import { VIEW_TITLE, type Back } from "./tabs";

const PAGE_SIZE = 25;

/**
 * Who is in the pension scheme: a switch per person, in one place.
 *
 * Somebody taken out here has nothing deducted, the company adds nothing for
 * them, and payroll stops asking for their pension PIN. The same switch sits on
 * each person's record.
 */
export function PensionSchemePanel({ back }: { back?: Back }) {
  const canEdit = useCan("MANAGE_PAY_STRUCTURE");
  const { settings, loading: settingsLoading } = usePayrollSettings();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const directory = useEmployeeDirectory({
    pageSize: 200,
    /* The API's statuses are upper case and it refuses "active" (PAY-13). */
    status: "ACTIVE",
    ...(query.trim() ? { q: query.trim() } : {}),
  });
  const { update } = useEmployeeMutations();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const people = directory.employees;
  const onPage = people.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const out = people.filter((p) => p.pensionExempt === true).length;

  async function set(ids: string[], exempt: boolean) {
    if (ids.length === 0) return;
    setBusy(true);
    setRefused(null);
    try {
      if (directory.connected) {
        await employeesApi.bulkPensionScheme({ employeeIds: ids, exempt });
      } else {
        for (const id of ids) await update(id, { pensionExempt: exempt });
      }
      directory.reload();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError || caught instanceof Error
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const everybody = query.trim() ? "Everybody shown is" : "Everybody is";
  const all = (exempt: boolean) =>
    void set(
      people.map((person) => person.id),
      exempt,
    );

  return (
    <>
      <PageHeader
        title={VIEW_TITLE.pension}
        {...(back ? { breadcrumb: back } : {})}
        {...(people.length > 0
          ? {
              subline: `${String(people.length - out)} in, ${String(out)} out`,
            }
          : {})}
        action={
          canEdit &&
          people.length > 0 && (
            <RowActions
              label="More for the pension scheme"
              disabled={busy}
              items={[
                { label: `${everybody} in`, onSelect: () => all(false) },
                { label: `${everybody} out`, onSelect: () => all(true) },
              ]}
            />
          )
        }
      />
      <PageBody>
        <div className="flex max-w-3xl flex-col gap-5">
          {!settingsLoading && !settings.pension.enabled && (
            <p className="text-body-sm text-muted">
              Pension is not deducted for anybody, so this list changes nothing
              until it is.
            </p>
          )}
          {directory.lookupOnly ? (
            <EmptyState
              plain
              title="This list is not part of your access"
              description="Seeing who is in the scheme needs the “Edit records” permission."
            />
          ) : (
            <>
              <Input
                type="search"
                aria-label="Find a person"
                placeholder="Find a person"
                icon={<Search aria-hidden="true" />}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                className="w-full sm:w-72"
              />
              {refused && <Callout tone="danger">{refused}</Callout>}
              <LoadState
                loading={directory.loading}
                error={directory.error}
                subject="the list"
                onRetry={directory.reload}
                skeleton="list"
                hasData={people.length > 0}
              >
                {people.length === 0 ? (
                  <p className="text-body-sm text-muted">
                    {query.trim() ? "Nobody by that name." : "Nobody to show."}
                  </p>
                ) : (
                  <>
                    <ul className="divide-y divide-line border-y border-line">
                      {onPage.map((person) => (
                        <li key={person.id} className="py-3">
                          <Switch
                            label={`${person.firstName} ${person.lastName}`}
                            description={person.jobTitle}
                            checked={person.pensionExempt !== true}
                            disabled={!canEdit || busy}
                            onChange={(event) =>
                              void set([person.id], !event.target.checked)
                            }
                          />
                        </li>
                      ))}
                    </ul>
                    {people.length > PAGE_SIZE && (
                      <Pagination
                        className="border-t-0 px-0"
                        page={page}
                        pageSize={PAGE_SIZE}
                        total={people.length}
                        onPageChange={setPage}
                        noun={["person", "people"]}
                        loading={directory.loading}
                      />
                    )}
                  </>
                )}
              </LoadState>
            </>
          )}
        </div>
      </PageBody>
    </>
  );
}
