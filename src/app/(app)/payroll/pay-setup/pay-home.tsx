"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, ChevronRight, RotateCcw } from "lucide-react";
import {
  ConfirmDialog,
  LedgerSection,
  LoadState,
  Money,
  RowActions,
  Skeleton,
  StatusLine,
  Switch,
  TD,
  TDPrimary,
  TR,
  rowClick,
  useToast,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import { naira } from "@/lib/api/payroll";
import { percent } from "@/lib/pay/flags";
import type { PayrollSettings } from "@/lib/payroll/settings";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { useCan } from "@/lib/permissions";
import { ComponentsPanel, keepUnit } from "./components-panel";
import { PART_NAME, RuleDialog, type Rule } from "./rule-dialogs";
import { VIEW_TITLE, type PaySetupView } from "./tabs";
import { EXAMPLE_GROSS_KOBO, ExamplePayslip, useTakeHome } from "./take-home";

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
 * Pay setup: what people are paid, what comes off it, and the rest one press
 * down.
 *
 * What most companies have to decide is on this page: which of the three
 * deductions the law sets they make, how salary is split, and what they add or
 * take off. The figure at the top is what it all comes to for one round salary,
 * so a change can be judged by what it does and not by the rate.
 */
export function PayHome({ views }: { views: readonly PaySetupView[] }) {
  const canManage = useCan("MANAGE_PAY_STRUCTURE");
  const {
    settings,
    loading,
    error,
    available,
    defaults,
    lineTypes,
    reload,
    save,
    reset,
    saveDeduction,
  } = usePayrollSettings();
  const toast = useToast();
  const ready = !loading && !error;
  const takeHome = useTakeHome(settings, ready);

  const rule = useOpened<Rule>();
  const [showArchived, setShowArchived] = useState(false);
  const [example, setExample] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const change = (which: Rule) =>
    canManage && ready ? () => rule.show(which) : undefined;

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
  const names = lineTypes.bonus.length + lineTypes.deduction.length;

  return (
    <LedgerPage>
      <PageHeader
        title="Pay setup"
        {...(takeHome.available && !takeHome.error && !error
          ? {
              figure: takeHome.slip ? (
                <Money
                  amount={naira(takeHome.slip.netKobo)}
                  decimals
                  quietKobo
                  size="figure"
                />
              ) : (
                <Skeleton className="h-12 w-64" />
              ),
              subline: (
                <>
                  <span>
                    Take-home on{" "}
                    <Money amount={naira(EXAMPLE_GROSS_KOBO)} decimals /> a
                    month
                  </span>
                  <button
                    type="button"
                    onClick={() => setExample(true)}
                    className="font-medium text-accent-text underline-offset-4 hover:underline"
                  >
                    See how
                  </button>
                </>
              ),
            }
          : {})}
        action={
          <RowActions
            label="More for pay setup"
            items={[
              {
                label: showArchived ? "Hide archived" : "Show archived",
                icon: <Archive aria-hidden="true" />,
                onSelect: () => setShowArchived((was) => !was),
              },
              {
                label: "Go back to the standard rates",
                icon: <RotateCcw aria-hidden="true" />,
                available: canManage && ready,
                onSelect: () => {
                  setRefused(null);
                  setResetting(true);
                },
              },
            ]}
          />
        }
      />
      <PageBody className="flex flex-col gap-10">
        <LoadState
          loading={loading}
          error={error}
          subject="the pay settings"
          onRetry={reload}
          skeleton="table"
          hasData={ready}
        >
          {available && defaults && canManage && (
            <p className="text-body-sm text-muted">
              These are the standard Nigerian settings. Change what is different
              for you.
            </p>
          )}
          <ComponentsPanel
            kind="ALLOWANCE"
            showArchived={showArchived}
            lead={
              <RuleRow
                name="Salary"
                who="Everyone"
                value={splitText(settings.salarySplit)}
                onOpen={change("split")}
              />
            }
          />
          <ComponentsPanel
            kind="DEDUCTION"
            showArchived={showArchived}
            lead={
              <>
                <RuleRow
                  name="PAYE"
                  who="Everyone"
                  off={!settings.paye.enabled}
                  value="By the tax bands"
                  onOpen={change("paye")}
                />
                <RuleRow
                  name="Pension"
                  who="Everyone in the scheme"
                  off={!settings.pension.enabled}
                  value={`${percent(settings.pension.employeeRate)} of ${pensionOn(settings.pension)}`}
                  note={`The company adds ${percent(settings.pension.employerRate)}`}
                  onOpen={change("pension")}
                />
                <RuleRow
                  name="National Housing Fund"
                  who="Everyone"
                  off={!settings.nhf.enabled}
                  value={`${percent(settings.nhf.rate)} of ${settings.nhf.basis === "basic" ? "basic pay" : "gross pay"}`}
                  onOpen={change("nhf")}
                />
              </>
            }
          />

          <LedgerSection title="Other pay settings">
            <ul className="divide-y divide-line border-y border-line">
              {views.includes("bonuses") && (
                <Door
                  title={VIEW_TITLE.bonuses}
                  value={
                    !settings.bonus.enabled
                      ? "Bonuses are off"
                      : names === 0
                        ? "None yet"
                        : `${String(names)} on the list`
                  }
                  href="/payroll/pay-setup?tab=bonuses"
                />
              )}
              {views.includes("pension") && (
                <Door
                  title={VIEW_TITLE.pension}
                  {...(settings.pension.enabled
                    ? {}
                    : { value: "Pension is not deducted" })}
                  href="/payroll/pay-setup?tab=pension"
                />
              )}
              {views.includes("grades") && (
                <Door
                  title={VIEW_TITLE.grades}
                  href="/payroll/pay-setup?tab=grades"
                />
              )}
              {views.includes("benefits") && (
                <Door
                  title={VIEW_TITLE.benefits}
                  href="/payroll/pay-setup?tab=benefits"
                />
              )}
              <Door
                title="Working days in a month"
                value={String(settings.workingDaysPerMonth)}
                onOpen={change("days")}
              />
              <Door
                title="Checks before paying"
                value={
                  stops === 0
                    ? "Nothing stops a payroll"
                    : `${String(stops)} can stop a payroll`
                }
                onOpen={change("checks")}
              />
              <li className="flex min-h-12 flex-col justify-center py-2">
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
              </li>
              <Door
                title="Account payroll is paid from"
                href="/settings/bank-accounts"
              />
              <Door title="Overtime" href="/settings/overtime" />
            </ul>
          </LedgerSection>
        </LoadState>
      </PageBody>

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
      <ExamplePayslip
        open={example}
        settings={settings}
        onClose={() => setExample(false)}
      />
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
    </LedgerPage>
  );
}

/** Salary, PAYE, pension: a row like the company's own, that opens its rule. */
function RuleRow({
  name,
  who,
  value,
  note,
  off = false,
  onOpen,
}: {
  name: string;
  who: string;
  value: string;
  note?: string;
  off?: boolean;
  onOpen: (() => void) | undefined;
}) {
  return (
    <TR
      {...(onOpen
        ? { interactive: true, onClick: rowClick(() => onOpen()) }
        : {})}
    >
      <TDPrimary
        className="w-full max-w-0 sm:w-1/2"
        title={
          onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="text-left font-medium text-ink underline-offset-4 hover:underline"
            >
              {name}
            </button>
          ) : (
            name
          )
        }
      />
      <TD className="whitespace-nowrap max-sm:hidden">{off ? null : who}</TD>
      <TD align="right">
        {off ? (
          <StatusLine tone="quiet">Not deducted</StatusLine>
        ) : (
          <>
            <span className="tabular block text-ink">{keepUnit(value)}</span>
            {note && <span className="block text-meta text-muted">{note}</span>}
          </>
        )}
      </TD>
      <TD className="w-px" />
    </TR>
  );
}

/** One line of "Other pay settings": what it is, what it is set to, and in. */
function Door({
  title,
  value,
  href,
  onOpen,
}: {
  title: string;
  value?: string;
  href?: string;
  onOpen?: (() => void) | undefined;
}) {
  const inside = (
    <>
      <span className="min-w-0 flex-1 text-body-sm font-medium text-ink">
        {title}
      </span>
      {value && (
        <span className="tabular text-right text-body-sm text-muted">
          {value}
        </span>
      )}
      {(href || onOpen) && (
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted"
        />
      )}
    </>
  );
  const look =
    "flex min-h-12 w-full items-center gap-4 py-3 text-left transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text";
  return (
    <li>
      {href ? (
        <Link href={href} className={look}>
          {inside}
        </Link>
      ) : onOpen ? (
        <button type="button" onClick={onOpen} className={look}>
          {inside}
        </button>
      ) : (
        <div className="flex min-h-12 items-center gap-4 py-3">{inside}</div>
      )}
    </li>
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
