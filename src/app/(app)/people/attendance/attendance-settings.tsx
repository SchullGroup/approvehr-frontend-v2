"use client";

import { useState } from "react";
import { Modal, Switch } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { useAttendancePolicy } from "@/lib/store/attendance";
import { FEATURE_COPY, useFeatureSettings } from "@/lib/store/features";
import { useOvertimePolicy } from "@/lib/store/overtime";
import { useCan } from "@/lib/permissions";

/**
 * The on/off switches for Time & Leave, opened from the Attendance page's menu.
 *
 * One door rather than the same four switches repeated across Attendance,
 * Leave, Shifts and Overtime: a company checks these once, not once per screen
 * it happens to be looking at. Each saves as it is pressed, through the same
 * store call its own settings page makes. Rates, caps, entitlements and holidays
 * stay on `/settings/overtime` and `/settings/leave`.
 *
 * Nothing here is shown disabled. Somebody who can change none of it is not
 * offered the menu item at all (`useMaySetAttendance`), and each switch then
 * makes its own narrower version of the same call.
 */
export function useMaySetAttendance(): boolean {
  const canOvertime = useCan("MANAGE_PAY_STRUCTURE");
  const canSettings = useCan("MANAGE_SETTINGS");
  return canOvertime || canSettings;
}

export function AttendanceSettingsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const attendance = useAttendancePolicy();
  const overtime = useOvertimePolicy();
  const features = useFeatureSettings();

  return (
    <Modal open={open} onClose={onClose} title="Attendance settings">
      <div className="flex flex-col divide-y divide-line [&>*]:py-4 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
        {attendance.editable && (
          <SettingSwitch
            label="Staff clock themselves in"
            description="Off, only HR records attendance and nobody sees a clock-in button."
            checked={attendance.policy.selfServiceClockIn}
            busy={attendance.loading || attendance.saving}
            save={(next) => attendance.save({ selfServiceClockIn: next })}
          />
        )}
        {features.editable && (
          <SettingSwitch
            label={FEATURE_COPY.shifts.label}
            description={FEATURE_COPY.shifts.line}
            checked={features.flags.shifts}
            busy={features.loading}
            save={(next) => features.setFeature("shifts", next)}
          />
        )}
        {overtime.editable && (
          <SettingSwitch
            label="Pay overtime"
            description="Off, payroll does not offer to add overtime. Overtime already approved is still paid."
            checked={overtime.policy.enabled}
            busy={overtime.loading || overtime.saving}
            save={(next) => overtime.save({ enabled: next })}
          />
        )}
        {features.editable && (
          <SettingSwitch
            label={FEATURE_COPY.leaveTwoStepApproval.label}
            description={FEATURE_COPY.leaveTwoStepApproval.line}
            checked={features.flags.leaveTwoStepApproval}
            busy={features.loading}
            save={(next) => features.setFeature("leaveTwoStepApproval", next)}
          />
        )}
      </div>
    </Modal>
  );
}

/** The switch moving is the answer. Only a refusal needs saying. */
function SettingSwitch({
  label,
  description,
  checked,
  busy,
  save,
}: {
  label: string;
  description: string;
  checked: boolean;
  busy: boolean;
  save: (next: boolean) => Promise<unknown>;
}) {
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const change = async (next: boolean) => {
    setSaving(true);
    setRefused(null);
    try {
      await save(next);
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <Switch
        label={label}
        description={description}
        checked={checked}
        disabled={busy || saving}
        onChange={(event) => void change(event.target.checked)}
      />
      {refused && (
        <p role="alert" className="mt-2 text-body-sm text-ink">
          {refused}
        </p>
      )}
    </div>
  );
}
