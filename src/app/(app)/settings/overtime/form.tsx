"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  LEDGER_TABLE,
  LedgerSection,
  Money,
  Skeleton,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import {
  SettingRow,
  SettingRows,
  SettingSwitchRow,
  reasonOf,
} from "@/components/settings/setting-rows";
import { LoadFailure } from "@/components/portal/load-failure";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { naira, spokenHours } from "@/lib/api/overtime";
import { sourceNote } from "@/lib/demo";
import {
  amountKoboFor,
  hourlyRateKobo,
  type OvertimePolicy,
} from "@/lib/overtime/derive";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { useOvertimePolicy } from "@/lib/store/overtime";
import { PageMenu } from "../../people/attendance/page-menu";
import {
  APPLIES,
  EXAMPLE_MONTHLY_KOBO,
  EditRates,
  EditWhatCounts,
} from "./edit-overtime";

/**
 * The company's overtime rules: what an hour pays, then who enters it, who
 * approves it and what counts.
 *
 * Nobody can judge "1.5×" on its own, so every rate is beside what it comes to
 * on a round salary, worked out by the same functions payroll uses.
 *
 * The switches save as they are pressed, except the one that lets overtime be
 * paid with nobody looking, which asks first. "Pay overtime" is the same setting
 * in the same words as the one in Attendance settings.
 */
export function OvertimePolicyForm() {
  const { policy, loading, error, saving, editable, save, source } =
    useOvertimePolicy();
  const { settings } = usePayrollSettings();
  const rates = useOpened<true>();
  const counts = useOpened<true>();
  const note = sourceNote(source === "api");
  const ready = !loading && !error;

  return (
    <>
      <PageHeader
        title="Overtime"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        meta={
          note ? (
            <span className="text-meta text-muted">{note}</span>
          ) : undefined
        }
        action={
          <>
            {ready && editable && (
              <Button variant="accent" onClick={() => rates.show(true)}>
                Change the rates
              </Button>
            )}
            <PageMenu
              label="More for overtime"
              items={[
                { label: "See overtime", href: "/people/overtime" },
                { label: "Working days a month", href: "/settings/payroll" },
              ]}
            />
          </>
        }
      />

      <PageBody>
        {loading ? (
          <Skeleton className="h-60 w-full" />
        ) : error ? (
          <LoadFailure subject="the overtime policy" error={error} />
        ) : (
          <div className="flex flex-col gap-10">
            <Rates
              policy={policy}
              workingDaysPerMonth={settings.workingDaysPerMonth}
            />
            <LedgerSection title="Rules">
              <Rules
                policy={policy}
                editable={editable}
                saving={saving}
                connected={source === "api"}
                save={save}
                onWhatCounts={() => counts.show(true)}
              />
              {editable && (
                <p className="mt-4 text-body-sm text-muted">{APPLIES}</p>
              )}
            </LedgerSection>
          </div>
        )}
      </PageBody>

      {rates.about && (
        <EditRates
          key={rates.key}
          open={rates.open}
          policy={policy}
          workingDaysPerMonth={settings.workingDaysPerMonth}
          onClose={rates.close}
          save={save}
        />
      )}
      {counts.about && (
        <EditWhatCounts
          key={counts.key}
          open={counts.open}
          policy={policy}
          onClose={counts.close}
          save={save}
        />
      )}
    </>
  );
}

function Rates({
  policy,
  workingDaysPerMonth,
}: {
  policy: OvertimePolicy;
  workingDaysPerMonth: number;
}) {
  const hourly = hourlyRateKobo(
    EXAMPLE_MONTHLY_KOBO,
    workingDaysPerMonth,
    policy.hoursPerDay,
    policy.hourlyBasis,
  );
  const rows = [
    { label: "An ordinary hour", rate: 1, amount: hourly },
    ...(
      [
        ["Overtime on a weekday", policy.weekdayRate],
        ["Overtime on a weekend or day off", policy.weekendRate],
        ["Overtime on a public holiday", policy.holidayRate],
      ] as const
    ).map(([label, rate]) => ({
      label,
      rate,
      amount: amountKoboFor(hourly, 60, rate),
    })),
  ];

  return (
    <div>
      <TableWrap caption="What an hour pays" className={LEDGER_TABLE}>
        <THead>
          <TH>What an hour pays</TH>
          <TH align="right">Rate</TH>
          <TH align="right" className="max-sm:whitespace-normal">
            On ₦1,000,000 a month
          </TH>
        </THead>
        <TBody>
          {rows.map((row) => (
            <TR key={row.label}>
              <TDPrimary title={row.label} />
              <TD align="right" className="tabular text-ink">
                {row.rate}&times;
              </TD>
              <TD align="right">
                <Money amount={naira(row.amount)} decimals />
              </TD>
            </TR>
          ))}
          {/* Typed hours are not held at the cap. */}
          {!policy.manualEntry && (
            <TR>
              <TDPrimary
                title="The most one weekday can pay"
                subtitle={spokenHours(policy.dailyCapMinutes)}
              />
              <TD />
              <TD align="right">
                <Money
                  amount={naira(
                    amountKoboFor(
                      hourly,
                      policy.dailyCapMinutes,
                      policy.weekdayRate,
                    ),
                  )}
                  decimals
                />
              </TD>
            </TR>
          )}
        </TBody>
      </TableWrap>
      <p className="mt-4 text-body-sm text-muted">
        Worked out on{" "}
        {policy.hourlyBasis === "CALENDAR_DAYS"
          ? "a 365-day year"
          : `${String(workingDaysPerMonth)} working days a month`}{" "}
        and {policy.hoursPerDay} hours a day. None of these rates are statutory
        in Nigeria: they are what your contracts say.
      </p>
    </div>
  );
}

function Rules({
  policy,
  editable,
  saving,
  connected,
  save,
  onWhatCounts,
}: {
  policy: OvertimePolicy;
  editable: boolean;
  saving: boolean;
  connected: boolean;
  save: (patch: Partial<OvertimePolicy>) => Promise<unknown>;
  onWhatCounts: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const open = editable ? onWhatCounts : undefined;

  /* Only the clock asks these two: typed hours have no shift end to pass. */
  const whatCounts = !policy.manualEntry && (
    <>
      <SettingRow
        label="Counts once somebody stays"
        value={
          policy.graceMinutes === 0
            ? "Past the end of the shift"
            : `More than ${spokenHours(policy.graceMinutes)} past the end`
        }
        onOpen={open}
      />
      <SettingRow
        label="Most one day can pay"
        value={spokenHours(policy.dailyCapMinutes)}
        onOpen={open}
      />
    </>
  );

  if (!editable) {
    return (
      <SettingRows>
        <SettingRow
          label="Pay overtime"
          value={policy.enabled ? "On" : "Off"}
        />
        <SettingRow
          label="Hours come from"
          value={policy.manualEntry ? "Heads of department" : "The clock"}
        />
        <SettingRow
          label="A manager approves it first"
          value={policy.requiresApproval || policy.manualEntry ? "Yes" : "No"}
        />
        {whatCounts}
      </SettingRows>
    );
  }

  return (
    <>
      <SettingRows>
        <SettingSwitchRow
          label="Pay overtime"
          description="Off, payroll does not offer to add overtime. Overtime already approved is still paid."
          checked={policy.enabled}
          busy={saving}
          save={(next) => save({ enabled: next })}
        />
        {policy.enabled && connected && (
          <SettingSwitchRow
            label="Heads of department enter the hours"
            description="They type each person's hours for the month and send them for approval, instead of the clock working them out."
            checked={policy.manualEntry}
            busy={saving}
            save={(next) => save({ manualEntry: next })}
          />
        )}
        {/* Typed hours are always approved first. */}
        {!policy.manualEntry && (
          <SettingSwitchRow
            label="A manager approves it first"
            description="Off, overtime is approved the moment it is worked out, and the next payroll pays it with nobody looking."
            checked={policy.requiresApproval}
            busy={saving}
            save={async (next) => {
              if (next) return save({ requiresApproval: true });
              setRefused(null);
              setAsking(true);
              return undefined;
            }}
          />
        )}
        {whatCounts}
      </SettingRows>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Pay overtime with no approval?"
        body="Overtime is approved the moment it is worked out, and the next payroll pays it with nobody looking."
        confirmLabel="Switch approval off"
        tone="primary"
        loading={saving}
        notice={refused}
        onConfirm={() => {
          save({ requiresApproval: false })
            .then(() => setAsking(false))
            .catch((caught: unknown) => setRefused(reasonOf(caught)));
        }}
      />
    </>
  );
}
