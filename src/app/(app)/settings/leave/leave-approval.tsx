"use client";

import {
  SettingRow,
  SettingRows,
  SettingSwitchRow,
} from "@/components/settings/setting-rows";
import { useCompanySettings } from "@/lib/store/company";
import { FEATURE_COPY, useFeatureSettings } from "@/lib/store/features";
import { useSession } from "@/lib/store/session";

/**
 * Who decides a leave request, and what the balance does while they do.
 *
 * The switch is the same setting, in the same words, as the one in Attendance
 * settings. With it on, a department with nobody at its head has nobody to
 * approve first, so the heads are one press away.
 *
 * Connected, the last two lines are **not** settings: the API decides both the
 * same way for everybody and has nowhere to keep a choice. They are said, not
 * switched. The demo store does read them, so there they are switches.
 */
export function LeaveApproval() {
  const features = useFeatureSettings();
  const { settings, updateLeave } = useCompanySettings();
  const { isConnected } = useSession();
  const leadFirst = features.flags.leaveTwoStepApproval;

  return (
    <SettingRows>
      <SettingSwitchRow
        label={FEATURE_COPY.leaveTwoStepApproval.label}
        description={FEATURE_COPY.leaveTwoStepApproval.line}
        checked={leadFirst}
        busy={!features.editable || features.loading}
        save={(next) => features.setFeature("leaveTwoStepApproval", next)}
      />
      {leadFirst && (
        <SettingRow label="Department heads" href="/people/departments" />
      )}
      {isConnected ? (
        <>
          <SettingRow
            label="Asking for more than is left"
            note="The approver sees a warning and decides. Maternity and paternity are never counted against annual leave."
            value="Allowed"
          />
          <SettingRow
            label="Days not decided yet"
            note="Taken off what is left, so the same days cannot be approved twice."
            value="Held back"
          />
        </>
      ) : (
        <>
          <SettingSwitchRow
            label="Allow approval into a negative balance"
            description="Payroll treats the extra days as unpaid."
            checked={settings.leave.allowNegativeBalance}
            save={async (next) => updateLeave({ allowNegativeBalance: next })}
          />
          <SettingSwitchRow
            label="Hold back days not decided yet"
            description="Off, the same days can be approved twice."
            checked={settings.leave.reservePendingDays}
            save={async (next) => updateLeave({ reservePendingDays: next })}
          />
        </>
      )}
    </SettingRows>
  );
}
