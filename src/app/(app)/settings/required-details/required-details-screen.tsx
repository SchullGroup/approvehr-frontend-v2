"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Checkbox,
  LoadState,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { employees, type ApiRequiredOverview } from "@/lib/api/endpoints";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import { refusalText } from "../setting-rows";
import { SaveBar } from "../save-bar";

/**
 * Which personal details staff must fill in, and who still has gaps.
 *
 * Staff fill in some details and leave others. Ticking one here makes it
 * required: My profile marks it, will not save while it is blank, and the
 * dashboard reminds the person until it is filled in. Nothing else in the app
 * is blocked. Only the personal details staff fill in themselves can be
 * required; bank, pension and tax numbers have payroll's own check.
 */
export function RequiredDetailsScreen() {
  const canManage = useCan("MANAGE_SETTINGS");
  const { isConnected } = useSession();
  const router = useRouter();
  const [overview, setOverview] = useState<ApiRequiredOverview | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!canManage || !isConnected) return;
    const controller = new AbortController();
    employees
      .requiredDetails(controller.signal)
      .then((result) => {
        setOverview(result);
        setChosen(result.required.map((r) => r.field));
        setFailure(null);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === "AbortError")
          return;
        setFailure(caught);
      });
    return () => controller.abort();
  }, [canManage, isConnected, nonce]);

  const header = (
    <PageHeader
      title="Required details"
      breadcrumb={[{ href: "/settings", label: "Settings" }]}
    />
  );

  if (!canManage) {
    return (
      <>
        {header}
        <PageBody>
          <NoAccess
            title="Choosing required details is not part of your access"
            what="Choosing what staff must fill in"
            permission="MANAGE_SETTINGS"
          />
        </PageBody>
      </>
    );
  }

  const saved = overview?.required.map((r) => r.field) ?? [];
  const dirty =
    chosen !== null &&
    (chosen.length !== saved.length || chosen.some((f) => !saved.includes(f)));

  async function save() {
    if (!chosen) return;
    setBusy(true);
    setRefused(null);
    try {
      const result = await employees.setRequiredDetails(chosen);
      setOverview(result);
      setChosen(result.required.map((r) => r.field));
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {header}
      <PageBody className="flex flex-col gap-10">
        <LoadState
          loading={!overview && !failure}
          error={failure}
          subject="the required details"
          onRetry={() => {
            setFailure(null);
            setNonce((n) => n + 1);
          }}
          skeleton="list"
        >
          {overview && chosen && (
            <>
              <LedgerSection title="What staff must fill in">
                <div className="flex max-w-3xl flex-col gap-4 border-t border-line pt-4">
                  <div className="grid gap-x-10 gap-y-2.5 sm:grid-cols-2">
                    {overview.options.map((option) => (
                      <Checkbox
                        key={option.field}
                        label={option.label}
                        checked={chosen.includes(option.field)}
                        onChange={(event) => {
                          const on = event.target.checked;
                          setChosen((current) =>
                            on
                              ? [...(current ?? []), option.field]
                              : (current ?? []).filter(
                                  (f) => f !== option.field,
                                ),
                          );
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-body-sm text-muted">
                    Bank, pension and tax numbers are in{" "}
                    <TextLink href="/people/incomplete">
                      Incomplete records
                    </TextLink>
                    .
                  </p>
                  <SaveBar
                    dirty={dirty}
                    saving={busy}
                    refused={refused}
                    onSave={() => void save()}
                    onDiscard={() => {
                      setChosen(saved);
                      setRefused(null);
                    }}
                  />
                </div>
              </LedgerSection>

              {overview.required.length > 0 && (
                <LedgerSection
                  title="Who still has gaps"
                  action={
                    overview.outstanding.length > 0 && (
                      <span className="tabular text-body-sm text-muted">
                        {overview.outstanding.length} of {overview.staff} people
                      </span>
                    )
                  }
                >
                  {overview.outstanding.length === 0 ? (
                    <p className="border-t border-line pt-3 text-body-sm text-muted">
                      Everybody has filled these in.
                    </p>
                  ) : (
                    <TableWrap caption="People with a required detail missing">
                      <THead>
                        <TH>Person</TH>
                        <TH>Still to fill in</TH>
                      </THead>
                      <TBody>
                        {overview.outstanding.map((person) => {
                          const href = `/people/${person.employeeId}`;
                          return (
                            <TR
                              key={person.employeeId}
                              interactive
                              onClick={rowClick(() => router.push(href))}
                            >
                              <TDPrimary
                                title={
                                  <Link
                                    href={href}
                                    className="text-ink underline-offset-4 hover:underline"
                                  >
                                    {person.name}
                                  </Link>
                                }
                                subtitle={person.employeeNo}
                              />
                              <TD>
                                {person.missing.map((m) => m.label).join(", ")}
                              </TD>
                            </TR>
                          );
                        })}
                      </TBody>
                    </TableWrap>
                  )}
                </LedgerSection>
              )}
            </>
          )}
        </LoadState>
      </PageBody>
    </>
  );
}
