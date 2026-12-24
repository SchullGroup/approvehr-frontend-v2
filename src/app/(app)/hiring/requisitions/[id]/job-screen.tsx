"use client";

import { useMemo, useState } from "react";
import { FileQuestion, Lock } from "lucide-react";
import {
  ApprovedScene,
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  RowActions,
  Skeleton,
  StatusLine,
  SuccessDialog,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import { JobAccessCard } from "@/components/hiring/access/job-access";
import {
  useAdvertControls,
  type AdvertControls,
} from "@/components/hiring/advert/advert-controls";
import {
  AdvertPanel,
  isAdvertPart,
  type AdvertPart,
} from "@/components/hiring/advert/advert-panel";
import { useOpened } from "@/components/payroll/use-opened";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { careersPath, liveOf, naira, type ApiPosting } from "@/lib/api/careers";
import type {
  ApiRequisitionDetail,
  RequisitionStatus,
} from "@/lib/api/recruitment";
import { withdrawnOffersLine } from "@/lib/hiring/hired/copy";
import { jobStatus } from "@/lib/hiring/jobs/jobs";
import { useStageMail } from "@/lib/hiring/pipeline/use-comms";
import { usePipelineGateway } from "@/lib/hiring/pipeline/use-pipeline";
import { requisitionById } from "@/lib/mock/hiring";
import { formatMoney } from "@/components/ui";
import { useCan, usePermissions } from "@/lib/permissions";
import { useRoleQueue, type RoleQueue } from "@/lib/store/hiring";
import {
  useRequisitionDetail,
  useRequisitionMutations,
  useStageMutations,
} from "@/lib/store/recruitment";
import { useSession } from "@/lib/store/session";
import { actionMessage } from "@/lib/use-action";
import { leaveThen } from "@/lib/use-unsaved-guard";
import { EditJobDialog, EMPLOYMENT_TYPE_LABELS } from "./edit-job-dialog";
import { JobTabs, useJobTab, writeAddress, type JobTabId } from "./job-tabs";
import { PipelineWorkspace } from "./pipeline-workspace";
import { StageEditor, type JobStage, type StageEdits } from "./stage-editor";

/**
 * One job: the people going for it, the advert that brings them in, and how it is
 * set up.
 *
 * The API keeps an approved role and a public advert as two records. Nobody hiring
 * thinks of them as two things, so this is one page, and its one button is whatever
 * the job needs next: approval, an advert, publishing, then sharing.
 */

const HOME = [{ href: "/hiring", label: "Jobs" }];

export function JobScreen({ id }: { id: string }) {
  return (
    <LedgerPage>
      <Gate id={id} />
    </LedgerPage>
  );
}

function Gate({ id }: { id: string }) {
  const { can, loading } = usePermissions();
  if (loading) return <Loading />;
  if (!can("MANAGE_HIRING") && !can("APPROVE_HIRING")) {
    return (
      <Nothing
        icon={<Lock aria-hidden="true" />}
        title="You cannot see this job"
        description="It is kept to the people who hire for it. Ask whoever manages access to add you."
      />
    );
  }
  return <Detail id={id} />;
}

function Loading() {
  return (
    <>
      <PageHeader breadcrumb={HOME} title="Job" />
      <PageBody>
        <Skeleton className="h-40 w-full" />
        <span className="sr-only-focusable">Loading this job</span>
      </PageBody>
    </>
  );
}

function Nothing({
  icon,
  title,
  description,
  onRetry,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onRetry?: () => void;
}) {
  return (
    <>
      <PageHeader breadcrumb={HOME} title="Job" />
      <PageBody>
        <EmptyState
          plain
          icon={icon}
          title={title}
          description={description}
          action={
            onRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Try again
              </Button>
            ) : (
              <ButtonLink href="/hiring" variant="secondary" size="sm">
                Back to jobs
              </ButtonLink>
            )
          }
        />
      </PageBody>
    </>
  );
}

function Detail({ id }: { id: string }) {
  const { isConnected } = useSession();
  return isConnected ? <Connected id={id} /> : <Seeded id={id} />;
}

/* --------------------------------------------------------------- what a job is */

/** What the page needs to know about a job, whichever store it came from. */
type JobView = {
  id: string;
  title: string;
  status: RequisitionStatus;
  department: string | null;
  location: string | null;
  type: string;
  pay: string | null;
  openings: number;
  hired: number | null;
  description: string;
  salary: { min: number; max: number } | null;
  employmentType: ApiPosting["employmentType"];
};

const band = (min: number, max: number) =>
  min === max
    ? formatMoney(min, "NGN")
    : `${formatMoney(min, "NGN")} to ${formatMoney(max, "NGN")}`;

const viewOf = (req: ApiRequisitionDetail): JobView => ({
  id: req.id,
  title: req.jobTitle,
  status: req.status,
  department: req.departmentName ?? null,
  location: req.location ?? null,
  type: EMPLOYMENT_TYPE_LABELS[req.employmentType] ?? "",
  pay:
    req.bandMinKobo != null && req.bandMaxKobo != null
      ? band(naira(req.bandMinKobo), naira(req.bandMaxKobo))
      : null,
  openings: req.headcount,
  hired: req.applications.hired,
  description: req.description ?? "",
  salary:
    req.bandMinKobo != null && req.bandMaxKobo != null
      ? { min: naira(req.bandMinKobo), max: naira(req.bandMaxKobo) }
      : null,
  employmentType: req.employmentType,
});

/* ------------------------------------------------------------------- connected */

function Connected({ id }: { id: string }) {
  const { requisition, loading, error, notFound, reload } =
    useRequisitionDetail(id);
  const mutations = useRequisitionMutations();
  const stages = useStageMutations();
  const canApprove = useCan("APPROVE_HIRING");
  const canManage = useCan("MANAGE_HIRING");
  const queue = useRoleQueue(id, { waitingOnly: true });
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [filling, setFilling] = useState(false);
  /** What marking it filled took back, held until somebody has read who to tell. */
  const withdrawn = useOpened<string>();
  const [busy, setBusy] = useState(false);

  if (loading) return <Loading />;
  if (!requisition && error && !notFound) {
    return (
      <Nothing
        icon={<FileQuestion aria-hidden="true" />}
        title="This job did not load"
        description={error.message}
        onRetry={reload}
      />
    );
  }
  if (!requisition) {
    return (
      <Nothing
        icon={<FileQuestion aria-hidden="true" />}
        title="That job is not here"
        description="It may have been removed."
      />
    );
  }

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      reload();
      return true;
    } catch (caught) {
      toast.push({
        title: "Not done",
        tone: "danger",
        detail: actionMessage(caught),
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  /* Whoever already had an offer is named: the page cannot show it, and nobody has
     told them. */
  async function fill() {
    await run(async () => {
      const filled = await mutations.fill(id);
      const line = withdrawnOffersLine(filled.withdrawnOffers ?? []);
      if (line) withdrawn.show(line);
    });
    setFilling(false);
  }

  async function moveStage(stageId: string, delta: -1 | 1) {
    if (!requisition) return;
    const order = [...requisition.stages]
      .sort((a, b) => a.order - b.order)
      .map((stage) => stage.id);
    const from = order.indexOf(stageId);
    const to = from + delta;
    if (from === -1 || to < 0 || to >= order.length) return;
    order.splice(to, 0, ...order.splice(from, 1));
    await run(() => stages.reorder(id, order));
  }

  const job = viewOf(requisition);
  const closed = job.status === "FILLED" || job.status === "CANCELLED";
  const waitingForYes =
    job.status === "DRAFT" || job.status === "PENDING_APPROVAL";

  const step: Step | null =
    waitingForYes && canApprove
      ? {
          label: "Approve job",
          onClick: () => void run(() => mutations.approve(id)),
        }
      : job.status === "DRAFT" && canManage
        ? {
            label: "Send for approval",
            onClick: () => void run(() => mutations.submit(id)),
          }
        : job.status === "ON_HOLD" && canManage
          ? {
              label: "Reopen job",
              onClick: () => void run(() => mutations.reopen(id)),
            }
          : null;

  return (
    <>
      <JobPage
        job={job}
        queue={queue}
        canManage={canManage}
        busy={busy}
        step={step}
        menu={[
          {
            label: "Edit job",
            available: canManage && !closed,
            onSelect: () => setEditing(true),
          },
          {
            label: "Who was hired",
            available: (job.hired ?? 0) > 0,
            href: `/hiring/hired?job=${id}`,
          },
          {
            label: "Put on hold",
            available: canManage && job.status === "OPEN",
            onSelect: () => void run(() => mutations.hold(id)),
          },
          {
            label: "Mark as filled",
            available: canManage && job.status === "OPEN",
            onSelect: () => setFilling(true),
          },
          "separator",
          {
            label: "Cancel job",
            tone: "danger",
            available: canManage && !closed,
            onSelect: () => setCancelling(true),
          },
        ]}
        stages={requisition.stages}
        edits={{
          onAdd: (body) =>
            run(() =>
              stages.create(id, {
                name: body.name,
                requiresScorecards: body.requiresScorecards,
                /* An API that predates stage types refuses the field. */
                ...(requisition.stages.some((s) => s.type !== undefined)
                  ? { type: body.type }
                  : {}),
                order: requisition.stages.length,
              }),
            ),
          onUpdate: (stageId, body) =>
            run(() => stages.update(id, stageId, body)),
          onMove: moveStage,
          onRemove: async (stageId) => {
            await run(() => stages.remove(id, stageId));
          },
        }}
      />

      {editing && (
        <EditJobDialog
          requisition={requisition}
          onClose={() => setEditing(false)}
          onSave={async (body) => {
            if (await run(() => mutations.update(id, body))) setEditing(false);
          }}
        />
      )}

      <ConfirmDialog
        open={filling}
        onClose={() => setFilling(false)}
        title={`Mark ${job.title} as filled?`}
        body="Its advert comes down and any open offers are withdrawn."
        confirmLabel="Mark as filled"
        tone="primary"
        loading={busy}
        onConfirm={() => void fill()}
      />

      <SuccessDialog
        open={withdrawn.open}
        onClose={withdrawn.close}
        scene={<ApprovedScene />}
        tone="green"
        title={`${job.title} is filled`}
        line={withdrawn.about}
        actions={
          <Button variant="accent" onClick={withdrawn.close}>
            Done
          </Button>
        }
      />

      <ConfirmDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        title={`Cancel ${job.title}?`}
        body="Nobody can be moved forward and its details are locked. Everyone who applied stays on record."
        confirmLabel="Cancel job"
        cancelLabel="Keep it"
        tone="danger"
        onConfirm={() =>
          void run(() => mutations.cancel(id)).finally(() =>
            setCancelling(false),
          )
        }
      />
    </>
  );
}

/* ------------------------------------------------------------------------ demo */

const SEEDED_STATUS: Record<string, RequisitionStatus> = {
  draft: "DRAFT",
  pending_approval: "PENDING_APPROVAL",
  open: "OPEN",
  on_hold: "ON_HOLD",
  closed: "FILLED",
};
const SEEDED_TYPE = {
  full_time: ["Full time", "FULL_TIME"],
  contract: ["Contract", "CONTRACT"],
  internship: ["Internship", "INTERN"],
} as const;

function Seeded({ id }: { id: string }) {
  const canManage = useCan("MANAGE_HIRING");
  const queue = useRoleQueue(id, { waitingOnly: true });
  const req = requisitionById(id);
  if (!req) {
    return (
      <Nothing
        icon={<FileQuestion aria-hidden="true" />}
        title="That job is not here"
        description="Open it from the list."
      />
    );
  }
  const [type, employmentType] = SEEDED_TYPE[req.employmentType];
  return (
    <JobPage
      job={{
        id: req.id,
        title: req.title,
        status: SEEDED_STATUS[req.status] ?? "OPEN",
        department: req.department,
        location: req.location,
        type,
        pay: band(req.salaryMin, req.salaryMax),
        openings: req.openings,
        hired: null,
        description: "",
        salary: { min: req.salaryMin, max: req.salaryMax },
        employmentType,
      }}
      queue={queue}
      canManage={canManage}
      busy={false}
      step={null}
      menu={[]}
    />
  );
}

/* -------------------------------------------------------------------- the page */

type Step = {
  label: string;
  onClick: () => void;
};

/**
 * The next thing an advert needs, once the job itself is approved. A job whose
 * advert is already live has one thing left that brings people in: sharing it.
 */
function advertStep(
  job: JobView,
  advert: ApiPosting | null,
  controls: AdvertControls,
  canManage: boolean,
): Step | null {
  if (!canManage || job.status !== "OPEN") return null;
  if (!advert) return { label: "Advertise this job", onClick: controls.write };
  const { state } = liveOf(advert);
  if (state === "LIVE") return { label: "Share job", onClick: controls.share };
  if (state === "DRAFT")
    return { label: "Publish advert", onClick: controls.publish };
  /* Still published, past its last day: a new date is all it needs. One that was
     taken down is put back up. */
  return advert.status === "PUBLISHED"
    ? { label: "Extend the advert", onClick: controls.write }
    : { label: "Advertise again", onClick: controls.publish };
}

function JobPage({
  job,
  queue,
  canManage,
  busy,
  step,
  menu,
  stages,
  edits,
}: {
  job: JobView;
  queue: RoleQueue;
  canManage: boolean;
  busy: boolean;
  /** What the job itself needs. Null hands the button to the advert. */
  step: Step | null;
  menu: RowActionItem[];
  /** The job's stages, where the store keeps them with the job. */
  stages?: readonly JobStage[];
  edits?: StageEdits;
}) {
  const tabs = useMemo<JobTabId[]>(
    () => ["candidates", "advert", "settings"],
    [],
  );
  const [tab, choose] = useJobTab(tabs);
  const [part, setPart] = useState<AdvertPart | null>(() => {
    if (typeof window === "undefined") return null;
    const asked = new URLSearchParams(window.location.search).get("part");
    return isAdvertPart(asked) ? asked : null;
  });
  const [picked, setPicked] = useState<string | null>(null);

  /* Often one advert, sometimes a second written for another city. The live one is
     what the button and the board are about. */
  const adverts = queue.adverts;
  const advert =
    adverts.find((a) => a.id === picked) ??
    adverts.find((a) => liveOf(a).state === "LIVE") ??
    adverts.find((a) => liveOf(a).state === "DRAFT") ??
    adverts[0] ??
    null;

  const controls = useAdvertControls({
    posting: advert,
    store: queue.store,
    seed: {
      title: job.title,
      description: job.description,
      location: job.location,
      employmentType: job.employmentType,
      salary: job.salary,
      requisitionId: job.id,
    },
    onChanged: () => void queue.reload(),
  });

  const next =
    step ??
    (queue.loading ? null : advertStep(job, advert, controls, canManage));
  const status = jobStatus(
    job.status,
    queue.loading || adverts.some((a) => liveOf(a).state === "LIVE"),
  );
  const facts = [job.department, job.location, job.type, job.pay].filter(
    (fact): fact is string => Boolean(fact),
  );
  const live = advert !== null && liveOf(advert).state === "LIVE";

  return (
    <>
      <PageHeader
        breadcrumb={HOME}
        title={job.title}
        subline={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <StatusLine tone={status.tone}>{status.label}</StatusLine>
            <span className="tabular">{facts.join(" · ")}</span>
            <span className="tabular">
              {job.hired === null
                ? `${String(job.openings)} ${job.openings === 1 ? "opening" : "openings"}`
                : `${String(job.hired)} of ${String(job.openings)} hired`}
            </span>
          </span>
        }
        action={
          <>
            {next && (
              <Button
                variant="accent"
                loading={busy}
                onClick={next.onClick}
                className="max-sm:h-11"
              >
                {next.label}
              </Button>
            )}
            <RowActions
              label="More for this job"
              disabled={busy}
              items={[
                {
                  label: "See the public page",
                  available: live,
                  href: advert ? careersPath(advert.publicPath) : "/hiring",
                },
                ...menu,
              ]}
            />
          </>
        }
      />

      <PageBody className="flex flex-col gap-6">
        <JobTabs
          items={[
            { id: "candidates", label: "Candidates" },
            { id: "advert", label: "Advert" },
            { id: "settings", label: "Settings" },
          ]}
          value={tab}
          onChange={(to) =>
            leaveThen(() => {
              setPart(null);
              choose(to);
            })
          }
        />

        {tab === "candidates" && (
          <PipelineWorkspace
            requisitionId={job.id}
            jobTitle={job.title}
            queue={queue}
          />
        )}

        {tab === "advert" &&
          (queue.loading ? (
            <Skeleton className="h-56 w-full max-w-3xl" />
          ) : advert ? (
            <div className="flex flex-col gap-6">
              {adverts.length > 1 && part === null && (
                <AdvertChoice
                  adverts={adverts}
                  value={advert.id}
                  onChange={setPicked}
                />
              )}
              <AdvertPanel
                posting={advert}
                controls={controls}
                editable={canManage && queue.editable}
                part={part}
                onPart={(to) => {
                  setPart(to);
                  writeAddress({ part: to });
                }}
              />
            </div>
          ) : (
            <EmptyState
              mood="start"
              title="No advert yet"
              description={
                job.status === "OPEN"
                  ? undefined
                  : "You can write one once the job is approved."
              }
              action={
                canManage && job.status === "OPEN" ? (
                  <Button variant="accent" onClick={controls.write}>
                    Write the advert
                  </Button>
                ) : undefined
              }
            />
          ))}

        {tab === "settings" && (
          <div className="flex max-w-3xl flex-col gap-10">
            <Stages
              jobId={job.id}
              canManage={canManage}
              busy={busy}
              stages={stages}
              edits={edits}
            />
            <JobAccessCard requisitionId={job.id} canManage={canManage} />
          </div>
        )}
      </PageBody>

      {controls.dialogs}
    </>
  );
}

function AdvertChoice({
  adverts,
  value,
  onChange,
}: {
  adverts: readonly ApiPosting[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Which advert"
      className="flex flex-wrap gap-2"
    >
      {adverts.map((advert) => (
        <button
          key={advert.id}
          type="button"
          role="radio"
          aria-checked={advert.id === value}
          onClick={() => onChange(advert.id)}
          className="min-h-9 rounded-full border border-line px-3.5 text-body-sm font-medium text-muted transition-colors hover:text-ink aria-checked:border-accent-line aria-checked:bg-accent-soft aria-checked:text-accent-text max-sm:min-h-11"
        >
          {[advert.title, advert.location].filter(Boolean).join(", ")}
        </button>
      ))}
    </div>
  );
}

function Stages({
  jobId,
  canManage,
  busy,
  stages,
  edits,
}: {
  jobId: string;
  canManage: boolean;
  busy: boolean;
  stages: readonly JobStage[] | undefined;
  edits: StageEdits | undefined;
}) {
  const gateway = usePipelineGateway();
  const mail = useStageMail(jobId, canManage);
  const rows =
    stages ??
    mail.stages?.map((stage) => ({
      id: stage.stageId,
      name: stage.name,
      order: stage.order,
      requiresScorecards: false,
      currentCount: 0,
      ...(stage.type ? { type: stage.type } : {}),
    }));
  if (!rows) return null;
  return (
    <StageEditor
      stages={rows}
      canManage={canManage}
      busy={busy}
      edits={edits}
      extras={
        mail.stages && mail.catalog
          ? {
              requisitionId: jobId,
              gateway,
              settings: mail.stages,
              catalog: mail.catalog,
              onChanged: mail.reload,
            }
          : undefined
      }
    />
  );
}
