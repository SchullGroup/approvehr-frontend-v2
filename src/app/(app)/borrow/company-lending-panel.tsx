"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Field,
  Input,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  lendingApi,
  type ApiCompanyLending,
  type ApiLendersOpen,
  type ApiLendingPolicy,
} from "@/lib/api/lending";
import { useCan } from "@/lib/permissions";

/**
 * The company's side of lender loans, for the people allowed to set it up
 * (`MANAGE_LENDING`). Nothing here is shown to anybody else.
 *
 * Accepting a lender's agreement is what makes the lender available to staff, and
 * the version has to be the current one: the server refuses a stale version rather
 * than binding the company to words it has not read. Lending switches on only once
 * an agreement is accepted, and the server says so if you try sooner.
 */
export function CompanyLendingPanel() {
  const allowed = useCan("MANAGE_LENDING");
  if (!allowed) return null;
  return <CompanyLendingCard />;
}

function CompanyLendingCard() {
  const toast = useToast();
  const [company, setCompany] = useState<ApiCompanyLending | null>(null);
  const [open, setOpen] = useState<ApiLendersOpen | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let current = true;
    Promise.all([lendingApi.company(), lendingApi.lenders()])
      .then(([policyView, lendersView]) => {
        if (!current) return;
        setCompany(policyView);
        setOpen(lendersView);
        setProblem(null);
      })
      .catch((caught: unknown) => {
        if (current) {
          setProblem(
            caught instanceof ApiError
              ? caught.message
              : "Could not load lender loans.",
          );
        }
      });
    return () => {
      current = false;
    };
  }, [version]);

  async function accept(lenderId: string, version: string) {
    try {
      await lendingApi.acceptAgreement(lenderId, version);
      toast.push({ tone: "success", title: "Agreement accepted" });
      reload();
    } catch (caught) {
      toast.push({
        tone: "danger",
        title:
          caught instanceof ApiError
            ? caught.message
            : "Could not accept the agreement.",
      });
    }
  }

  return (
    <Card>
      <CardHeader
        level={2}
        title="Lender loans for your company"
        description="Choose the lenders your staff can borrow from, then switch lending on. Only people with the lending permission can see this."
      />
      <CardBody>
        {problem ? (
          <Callout tone="danger" title="Could not load">
            {problem}
          </Callout>
        ) : null}

        {open ? (
          <div className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold">Lenders</h3>
            {open.lenders.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">
                No lender is available to your company yet.
              </p>
            ) : null}
            {open.lenders.map((lender) => (
              <div
                key={lender.lenderId}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3 last:border-b-0"
              >
                <div>
                  <p className="font-medium">{lender.name}</p>
                  <p className="text-sm text-[var(--muted)]">
                    {lender.lenderStatus === "SANDBOX"
                      ? "Sandbox, for testing"
                      : "Live"}
                  </p>
                </div>
                {lender.enrolled ? (
                  <span className="text-sm">Agreement accepted</span>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      accept(lender.lenderId, open.agreementVersion)
                    }
                  >
                    Accept agreement {open.agreementVersion}
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : null}

        {company?.lenders.some((l) => l.status === "ACTIVE") ? (
          <PolicyForm policy={company.policy} onSaved={reload} />
        ) : company ? (
          <p className="mt-4 text-sm text-[var(--muted)]">
            Accept a lender&apos;s agreement above before you set who may
            borrow.
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}

function PolicyForm({
  policy,
  onSaved,
}: {
  policy: ApiLendingPolicy | null;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [enabled, setEnabled] = useState(policy?.enabled ?? false);
  const [minMonths, setMinMonths] = useState(
    String(policy?.minMonthsOnPayroll ?? 3),
  );
  const [maxPercent, setMaxPercent] = useState(
    String((policy?.maxPercentOfNetBp ?? 5000) / 100),
  );
  const [cap, setCap] = useState(String((policy?.capBp ?? 3333) / 100));
  const [maxOpen, setMaxOpen] = useState(String(policy?.maxOpenLoans ?? 1));
  const [pilotReview, setPilotReview] = useState(policy?.pilotReview ?? false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setProblem(null);
    const body = {
      enabled,
      minMonthsOnPayroll: Number(minMonths),
      maxPercentOfNetBp: Math.round(Number(maxPercent) * 100),
      capBp: Math.round(Number(cap) * 100),
      maxOpenLoans: Number(maxOpen),
      pilotReview,
    };
    setSaving(true);
    try {
      await lendingApi.savePolicy(body);
      toast.push({ tone: "success", title: "Lender loan settings saved" });
      onSaved();
    } catch (caught) {
      setProblem(
        caught instanceof ApiError
          ? caught.message
          : "Could not save the settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 flex flex-col gap-4">
      <h3 className="text-sm font-semibold">Who may borrow</h3>
      <Checkbox
        label="Staff can borrow from a lender"
        checked={enabled}
        onChange={(event) => setEnabled(event.target.checked)}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Months on payroll before they can borrow">
          <Input
            inputMode="numeric"
            value={minMonths}
            onChange={(e) => setMinMonths(e.target.value)}
          />
        </Field>
        <Field label="Largest loan, as a share of net pay (%)">
          <Input
            inputMode="decimal"
            value={maxPercent}
            onChange={(e) => setMaxPercent(e.target.value)}
          />
        </Field>
        <Field label="Most deductions, all together, as a share of net pay (%)">
          <Input
            inputMode="decimal"
            value={cap}
            onChange={(e) => setCap(e.target.value)}
          />
        </Field>
        <Field label="Most open loans at once">
          <Input
            inputMode="numeric"
            value={maxOpen}
            onChange={(e) => setMaxOpen(e.target.value)}
          />
        </Field>
      </div>
      <Checkbox
        label="Someone reviews each application before it goes to the lender"
        checked={pilotReview}
        onChange={(event) => setPilotReview(event.target.checked)}
      />
      {problem ? (
        <Callout tone="danger" title="Not saved">
          {problem}
        </Callout>
      ) : null}
      <div>
        <Button
          variant="accent"
          onClick={save}
          loading={saving}
          disabled={saving}
        >
          Save settings
        </Button>
      </div>
    </div>
  );
}
