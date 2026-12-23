"use client";

import { useEffect, useState } from "react";
import {
  Button,
  LEDGER_TABLE,
  LedgerSection,
  Modal,
  Skeleton,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import type { ApiImportBatch, ApiImportBatchDetail } from "@/lib/api/imports";
import { useImportHistory } from "@/lib/store/imports";
import { useOrgTimezone } from "@/lib/store/session";
import { useOpenSession } from "@/lib/use-open-session";
import { formatDateShort } from "@/lib/time";
import { rowsWord } from "./questions";

/**
 * One line for a file somebody checked and did not finish, however many times it was checked.
 *
 * Every check leaves a batch behind it, and putting a file right is several checks. Only the latest is
 * worth carrying on with, and none of them is once a later one went in. One that cannot be picked up
 * again wrote nothing and leads nowhere, so it is not listed.
 */
export const worthListing = (
  rows: readonly ApiImportBatch[],
): ApiImportBatch[] => {
  const seen = new Set<string>();
  return rows.filter((batch) => {
    const again = seen.has(batch.filename);
    seen.add(batch.filename);
    return batch.status !== "VALIDATED" || (batch.resumable && !again);
  });
};

const outcomeOf = (batch: ApiImportBatch): string =>
  batch.status === "VALIDATED"
    ? "Not finished"
    : [
        batch.created > 0 && `${batch.created.toLocaleString("en-NG")} added`,
        batch.updated > 0 && `${batch.updated.toLocaleString("en-NG")} updated`,
        batch.failed > 0 && `${batch.failed.toLocaleString("en-NG")} left out`,
      ]
        .filter(Boolean)
        .join(", ") || batch.summary;

/**
 * Imports before this one.
 *
 * One that stopped short and kept its rows is carried on with from here. One that did not is read:
 * which rows were left out and why. A finished one is a line. Nothing is drawn for a company that has
 * never imported.
 */
export function EarlierImports({
  kind,
  onResume,
  onChooseFile,
}: {
  kind: string;
  onResume: (batchId: string) => Promise<boolean>;
  onChooseFile: () => void;
}) {
  const timeZone = useOrgTimezone();
  const history = useImportHistory(kind, 25);
  const [resuming, setResuming] = useState<string | null>(null);
  const [reading, setReading] = useState<ApiImportBatch | null>(null);
  const rows = worthListing(history.rows).slice(0, 5);
  if (rows.length === 0) return null;

  return (
    <LedgerSection title="Earlier imports">
      <TableWrap className={LEDGER_TABLE} caption="Earlier imports">
        <THead>
          <TH>File</TH>
          <TH>Result</TH>
          <TH className="w-0">
            <span className="sr-only">Open</span>
          </TH>
        </THead>
        <TBody>
          {rows.map((batch) => {
            const open = batch.resumable
              ? () => {
                  setResuming(batch.id);
                  void onResume(batch.id).finally(() => {
                    setResuming(null);
                  });
                }
              : batch.failed > 0
                ? () => {
                    setReading(batch);
                  }
                : null;
            return (
              <TR
                key={batch.id}
                interactive={open !== null}
                {...(open && resuming === null
                  ? { onClick: rowClick(open) }
                  : {})}
              >
                <TDPrimary
                  title={batch.filename}
                  subtitle={
                    <>
                      {formatDateShort(batch.createdAt, timeZone)}
                      <span className="max-sm:hidden"> · {batch.by}</span>
                    </>
                  }
                />
                <TD>{outcomeOf(batch)}</TD>
                <TD align="right">
                  {open && (
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={resuming === batch.id}
                      disabled={resuming !== null}
                      onClick={open}
                    >
                      {batch.resumable ? "Carry on" : "See why"}
                    </Button>
                  )}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </TableWrap>
      <ReportDialog
        batch={reading}
        onClose={() => {
          setReading(null);
        }}
        load={history.getDetail}
        onChooseFile={onChooseFile}
      />
    </LedgerSection>
  );
}

function ReportDialog({
  batch,
  ...rest
}: {
  batch: ApiImportBatch | null;
  onClose: () => void;
  load: (batchId: string) => Promise<ApiImportBatchDetail>;
  onChooseFile: () => void;
}) {
  const session = useOpenSession(batch !== null);
  /* Held while the window closes, so it does not empty on the way out. */
  const [shown, setShown] = useState(batch);
  if (batch && batch !== shown) setShown(batch);
  if (!shown) return null;
  return <Report key={session} open={batch !== null} batch={shown} {...rest} />;
}

function Report({
  open,
  batch,
  onClose,
  load,
  onChooseFile,
}: {
  open: boolean;
  batch: ApiImportBatch;
  onClose: () => void;
  load: (batchId: string) => Promise<ApiImportBatchDetail>;
  onChooseFile: () => void;
}) {
  const [detail, setDetail] = useState<ApiImportBatchDetail | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    load(batch.id)
      .then((answer) => {
        if (live) setDetail(answer);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [batch.id, load]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={batch.filename}
      description={`${rowsWord(batch.failed)} left out`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="accent"
            onClick={() => {
              onClose();
              onChooseFile();
            }}
          >
            Choose the file again
          </Button>
        </>
      }
    >
      {failed ? (
        <p className="text-body-sm text-muted">
          This did not load. Close it and open it again.
        </p>
      ) : detail === null ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <span className="sr-only">Loading what was left out</span>
        </div>
      ) : (
        <ul className="border-t border-line">
          {detail.rows.map((row) => (
            <li
              key={row.row}
              className="border-b border-line py-3 text-body-sm"
            >
              <p className="flex justify-between gap-4 font-medium text-ink">
                <span>{row.name ?? row.employeeNo ?? "No name"}</span>
                <span className="shrink-0 font-normal tabular-nums text-muted">
                  Row {row.row}
                </span>
              </p>
              {[...row.errors, ...row.warnings].map((issue, index) => (
                <p key={index} className="text-muted">
                  {issue.problem}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
