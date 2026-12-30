"use client";

import { useState } from "react";
import { Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import {
  helpdeskApi,
  type ApiSlaPolicy,
  type ApiTicketCategory,
} from "@/lib/api/helpdesk";
import { useEmployeeDirectory } from "@/lib/store/employees-api";

/** Add or edit one category. The panel gives it a new `key` each time it opens. */
export function CategoryForm({
  category,
  policies,
  open,
  onClose,
  onSaved,
}: {
  category: ApiTicketCategory | null;
  policies: ApiSlaPolicy[];
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");
  const [slaId, setSlaId] = useState(category?.sla?.id ?? "");
  const [assigneeId, setAssigneeId] = useState(
    category?.defaultAssignee?.id ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const { employees, loading } = useEmployeeDirectory({ pageSize: 200 });

  /* Whoever it goes to today is always an answer, even when the list of people
     has not reached them. */
  const current = category?.defaultAssignee;
  const missing =
    current && !employees.some((person) => person.id === current.id);

  const save = async () => {
    setBusy(true);
    setRefused(null);
    try {
      if (category)
        await helpdeskApi.updateCategory(category.id, {
          name: name.trim(),
          /* `null` clears and an absent key leaves alone, so an emptied box has
             to send null rather than "". */
          description: description.trim() || null,
          slaPolicyId: slaId || null,
          defaultAssigneeId: assigneeId || null,
        });
      else
        await helpdeskApi.createCategory({
          name: name.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(slaId ? { slaPolicyId: slaId } : {}),
          ...(assigneeId ? { defaultAssigneeId: assigneeId } : {}),
        });
      onSaved();
    } catch (caught) {
      setRefused(reasonOf(caught));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={category ? category.name : "Add a category"}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={name.trim().length < 2}
            loading={busy}
            onClick={() => void save()}
          >
            {category ? "Save" : "Add category"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Name">
          <Input
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            placeholder="Payslips and pay"
          />
        </Field>
        <Field optional label="Goes to">
          <Select
            value={assigneeId}
            onChange={(event) => setAssigneeId(event.target.value)}
          >
            <option value="">{loading ? "Loading" : "Nobody chosen"}</option>
            {missing && <option value={current.id}>{current.name}</option>}
            {employees.map((person) => (
              <option key={person.id} value={person.id}>
                {person.firstName} {person.lastName}, {person.jobTitle}
              </option>
            ))}
          </Select>
        </Field>
        {(policies.length > 0 || category?.sla) && (
          <Field optional label="Reply target">
            <Select
              value={slaId}
              onChange={(event) => setSlaId(event.target.value)}
            >
              <option value="">None</option>
              {policies.map((policy) => (
                <option key={policy.id} value={policy.id}>
                  {policy.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field optional label="What belongs here">
          <Textarea
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="A payslip, a deduction or a payment that has not arrived"
          />
        </Field>
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
