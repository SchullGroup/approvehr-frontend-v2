"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Field,
  Input,
  Modal,
  Picker,
  Select,
  Switch,
  Textarea,
} from "@/components/ui";
import {
  EMPLOYMENT_TYPES,
  EMPLOYMENT_TYPE_LABEL,
  careersPath,
  kobo,
  naira,
  requisitionClosedNote,
  type ApiPosting,
  type CreatePostingBody,
  type EmploymentType,
  type UpdatePostingBody,
} from "@/lib/api/careers";
import { useRequisitions } from "@/lib/store/recruitment";

/**
 * Write a job advert.
 *
 * One dialog for both new and existing adverts, because they are the same form
 * with one field that stops being editable.
 *
 * ## The link
 *
 * A draft's link can still be changed. A published one cannot: the API refuses
 * it by name, because a link to a job advert gets shared once in a WhatsApp
 * group and then lives there, and changing it turns every copy into a dead page.
 * So after publishing, the field is replaced by the link itself — there is
 * nothing to try and nothing to be refused for.
 *
 * ## Why the salary band is two fields and a switch
 *
 * Plenty of Nigerian job adverts do not quote pay. Withholding the band is a
 * decision the company makes, not a gap in the record, so the figures are kept
 * even when the switch is off and the public page simply does not receive them.
 *
 * ## The approved role
 *
 * Screening an applicant in needs an approved role to move them onto — the API
 * creates the candidate and the pipeline record against it. This used to have
 * no picker ("paste the ID"), on the belief that the API had no requisitions
 * endpoint to list one from — it does (`recruitmentApi.listRequisitions`,
 * already used by `/hiring/requisitions`), so this is a `Picker` now, the same
 * component `EditRequisitionDialog` already uses for its Department field. A
 * requisition that is filled or cancelled still appears (an advert already
 * pointing at one needs to show that), just disabled from being newly chosen.
 * Without any role at all the advert still publishes and still collects
 * applications; only screening in is blocked, and the queue says so at the
 * point it matters.
 */

type Draft = {
  title: string;
  summary: string;
  description: string;
  slug: string;
  location: string;
  employmentType: EmploymentType;
  showSalary: boolean;
  salaryMin: string;
  salaryMax: string;
  closesOn: string;
  requisitionId: string;
  remote: boolean;
};

const blank = (): Draft => ({
  title: "",
  summary: "",
  description: "",
  slug: "",
  location: "",
  employmentType: "FULL_TIME",
  showSalary: false,
  salaryMin: "",
  salaryMax: "",
  closesOn: "",
  requisitionId: "",
  remote: false,
});

/** What a job already knows, so its first advert does not start empty. */
export type AdvertSeed = {
  title: string;
  description: string;
  location: string | null;
  employmentType: EmploymentType;
  salary: { min: number; max: number } | null;
  requisitionId: string;
};

const fromSeed = (seed: AdvertSeed): Draft => ({
  ...blank(),
  title: seed.title,
  description: seed.description,
  location: seed.location ?? "",
  employmentType: seed.employmentType,
  salaryMin: seed.salary ? String(seed.salary.min) : "",
  salaryMax: seed.salary ? String(seed.salary.max) : "",
  requisitionId: seed.requisitionId,
});

const fromPosting = (posting: ApiPosting): Draft => ({
  title: posting.title,
  summary: posting.summary,
  description: posting.description,
  slug: posting.slug,
  location: posting.location ?? "",
  employmentType: posting.employmentType,
  showSalary: posting.showSalary,
  salaryMin:
    posting.salaryMinKobo === null ? "" : String(naira(posting.salaryMinKobo)),
  salaryMax:
    posting.salaryMaxKobo === null ? "" : String(naira(posting.salaryMaxKobo)),
  closesOn: posting.closesOn ?? "",
  requisitionId: posting.requisitionId ?? "",
  remote: posting.remote ?? false,
});

/** Naira typed into a box. Blank and nonsense both mean "not set". */
function parseAmount(value: string): number | null {
  const cleaned = value.replace(/[^0-9.]/g, "");
  if (cleaned === "") return null;
  const amount = Number(cleaned);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

type Problems = Partial<Record<keyof Draft, string>>;

/**
 * The same limits the API enforces, checked here so the button is not offered
 * for a body that will come back refused.
 */
function check(draft: Draft): Problems {
  const problems: Problems = {};
  const title = draft.title.trim();
  const summary = draft.summary.trim();
  const description = draft.description.trim();

  if (title.length < 3)
    problems.title = "Give the job a title people search for.";
  else if (title.length > 120)
    problems.title = "Too long for a job board listing.";

  if (summary.length < 20)
    problems.summary = "Write a line or two saying what the job is.";
  else if (summary.length > 400)
    problems.summary = "Keep it to a couple of lines.";

  if (description.length < 50)
    problems.description =
      "Say what the work involves, who they report to, and what you need.";
  else if (description.length > 20_000)
    problems.description = "Longer than anybody will read. Trim it.";

  if (draft.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug))
    problems.slug = "Lowercase letters, numbers and hyphens only.";

  const min = parseAmount(draft.salaryMin);
  const max = parseAmount(draft.salaryMax);
  if (min !== null && max !== null && min > max)
    problems.salaryMax = "The top of the range has to be at least the bottom.";

  return problems;
}

export function PostingEditor({
  open,
  posting: postingProp,
  seed,
  onClose,
  onCreate,
  onUpdate,
}: {
  open: boolean;
  posting?: ApiPosting;
  /** Written from a job: it starts from what the job says and stays on it. */
  seed?: AdvertSeed;
  onClose: () => void;
  onCreate: (body: CreatePostingBody) => Promise<boolean>;
  onUpdate: (id: string, body: UpdatePostingBody) => Promise<boolean>;
}) {
  /* What was being edited stays on screen while the dialog closes, and the next
     opening starts again from whatever it was opened for. */
  const [posting, setPosting] = useState(postingProp);
  const [draft, setDraft] = useState<Draft>(blank);
  const [wasOpen, setWasOpen] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPosting(postingProp);
      setDraft(
        postingProp
          ? fromPosting(postingProp)
          : seed
            ? fromSeed(seed)
            : blank(),
      );
      setShowProblems(false);
    }
  }

  const [busy, setBusy] = useState(false);

  const problems = check(draft);
  const ready = Object.keys(problems).length === 0;
  const linkIsFixed = posting !== undefined && posting.status !== "DRAFT";

  const requisitions = useRequisitions({ pageSize: 100 });
  const requisitionOptions = useMemo(
    () =>
      requisitions.requisitions.map((r) => {
        const closedNote = requisitionClosedNote(r.status);
        return {
          value: r.id,
          label: r.jobTitle,
          hint: closedNote ?? undefined,
          disabled: closedNote !== null,
        };
      }),
    [requisitions.requisitions],
  );

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const problemFor = (key: keyof Draft) =>
    showProblems ? problems[key] : undefined;

  async function submit() {
    if (!ready) {
      setShowProblems(true);
      return;
    }
    setBusy(true);
    const min = parseAmount(draft.salaryMin);
    const max = parseAmount(draft.salaryMax);
    try {
      if (posting) {
        const body: UpdatePostingBody = {
          title: draft.title.trim(),
          summary: draft.summary.trim(),
          /* Only when the words changed. Sent alone, `description` stores plain
             text and clears the formatted version, so saving an advert that was
             written with formatting, without touching its text, must not send
             it. */
          ...(draft.description.trim() === posting.description.trim()
            ? {}
            : { description: draft.description.trim() }),
          remote: draft.remote,
          location: draft.location.trim() === "" ? null : draft.location.trim(),
          employmentType: draft.employmentType,
          showSalary: draft.showSalary,
          salaryMinKobo: min === null ? null : kobo(min),
          salaryMaxKobo: max === null ? null : kobo(max),
          closesOn: draft.closesOn === "" ? null : draft.closesOn,
          requisitionId:
            draft.requisitionId.trim() === ""
              ? null
              : draft.requisitionId.trim(),
          /* Only while it is still a draft, and only when it actually changed
             to something. Sending it after publishing is refused by name, so
             the field is not even rendered by then; an empty box means "leave
             the link alone", because nothing here regenerates one. */
          ...(linkIsFixed || draft.slug === "" || draft.slug === posting.slug
            ? {}
            : { slug: draft.slug }),
        };
        if (await onUpdate(posting.id, body)) onClose();
      } else {
        const body: CreatePostingBody = {
          title: draft.title.trim(),
          summary: draft.summary.trim(),
          description: draft.description.trim(),
          ...(draft.remote ? { remote: true } : {}),
          ...(draft.slug ? { slug: draft.slug } : {}),
          ...(draft.location.trim() ? { location: draft.location.trim() } : {}),
          employmentType: draft.employmentType,
          showSalary: draft.showSalary,
          ...(min === null ? {} : { salaryMinKobo: kobo(min) }),
          ...(max === null ? {} : { salaryMaxKobo: kobo(max) }),
          ...(draft.closesOn ? { closesOn: draft.closesOn } : {}),
          ...(draft.requisitionId.trim()
            ? { requisitionId: draft.requisitionId.trim() }
            : {}),
        };
        if (await onCreate(body)) onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  /* An advert written from a job, or already on one, stays on it. Only an advert
     that stands by itself is asked which job it is for. */
  const asksForJob = !seed && !posting?.requisitionId;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={posting ? "Edit advert" : "Write the advert"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={() => void submit()}>
            {posting ? "Save" : "Save as draft"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Job title" required error={problemFor("title")}>
          <Input
            autoFocus
            value={draft.title}
            placeholder="Payroll Officer"
            onChange={(event) => set("title", event.target.value)}
          />
        </Field>

        <Field
          label="One-line summary"
          required
          help="What people read first, in the list of jobs."
          error={problemFor("summary")}
        >
          <Textarea
            rows={2}
            value={draft.summary}
            placeholder="Run monthly payroll for 40 staff in our Lagos office."
            onChange={(event) => set("summary", event.target.value)}
          />
        </Field>

        <Field
          label="The full advert"
          required
          help={
            posting?.descriptionHtml
              ? "Changing this text replaces the advert's formatting with plain text."
              : "Start a line with - for a bullet."
          }
          error={problemFor("description")}
        >
          <Textarea
            rows={9}
            value={draft.description}
            onChange={(event) => set("description", event.target.value)}
          />
        </Field>

        <div className="grid gap-5 sm:grid-cols-3">
          <Field optional label="Where">
            <Input
              value={draft.location}
              placeholder="Ikeja, Lagos"
              onChange={(event) => set("location", event.target.value)}
            />
          </Field>

          <Field label="Type of work">
            <Select
              value={draft.employmentType}
              onChange={(event) =>
                set("employmentType", event.target.value as EmploymentType)
              }
            >
              {EMPLOYMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {EMPLOYMENT_TYPE_LABEL[type]}
                </option>
              ))}
            </Select>
          </Field>

          <Field optional label="Last day to apply">
            <Input
              type="date"
              value={draft.closesOn}
              onChange={(event) => set("closesOn", event.target.value)}
            />
          </Field>
        </div>

        <Switch
          label="Show the pay on the advert"
          checked={draft.showSalary}
          onChange={(event) => set("showSalary", event.target.checked)}
        />
        {(draft.showSalary || problemFor("salaryMax")) && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="From (₦ a month)">
              <Input
                inputMode="decimal"
                value={draft.salaryMin}
                placeholder="450000"
                onChange={(event) => set("salaryMin", event.target.value)}
              />
            </Field>
            <Field label="To (₦ a month)" error={problemFor("salaryMax")}>
              <Input
                inputMode="decimal"
                value={draft.salaryMax}
                placeholder="650000"
                onChange={(event) => set("salaryMax", event.target.value)}
              />
            </Field>
          </div>
        )}

        <Switch
          label="Can be done from anywhere"
          checked={draft.remote}
          onChange={(event) => set("remote", event.target.checked)}
        />

        {asksForJob && (
          <Field
            optional
            label="Which job is it for?"
            help={
              requisitions.error
                ? `The jobs did not load. ${requisitions.error.message}`
                : "Applicants can only be moved forward on a job."
            }
          >
            <Picker
              value={draft.requisitionId}
              onChange={(value) => set("requisitionId", value)}
              placeholder="None"
              loading={requisitions.loading}
              options={requisitionOptions}
            />
          </Field>
        )}

        {linkIsFixed ? (
          <p className="text-body-sm break-all text-muted">
            Its link stays {careersPath(posting.publicPath)}, because people have
            it already.
          </p>
        ) : (
          <Field
            optional
            label="Link"
            help="Left blank, it is made from the title. It cannot change after you publish."
            error={problemFor("slug")}
          >
            <Input
              value={draft.slug}
              placeholder="payroll-officer"
              onChange={(event) =>
                set("slug", event.target.value.trim().toLowerCase())
              }
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}
