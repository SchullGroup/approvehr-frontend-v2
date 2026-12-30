"use client";

import { useRef, useState } from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Button,
  ButtonLink,
  Disclosure,
  EmptyState,
  Fact,
  Facts,
  Field,
  Input,
  LedgerHead,
  LedgerSection,
  Skeleton,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { downloadCsv, toCsv } from "@/lib/csv";
import {
  REFUSAL_WORDS,
  readAssessmentText,
} from "@/lib/hiring/screening/assessment-file";
import type { AssessmentRowInput } from "@/lib/hiring/screening/gateway";
import type {
  AssessmentCheck,
  AssessmentFileOptions,
  AssessmentResult,
} from "@/lib/hiring/screening/model";
import { count } from "@/lib/hiring/screening/score";
import { useScreeningGateway } from "@/lib/hiring/screening/use-gateway";
import { usePermissions } from "@/lib/permissions";
import { usePosting } from "@/lib/store/careers-form";

/**
 * Bring a test's results in.
 *
 * A boot camp runs its own test and sends a spreadsheet back: an email (or the
 * reference the person was given) and a score for each person. This screen follows the shape every other import in the
 * product has, because people have learned it: **download a template, choose a
 * file, see what will happen before anything is saved, then save**.
 *
 * ## The check is the point
 *
 * Nobody should save two thousand scores blind. The second step reports, row by
 * row and in words, what cannot be used and why: an email nobody applied with,
 * an email two applicants share, a score that is not a number or is out of range,
 * a person in the file twice. Nothing is saved until the person presses the
 * button that says how many will be.
 *
 * ## What a score does
 *
 * It feeds the sort and the pass mark, and it shows on the person's record with
 * where it came from. A newer result for the same person and test replaces the one
 * in use and the older one stays in their history; the same file twice changes
 * nothing. It does not move anybody anywhere: people below a pass mark are flagged
 * for a person to confirm.
 */

const HOME = [{ href: "/hiring", label: "Jobs" }];

export function AssessmentImportScreen({ id }: { id: string }) {
  const { can, loading } = usePermissions();
  return (
    <LedgerPage>
      {!loading && can("MANAGE_HIRING") ? (
        <Flow id={id} />
      ) : (
        <>
          <PageHeader title="Add test scores" breadcrumb={HOME} />
          <PageBody>
            {loading ? (
              <>
                <Skeleton className="h-40 w-full" />
                <span className="sr-only-focusable">Loading</span>
              </>
            ) : (
              <EmptyState
                plain
                icon={<Lock aria-hidden="true" />}
                title="You cannot add scores"
                description="Ask whoever runs hiring to add you."
                action={
                  <ButtonLink href="/hiring" variant="secondary" size="sm">
                    Back to jobs
                  </ButtonLink>
                }
              />
            )}
          </PageBody>
        </>
      )}
    </LedgerPage>
  );
}

type Read = {
  name: string;
  rows: AssessmentRowInput[];
  notes: string[];
};

/** The text of a file, in a browser or in a test runner. */
async function textOf(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.readAsText(file);
  });
}

function Flow({ id }: { id: string }) {
  const gateway = useScreeningGateway();
  const advert = usePosting(id);
  const [read, setRead] = useState<Read | null>(null);
  const [testName, setTestName] = useState("");
  const [check, setCheck] = useState<AssessmentCheck | null>(null);
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<"checking" | "saving" | null>(null);

  const crumbs = [
    ...HOME,
    {
      href: `/hiring/postings/${id}?tab=screening`,
      label: advert.posting?.title ?? "Advert",
    },
  ];

  const options: AssessmentFileOptions = { test: testName.trim() };

  async function chooseFile(file: File) {
    setProblem(null);
    setCheck(null);
    setResult(null);
    try {
      const parsed = readAssessmentText(await textOf(file));
      if (!parsed.ok) {
        setRead(null);
        setProblem(parsed.problem);
        return;
      }
      setRead({ name: file.name, rows: parsed.rows, notes: parsed.notes });
      setBusy("checking");
      try {
        const checked = await gateway.assessment.check(
          id,
          file.name,
          parsed.rows,
          options,
          new AbortController().signal,
        );
        setCheck(checked);
      } catch (error) {
        setProblem(
          error instanceof ApiError
            ? error.message
            : "The file could not be checked. Try again.",
        );
      } finally {
        setBusy(null);
      }
    } catch {
      setProblem("That file could not be read. Is it a CSV?");
    }
  }

  async function save() {
    if (!check || !read) return;
    setBusy("saving");
    setProblem(null);
    try {
      const saved = await gateway.assessment.commit(
        id,
        check,
        read.rows,
        options,
      );
      setResult(saved);
    } catch (error) {
      setProblem(
        error instanceof ApiError
          ? error.message
          : "Nothing was saved. Try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  function startOver() {
    setRead(null);
    setCheck(null);
    setResult(null);
    setProblem(null);
  }

  return (
    <>
      <PageHeader title="Add test scores" breadcrumb={crumbs} />
      <PageBody>
        <div className="flex max-w-[44rem] flex-col gap-8">
          {check === null ? (
            <ChooseFile
              busy={busy === "checking"}
              problem={problem}
              testName={testName}
              onTestName={setTestName}
              template={gateway.assessment.template}
              onFile={(file) => void chooseFile(file)}
            />
          ) : result === null ? (
            <CheckReport
              check={check}
              saving={busy === "saving"}
              problem={problem}
              onBack={startOver}
              onSave={() => void save()}
            />
          ) : (
            <Done result={result} advertId={id} onAnother={startOver} />
          )}
        </div>
      </PageBody>
    </>
  );
}

/** What the columns can be called and what goes in them, for whoever has their own file. */
const COLUMNS: readonly (readonly [string, string])[] = [
  ["Applicant email", "Or their application reference, which starts APP-."],
  ["Score", "Out of 100, unless there is an Out of column. 42/60 works too."],
  ["Out of", "Optional."],
  ["Test", "Optional. For a file with more than one test."],
  ["Date taken", "Optional."],
];

function ChooseFile({
  busy,
  problem,
  testName,
  onTestName,
  template,
  onFile,
}: {
  busy: boolean;
  problem: string | null;
  testName: string;
  onTestName: (name: string) => void;
  template: () => { filename: string; body: string };
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <>
      <Field label="Name of the test" optional>
        <Input
          value={testName}
          maxLength={80}
          placeholder="Assessment"
          onChange={(event) => onTestName(event.target.value)}
        />
      </Field>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const dropped = event.dataTransfer.files?.[0];
          if (dropped) onFile(dropped);
        }}
        className={cn(
          "flex flex-col items-center rounded-lg border border-dashed px-5 py-12 text-center transition-colors",
          dragging ? "border-accent bg-accent-soft" : "border-line-strong",
        )}
      >
        <p className="text-body-md font-medium text-ink">
          Drop your CSV file here
        </p>
        <p className="mt-1 text-body-sm text-muted">
          One row for each person, with an email and a score.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <Button
            variant="accent"
            loading={busy}
            onClick={() => input.current?.click()}
          >
            Choose a file
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const file = template();
              downloadCsv(file.filename, file.body);
            }}
          >
            Download a template
          </Button>
        </div>
        {problem && (
          <p role="alert" className="mt-4 max-w-md text-body-sm text-ink">
            {problem}
          </p>
        )}
        <input
          ref={input}
          type="file"
          aria-label="Test scores file"
          accept=".csv,text/csv,text/plain"
          className="hidden"
          onChange={(event) => {
            const chosen = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (chosen) onFile(chosen);
          }}
        />
      </div>
      <Disclosure title="Using your own spreadsheet">
        <Facts>
          {COLUMNS.map(([name, what]) => (
            <Fact key={name} label={name}>
              {what}
            </Fact>
          ))}
        </Facts>
      </Disclosure>
    </>
  );
}

/**
 * What a check says, in a sentence: how many results would be written, how many
 * cannot be used and why they are listed, and how many change nothing.
 *
 * "Can be saved" counts what would be written, not what is merely usable: a file
 * that repeats what is already on file has nothing to save, and says so.
 */
export function checkSentence(check: AssessmentCheck): string {
  if (check.usable === 0) return "None of these rows can be used.";
  const writable = check.usable - check.unchanged;
  const parts = [
    check.unchanged > 0 ? `${count(check.unchanged)} already on file` : "",
    check.replacing > 0
      ? `${count(check.replacing)} ${check.replacing === 1 ? "replaces" : "replace"} an earlier score`
      : "",
    check.refused > 0
      ? `${count(check.refused)} ${check.refused === 1 ? "row" : "rows"} left out`
      : "",
  ].filter(Boolean);
  if (writable === 0 && parts.length === 0) return "Nothing would change.";
  return parts.join(". ") + (parts.length > 0 ? "." : "");
}

const SHOWN_REFUSALS = 200;

function CheckReport({
  check,
  saving,
  problem,
  onBack,
  onSave,
}: {
  check: AssessmentCheck;
  saving: boolean;
  problem: string | null;
  onBack: () => void;
  onSave: () => void;
}) {
  const refused = check.rows.filter((row) => row.refusal !== null);
  const usable = check.rows.filter((row) => row.refusal === null);
  const shown = refused.slice(0, SHOWN_REFUSALS);

  const downloadFixes = () => {
    downloadCsv(
      "assessment-rows-to-fix.csv",
      toCsv(
        ["Row", "Email or reference", "Score", "Problem"],
        refused.map((row) => ({
          Row: String(row.row),
          "Email or reference": row.email ?? "",
          Score: row.score === null ? "" : String(row.score),
          Problem:
            row.message ?? (row.refusal ? REFUSAL_WORDS[row.refusal] : ""),
        })),
      ),
    );
  };

  const writable = check.usable - check.unchanged;
  return (
    <>
      <LedgerHead
        title={check.filename}
        figure={
          <p className="tabular text-h2 font-semibold text-ink">
            {writable === 0
              ? "Nothing to save"
              : `${count(writable)} ${writable === 1 ? "score" : "scores"} to save`}
          </p>
        }
        subline={checkSentence(check) || undefined}
        action={
          <span className="flex flex-wrap gap-2.5">
            <Button variant="outline" onClick={onBack} disabled={saving}>
              Choose another file
            </Button>
            {writable > 0 && (
              <Button variant="accent" loading={saving} onClick={onSave}>
                Save {writable === 1 ? "score" : "scores"}
              </Button>
            )}
          </span>
        }
      />
      {problem && (
        <p role="alert" className="text-body-sm text-ink">
          {problem}
        </p>
      )}

      {refused.length > 0 && (
        <LedgerSection
          title="Left out"
          action={
            <Button variant="outline" size="sm" onClick={downloadFixes}>
              Download these rows
            </Button>
          }
        >
          <ul className="divide-y divide-line">
            {shown.map((row) => (
              <li
                key={row.row}
                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 text-body-sm"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="tabular text-muted">Row {row.row}</span>{" "}
                  <span className="font-medium text-ink">
                    {row.email ?? "No email"}
                  </span>
                </span>
                <span className="text-body">
                  {row.message ??
                    (row.refusal ? REFUSAL_WORDS[row.refusal] : "")}
                </span>
              </li>
            ))}
          </ul>
          {refused.length > shown.length && (
            <p className="pt-3 text-meta text-muted">
              {count(refused.length - shown.length)} more are in the download.
            </p>
          )}
        </LedgerSection>
      )}

      {usable.length > 0 && (
        <LedgerSection title="To save">
          <ul className="divide-y divide-line">
            {usable.slice(0, 50).map((row) => (
              <li
                key={row.row}
                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 text-body-sm"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="font-medium text-ink">
                    {row.name ?? row.email}
                  </span>
                  {row.name && <span className="text-muted"> {row.email}</span>}
                </span>
                <span className="tabular font-medium text-ink">
                  {row.score}
                  {row.max !== null ? ` of ${String(row.max)}` : ""}
                  {row.effect !== null && row.effect !== "new" && (
                    <span className="font-normal text-muted">
                      {row.effect === "replaces"
                        ? ", replaces the one on file"
                        : row.effect === "unchanged"
                          ? ", already on file"
                          : ""}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {usable.length > 50 && (
            <p className="pt-3 text-meta text-muted">
              The first 50 of {count(usable.length)}.
            </p>
          )}
        </LedgerSection>
      )}
    </>
  );
}

/* ------------------------------------------------------------------- result */

function Done({
  result,
  advertId,
  onAnother,
}: {
  result: AssessmentResult;
  advertId: string;
  onAnother: () => void;
}) {
  const below = result.movedBelow ?? 0;
  return (
    <LedgerHead
      title="Done"
      figure={
        <p className="tabular text-h2 font-semibold text-ink">
          {count(result.saved)} {result.saved === 1 ? "score" : "scores"} saved
        </p>
      }
      subline={
        [
          below > 0
            ? `${count(below)} ${below === 1 ? "person is" : "people are"} now below the pass mark`
            : "",
          result.unchanged > 0
            ? `${count(result.unchanged)} already on file`
            : "",
          result.refused > 0
            ? `${count(result.refused)} ${result.refused === 1 ? "row" : "rows"} left out`
            : "",
        ]
          .filter(Boolean)
          .join(". ") || undefined
      }
      action={
        <span className="flex flex-wrap gap-2.5">
          <Button variant="outline" onClick={onAnother}>
            Add another file
          </Button>
          <ButtonLink
            href={
              below > 0
                ? `/hiring/postings/${advertId}/below-pass-mark`
                : `/hiring/candidates?posting=${advertId}`
            }
            variant="accent"
          >
            {below > 0 ? "Look at them" : "See the candidates"}
          </ButtonLink>
        </span>
      }
    />
  );
}
