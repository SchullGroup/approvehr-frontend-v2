"use client";

import { useState } from "react";
import {
  Callout,
  Card,
  CardBody,
  CardHeader,
  Switch,
  TextLink,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { useCan } from "@/lib/permissions";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { PayrollSettingsForm } from "@/app/(app)/settings/payroll/form";
import { PensionSchemePanel } from "./pension-scheme-panel";

/**
 * Payroll settings: the Settings tab of Pay setup, and their one home (U80).
 *
 * The same forms used to render here and on /settings/payroll, and this tab
 * told people either page would do: two doors onto one value, and two pages
 * called Pay setup (PAY-26, NC-30). /settings/payroll now leads here, so there
 * is one door.
 *
 * Overtime is not repeated here any more. Its policy is a Time & Leave matter
 * (when overtime counts and at what rate) and keeps its own page; this tab links
 * to it. Bonuses have their own tab, switch included.
 *
 * The company's own payout account is who the money leaves from, not who or
 * how much it pays, so it stays a link to its own settings page.
 */

export function ExtrasPanel() {
  const canEdit = useCan("MANAGE_PAY_STRUCTURE");

  return (
    <div className="grid gap-4">
      <PayrollSettingsForm />
      <WalletPayoutSwitch canEdit={canEdit} />
      <PensionSchemePanel canEdit={canEdit} />

      <Card>
        <CardHeader title="Overtime" level={3} />
        <CardBody>
          <TextLink href="/settings/overtime" className="text-body-sm">
            Open overtime settings
          </TextLink>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Payout account" level={3} />
        <CardBody>
          <TextLink href="/settings/bank-accounts" className="text-body-sm">
            Open bank accounts
          </TextLink>
        </CardBody>
      </Card>
    </div>
  );
}

function WalletPayoutSwitch({ canEdit }: { canEdit: boolean }) {
  const { settings, loading, available, saveDeduction } = usePayrollSettings();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setSaving(true);
    setFailed(null);
    try {
      await saveDeduction("walletPayoutEnabled", next);
      toast.push({
        title: next
          ? "Payroll can be paid from the wallet"
          : "Payroll is paid from your bank account",
        tone: "success",
      });
    } catch (error) {
      setFailed(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Could not save that.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardBody>
        <Switch
          label="Pay payroll from the wallet"
          description="Off, the payroll offers the bank payment schedule only: download it and upload it to your bank."
          checked={settings.payout.wallet}
          disabled={!canEdit || !available || loading || saving}
          onChange={(event) => void toggle(event.target.checked)}
        />
        {!canEdit && (
          <p className="mt-3 text-body-sm text-muted">
            Changing this needs the “Manage pay structure” permission.
          </p>
        )}
        {failed && (
          <Callout tone="danger" className="mt-3">
            {failed}
          </Callout>
        )}
      </CardBody>
    </Card>
  );
}
