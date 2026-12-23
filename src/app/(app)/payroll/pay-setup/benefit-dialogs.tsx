"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Checkbox,
  Field,
  FieldRow,
  Input,
  Modal,
  Money,
  Picker,
  Select,
  Switch,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type {
  ApiBenefitKind,
  ApiBenefitNotices,
  ApiBenefitPlan,
} from "@/lib/api/benefits";
import { amountText } from "@/lib/payroll/line-types";
import { useBenefitMutations } from "@/lib/store/benefits";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useOrgTimezone } from "@/lib/store/session";
import { todayIn } from "@/lib/time";
import { fullName } from "@/lib/types";

const KINDS: ApiBenefitKind[] = [
  "HEALTH",
  "LIFE_ASSURANCE",
  "PENSION_TOP_UP",
  "TRANSPORT",
  "HOUSING",
  "WELLNESS",
  "OTHER",
];

/** Until the API's own names arrive: "LIFE_ASSURANCE" as "Life assurance". */
const kindName = (kind: ApiBenefitKind): string => {
  const words = kind.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Money in naira from a text field, as integer kobo. Empty is zero. */
const koboFrom = (value: string): number =>
  Math.round((Number(value.replace(/,/g, "")) || 0) * 100);

const failure = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

function AmountPair({
  company,
  staff,
  staffLabel,
  onCompany,
  onStaff,
}: {
  company: string;
  staff: string;
  staffLabel: string;
  onCompany: (value: string) => void;
  onStaff: (value: string) => void;
}) {
  return (
    <FieldRow phone="pair">
      <Field label="Company pays a month">
        <Input
          inputMode="decimal"
          autoComplete="off"
          className="tabular"
          value={company}
          placeholder="0"
          onChange={(event) => onCompany(amountText(event.target.value))}
        />
      </Field>
      <Field label={staffLabel}>
        <Input
          inputMode="decimal"
          autoComplete="off"
          className="tabular"
          value={staff}
          placeholder="0"
          onChange={(event) => onStaff(amountText(event.target.value))}
        />
      </Field>
    </FieldRow>
  );
}

export function PlanDialog({
  open,
  notices,
  onClose,
  onDone,
}: {
  open: boolean;
  notices: ApiBenefitNotices | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useBenefitMutations();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ApiBenefitKind>("HEALTH");
  const [provider, setProvider] = useState("");
  const [description, setDescription] = useState("");
  const [employer, setEmployer] = useState("");
  const [employee, setEmployee] = useState("");
  const [preTax, setPreTax] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function add() {
    setBusy(true);
    setRefused(null);
    try {
      await mutations.createPlan({
        name,
        kind,
        ...(provider ? { provider } : {}),
        ...(description ? { description } : {}),
        employerMonthlyKobo: koboFrom(employer),
        employeeMonthlyKobo: koboFrom(employee),
        preTax,
      });
      onDone();
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a benefit"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={name.trim() === ""}
            onClick={() => void add()}
          >
            Add benefit
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        <FieldRow>
          <Field label="Name" required>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Company HMO"
            />
          </Field>
          <Field label="Kind">
            <Select
              value={kind}
              onChange={(event) =>
                setKind(event.target.value as ApiBenefitKind)
              }
            >
              {KINDS.map((each) => (
                <option key={each} value={each}>
                  {notices?.kinds[each] ?? kindName(each)}
                </option>
              ))}
            </Select>
          </Field>
        </FieldRow>
        <AmountPair
          company={employer}
          staff={employee}
          staffLabel="Each person pays a month"
          onCompany={setEmployer}
          onStaff={setEmployee}
        />
        <Field label="Provider" optional>
          <Input
            value={provider}
            onChange={(event) => setProvider(event.target.value)}
          />
        </Field>
        <Field label="What it covers" optional>
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <div className="flex flex-col gap-2 border-t border-line pt-5">
          <Checkbox
            label="It comes off pay before tax"
            checked={preTax}
            onChange={(event) => setPreTax(event.target.checked)}
          />
          {/* In full, beside the box: whoever ticks it is who has to read it. */}
          {notices?.preTax && (
            <p
              className={
                preTax ? "text-body-sm text-ink" : "text-body-sm text-muted"
              }
            >
              {notices.preTax}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function EnrolDialog({
  open,
  plan,
  wholeMonthNotice,
  onClose,
  onDone,
}: {
  open: boolean;
  plan: ApiBenefitPlan;
  wholeMonthNotice: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useBenefitMutations();
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const timeZone = useOrgTimezone();
  const [employeeId, setEmployeeId] = useState("");
  /**
   * `null` until somebody picks a date, not `todayIn(timeZone)` snapshotted at
   * mount: `useOrgTimezone()` answers the `"Africa/Lagos"` fallback until the
   * session hydrates, which would freeze a company in another zone on the
   * wrong day.
   */
  const [startedOn, setStartedOn] = useState<string | null>(null);
  const starts = startedOn ?? todayIn(timeZone);
  const [dependants, setDependants] = useState("0");
  const [priced, setPriced] = useState(false);
  const [employer, setEmployer] = useState("");
  const [employee, setEmployee] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function enrol() {
    setBusy(true);
    setRefused(null);
    try {
      await mutations.enrol(plan.id, {
        employeeId,
        startedOn: starts,
        dependants: Number(dependants) || 0,
        /* Omitted entirely unless somebody priced them. Sending 0 would mean
           "this person's cover is free", which is a different claim from "the
           plan's price applies". */
        ...(priced
          ? {
              employerMonthlyKobo: koboFrom(employer),
              employeeMonthlyKobo: koboFrom(employee),
            }
          : {}),
      });
      onDone();
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Put somebody on ${plan.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={employeeId === "" || starts === ""}
            onClick={() => void enrol()}
          >
            Put them on
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        <Field label="Who">
          <Picker
            aria-label="Who"
            value={employeeId}
            onChange={setEmployeeId}
            placeholder="Choose somebody"
            loading={directory.loading}
            options={directory.employees.map((person) => ({
              value: person.id,
              label: fullName(person),
              ...(person.jobTitle ? { hint: person.jobTitle } : {}),
            }))}
          />
        </Field>
        <FieldRow phone="pair">
          <Field label="Cover starts">
            <Input
              type="date"
              value={starts}
              onChange={(event) => setStartedOn(event.target.value)}
            />
          </Field>
          <Field label="Dependants">
            <Input
              inputMode="numeric"
              value={dependants}
              onChange={(event) =>
                setDependants(event.target.value.replace(/\D/g, ""))
              }
            />
          </Field>
        </FieldRow>
        {wholeMonthNotice && (
          <p className="-mt-2 text-meta text-muted">{wholeMonthNotice}</p>
        )}
        <div className="flex flex-col gap-4 border-t border-line pt-5">
          <p className="text-body-sm text-body">
            The company pays{" "}
            <Money amount={plan.employerMonthlyKobo / 100} decimals /> a month
            and they pay{" "}
            <Money amount={plan.employeeMonthlyKobo / 100} decimals />.
          </p>
          <Switch
            label="A different price for them"
            checked={priced}
            onChange={(event) => setPriced(event.target.checked)}
          />
          {priced && (
            <AmountPair
              company={employer}
              staff={employee}
              staffLabel="They pay a month"
              onCompany={setEmployer}
              onStaff={setEmployee}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
