"use client";

import { useMemo, useRef, useState } from "react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  LedgerSection,
  LoadState,
  Skeleton,
  useToast,
} from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { SaveBar } from "@/components/hiring/save-bar";
import { CriteriaEditor } from "@/components/hiring/screening/criteria-editor";
import { CriteriaPreviewDialog } from "@/components/hiring/screening/criteria-preview";
import {
  PassMarkCountLines,
  PassMarkFields,
  belowWords,
  passMarkDraft,
  readPassMark,
  type PassMarkDraft,
} from "@/components/hiring/screening/pass-mark-fields";
import { RescoreBar } from "@/components/hiring/screening/rescore-progress";
import { SuggestButton } from "@/components/hiring/screening/suggest-dialog";
import { ApiError } from "@/lib/api/client";
import {
  cleaned,
  draftFrom,
  hasProblems,
  sameCriteria,
  validateCriteria,
  type CriteriaProblems,
} from "@/lib/hiring/screening/criteria";
import type {
  Criteria,
  CriteriaView,
  PassMark,
  PassMarkInput,
} from "@/lib/hiring/screening/model";
import { count } from "@/lib/hiring/screening/score";
import { useScreeningGateway } from "@/lib/hiring/screening/use-gateway";
import {
  useBelowCount,
  useCriteria,
  usePassMark,
  usePassMarkCount,
  usePreview,
  useRescore,
  useSuggest,
} from "@/lib/hiring/screening/use-screening";
import { problemsFromApi } from "@/lib/hiring/screening/wire";
import { formatDateShort } from "@/lib/time";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";

/**
 * An advert's screening, on one page: what to look for, where the line is, the tests
 * that come from outside, and the people below the line.
 *
 * ## Advice, then a person
 *
 * It puts the likeliest people first and flags the rest for somebody to look at.
 * Nobody is turned down by it, and the first line on the page says so.
 *
 * ## One Save, two things behind it
 *
 * What is looked for and the pass mark are kept apart by the API, each with its own
 * address. One press saves whichever changed, **what is looked for first**: it is the
 * one checked against the version the edit started from, so if somebody else saved in
 * the meantime nothing at all is written, and the page offers their version. If the
 * first is saved and the pass mark is then refused, it says exactly that, and the
 * pass mark stays on the page, unsaved. Nothing is written while somebody types.
 *
 * ## Only what the server can do
 *
 * The pass mark, the test results and the list below the pass mark are drawn only
 * where the server has them.
 */
export function ScreeningWorkbench({ postingId }: { postingId: string }) {
  const gateway = useScreeningGateway();
  const rescore = useRescore(postingId);
  const criteria = useCriteria(postingId);
  const passMark = usePassMark(postingId, gateway.supports.passMark);
  /* Held here, above the part that comes and goes with a reload, so an unsaved pass
     mark outlives fetching somebody else's newer criteria. */
  const [draft, setDraft] = useState<Criteria | null>(null);
  const [markDraft, setMarkDraft] = useState<PassMarkDraft | null>(null);

  if (!criteria.view || passMark.loading) {
    return (
      <LoadState
        loading={!criteria.error}
        error={criteria.error}
        subject="screening"
        onRetry={criteria.reload}
        skeleton={<Skeleton className="h-64 w-full max-w-3xl" />}
      >
        {null}
      </LoadState>
    );
  }
  return (
    <Screening
      postingId={postingId}
      view={criteria.view}
      criteria={criteria}
      passMark={passMark}
      rescore={rescore}
      draft={draft}
      setDraft={setDraft}
      markDraft={markDraft}
      setMarkDraft={setMarkDraft}
    />
  );
}

const NO_MARK: PassMarkInput = {
  fitMin: null,
  assessmentMin: null,
  assessmentTest: null,
  flagKnockouts: false,
};

const capital = (words: string): string =>
  words.charAt(0).toUpperCase() + words.slice(1);

const NOBODY = "Nobody is turned down until a person does it.";

const reasonOf = (error: unknown): string =>
  error instanceof ApiError
    ? (error.fieldErrors[0]?.message ?? error.message)
    : "It did not go through. Try again.";

/** "Version 3, saved 10 Oct 2026 by …". Nothing before the first save. */
function savedLineOf(view: CriteriaView): string | undefined {
  if (view.version === null) return undefined;
  const when = view.updatedAt
    ? `, saved ${formatDateShort(view.updatedAt, "Africa/Lagos")}`
    : "";
  return `Version ${String(view.version)}${when}${view.updatedBy ? ` by ${view.updatedBy}` : ""}.`;
}

function Screening({
  postingId,
  view,
  criteria,
  passMark,
  rescore,
  draft,
  setDraft,
  markDraft,
  setMarkDraft,
}: {
  postingId: string;
  view: CriteriaView;
  criteria: ReturnType<typeof useCriteria>;
  passMark: ReturnType<typeof usePassMark>;
  rescore: ReturnType<typeof useRescore>;
  draft: Criteria | null;
  setDraft: (next: Criteria | null) => void;
  markDraft: PassMarkDraft | null;
  setMarkDraft: (next: PassMarkDraft | null) => void;
}) {
  const { supports } = useScreeningGateway();
  const toast = useToast();
  const suggest = useSuggest(postingId);
  const preview = usePreview(postingId);
  const page = useRef<HTMLDivElement>(null);

  const [pressed, setPressed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<"save" | "discard" | "preview" | null>(
    null,
  );
  /** What the question says, fixed when it is asked: the answer changes the page. */
  const [question, setQuestion] = useState({ title: "", body: "" });
  const [serverProblems, setServerProblems] = useState<CriteriaProblems>({});
  const [refused, setRefused] = useState<{
    message: string;
    conflict: boolean;
  } | null>(null);

  /* Keyed chips for editing, made once per saved version: made on every render
     they would get a new key each time and the inputs would lose their place. */
  const saved = useMemo(() => draftFrom(view.criteria), [view]);
  const shown = draft ?? saved;
  const criteriaDirty = draft !== null && !sameCriteria(draft, saved);
  const problems = validateCriteria(cleaned(shown));

  const { mark } = passMark;
  const boxes = mark ? (markDraft ?? passMarkDraft(mark)) : null;
  const read = mark && boxes ? readPassMark(boxes, mark) : null;
  const markDirty = read?.dirty ?? false;
  const input = read?.input ?? NO_MARK;

  const dirty = criteriaDirty || markDirty;
  useUnsavedGuard(dirty);

  const counted = usePassMarkCount(postingId, input, {
    enabled: mark !== null,
    round: rescore.finished,
  });
  const below = useBelowCount(postingId, {
    enabled: supports.below,
    round: rescore.finished,
  });

  const edit = (next: Criteria) => {
    setDraft(next);
    setRefused(null);
    setServerProblems({});
  };

  /** Marks what is wrong and goes to the first of it. True when nothing is. */
  function ready(alsoMark: boolean): boolean {
    const wrong = {
      criteria: (criteriaDirty || !alsoMark) && hasProblems(problems),
      mark: alsoMark && read !== null && !read.valid,
    };
    if (!wrong.criteria && !wrong.mark) return true;
    if (wrong.criteria) setPressed(true);
    /* After the boxes have been marked. */
    setTimeout(() => {
      page.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')
        ?.scrollIntoView?.({ block: "center" });
      page.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus({ preventScroll: true });
    });
    return false;
  }

  function discard() {
    setDraft(null);
    setMarkDraft(null);
    setPressed(false);
    setRefused(null);
    setServerProblems({});
    setDialog(null);
  }

  async function save() {
    setSaving(true);
    setRefused(null);
    let scored: CriteriaView | null = null;
    let doing: "criteria" | "mark" = "criteria";
    try {
      if (criteriaDirty) {
        scored = await criteria.save(cleaned(shown), view.version);
        setDraft(null);
        setPressed(false);
      }
      if (markDirty) {
        doing = "mark";
        await passMark.save(input);
        setMarkDraft(null);
      }
      const again = scored !== null && scored.changed !== false;
      if (again || markDirty) rescore.watch();
      toast.push(
        again
          ? {
              title: "Saved",
              tone: "success",
              detail: [
                "Everybody who has applied is being scored.",
                ...(scored?.notes ?? []),
              ].join(" "),
            }
          : markDirty
            ? { title: "Pass mark saved", tone: "success" }
            : {
                title: "Nothing changed",
                tone: "info",
                detail:
                  "That is what was already saved, so nobody was scored again.",
              },
      );
    } catch (error) {
      if (doing === "criteria") {
        /* The API names every wrong field at once: put each on its own box. */
        if (error instanceof ApiError && error.fieldErrors.length > 0)
          setServerProblems(problemsFromApi(error.fieldErrors));
        setRefused({
          message: `Not saved. ${reasonOf(error)}`,
          conflict: error instanceof ApiError && error.status === 409,
        });
      } else {
        if (scored) rescore.watch();
        setRefused({
          message: scored
            ? `What you are looking for is saved. The pass mark is not: ${reasonOf(error)}`
            : `Not saved. ${reasonOf(error)}`,
          conflict: false,
        });
      }
    } finally {
      setDialog(null);
      setSaving(false);
    }
  }

  const first = view.version === null;

  return (
    <div ref={page} className="flex max-w-3xl flex-col gap-10">
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-muted">
          {first && "Nobody has a score until you save this. "}
          {NOBODY}
        </p>
        <RescoreBar progress={rescore.progress} onRestart={rescore.restart} />
      </div>

      <LedgerSection
        title="What you are looking for"
        action={
          <SuggestButton
            criteria={shown}
            scale={view.scale}
            onSuggest={suggest}
            onAccept={edit}
          />
        }
      >
        <div className="border-t border-line pt-5">
          <CriteriaEditor
            value={shown}
            onChange={edit}
            problems={{ ...(pressed ? problems : {}), ...serverProblems }}
            scale={view.scale}
            defaults={view.defaults}
            neverUsed={view.neverUsed}
            formula={view.formula}
            formQuestions={view.formQuestions}
            savedLine={savedLineOf(view)}
          />
        </div>
      </LedgerSection>

      {supports.passMark && (
        <LedgerSection title="Pass mark">
          <div className="border-t border-line pt-5">
            {mark && boxes && read ? (
              <div className="flex flex-col gap-6">
                <PassMarkFields
                  mark={mark}
                  draft={boxes}
                  onChange={(next) => {
                    setMarkDraft(next);
                    setRefused(null);
                  }}
                />
                <PassMarkCountLines
                  counted={counted}
                  valid={read.valid}
                  basis={
                    criteriaDirty
                      ? "todays-scores"
                      : markDirty
                        ? "typed"
                        : "saved"
                  }
                  none={isNoMark(input)}
                />
              </div>
            ) : (
              <LoadFailure
                subject="the pass mark"
                error={passMark.error}
                onRetry={passMark.reload}
              />
            )}
          </div>
        </LedgerSection>
      )}

      {supports.assessment && (
        <LedgerSection
          title="Test results"
          action={
            <ButtonLink
              href={`/hiring/postings/${postingId}/assessment-scores`}
              variant="outline"
              size="sm"
              className="max-sm:h-11"
            >
              Import results
            </ButtonLink>
          }
        >
          <Tests tests={mark?.tests ?? null} />
        </LedgerSection>
      )}

      {supports.below && (
        <LedgerSection
          title="Below the pass mark"
          action={
            <ButtonLink
              href={`/hiring/postings/${postingId}/below-pass-mark`}
              variant="outline"
              size="sm"
              className="max-sm:h-11"
            >
              Review
            </ButtonLink>
          }
        >
          <p className="tabular border-t border-line pt-4 text-body-sm text-body">
            {below.count
              ? below.count.below === 0
                ? "Nobody is waiting for a look."
                : `${count(below.count.below)} of ${count(below.count.total)} waiting for a look.`
              : below.error
                ? "The number did not load."
                : "Counting"}
          </p>
        </LedgerSection>
      )}

      <SaveBar
        dirty={dirty}
        saving={saving}
        refused={
          refused && (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span>{refused.message}</span>
              {refused.conflict && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDraft(null);
                    setPressed(false);
                    setRefused(null);
                    criteria.reload();
                  }}
                >
                  Reload the newest version
                </Button>
              )}
            </span>
          )
        }
        onSave={() => {
          if (!ready(true)) return;
          setQuestion(
            confirmation({
              first,
              criteriaDirty,
              markDirty,
              input,
              counted: counted.current ? counted.count : null,
            }),
          );
          setDialog("save");
        }}
        onDiscard={() => setDialog("discard")}
      >
        <Button
          variant="outline"
          aria-label="Preview on current applicants"
          onClick={() => {
            if (!ready(false)) return;
            setDialog("preview");
            void preview.run(cleaned(shown));
          }}
        >
          <span>
            Preview
            <span className="max-sm:sr-only"> on current applicants</span>
          </span>
        </Button>
      </SaveBar>

      {dialog === "preview" && (
        <CriteriaPreviewDialog
          status={preview.status}
          preview={preview.preview}
          message={preview.message}
          onRetry={() => void preview.run(cleaned(shown))}
          onClose={() => setDialog(null)}
        />
      )}

      <ConfirmDialog
        open={dialog === "discard"}
        onClose={() => setDialog(null)}
        title="Throw away your changes?"
        confirmLabel="Discard changes"
        tone="danger"
        body="Screening goes back to how it was last saved."
        onConfirm={discard}
      />

      <ConfirmDialog
        open={dialog === "save"}
        onClose={() => setDialog(null)}
        tone="primary"
        confirmLabel="Save"
        loading={saving}
        {...question}
        onConfirm={() => void save()}
      />
    </div>
  );
}

const isNoMark = (input: PassMarkInput): boolean =>
  input.fitMin === null && input.assessmentMin === null && !input.flagKnockouts;

/** What pressing Save will do, said before it is done. */
function confirmation({
  first,
  criteriaDirty,
  markDirty,
  input,
  counted,
}: {
  first: boolean;
  criteriaDirty: boolean;
  markDirty: boolean;
  input: PassMarkInput;
  /** Who would be below, when that answers what is in the boxes now. */
  counted: { below: number; total: number } | null;
}): { title: string; body: string } {
  if (criteriaDirty)
    return {
      title: first
        ? "Score everybody who has applied?"
        : "Score everybody again?",
      body: `Everybody who has applied is scored on this${markDirty ? ", then held to the new pass mark" : ""}. ${NOBODY}`,
    };
  if (isNoMark(input))
    return {
      title: "Take the pass mark off?",
      body: "Nobody will be flagged as below it.",
    };
  return {
    title: "Save this pass mark?",
    body: counted
      ? `${capital(belowWords(counted, "would be"))}. ${NOBODY}`
      : `People below it are flagged for somebody to look at. ${NOBODY}`,
  };
}

/** The tests with results on this advert. */
function Tests({ tests }: { tests: PassMark["tests"] | null }) {
  if (tests === null || tests.length === 0) {
    return (
      <p className="border-t border-line pt-4 text-body-sm text-body">
        {tests === null ? "Import a spreadsheet of scores." : "None yet."}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line border-y border-line">
      {tests.map((test) => (
        <li
          key={test.key}
          className="flex min-h-13 items-center justify-between gap-4 py-2 text-body-sm"
        >
          <span className="min-w-0 font-medium text-ink">{test.name}</span>
          <span className="tabular shrink-0 text-muted">
            {count(test.applicants)}{" "}
            {test.applicants === 1 ? "result" : "results"}
          </span>
        </li>
      ))}
    </ul>
  );
}
