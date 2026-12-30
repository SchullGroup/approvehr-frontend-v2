"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import {
  Button,
  ButtonLink,
  Disclosure,
  EmptyState,
  Field,
  Input,
  LedgerSection,
  Picker,
  Select,
  Skeleton,
  Switch,
  Textarea,
  useToast,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { kobo } from "@/lib/api/recruitment";
import { useTemplates } from "@/lib/hiring/pipeline/use-pipeline";
import { usePermissions } from "@/lib/permissions";
import { useDepartments } from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useAdvertCreation } from "@/lib/store/hiring";
import {
  useRequisitionMutations,
  useStageMutations,
} from "@/lib/store/recruitment";
import { useSession } from "@/lib/store/session";
import { useWorkLocations } from "@/lib/store/work-locations";
import { STAGES, fullName } from "@/lib/types";
import { actionMessage } from "@/lib/use-action";
import {
  EMPTY_JOB,
  TYPES,
  advertText,
  amountOf,
  missingFrom,
  openingsOf,
  type JobDraft,
} from "./new-job";

/**
 * A new job, on one page. It saves the job and a draft of its advert, then opens the
 * job, where the next thing to do is waiting. Nothing is public until the advert is
 * published there.
 */

const HOME = [{ href: "/hiring", label: "Jobs" }];

export function NewJobScreen() {
  const { can, loading } = usePermissions();
  return (
    <LedgerPage>
      <PageHeader breadcrumb={HOME} title="New job" />
      <PageBody>
        {loading ? (
          <>
            <Skeleton className="h-64 w-full max-w-[40rem]" />
            <span className="sr-only-focusable">Loading this form</span>
          </>
        ) : can("MANAGE_HIRING") ? (
          <NewJobForm />
        ) : (
          <EmptyState
            plain
            icon={<Lock aria-hidden="true" />}
            title="You cannot open a job"
            description="Ask whoever runs hiring to add you."
            action={
              <ButtonLink href="/hiring" variant="secondary" size="sm">
                Back to jobs
              </ButtonLink>
            }
          />
        )}
      </PageBody>
    </LedgerPage>
  );
}

function NewJobForm() {
  const router = useRouter();
  const toast = useToast();
  const { isConnected } = useSession();
  const adverts = useAdvertCreation();
  const requisitions = useRequisitionMutations();
  const stages = useStageMutations();
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const departments = useDepartments();
  const sites = useWorkLocations();
  const templates = useTemplates();

  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<JobDraft>(EMPTY_JOB);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const set = <K extends keyof JobDraft>(key: K, value: JobDraft[K]) =>
    setDraft((was) => ({ ...was, [key]: value }));

  const has = {
    departments: departments.loading || departments.flat.length > 0,
    staff: directory.loading || directory.employees.length > 0,
  };
  const missing = missingFrom(draft, has);
  /* Said once somebody has tried to save, and cleared field by field as it is put
     right. A pay range the wrong way round is said as soon as it is typed. */
  const wrong = asked ? missing : missing.payTo ? { payTo: missing.payTo } : {};
  const says = (key: keyof typeof missing) =>
    wrong[key] ? { error: wrong[key] } : {};

  const template =
    templates.items.find((one) => one.id === draft.templateId) ??
    templates.items.find((one) => one.isDefault) ??
    templates.items[0] ??
    null;
  /* Two sites can share a name; it is offered once. A job somewhere the company has
     no site, or remote, is typed. */
  const places = [...new Set(sites.locations.map((site) => site.name))];
  const [elsewhere, setElsewhere] = useState(false);

  async function save() {
    setAsked(true);
    setRefused(null);
    if (Object.keys(missing).length > 0) {
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    const department =
      departments.flat.find((one) => one.id === draft.departmentId)?.name ?? "";
    const { summary, description } = advertText(draft, department);
    const from = amountOf(draft.payFrom);
    const to = amountOf(draft.payTo);
    const title = draft.title.trim();
    const location = draft.location.trim();
    const advert = {
      title,
      summary,
      description,
      employmentType: draft.employmentType,
      showSalary: draft.showPay,
      location,
      ...(from > 0 ? { salaryMin: from } : {}),
      ...(to > 0 ? { salaryMax: to } : {}),
    };

    setBusy(true);
    let job: string | null = null;
    try {
      if (isConnected) {
        const made = await requisitions.create({
          jobTitle: title,
          employmentType: draft.employmentType,
          headcount: openingsOf(draft.openings),
          location,
          description,
          ...(from > 0 ? { bandMinKobo: kobo(from) } : {}),
          ...(to > 0 ? { bandMaxKobo: kobo(to) } : {}),
          ...(draft.departmentId ? { departmentId: draft.departmentId } : {}),
          ...(draft.hiringManagerId
            ? { hiringManagerId: draft.hiringManagerId }
            : {}),
          /* Sent with the job itself, so a confidential one is never open to
             everybody for a moment. */
          ...(draft.restricted ? { restricted: true } : {}),
          ...(template ? { pipelineTemplateId: template.id } : {}),
        });
        job = made.id;
        /* No template to copy: the job starts with the five usual stages, changed
           in its settings. */
        if (!template)
          for (const [order, stage] of STAGES.entries())
            await stages.create(made.id, {
              name: stage.label,
              order,
              requiresScorecards: stage.id === "interview",
            });
      }
      await adverts.create({
        ...advert,
        ...(job ? { requisitionId: job } : {}),
      });
      router.push(job ? `/hiring/requisitions/${job}` : "/hiring");
    } catch (error) {
      if (job) {
        /* The job is saved. Staying here would make a second one, so it opens, with
           the advert still to write. */
        toast.push({
          title: "The job is saved, but not all of its advert",
          detail: actionMessage(error),
          tone: "info",
        });
        router.push(`/hiring/requisitions/${job}`);
        return;
      }
      setRefused(actionMessage(error));
      setBusy(false);
    }
  }

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      className="flex max-w-[40rem] flex-col gap-10"
    >
      <LedgerSection title="The job">
        <div className="grid gap-5 pt-5 sm:grid-cols-2">
          <Field
            label="Job title"
            required
            className="sm:col-span-2"
            {...says("title")}
          >
            <Input
              autoFocus
              value={draft.title}
              placeholder="Senior Backend Engineer"
              onChange={(event) => set("title", event.target.value)}
            />
          </Field>
          {has.departments && (
            <Field label="Department" required {...says("departmentId")}>
              <Picker
                value={draft.departmentId}
                onChange={(id) => set("departmentId", id)}
                placeholder="Choose a department"
                loading={departments.loading}
                options={departments.flat.map((one) => ({
                  value: one.id,
                  label: one.name,
                }))}
              />
            </Field>
          )}
          <Field label="Location" required {...says("location")}>
            {places.length > 0 && !elsewhere ? (
              <Picker
                value={draft.location}
                onChange={(place) => set("location", place)}
                placeholder="Choose a place"
                options={places.map((place) => ({
                  value: place,
                  label: place,
                }))}
                onCreate={{
                  label: "Somewhere else",
                  onSelect: () => {
                    set("location", "");
                    setElsewhere(true);
                  },
                }}
              />
            ) : (
              <Input
                autoFocus={elsewhere}
                value={draft.location}
                placeholder="City, or Remote"
                onChange={(event) => set("location", event.target.value)}
              />
            )}
          </Field>
          <Field label="Type">
            <Select
              value={draft.employmentType}
              onChange={(event) =>
                set(
                  "employmentType",
                  event.target.value as JobDraft["employmentType"],
                )
              }
            >
              {TYPES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="How many people">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              value={draft.openings}
              onChange={(event) => set("openings", event.target.value)}
              onBlur={() => set("openings", String(openingsOf(draft.openings)))}
            />
          </Field>
          {has.staff && (
            <Field
              label="Hiring manager"
              required
              className="sm:col-span-2"
              {...says("hiringManagerId")}
            >
              <Picker
                value={draft.hiringManagerId}
                onChange={(id) => set("hiringManagerId", id)}
                placeholder="Who makes the final decision"
                loading={directory.loading}
                options={directory.employees.map((one) => ({
                  value: one.id,
                  label: fullName(one),
                  hint: one.jobTitle,
                }))}
              />
            </Field>
          )}
        </div>
      </LedgerSection>

      <LedgerSection title="Pay">
        <div className="grid gap-5 pt-5 sm:grid-cols-2">
          <Field optional label="From (₦ a month)">
            <Input
              inputMode="numeric"
              value={draft.payFrom}
              placeholder="1,200,000"
              onChange={(event) => set("payFrom", event.target.value)}
            />
          </Field>
          <Field optional label="To (₦ a month)" {...says("payTo")}>
            <Input
              inputMode="numeric"
              value={draft.payTo}
              placeholder="1,800,000"
              onChange={(event) => set("payTo", event.target.value)}
            />
          </Field>
          {(amountOf(draft.payFrom) > 0 || amountOf(draft.payTo) > 0) && (
            <div className="sm:col-span-2">
              <Switch
                label="Show the pay on the advert"
                checked={draft.showPay}
                onChange={(event) => set("showPay", event.target.checked)}
              />
            </div>
          )}
        </div>
      </LedgerSection>

      <LedgerSection title="The advert">
        <div className="flex flex-col gap-5 pt-5">
          <Field label="About the job" required {...says("about")}>
            <Textarea
              rows={5}
              value={draft.about}
              placeholder="What they will do, and who they will work with"
              onChange={(event) => set("about", event.target.value)}
            />
          </Field>
          <Field optional label="What they must have" help="One on each line.">
            <Textarea
              rows={3}
              value={draft.mustHave}
              onChange={(event) => set("mustHave", event.target.value)}
            />
          </Field>
        </div>
      </LedgerSection>

      <Disclosure title="More options">
        <div className="flex flex-col gap-5 pt-1">
          <Field optional label="Nice to have" help="One on each line.">
            <Textarea
              rows={3}
              value={draft.niceToHave}
              onChange={(event) => set("niceToHave", event.target.value)}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field optional label="Start by">
              <Input
                type="date"
                value={draft.startBy}
                onChange={(event) => set("startBy", event.target.value)}
              />
            </Field>
            {template && templates.items.length > 1 && (
              <Field
                label="Hiring stages"
                help={template.stages.map((stage) => stage.name).join(", ")}
              >
                <Select
                  value={template.id}
                  onChange={(event) => set("templateId", event.target.value)}
                >
                  {templates.items.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          {isConnected && (
            <Switch
              label="Keep this job confidential"
              description="Only you, the hiring manager and people you add can see it."
              checked={draft.restricted}
              onChange={(event) => set("restricted", event.target.checked)}
            />
          )}
        </div>
      </Disclosure>

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-end gap-x-6 gap-y-3 border-t border-line bg-surface px-1 py-4">
        {refused && (
          <p
            role="alert"
            className="min-w-0 flex-1 basis-60 text-body-sm text-ink"
          >
            {refused}
          </p>
        )}
        <span className="flex gap-2.5">
          <ButtonLink href="/hiring" variant="outline">
            Cancel
          </ButtonLink>
          <Button type="submit" variant="accent" loading={busy}>
            Create job
          </Button>
        </span>
      </div>
    </form>
  );
}
