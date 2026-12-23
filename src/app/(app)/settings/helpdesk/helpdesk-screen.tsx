"use client";

import { useState } from "react";
import {
  Button,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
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
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import { PRIORITY } from "@/app/(app)/help/ticket-labels";
import {
  helpdeskApi,
  type ApiSlaPolicy,
  type ApiTicketCategory,
} from "@/lib/api/helpdesk";
import { useCan } from "@/lib/permissions";
import { useHelpdeskCatalogue } from "@/lib/store/helpdesk";
import { RowMenu } from "../../people/attendance/page-menu";
import { CategoryForm } from "./category-form";
import { TargetForm } from "./target-form";

export function HelpdeskSettingsScreen() {
  return (
    <>
      <PageHeader
        title="Help desk"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
      />
      <PageBody>
        <CategoriesAndSlaPanel />
      </PageBody>
    </>
  );
}

/**
 * What requests are sorted into, who each goes to, and how soon each is
 * answered.
 *
 * No page chrome of its own: the queue on Get help mounts the same panel inside
 * a closed section, so there is one copy and it says one thing.
 *
 * A category is switched off and never deleted. Every request ever raised
 * carries one, and the list, the figures and the clock all read it.
 */
export function CategoriesAndSlaPanel() {
  const canManage = useCan("MANAGE_SETTINGS");
  const { isConnected, categories, policies, error, reload } =
    useHelpdeskCatalogue();
  const category = useOpened<ApiTicketCategory | "new">();
  const target = useOpened<ApiSlaPolicy | "new">();
  const [refused, setRefused] = useState<string | null>(null);

  if (!isConnected)
    return (
      <p className="text-body-sm text-muted">
        Categories and reply targets need the API. One kept in this browser
        would route nothing.
      </p>
    );

  /* A read that failed leaves both lists empty, and that is not "none yet". */
  const failed = error !== null && !categories?.length;

  const toggle = async (row: ApiTicketCategory) => {
    setRefused(null);
    try {
      await helpdeskApi.updateCategory(row.id, { active: !row.active });
      reload();
    } catch (caught) {
      setRefused(reasonOf(caught));
    }
  };

  return (
    <div className="flex flex-col gap-10">
      <LedgerSection
        title="Categories"
        action={
          canManage && categories && !failed ? (
            <Button
              variant={categories.length === 0 ? "accent" : "outline"}
              size="sm"
              onClick={() => category.show("new")}
            >
              Add a category
            </Button>
          ) : undefined
        }
      >
        <LoadState
          loading={categories === null && !error}
          error={error}
          subject="the help desk settings"
          onRetry={reload}
          hasData={categories !== null && !failed}
          skeleton="table"
        >
          {categories && categories.length === 0 ? (
            <Nothing>
              None yet. Requests still arrive, unsorted and with nobody chosen
              to answer them.
            </Nothing>
          ) : (
            <TableWrap caption="Help desk categories" className={LEDGER_TABLE}>
              <THead>
                <TH>Category</TH>
                <TH className="max-sm:hidden">Goes to</TH>
                <TH className="max-md:hidden">Reply target</TH>
                <TH align="right" className="max-md:hidden">
                  Open now
                </TH>
                {canManage && (
                  <TH align="right">
                    <span className="sr-only">Actions</span>
                  </TH>
                )}
              </THead>
              <TBody>
                {(categories ?? []).map((row) => {
                  const goesTo = row.defaultAssignee?.name ?? "Nobody chosen";
                  return (
                    <TR
                      key={row.id}
                      {...(canManage
                        ? {
                            interactive: true,
                            onClick: rowClick(() => category.show(row)),
                          }
                        : {})}
                    >
                      <TDPrimary
                        title={
                          canManage ? (
                            <button
                              type="button"
                              className="text-left"
                              onClick={() => category.show(row)}
                            >
                              {row.name}
                            </button>
                          ) : (
                            row.name
                          )
                        }
                        subtitle={
                          <>
                            {row.active ? (
                              row.description
                            ) : (
                              <StatusLine tone="quiet">Switched off</StatusLine>
                            )}
                            <span className="block sm:hidden">{goesTo}</span>
                          </>
                        }
                      />
                      <TD className="max-sm:hidden">
                        {row.defaultAssignee ? (
                          goesTo
                        ) : (
                          <span className="text-muted">{goesTo}</span>
                        )}
                      </TD>
                      <TD className="max-md:hidden">
                        {row.sla?.name ?? (
                          <span className="text-muted">None</span>
                        )}
                      </TD>
                      <TD align="right" className="max-md:hidden">
                        {row.openTickets > 0 ? (
                          row.openTickets
                        ) : (
                          <span className="text-muted">None</span>
                        )}
                      </TD>
                      {canManage && (
                        <TD align="right">
                          <RowMenu
                            label={`More for ${row.name}`}
                            items={[
                              {
                                label: "Edit",
                                onSelect: () => category.show(row),
                              },
                              {
                                label: row.active
                                  ? "Switch off"
                                  : "Turn back on",
                                onSelect: () => void toggle(row),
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
        <Refusal className="mt-3">{refused}</Refusal>
      </LedgerSection>

      {policies && !failed && (
        <LedgerSection
          title="Reply targets"
          action={
            canManage ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => target.show("new")}
              >
                Add a target
              </Button>
            ) : undefined
          }
        >
          {policies.length === 0 ? (
            <Nothing>None yet. Without one, no request is ever late.</Nothing>
          ) : (
            <>
              <TableWrap
                caption="Reply targets, in working hours"
                className={LEDGER_TABLE}
              >
                <THead>
                  <TH>Target</TH>
                  <TH className="max-md:hidden">Requests</TH>
                  <TH align="right" className="max-sm:hidden">
                    Reply within
                  </TH>
                  <TH align="right" className="max-sm:hidden">
                    Finish within
                  </TH>
                </THead>
                <TBody>
                  {policies.map((row) => (
                    <TR
                      key={row.id}
                      {...(canManage
                        ? {
                            interactive: true,
                            onClick: rowClick(() => target.show(row)),
                          }
                        : {})}
                    >
                      <TDPrimary
                        title={
                          canManage ? (
                            <button
                              type="button"
                              className="text-left"
                              onClick={() => target.show(row)}
                            >
                              {row.name}
                            </button>
                          ) : (
                            row.name
                          )
                        }
                        subtitle={
                          <>
                            {!row.active && (
                              <StatusLine tone="quiet">Switched off</StatusLine>
                            )}
                            <span className="block sm:hidden">
                              Reply in {workingHours(row.firstResponseMinutes)},
                              finish in {workingHours(row.resolutionMinutes)}
                            </span>
                          </>
                        }
                      />
                      <TD className="max-md:hidden">
                        {PRIORITY[row.priority].label}
                      </TD>
                      <TD align="right" className="max-sm:hidden">
                        {workingHours(row.firstResponseMinutes)}
                      </TD>
                      <TD align="right" className="max-sm:hidden">
                        {workingHours(row.resolutionMinutes)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
              <p className="mt-3 text-body-sm text-muted">
                Working hours only: the clock stops overnight and on your
                holidays.
              </p>
            </>
          )}
        </LedgerSection>
      )}

      {category.about && (
        <CategoryForm
          key={category.key}
          open={category.open}
          category={category.about === "new" ? null : category.about}
          policies={policies ?? []}
          onClose={category.close}
          onSaved={() => {
            category.close();
            reload();
          }}
        />
      )}
      {target.about && (
        <TargetForm
          key={target.key}
          open={target.open}
          policy={target.about === "new" ? null : target.about}
          onClose={target.close}
          onSaved={() => {
            target.close();
            reload();
          }}
        />
      )}
    </div>
  );
}

function Nothing({ children }: { children: React.ReactNode }) {
  return (
    <p className="border-t border-line py-4 text-body-sm text-muted">
      {children}
    </p>
  );
}

/** Minutes as something a person would say. Past a working day, days. */
function workingHours(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} minutes`;
  const hours = minutes / 60;
  if (hours < 8) {
    const whole = Math.floor(hours);
    const rest = minutes % 60;
    return rest === 0
      ? `${String(whole)} ${whole === 1 ? "hour" : "hours"}`
      : `${String(whole)}h ${String(rest)}m`;
  }
  const days = hours / 8;
  return days === 1
    ? "1 working day"
    : `${days % 1 === 0 ? String(days) : days.toFixed(1)} working days`;
}
