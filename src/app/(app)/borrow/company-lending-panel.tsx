"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Switch,
  useToast,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { ApiError } from "@/lib/api/client";
import {
  lendingApi,
  type ApiCompanyLending,
  type ApiLenderOpen,
  type ApiLendingPolicy,
} from "@/lib/api/lending";
import { monthsText, nairaText, ratePercent } from "@/lib/lending/words";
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
  const [company, setCompany] = useState<ApiCompanyLending | null>(null);
  const [partners, setPartners] = useState<ApiLenderOpen[] | null>(null);
  const [agreementVersion, setAgreementVersion] = useState<string>("");
  const [problem, setProblem] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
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
    setRefusal(null);
    try {
      await lendingApi.acceptAgreement(lenderId, agreementVersion);
      reload();
    } catch (caught) {
      setRefusal(
        caught instanceof ApiError
          ? caught.message
          : "Could not accept the agreement.",
      );
    }
  }

  async function setAvailable(lenderId: string, available: boolean) {
    setRefusal(null);
    try {
      await lendingApi.setAvailability(lenderId, available);
      reload();
    } catch (caught) {
      setRefusal(
        caught instanceof ApiError
          ? caught.message
          : "Could not change this partner.",
      );
    }
  }

  const anyAvailable = (partners ?? []).some((p) => p.enrolled && p.available);

  return (
    <>
      <LedgerSection title="Lending partners">
        {problem ? (
          <p role="alert" className="text-body-sm text-ink">
            {problem}
          </p>
        ) : null}
        {partners && partners.length === 0 ? (
          <p className="text-body-sm text-muted">
            None yet. ApproveHR adds them.
          </p>
        ) : null}
        {partners && partners.length > 0 ? (
          <ul className="divide-y divide-line border-y border-line">
            {partners.map((partner) => (
              <li
                key={partner.lenderId}
                className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4"
              >
                <div className="min-w-0 grow basis-72">
                  <p className="font-medium text-ink">{partner.name}</p>
                  <p className="text-body-sm text-muted">
                    {nairaText(partner.terms.minAmountKobo)} to{" "}
                    {nairaText(partner.terms.maxAmountKobo)},{" "}
                    {partner.terms.minTermMonths} to{" "}
                    {monthsText(partner.terms.maxTermMonths)}, up to{" "}
                    {ratePercent(partner.terms.maxMonthlyRateBp)} a month
                    {partner.lenderStatus === "SANDBOX" ? ". For testing" : ""}
                  </p>
                </div>
                {partner.enrolled ? (
                  <Switch
                    label="Open to staff"
                    checked={partner.available}
                    onChange={(event) =>
                      setAvailable(partner.lenderId, event.target.checked)
                    }
                  />
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => accept(partner.lenderId)}
                  >
                    Accept agreement {agreementVersion}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {refusal ? (
          <p role="alert" className="mt-3 text-body-sm text-ink">
            {refusal}
          </p>
        ) : null}
      </LedgerSection>

      {company && anyAvailable ? (
        <PolicyForm policy={company.policy} onSaved={reload} />
      ) : null}
    </>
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
      toast.push({ tone: "success", title: "Saved" });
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
    <LedgerSection title="Who may borrow">
      <div className="flex max-w-3xl flex-col gap-5 border-t border-line pt-5">
        <Checkbox
          label="Staff can borrow from a partner"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Months on payroll first">
            <Input
              inputMode="numeric"
              value={minMonths}
              onChange={(e) => setMinMonths(e.target.value)}
            />
          </Field>
          <Field label="Largest loan, against net pay (%)">
            <Input
              inputMode="decimal"
              value={maxPercent}
              onChange={(e) => setMaxPercent(e.target.value)}
            />
          </Field>
          <Field label="Most taken from net pay each month (%)">
            <Input
              inputMode="decimal"
              value={cap}
              onChange={(e) => setCap(e.target.value)}
            />
          </Field>
          <Field label="Open loans at once">
            <Input
              inputMode="numeric"
              value={maxOpen}
              onChange={(e) => setMaxOpen(e.target.value)}
            />
          </Field>
        </div>
        <Checkbox
          label="We check each application before it goes to the lender"
          checked={pilotReview}
          onChange={(event) => setPilotReview(event.target.checked)}
        />
        {problem ? (
          <p role="alert" className="text-body-sm text-ink">
            {problem}
          </p>
        ) : null}
        <div>
          <Button
            variant="accent"
            onClick={save}
            loading={saving}
            disabled={saving}
          >
            Save
          </Button>
        </div>
      </div>
    </LedgerSection>
  );
}
