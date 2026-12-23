"use client";

import { useState } from "react";
import {
  Button,
  Field,
  Input,
  Modal,
  Picker,
  Select,
  Textarea,
} from "@/components/ui";
import {
  kobo,
  naira,
  type ApiRequisitionDetail,
  type EmploymentType,
  type UpdateRequisitionBody,
} from "@/lib/api/recruitment";
import { useDepartments } from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { fullName } from "@/lib/types";

export const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: "Full time",
  PART_TIME: "Part time",
  CONTRACT: "Contract",
  INTERN: "Intern",
  NYSC: "NYSC",
};

/**
 * Changing a job already on file.
 *
 * Once a job is open its title, kind of work and pay are fixed: people have been
 * looked at and offered against those terms. The rest stays editable throughout.
 * The fixed fields are left **out of the body** rather than sent unchanged: the
 * API refuses on a field being present, not on whether its value moved.
 */
export function EditJobDialog({
  requisition,
  onClose,
  onSave,
}: {
  requisition: ApiRequisitionDetail;
  onClose: () => void;
  onSave: (body: UpdateRequisitionBody) => Promise<void>;
}) {
  const frozen =
    requisition.status === "OPEN" || requisition.status === "ON_HOLD";

  const departments = useDepartments();
  const directory = useEmployeeDirectory({ pageSize: 200 });

  const [jobTitle, setJobTitle] = useState(requisition.jobTitle);
  const [departmentId, setDepartmentId] = useState(
    requisition.departmentId ?? "",
  );
  const [headcount, setHeadcount] = useState(String(requisition.headcount));
  const [employmentType, setEmploymentType] = useState<EmploymentType>(
    requisition.employmentType,
  );
  const [location, setLocation] = useState(requisition.location ?? "");
  const [bandMin, setBandMin] = useState(
    requisition.bandMinKobo != null
      ? String(naira(requisition.bandMinKobo))
      : "",
  );
  const [bandMax, setBandMax] = useState(
    requisition.bandMaxKobo != null
      ? String(naira(requisition.bandMaxKobo))
      : "",
  );
  const [description, setDescription] = useState(requisition.description ?? "");
  const [hiringManagerId, setHiringManagerId] = useState(
    requisition.hiringManagerId ?? "",
  );
  const [saving, setSaving] = useState(false);

  const min = Number(bandMin.replace(/\D/g, "")) || 0;
  const max = Number(bandMax.replace(/\D/g, "")) || 0;
  const bandInvalid = !frozen && min > 0 && max > 0 && min > max;
  const titleMissing = !frozen && jobTitle.trim().length === 0;

  const submit = async () => {
    if (titleMissing || bandInvalid) return;
    setSaving(true);
    try {
      /* Always editable, whatever the status, so these are always sent:
         sending them unchanged costs nothing, since only the four frozen
         fields are refused on presence rather than on a real change. */
      const body: UpdateRequisitionBody = {
        departmentId: departmentId || null,
        headcount: Math.max(1, Number(headcount) || 1),
        location: location.trim() || null,
        description: description.trim() || null,
        ...(!directory.loading && directory.employees.length === 0
          ? {}
          : { hiringManagerId: hiringManagerId || null }),
      };
      if (!frozen) {
        body.jobTitle = jobTitle.trim();
        body.employmentType = employmentType;
        body.bandMinKobo = min > 0 ? kobo(min) : null;
        body.bandMaxKobo = max > 0 ? kobo(max) : null;
      }
      await onSave(body);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit job"
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={saving || titleMissing || bandInvalid}
            onClick={() => void submit()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {frozen && (
          <p className="text-body-sm text-muted">
            The title, type and pay are fixed now this job is open.
          </p>
        )}

        <Field label="Job title" required={!frozen}>
          <Input
            value={jobTitle}
            onChange={(e) => setJobTitle(e.currentTarget.value)}
            disabled={frozen}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Department"
            {...(departments.error
              ? {
                  help: `${departments.error.message} Departments are unavailable.`,
                }
              : {})}
          >
            <Picker
              value={departmentId}
              onChange={setDepartmentId}
              placeholder="Not assigned"
              loading={departments.loading}
              options={departments.flat.map((d) => ({
                value: d.id,
                label: d.name,
              }))}
            />
          </Field>
          <Field label="Openings" required>
            <Input
              type="number"
              min={1}
              value={headcount}
              onChange={(e) => setHeadcount(e.currentTarget.value)}
            />
          </Field>
        </div>

        <Field label="Employment type" required={!frozen}>
          <Select
            value={employmentType}
            disabled={frozen}
            onChange={(e) =>
              setEmploymentType(e.currentTarget.value as EmploymentType)
            }
          >
            {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Pay from (₦ a month)"
            >
            <Input
              inputMode="numeric"
              value={bandMin}
              onChange={(e) => setBandMin(e.currentTarget.value)}
              disabled={frozen}
              placeholder="Not set"
            />
          </Field>
          <Field
            label="Pay to (₦ a month)"
            error={bandInvalid ? "Must be at least the minimum." : undefined}
          >
            <Input
              inputMode="numeric"
              value={bandMax}
              onChange={(e) => setBandMax(e.currentTarget.value)}
              disabled={frozen}
              placeholder="Not set"
            />
          </Field>
        </div>

        <Field label="Location">
          <Input
            value={location}
            onChange={(e) => setLocation(e.currentTarget.value)}
          />
        </Field>

        {/* A company without Core HR has no staff to choose from: say where the
            hiring manager is set instead, rather than offer a list with nobody in it. */}
        {!directory.loading && directory.employees.length === 0 ? (
          <Field
            label="Hiring manager"
            help="Invite them from this job's settings."
          >
            <Select value="" disabled onChange={() => undefined}>
              <option value="">
                {requisition.hiringManagerName ?? "Not set"}
              </option>
            </Select>
          </Field>
        ) : (
          <Field label="Hiring manager">
            <Select
              value={hiringManagerId}
              onChange={(e) => setHiringManagerId(e.currentTarget.value)}
            >
              <option value="">Not set</option>
              {directory.employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {fullName(employee)}, {employee.jobTitle}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <Field optional label="Description">
          <Textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.currentTarget.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
