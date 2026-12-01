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
  Switch,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  lendingApi,
  type ApiCompanyLending,
  type ApiLenderOpen,
  type ApiLendingPolicy,
} from "@/lib/api/lending";
import { useCan } from "@/lib/permissions";

/**
 * Lending partners, for the people allowed to set them up (`MANAGE_LENDING`).
 *
 * Each partner is listed with its published terms. Accepting its agreement (the
 * current version, as the server requires) makes it an option for the company. The
 * switch then decides whether staff can see and apply to it right now. Switching
 * one off stops new applications to it; loans already running are not touched.
 */
export function CompanyLendingPanel() {
  const allowed = useCan("MANAGE_LENDING");
  if (!allowed) return null;
  return <PartnersCard />;
}

function PartnersCard() {
  const toast = useToast();
  const [company, setCompany] = useState<ApiCompanyLending | null>(null);
  const [partners, setPartners] = useState<ApiLenderOpen[] | null>(null);
  const [agreementVersion, setAgreementVersion] = useState<string>("");
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let current = true;
    Promise.all([lendingApi.company(), lendingApi.lenders()])
      .then(([policyView, lendersView]) => {
        if (!current) return;
        setCompany(policyView);
        setPartners(lendersView.lenders);
        setAgreementVersion(lendersView.agreementVersion);
        setProblem(null);
      })
      .catch((caught: unknown) => {
        if (current) {
          setProblem(
            caught instanceof ApiError
              ? caught.message
              : "Could not load lending partners.",
          );
        }
      });
    return () => {
      current = false;
    };
  }, [version]);

  async function accept(lenderId: string) {
    try {
      await lendingApi.acceptAgreement(lenderId, agreementVersion);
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

  async function setAvailable(lenderId: string, available: boolean) {
    try {
      await lendingApi.setAvailability(lenderId, available);
      toast.push({
        tone: "success",
        title: available
          ? "Staff can now apply to this partner"
          : "Staff can no longer apply to this partner",
      });
      reload();
    } catch (caught) {
      toast.push({
        tone: "danger",
        title:
          caught instanceof ApiError
            ? caught.message
            : "Could not change this partner.",
      });
    }
  }

  const anyAvailable = (partners ?? []).some((p) => p.enrolled && p.available);

  return (
    <Card>
      <CardHeader
        level={2}
        title="Lending partners"
        description="Accept a partner's agreement, then switch it on for staff. Only people with the lending permission can see this."
      />
      <CardBody>
        {problem ? (
          <Callout tone="danger" title="Could not load">
            {problem}
          </Callout>
        ) : null}

        {partners && partners.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            No lending partner is set up yet. ApproveHR adds them.
          </p>
        ) : null}

        <ul className="flex flex-col gap-5">
          {(partners ?? []).map((partner) => (
            <li
              key={partner.lenderId}
              className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 last:border-b-0"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{partner.name}</p>
                  <p className="text-sm text-[var(--muted)]">
                    {partner.lenderStatus === "SANDBOX"
                      ? "Sandbox, for testing"
                      : "Live"}{" "}
                    · lends {formatNaira(partner.terms.minAmountKobo)} to{" "}
                    {formatNaira(partner.terms.maxAmountKobo)} over{" "}
                    {partner.terms.minTermMonths} to{" "}
                    {partner.terms.maxTermMonths} months, up to{" "}
                    {(partner.terms.maxMonthlyRateBp / 100).toFixed(2)}% a month
                  </p>
                </div>
                {!partner.enrolled ? (
                  <Button
                    variant="secondary"
                    onClick={() => accept(partner.lenderId)}
                  >
                    Accept agreement {agreementVersion}
                  </Button>
                ) : null}
              </div>

              {partner.enrolled ? (
                <Switch
                  label="Available to staff"
                  description={
                    partner.available
                      ? "Staff can see this partner and apply to it."
                      : "Hidden from staff. Loans already running are not affected."
                  }
                  checked={partner.available}
                  onChange={(event) =>
                    setAvailable(partner.lenderId, event.target.checked)
                  }
                />
              ) : null}
            </li>
          ))}
        </ul>

        {company && anyAvailable ? (
          <PolicyForm policy={company.policy} onSaved={reload} />
        ) : null}
        {company && !anyAvailable && partners && partners.length > 0 ? (
          <p className="mt-4 text-sm text-[var(--muted)]">
            Make a partner available to staff above before you set who may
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
    setSaving(true);
    try {
      await lendingApi.savePolicy({
        enabled,
        minMonthsOnPayroll: Number(minMonths),
        maxPercentOfNetBp: Math.round(Number(maxPercent) * 100),
        capBp: Math.round(Number(cap) * 100),
        maxOpenLoans: Number(maxOpen),
        pilotReview,
      });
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
        label="Staff can borrow from a partner"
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
        label="Someone reviews each application before it goes to the partner"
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

function formatNaira(kobo: number): string {
  return `₦${(kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
