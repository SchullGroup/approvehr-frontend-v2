"use client";

import { useState } from "react";
import { ChevronLeft, ExternalLink } from "lucide-react";
import {
  Button,
  LedgerSection,
  LoadState,
  RowActions,
  Skeleton,
  StatusLine,
  TextLink,
} from "@/components/ui";
import { FormWorkbench } from "@/components/hiring/form-workbench";
import { ScreeningWorkbench } from "@/components/hiring/screening/screening-workbench";
import { useDownload } from "@/components/portal/export-button";
import { fetchFile } from "@/lib/api/download";
import {
  careersPath,
  careersUrl,
  EMPLOYMENT_TYPE_LABEL,
  liveOf,
  type ApiPosting,
} from "@/lib/api/careers";
import type { FormDefinition } from "@/lib/marketing/apply-form";
import { payRange } from "@/lib/marketing/careers";
import { useCan } from "@/lib/permissions";
import {
  DEMO_SETTINGS,
  useCareersSettings,
  usePosting,
  usePostingForm,
} from "@/lib/store/careers-form";
import { useScreeningGateway } from "@/lib/hiring/screening/use-gateway";
import { useCriteria, usePassMark } from "@/lib/hiring/screening/use-screening";
import { formatDay } from "@/lib/time";
import { mayLeave } from "@/lib/use-unsaved-guard";
import type { AdvertControls } from "./advert-controls";

/**
 * A job's advert, on one screen: what it says, what it asks, and how applicants
 * are put in order. Each is a line or two with a way in, rather than the form
 * builder, the links and the screening rules all open at once, one under another.
 */

export type AdvertPart = "form" | "screening";

export const isAdvertPart = (value: string | null): value is AdvertPart =>
  value === "form" || value === "screening";

const join = (words: string[]): string =>
  words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)!}`;

/** "Name, email, phone and CV, and 3 questions of yours". */
export function formSummary(form: FormDefinition): string {
  const { phone, cv, coverNote } = form.standard;
  const asked = ["Name", "email"];
  if (phone !== "OFF") asked.push("phone");
  if (cv !== "OFF") asked.push("CV");
  if (coverNote !== "OFF") asked.push("cover note");
  const own = form.questions.length;
  if (own === 0) return join(asked);
  return `${join(asked)}, and ${own === 1 ? "one question" : `${String(own)} questions`} of yours`;
}

export function AdvertPanel({
  posting,
  controls,
  editable,
  part,
  onPart,
}: {
  posting: ApiPosting;
  controls: AdvertControls;
  editable: boolean;
  part: AdvertPart | null;
  onPart: (part: AdvertPart | null) => void;
}) {
  const settings = useCareersSettings();
  const live = liveOf(posting).state === "LIVE";
  /* Not `editable`, which is also false in a demo, where the form can be changed.
     Somebody who only approves may read both, and every save would be refused. */
  const canManage = useCan("MANAGE_HIRING");

  if (part && canManage) {
    return (
      <div className="flex flex-col gap-6">
        <button
          type="button"
          onClick={() => mayLeave() && onPart(null)}
          className="-ml-1 inline-flex min-h-9 items-center gap-1 self-start rounded-sm pr-2 text-body-sm font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-text"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Advert
        </button>
        {part === "form" ? (
          <FormWorkbench
            postingId={posting.id}
            roleTitle={posting.title}
            company={
              settings.settings?.branding.name ?? DEMO_SETTINGS.branding.name
            }
            live={live}
          />
        ) : (
          <ScreeningWorkbench postingId={posting.id} />
        )}
      </div>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-10">
      <Words
        posting={posting}
        controls={controls}
        editable={editable}
        canPreview={canManage}
      />
      <FormLine
        postingId={posting.id}
        onOpen={canManage ? () => onPart("form") : undefined}
      />
      <ScreeningLine
        postingId={posting.id}
        onOpen={canManage ? () => onPart("screening") : undefined}
      />
    </div>
  );
}

const DOT = { LIVE: "good", DRAFT: "waiting", CLOSED: "quiet" } as const;

function Words({
  posting,
  controls,
  editable,
  canPreview,
}: {
  posting: ApiPosting;
  controls: AdvertControls;
  editable: boolean;
  /** The preview page is kept to whoever runs hiring. */
  canPreview: boolean;
}) {
  /* The list has everything but the full text on some reads; the advert itself
     is asked for so what is shown is what applicants read. */
  const full = usePosting(posting.id).posting ?? posting;
  const [open, setOpen] = useState(false);
  const download = useDownload();
  const shown = liveOf(posting);
  const live = shown.state === "LIVE";
  const pay = posting.showSalary
    ? payRange({
        salaryMinKobo: posting.salaryMinKobo,
        salaryMaxKobo: posting.salaryMaxKobo,
      })
    : null;
  const facts = [
    EMPLOYMENT_TYPE_LABEL[posting.employmentType],
    posting.location,
    pay,
  ].filter(Boolean);
  const long = full.description.length > 420;

  return (
    <LedgerSection
      title="What applicants read"
      action={
        <span className="flex items-center gap-1">
          {editable && (
            <Button variant="outline" size="sm" onClick={controls.write}>
              Edit
            </Button>
          )}
          <RowActions
            label="More for this advert"
            items={[
              {
                label: "Preview as an applicant",
                available: canPreview,
                href: `/hiring/postings/${posting.id}/preview`,
              },
              {
                label: "Download applicants",
                available: editable && posting.applicationCount > 0,
                onSelect: () =>
                  void download.run(() =>
                    fetchFile(
                      `/careers/postings/${posting.id}/applications.csv`,
                      `applications-${posting.slug}`,
                      undefined,
                      "No spreadsheet was produced.",
                    ),
                  ),
              },
              "separator",
              {
                label: "Take it down",
                tone: "danger",
                available: editable && posting.status === "PUBLISHED",
                onSelect: controls.takeDown,
              },
            ]}
          />
        </span>
      }
    >
      <div className="border-t border-line pt-5">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-muted">
          <StatusLine tone={DOT[shown.state]}>
            {shown.state === "LIVE"
              ? posting.closesOn
                ? `Live until ${formatDay(posting.closesOn)}`
                : "Live"
              : shown.label}
          </StatusLine>
          {live && (
            <TextLink
              href={careersPath(posting.publicPath)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-1 font-normal break-all"
            >
              {careersUrl(posting.publicPath).replace(/^https?:\/\//, "")}
              <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
            </TextLink>
          )}
        </p>
        <h3 className="mt-4 text-body-lg font-semibold text-ink">
          {posting.title}
        </h3>
        <p className="mt-0.5 text-body-sm text-muted">{facts.join(" · ")}</p>
        {full.summary && full.summary !== posting.title && (
          <p className="mt-4 text-body-sm text-ink">{full.summary}</p>
        )}
        <p
          className={
            long && !open
              ? "mt-3 line-clamp-6 text-body-sm leading-relaxed whitespace-pre-line text-body"
              : "mt-3 text-body-sm leading-relaxed whitespace-pre-line text-body"
          }
        >
          {full.description}
        </p>
        {long && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((was) => !was)}
            className="mt-1 inline-flex min-h-9 items-center text-body-sm font-medium text-accent-text hover:underline"
          >
            {open ? "Show less" : "Read all of it"}
          </button>
        )}
      </div>
    </LedgerSection>
  );
}

function FormLine({
  postingId,
  onOpen,
}: {
  postingId: string;
  /** Left out for somebody who may only read it. */
  onOpen: (() => void) | undefined;
}) {
  const form = usePostingForm(postingId);
  return (
    <LedgerSection
      title="Application form"
      action={
        onOpen && (
          <Button variant="outline" size="sm" onClick={onOpen}>
            Edit
          </Button>
        )
      }
    >
      <div className="border-t border-line pt-4">
        <LoadState
          loading={form.definition === null && !form.error}
          error={form.definition ? null : form.error}
          subject="the form"
          onRetry={form.reload}
          skeleton={<Skeleton className="h-5 w-72" />}
        >
          {form.definition && (
            <p className="text-body-sm text-body">
              {formSummary(form.definition)}.
            </p>
          )}
        </LoadState>
      </div>
    </LedgerSection>
  );
}

function ScreeningLine({
  postingId,
  onOpen,
}: {
  postingId: string;
  /** Left out for somebody who may only read it. */
  onOpen: (() => void) | undefined;
}) {
  const gateway = useScreeningGateway();
  const criteria = useCriteria(postingId);
  const view = criteria.view;
  const on = view?.configured === true;
  const words = view
    ? [
        ...view.criteria.mustHave.map((word) => word.label),
        ...view.criteria.niceToHave.map((word) => word.label),
      ]
    : [];
  return (
    <LedgerSection
      title="Screening"
      action={
        onOpen && (
          <Button variant="outline" size="sm" onClick={onOpen}>
            {on ? "Edit" : "Set up"}
          </Button>
        )
      }
    >
      <div className="border-t border-line pt-4">
        <LoadState
          loading={criteria.loading}
          error={view ? null : criteria.error}
          subject="the screening rules"
          onRetry={criteria.reload}
          skeleton={<Skeleton className="h-5 w-72" />}
        >
          <p className="text-body-sm text-body">
            {on
              ? words.length > 0
                ? `Looks for ${join(words.slice(0, 4))}${words.length > 4 ? ` and ${String(words.length - 4)} more` : ""}.`
                : "On."
              : "Off. Applicants are listed newest first."}
            {gateway.supports.passMark && (
              <PassMarkWords postingId={postingId} />
            )}
          </p>
        </LoadState>
      </div>
    </LedgerSection>
  );
}

function PassMarkWords({ postingId }: { postingId: string }) {
  const { mark } = usePassMark(postingId);
  if (mark?.fitMin === null || mark?.fitMin === undefined) return null;
  return <> Anybody under {mark.fitMin} is marked for a second look.</>;
}
