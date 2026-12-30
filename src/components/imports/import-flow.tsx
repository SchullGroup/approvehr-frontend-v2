"use client";

import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import {
  EmptyState,
  ProgressMeter,
  RowActions,
  Working,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { columnsNeedAnEye, ignoredHeadings } from "@/lib/imports/mapping";
import type { ImportSurface } from "@/lib/imports/surface";
import { useImport } from "@/lib/store/imports";
import { useSession } from "@/lib/store/session";
import { CheckReport } from "./check-report";
import { ChooseFile } from "./choose-file";
import { ImportOutcome } from "./import-result";
import { MatchColumns } from "./match-columns";
import { rowsWord } from "./questions";

/** What every importer asked until a surface said otherwise. */
function useImportDataAccess(): boolean {
  const { can, isConnected } = useSession();
  return !isConnected || can("IMPORT_DATA");
}

/** What a surface with no lists of its own passes: nothing, so `useImport`'s default applies. */
const useNoTemplateLists = (): undefined => undefined;
const useNoImportContext = (): undefined => undefined;

/**
 * Where somebody is. One of these is on the page at a time.
 *
 * `checking` is the first check of a file, with nothing on the page but that. A check run again from a
 * question keeps the question on the page and turns its button.
 */
type At = "file" | "columns" | "checking" | "check";

/**
 * Bring a spreadsheet in. Any spreadsheet, of anything.
 *
 * Onboarding a company means importing their file: a one-at-a-time form is a week of typing for a company
 * of three hundred, and the reason a migration stalls. The product owner's rule follows from that:
 * **anywhere a user can add several of something, there is a bulk upload with an Excel template.** Which
 * is why this screen takes an `ImportSurface` and knows nothing about employees. A second importable
 * entity is a dictionary, a surface and a validate/apply pair, not another copy of this.
 *
 * ## Choose a file, answer what it asks, import
 *
 * The columns are looked at only when one needs it: a file made from our template goes from being chosen
 * straight to what it will do. Then the check asks about what needs a person, one kind at a time, and ends
 * on a summary whose button is the only thing on any of these screens that writes.
 *
 * ## The rules the words follow
 *
 * - Say what will happen in numbers, on the button that will do it.
 * - Name the row and the column in the words the file uses.
 * - Never report a success without the count of what did not land.
 * - Offer the failures as a file, because some will be fixed in Excel.
 */
export function ImportFlow({ surface }: { surface: ImportSurface }) {
  /* `IMPORT_DATA` unless the surface says otherwise: one careless upload creates or overwrites hundreds of
     records, and blast radius is what a permission is for. A surface that touches no pay and whose natural
     author holds no such permission (objectives) names its own rule, and the API holds the matching line. */
  const useAccess = surface.useAccess ?? useImportDataAccess;
  const allowed = useAccess();
  /* Always the same hook for a given surface, so these are called unconditionally. */
  const useTemplateLists = surface.useTemplateLists ?? useNoTemplateLists;
  /* What the screen tells the API that the file cannot: the holidays' year. */
  const useImportContext = surface.useImportContext ?? useNoImportContext;
  const importContext = useImportContext();
  const imp = useImport(
    surface.dictionary,
    allowed,
    useTemplateLists(),
    importContext?.values,
  );
  const { dictionary } = surface;
  const [at, setAt] = useState<At>("file");
  const [reading, setReading] = useState(false);
  const [returned, setReturned] = useState(false);

  /* A context changed after a check (another year for the same holidays) is another import, and the store
     has dropped the check, so it runs again. Adjusted during render and not in an effect, so a check for
     one year is never on screen under another. A finished import stays. */
  const contextKey = JSON.stringify(importContext?.values ?? {});
  const [contextSeen, setContextSeen] = useState(contextKey);
  if (contextSeen !== contextKey) {
    setContextSeen(contextKey);
    if (at === "check" && imp.result === null) setAt("checking");
  }

  const breadcrumb = [...surface.breadcrumb];
  if (!allowed) {
    return (
      <>
        <PageHeader title={surface.title} breadcrumb={breadcrumb} />
        <PageBody>
          <EmptyState
            plain
            icon={<Lock aria-hidden="true" />}
            title={
              surface.noAccess?.title ??
              `You cannot import ${dictionary.noun.many}`
            }
            description={
              surface.noAccess?.description ??
              "An import can change hundreds of pay records, so it is kept to a few people. Ask whoever manages access to add you."
            }
          />
        </PageBody>
      </>
    );
  }

  const file = imp.file;
  const startAgain = () => {
    imp.clear();
    setReturned(true);
    setAt("file");
  };
  /** A file is in hand. Its columns are shown only when one needs a person. */
  const taken = (
    headers: readonly string[],
    rows: Parameters<typeof columnsNeedAnEye>[2],
  ) => {
    setAt(columnsNeedAnEye(dictionary, headers, rows) ? "columns" : "checking");
  };
  const open = async (chosen: File) => {
    setReading(true);
    const csv = await imp.chooseFile(chosen);
    setReading(false);
    if (csv) taken(csv.headers, csv.rows);
  };

  const busy = imp.progress !== null;
  const done = at === "check" && imp.result !== null;
  const importing = at === "check" && busy && imp.importing;

  return (
    <>
      <PageHeader
        title={surface.title}
        breadcrumb={breadcrumb}
        {...(file && at !== "file" && !done
          ? { subline: `${file.name}, ${rowsWord(file.csv.rows.length)}` }
          : !imp.isConnected && DEMO_ENABLED
            ? { subline: "Demo data, this browser only" }
            : {})}
        action={
          <RowActions
            label="More for this import"
            items={[
              {
                label: "Change the columns",
                available: at === "check" && !done && !busy,
                onSelect: () => {
                  setAt("columns");
                },
              },
              {
                label: "Guess the columns again",
                available: at === "columns" && !busy,
                onSelect: imp.resetMapping,
              },
              {
                label: "Choose a different file",
                available: at !== "file" && !done && !busy,
                onSelect: startAgain,
              },
              {
                label: "Import another file",
                available: done,
                onSelect: startAgain,
              },
              {
                label: "Template for Excel",
                available: at !== "file" && !done,
                onSelect: () => {
                  imp.downloadTemplate("xlsx");
                },
              },
              {
                label: "Template as CSV",
                available: !done,
                onSelect: () => {
                  imp.downloadTemplate("csv");
                },
              },
            ]}
          />
        }
      />

      <PageBody>
        {at !== "file" && !done && !importing && importContext && (
          <div className="mb-8">{importContext.control}</div>
        )}

        {at === "file" && (
          <ChooseFile
            surface={surface}
            control={importContext?.control}
            templateReady={imp.templateReady}
            onTemplate={() => {
              imp.downloadTemplate("xlsx");
            }}
            onFile={(chosen) => void open(chosen)}
            onResume={async (batchId) => {
              const csv = await imp.resumeFrom(batchId);
              if (csv) taken(csv.headers, csv.rows);
              return csv !== null;
            }}
            reading={reading}
            returned={returned}
            error={imp.error}
          />
        )}

        {at === "columns" && file && (
          <MatchColumns
            dictionary={dictionary}
            csv={file.csv}
            mapping={imp.mapping}
            onChange={imp.setColumn}
            onBack={startAgain}
            busy={busy}
            error={imp.error}
            onContinue={() => {
              setAt("checking");
            }}
          />
        )}

        {at === "checking" && file && (
          <FirstCheck
            run={imp.runCheck}
            onDone={(ok) => {
              setAt(ok ? "check" : "columns");
            }}
            progress={imp.progress}
            rows={imp.selection?.length ?? file.csv.rows.length}
          />
        )}

        {importing && imp.progress && (
          <LongWork title={imp.progress.label} progress={imp.progress} />
        )}

        {at === "check" && imp.check && imp.result === null && !importing && (
          <CheckReport
            dictionary={dictionary}
            prerequisites={surface.prerequisites}
            sameForMany={surface.sameForMany ?? []}
            /* Built from the same rows the report is, so the two cannot disagree. */
            notices={surface.checkNotices?.(imp.check.problems) ?? []}
            check={imp.check}
            leftOut={ignoredHeadings(imp.mapping)}
            refusalWithoutApi={surface.refusalWithoutApi}
            onBack={() => {
              setAt("columns");
            }}
            onDownload={imp.downloadRowsToFix}
            unchecked={imp.unchecked}
            decisions={imp.decisions}
            onDecide={imp.decide}
            onDecideAll={imp.decideAll}
            onSeedDecisions={imp.seedDecisions}
            fixes={imp.fixes}
            onFix={imp.fixCell}
            onRecheck={imp.runCheck}
            rechecking={busy}
            onConfirm={(options) => void imp.runImport(options)}
            confirming={busy}
            error={imp.error}
          />
        )}

        {done && imp.result && (
          <ImportOutcome
            surface={surface}
            filename={file?.name ?? "the file"}
            result={imp.result}
            onDownload={imp.downloadNotImported}
            onAnother={startAgain}
            onRetry={() => {
              if (imp.retryNotImported()) setAt("checking");
            }}
          />
        )}
      </PageBody>
    </>
  );
}

type Progress = { label: string; done: number; total: number };

/** The first check of a file, on a page of its own. Runs once, as it arrives. */
function FirstCheck({
  run,
  onDone,
  progress,
  rows,
}: {
  run: () => Promise<boolean>;
  onDone: (ok: boolean) => void;
  progress: Progress | null;
  rows: number;
}) {
  const started = useRef(false);
  useEffect(() => {
    /* A second run would leave a second batch behind it. */
    if (started.current) return;
    started.current = true;
    void run().then(onDone);
  }, [run, onDone]);
  return <LongWork title={`Checking ${rowsWord(rows)}`} progress={progress} />;
}

/** Large files go up in parts, so past the first there is a bar to watch. */
function LongWork({
  title,
  progress,
}: {
  title: string;
  progress: Progress | null;
}) {
  return (
    <div className="flex flex-col items-center gap-6 py-16">
      <Working title={title} />
      {progress && progress.done > 0 && (
        <ProgressMeter
          className="max-w-72"
          value={progress.done}
          max={Math.max(1, progress.total)}
          size="sm"
        />
      )}
    </div>
  );
}
