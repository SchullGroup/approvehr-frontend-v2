"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, RotateCcw } from "lucide-react";
import {
  Button,
  Card,
  CardBody,
  ConfirmDialog,
  LoadState,
  Switch,
  useToast,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import { percent } from "@/lib/pay/flags";
import type { PayrollSettings } from "@/lib/payroll/settings";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { useCan } from "@/lib/permissions";
import { PensionSchemePanel } from "./pension-scheme-panel";
import { PART_NAME, RuleDialog, type Rule } from "./rule-dialogs";
import { PayslipPreview } from "./take-home";

/** "60% basic, 25% housing, 15% transport"; "All basic" when it is not split. */
export function splitText(split: PayrollSettings["salarySplit"]): string {
  const parts = (["basic", "housing", "transport"] as const).filter(
    (part) => split[part] > 0,
  );
  if (parts.length === 1 && parts[0])
    return `All ${PART_NAME[parts[0]].toLowerCase()}`;
  return parts
    .map((part) => `${percent(split[part])} ${PART_NAME[part].toLowerCase()}`)
    .join(", ");
}

/** What pension is worked out on: all of pay, or the parts named. */
function pensionOn(pension: PayrollSettings["pension"]): string {
  if (pension.basis.length === 3) return "pay";
  return pension.basis
    .map((part) => PART_NAME[part].toLowerCase())
    .join(" and ");
}

const failure = (caught: unknown) =>
  caught instanceof ApiError || caught instanceof Error
    ? caught.message
    : "Something went wrong. Try again.";

/**
 * The rules about pay, each on a card that says what it is set to.
 *
 * A card opens its own small pop-up, so changing one rate is not a form of six.
 * The payslip beside them shows what they come to for one round salary.
 */
export function SettingsPanel() {
  const canManage = useCan("MANAGE_PAY_STRUCTURE");
  const {
    settings,
    loading,
    error,
    available,
    defaults,
    reload,
    save,
    reset,
    saveDeduction,
  } = usePayrollSettings();
  const toast = useToast();
  const rule = useOpened<Rule>();
  const [resetting, setResetting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const change = (which: Rule) =>
    canManage ? () => rule.show(which) : undefined;

  async function putBack() {
    setBusy(true);
    setRefused(null);
    try {
      await reset();
      setResetting(false);
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  const stops = [
    settings.exceptions.requireBankAccount,
    settings.exceptions.requirePensionPin,
    settings.exceptions.blockNegativeNet,
  ].filter(Boolean).length;

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="the pay settings"
      onRetry={reload}
      skeleton="table"
      hasData={!loading && !error}
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="flex flex-col gap-3">
          {available && defaults && canManage && (
            <p className="text-body-sm text-muted">
              These are the standard Nigerian settings. Change what is different
              for you.
            </p>
          )}
          <RuleCard
            name="PAYE"
            value={
              settings.paye.enabled
                ? "Deducted by the tax bands"
                : "Not deducted"
            }
            onOpen={change("paye")}
          />
          <RuleCard
            name="Pension"
            value={
              settings.pension.enabled
                ? `${percent(settings.pension.employeeRate)} of ${pensionOn(settings.pension)}, the company adds ${percent(settings.pension.employerRate)}`
                : "Not deducted"
            }
            onOpen={change("pension")}
          />
          <RuleCard
            name="National Housing Fund"
            value={
              settings.nhf.enabled
                ? `${percent(settings.nhf.rate)} of ${settings.nhf.basis === "basic" ? "basic pay" : "gross pay"}`
                : "Not deducted"
            }
            onOpen={change("nhf")}
          />
          <RuleCard
            name="Salary structure"
            value={splitText(settings.salarySplit)}
            onOpen={change("split")}
          />
          <RuleCard
            name="Working month"
            value={`${String(settings.workingDaysPerMonth)} days`}
            onOpen={change("days")}
          />
          <RuleCard
            name="Checks before paying"
            value={
              stops === 0
                ? "Nothing stops a payroll"
                : `${String(stops)} can stop a payroll`
            }
            onOpen={change("checks")}
          />
          {canManage && !defaults && (
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => {
                setRefused(null);
                setResetting(true);
              }}
            >
              <RotateCcw aria-hidden="true" className="size-4" />
              Go back to the standard rates
            </Button>
          )}
        </div>
        <PayslipPreview settings={settings} />
      </div>

      <Card className="mt-5">
        <CardBody>
          <WalletSwitch
            on={settings.payout.wallet}
            disabled={!canManage || !available}
            save={async (next) => {
              await saveDeduction("walletPayoutEnabled", next);
              toast.push({
                title: next
                  ? "Payroll can be paid from the wallet"
                  : "Payroll is paid by bank file",
                tone: "success",
              });
            }}
          />
        </CardBody>
      </Card>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <RuleCard
          name="Account payroll is paid from"
          href="/settings/bank-accounts"
        />
        <RuleCard name="Overtime" href="/settings/overtime" />
      </div>

      <div className="mt-5">
        <PensionSchemePanel />
      </div>

      {rule.about && (
        <RuleDialog
          key={rule.key}
          open={rule.open}
          rule={rule.about}
          settings={settings}
          saveDeduction={saveDeduction}
          save={save}
          onClose={rule.close}
        />
      )}
      <ConfirmDialog
        open={resetting}
        tone="primary"
        title="Go back to the standard rates?"
        confirmLabel="Use the standard rates"
        loading={busy}
        notice={refused}
        onClose={() => setResetting(false)}
        onConfirm={() => void putBack()}
        body="Your salary split, pension and housing fund rates, working days and checks are replaced. What you deduct stays as it is."
      />
    </LoadState>
  );
}

/** One rule: its name, what it is set to, and the whole card opens it. */
function RuleCard({
  name,
  value,
  href,
  onOpen,
}: {
  name: string;
  value?: string;
  href?: string;
  onOpen?: (() => void) | undefined;
}) {
  const inside = (
    <>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-body-sm font-semibold text-ink">{name}</span>
        {value && (
          <span className="tabular text-body-sm text-muted">{value}</span>
        )}
      </span>
      {(href || onOpen) && (
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted"
        />
      )}
    </>
  );
  const look =
    "flex min-h-14 w-full items-center gap-4 rounded-lg border border-line bg-surface px-4 py-3 text-left sm:px-5";
  const pressed = `${look} transition-[border-color,box-shadow] duration-150 hover:border-line-strong hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text motion-reduce:transition-none`;
  return href ? (
    <Link href={href} className={pressed}>
      {inside}
    </Link>
  ) : onOpen ? (
    <button type="button" onClick={onOpen} className={pressed}>
      {inside}
    </button>
  ) : (
    <div className={look}>{inside}</div>
  );
}

/** Off, a payroll offers the bank file only. */
function WalletSwitch({
  on,
  disabled,
  save,
}: {
  on: boolean;
  disabled: boolean;
  save: (next: boolean) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  return (
    <>
      <Switch
        label="Pay payroll from the wallet"
        checked={on}
        disabled={disabled || saving}
        onChange={(event) => {
          setSaving(true);
          setRefused(null);
          void save(event.target.checked)
            .catch((caught: unknown) => setRefused(failure(caught)))
            .finally(() => setSaving(false));
        }}
      />
      {refused && (
        <p role="alert" className="mt-2 text-body-sm text-ink">
          {refused}
        </p>
      )}
    </>
  );
}
