"use client";

import { useState } from "react";
import { Pencil, Plus, Power } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Disclosure,
  EmptyState,
  Field,
  Input,
  LoadState,
  Modal,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  Textarea,
  rowClick,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useOpened } from "@/components/payroll/use-opened";
import { useCan } from "@/lib/permissions";
import {
  ARCHIVE_ROLE_EFFECTS,
  type ApiJobRole,
  type JobRoleBody,
} from "@/lib/api/job-roles";
import {
  DEMO_ROLE_HEADING,
  useJobRoleActions,
  useJobRoles,
} from "@/lib/store/job-roles";
import { DialogActions, refusalText } from "../setting-rows";

/**
 * What jobs this company has.
 *
 * ## Why this is in Settings and not under People
 *
 * A catalogue is job *architecture* — it decides what a job involves and what
 * somebody on it is judged against — which puts it beside the other things a
 * company configures once and then uses, rather than beside the people who
 * happen to hold the jobs today. The pay side of the same question already
 * lives under `/payroll/pay-setup` for the same reason.
 *
 * The name is "Job roles", never "Roles", because `/settings/roles` is
 * permissions. Two things called Roles in one Settings menu is the ambiguity
 * the departments/sub-departments rename already had to fix once.
 *
 * ## Archived roles are listed, not hidden
 *
 * A switched-off role that vanishes the moment it is switched off leaves the
 * way to turn it back on unreachable, so they get their own list under this one.
 */
export function JobRolesScreen() {
  const { roles, loading, error, readOnly, reload } = useJobRoles();
  const actions = useJobRoleActions();
  const canManage = useCan("MANAGE_SETTINGS") && !readOnly;
  /* `null` is the add form; a role is the edit form for it. */
  const form = useOpened<{ role: ApiJobRole | null }>();
  const archiving = useOpened<ApiJobRole>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const live = roles.filter((role) => !role.archived);
  const archived = roles.filter((role) => role.archived);
  const recruiting = live.some((role) => role.openRequisitions > 0);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      return true;
    } catch (caught) {
      setRefused(refusalText(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const add = (
    <Button variant="accent" onClick={() => form.show({ role: null })}>
      <Plus aria-hidden="true" className="size-4" />
      Add a job role
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Job roles"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        action={canManage ? add : undefined}
      />
      <PageBody className="flex flex-col gap-10">
        {readOnly && (
          <p className="text-body-sm text-muted">{DEMO_ROLE_HEADING}.</p>
        )}
        {refused && !archiving.open && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}

        <LoadState
          loading={loading}
          error={error}
          subject="the job role catalogue"
          onRetry={reload}
          hasData={live.length > 0}
          skeleton="table"
        >
          {live.length === 0 ? (
            <EmptyState
              title="No job roles yet"
              description="Add the jobs people here do, so records and hiring use the same names."
              action={canManage ? add : undefined}
            />
          ) : (
            <TableWrap caption="Job roles in this company">
              <THead>
                <TH>Job role</TH>
                <TH className="max-sm:hidden">Family</TH>
                {recruiting && <TH className="max-sm:hidden">Hiring</TH>}
                <TH align="right">People</TH>
                {canManage && (
                  <TH align="right">
                    <span className="sr-only">Actions</span>
                  </TH>
                )}
              </THead>
              <TBody>
                {live.map((role) => {
                  const edit = () => form.show({ role });
                  return (
                    <TR
                      key={role.id}
                      {...(canManage
                        ? { interactive: true, onClick: rowClick(edit) }
                        : {})}
                    >
                      <TDPrimary
                        title={
                          canManage ? (
                            <button
                              type="button"
                              onClick={edit}
                              className="text-left font-medium text-ink underline-offset-4 hover:underline"
                            >
                              {role.title}
                            </button>
                          ) : (
                            role.title
                          )
                        }
                        subtitle={role.summary ?? undefined}
                      />
                      <TD className="max-sm:hidden">{role.family}</TD>
                      {recruiting && (
                        <TD className="max-sm:hidden">
                          {role.openRequisitions > 0 && (
                            <StatusLine tone="moving">
                              {role.openRequisitions === 1
                                ? "1 open job"
                                : `${String(role.openRequisitions)} open jobs`}
                            </StatusLine>
                          )}
                        </TD>
                      )}
                      <TD align="right" className="tabular">
                        {role.headcount}
                      </TD>
                      {canManage && (
                        <TD align="right" className="w-px">
                          <RowActions
                            label={`More actions for ${role.title}`}
                            items={[
                              {
                                label: "Edit",
                                icon: <Pencil aria-hidden="true" />,
                                onSelect: edit,
                              },
                              {
                                label: "Switch off",
                                icon: <Power aria-hidden="true" />,
                                tone: "danger",
                                onSelect: () => {
                                  setRefused(null);
                                  archiving.show(role);
                                },
                              },
                            ]}
                          />
                        </TD>
                      )}
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>
          )}
        </LoadState>

        {archived.length > 0 && (
          <LedgerSection title="Switched off">
            <ul className="divide-y divide-line border-y border-line">
              {archived.map((role) => (
                <li
                  key={role.id}
                  className="flex min-h-14 items-center gap-4 py-2 text-body-sm"
                >
                  <span className="min-w-0 flex-1 font-medium text-ink">
                    {role.title}
                  </span>
                  {role.headcount > 0 && (
                    <span className="tabular text-muted">
                      {role.headcount === 1
                        ? "1 person"
                        : `${String(role.headcount)} people`}
                    </span>
                  )}
                  {canManage && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void run(() => actions.restore(role.id))}
                    >
                      Turn back on
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </LedgerSection>
        )}
      </PageBody>

      {form.about && (
        <RoleDialog
          key={form.key}
          open={form.open}
          role={form.about.role}
          onClose={form.close}
        />
      )}

      <ConfirmDialog
        open={archiving.open}
        title={`Switch off ${archiving.about?.title ?? "this job role"}?`}
        body={ARCHIVE_ROLE_EFFECTS}
        confirmLabel="Switch it off"
        loading={busy}
        notice={refused}
        onClose={archiving.close}
        onConfirm={() => {
          const target = archiving.about;
          if (!target) return;
          void run(() => actions.archive(target.id)).then((ok) => {
            if (ok) archiving.close();
          });
        }}
      />
    </>
  );
}

/** Add or edit one role. */
function RoleDialog({
  open,
  role,
  onClose,
}: {
  open: boolean;
  role: ApiJobRole | null;
  onClose: () => void;
}) {
  const actions = useJobRoleActions();
  const [draft, setDraft] = useState({
    title: role?.title ?? "",
    family: role?.family ?? "",
    summary: role?.summary ?? "",
    responsibilities: role?.responsibilities ?? "",
    requirements: role?.requirements ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const text = (key: keyof typeof draft) => ({
    value: draft[key],
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      const value = event.currentTarget.value;
      setDraft((was) => ({ ...was, [key]: value }));
    },
  });
  const title = draft.title.trim();

  async function save() {
    setSaving(true);
    setRefused(null);
    try {
      /* Empty strings become null rather than being sent as "": a family that is
         null is the fact that there is none. */
      const body: JobRoleBody = {
        title,
        family: draft.family.trim() || null,
        summary: draft.summary.trim() || null,
        responsibilities: draft.responsibilities.trim() || null,
        requirements: draft.requirements.trim() || null,
      };
      if (role) await actions.update(role.id, body);
      else await actions.create(body);
      onClose();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={role ? role.title : "Add a job role"}
      footer={
        <DialogActions
          refused={refused}
          busy={saving}
          disabled={actions.readOnly || title === ""}
          label={role ? "Save" : "Add job role"}
          onCancel={onClose}
          onSave={() => void save()}
        />
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <Field label="Title" required>
            <Input {...text("title")} />
          </Field>
          {/* Only once it is being renamed, which is when it matters. */}
          {role && role.headcount > 0 && title !== role.title && (
            <p role="status" className="text-meta text-muted">
              {role.headcount === 1
                ? "The person on it keeps the old title on their record."
                : `The ${String(role.headcount)} people on it keep the old title on their records.`}
            </p>
          )}
        </div>
        <Field label="Family" optional>
          <Input placeholder="Engineering" {...text("family")} />
        </Field>
        <Field label="What the job involves" optional>
          <Textarea rows={2} {...text("summary")} />
        </Field>
        <Disclosure
          title="More"
          dense
          defaultOpen={Boolean(role?.responsibilities || role?.requirements)}
        >
          <div className="flex flex-col gap-5">
            <Field label="Responsibilities" optional help="One per line.">
              <Textarea rows={4} {...text("responsibilities")} />
            </Field>
            <Field label="What it takes" optional help="One per line.">
              <Textarea rows={3} {...text("requirements")} />
            </Field>
          </div>
        </Disclosure>
      </div>
    </Modal>
  );
}
