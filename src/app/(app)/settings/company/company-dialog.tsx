"use client";

import { useEffect, useState } from "react";
import { Disclosure, Field, Input, Modal, Select } from "@/components/ui";
import { company as companyApi } from "@/lib/api/endpoints";
import {
  companyFieldErrors,
  validateProfile,
  type CompanyProfile,
  type ProfileError,
} from "@/lib/store/company";
import { NIGERIAN_STATES } from "@/lib/reference/lists";
import { DialogActions, refusalText } from "../setting-rows";

/**
 * A working set of IANA zones for the settings picker.
 *
 * `Intl.supportedValuesOf("timeZone")` returns 417 names, which a plain select
 * cannot carry. This is Nigeria, its West African neighbours, the other African
 * business hubs, and the zones a Nigerian company most often deals with. Whatever
 * is already stored is always added below, so a zone set through the API is never
 * dropped because this form opened.
 */
const TIMEZONE_OPTIONS = [
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Abidjan",
  "Africa/Cairo",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Africa/Casablanca",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Shanghai",
  "Australia/Sydney",
  "UTC",
];

/** The fields this form owns, and the API's word for each. */
const SENT_AS = {
  legalName: "legalName",
  tradingName: "tradingName",
  rcNumber: "rcNumber",
  tin: "tin",
  industry: "industry",
  address: "addressLine",
  city: "city",
  state: "taxState",
  timezone: "timezone",
} as const;

export type CompanyField = keyof typeof SENT_AS;

/**
 * Change the company's registered details.
 *
 * Connected, only what was typed is sent, to the organisation's own row. In the
 * demo it is kept in this browser. Mounted again each time it opens, so it always
 * starts from what is on record.
 */
export function CompanyDialog({
  open,
  profile,
  focus,
  onSaveLocal,
  onSaved,
  onClose,
}: {
  open: boolean;
  profile: CompanyProfile;
  /** The answer that was pressed, so a missing one is ready to type into. */
  focus: CompanyField | null;
  /** The demo's own way to keep a change. Null when there is an API. */
  onSaveLocal: ((patch: Partial<CompanyProfile>) => void) | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Partial<CompanyProfile>>({});
  const [errors, setErrors] = useState<ProfileError[]>([]);
  const [refused, setRefused] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /* After the pop-up's own first focus, which goes to its first control. */
  useEffect(() => {
    if (focus)
      document
        .querySelector<HTMLElement>(`[data-company-field="${focus}"]`)
        ?.focus();
  }, [focus]);

  const value = (key: CompanyField): string => draft[key] ?? profile[key] ?? "";
  const set = (key: CompanyField, next: string) => {
    setDraft((was) => ({ ...was, [key]: next }));
    setErrors((was) => was.filter((one) => one.field !== key));
  };
  const field = (key: CompanyField) => {
    const error = errors.find((one) => one.field === key)?.message;
    return error ? { error } : {};
  };
  const input = (key: CompanyField) => ({
    value: value(key),
    "data-company-field": key,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      set(key, event.target.value),
  });

  const zones =
    profile.timezone && !TIMEZONE_OPTIONS.includes(profile.timezone)
      ? [profile.timezone, ...TIMEZONE_OPTIONS]
      : TIMEZONE_OPTIONS;

  async function save() {
    const found = validateProfile(draft);
    setErrors(found);
    setRefused(null);
    if (found.length > 0) return;
    if (Object.keys(draft).length === 0) return onClose();

    if (onSaveLocal) {
      onSaveLocal(draft);
      onClose();
      return;
    }

    setSaving(true);
    try {
      const body: Record<string, unknown> = {};
      for (const key of Object.keys(SENT_AS) as CompanyField[])
        if (draft[key] !== undefined) body[SENT_AS[key]] = draft[key];
      await companyApi.updateProfile(body);
      onSaved();
      onClose();
    } catch (caught: unknown) {
      /* The API names the field and says why, so it goes under that field; a
         refusal that names none is said beside Save (U61). */
      const onFields = companyFieldErrors(caught);
      setErrors(onFields);
      if (onFields.length === 0) setRefused(refusalText(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Company profile"
      footer={
        <DialogActions
          refused={refused}
          busy={saving}
          onCancel={onClose}
          onSave={() => void save()}
        />
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Registered name"
          required
          className="sm:col-span-2"
          {...field("legalName")}
        >
          <Input {...input("legalName")} />
        </Field>
        <Field
          label="Trading name"
          help="What payslips and this app call the company."
          className="sm:col-span-2"
        >
          <Input {...input("tradingName")} />
        </Field>
        <Field label="RC number" {...field("rcNumber")}>
          <Input {...input("rcNumber")} />
        </Field>
        <Field label="Company TIN" {...field("tin")}>
          <Input {...input("tin")} />
        </Field>
        <Field
          label="Registered address"
          className="sm:col-span-2"
          {...field("address")}
        >
          <Input {...input("address")} />
        </Field>
        <Field label="City" {...field("city")}>
          <Input {...input("city")} />
        </Field>
        <Field
          label="Tax state"
          help="Where PAYE is filed for staff on the main entity."
          {...field("state")}
        >
          <Select
            value={value("state")}
            data-company-field="state"
            onChange={(event) => set("state", event.target.value)}
          >
            <option value="" disabled>
              Choose a state
            </option>
            {NIGERIAN_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </Select>
        </Field>
        <Disclosure
          title="More"
          dense
          defaultOpen={focus === "industry" || focus === "timezone"}
          className="sm:col-span-2"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Industry" {...field("industry")}>
              <Input {...input("industry")} />
            </Field>
            <Field
              label="Timezone"
              help="Every date, time and clock-in is shown and filed in this zone."
              {...field("timezone")}
            >
              <Select
                value={value("timezone")}
                data-company-field="timezone"
                onChange={(event) => set("timezone", event.target.value)}
              >
                <option value="" disabled>
                  Not set
                </option>
                {zones.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Disclosure>
      </div>
    </Modal>
  );
}
