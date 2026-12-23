"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  Field,
  Input,
  LedgerSection,
  Skeleton,
} from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import type { RetentionReport } from "@/lib/hiring/comms/model";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import { useRetention } from "@/lib/hiring/pipeline/use-comms";
import { usePipelineGateway } from "@/lib/hiring/pipeline/use-pipeline";
import { formatDateShort } from "@/lib/time";
import { HiringSettingsShell } from "../settings-shell";

/**
 * How long rejected and withdrawn candidates are kept.
 *
 * ## The default is to keep, and the number is not ours to choose
 *
 * Nothing is deleted for a company that has not set a period, and none is suggested. How
 * long a company may keep a rejected applicant's CV and contact details is a
 * data-protection question for it and its advisers.
 *
 * ## A week to change your mind
 *
 * Setting a period on a company with years of rejections would otherwise delete them that
 * night. So nothing is deleted until a week after the period is set or changed, and the
 * page says how many are due before that day arrives.
 */

const day = (iso: string): string =>
  formatDateShort(`${iso.slice(0, 10)}T00:00:00Z`, "UTC");

const inMonths = (n: number): string =>
  `${String(n)} ${n === 1 ? "month" : "months"}`;

const people = (n: number): string =>
  n === 0
    ? "Nobody"
    : `${n.toLocaleString("en-NG")} ${n === 1 ? "person" : "people"}`;

const MODE_NOTE: Record<RetentionReport["mode"], string | null> = {
  delete: null,
  report:
    "This deployment only reports what it would delete. It does not delete anybody yet.",
  off: "Deletion is switched off on this deployment, so nobody is deleted whatever the period says.",
};

export function RetentionScreen() {
  return (
    <HiringSettingsShell title="How long candidates are kept">
      <Retention />
    </HiringSettingsShell>
  );
}

function Retention() {
  const gateway = usePipelineGateway();
  const retention = useRetention();
  const [typed, setTyped] = useState<string | null>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const report = retention.data;
  const text = typed ?? (report?.months != null ? String(report.months) : "");
  const months = text.trim() === "" ? null : Number(text);
  const valid =
    months !== null && Number.isInteger(months) && months >= 1 && months <= 120;
  const changed = report !== null && months !== report.months;

  async function save(next: number | null) {
    setBusy(true);
    setRefused(null);
    try {
      await gateway.retention.set(next);
      setTyped(null);
      setAsking(null);
      retention.reload();
    } catch (error) {
      setRefused(sentenceOf(error));
      setAsking(null);
    } finally {
      setBusy(false);
    }
  }

  if (retention.loading) return <Skeleton className="h-40 w-full" />;
  if (retention.error || !report)
    return (
      <LoadFailure
        subject="how long candidates are kept"
        error={retention.error}
        onRetry={retention.reload}
        missingMeans="module"
      />
    );

  return (
    <>
      <LedgerSection title="Rejected and withdrawn candidates">
        <div className="flex flex-col gap-4 text-body-sm text-body">
          <p>
            {report.months === null
              ? "By default they are kept, and nobody is deleted. How long is right is a decision for your company and its legal advice, so none is suggested."
              : `Rejected and withdrawn candidates are deleted ${inMonths(report.months)} after the last change to their application.`}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field
              label="Months to keep them"
              help="A whole number from 1 to 120. Leave it empty to keep them."
              className="w-44"
              {...(typed !== null && text.trim() !== "" && !valid
                ? { error: "A whole number of months, 1 to 120." }
                : {})}
            >
              <Input
                inputMode="numeric"
                value={text}
                placeholder="Keep them"
                onChange={(event) => setTyped(event.target.value)}
              />
            </Field>
            {(changed || report.months === null) && (
              <Button
                variant="accent"
                disabled={!changed || !valid || busy}
                onClick={() => months !== null && setAsking(months)}
              >
                Set this period
              </Button>
            )}
            {report.months !== null && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void save(null)}
              >
                Keep everybody
              </Button>
            )}
          </div>
          {refused && (
            <p role="alert" className="font-medium text-ink">
              {refused}
            </p>
          )}

          {report.purgeFrom && (
            <p>
              {report.purgeActive
                ? `The week to change your mind ended on ${day(report.purgeFrom)}.`
                : `Nothing is deleted before ${day(report.purgeFrom)}, a week after the period was set (${String(report.graceDays)} days).`}
            </p>
          )}
          {report.months !== null && (
            <p>
              {people(report.due.candidates)}{" "}
              {report.due.candidates > 1 ? "are" : "is"} due to be deleted now,
              and {people(report.dueWithin30Days.candidates).toLowerCase()}{" "}
              within 30 days.
              {report.heldInTalentPool > 0 &&
                ` ${people(report.heldInTalentPool)} in the talent pool ${report.heldInTalentPool === 1 ? "is" : "are"} kept.`}
            </p>
          )}
          {report.months !== null && MODE_NOTE[report.mode] && (
            <p>{MODE_NOTE[report.mode]}</p>
          )}
        </div>
      </LedgerSection>

      <div className="grid gap-8 border-t border-line pt-6 text-body-sm text-body sm:grid-cols-2">
        <section>
          <h2 className="font-medium text-ink">Deleted, for good</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            <li>Their applications, interviews and scorecards</li>
            <li>Offers that were not accepted</li>
            <li>Emails sent to them, and their tags</li>
            <li>Their CV, their answers and their consent records</li>
          </ul>
        </section>
        <section>
          <h2 className="font-medium text-ink">Never deleted this way</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            <li>Anybody still in the process, or with an offer out</li>
            <li>Anybody who was hired</li>
            <li>Anybody you have kept in the talent pool</li>
            <li>Applications nobody has looked at yet</li>
          </ul>
        </section>
      </div>

      <ConfirmDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={
          asking === null
            ? "Set the period?"
            : `Delete rejected candidates after ${inMonths(asking)}?`
        }
        body="From a week from now, rejected and withdrawn candidates whose last change is older than that are deleted for good, a few at a time. Nobody in the process, hired or in the talent pool is touched. You can change it or clear it any time, and nothing is deleted in the first week."
        confirmLabel="Set this period"
        loading={busy}
        onConfirm={() => asking !== null && void save(asking)}
      />
    </>
  );
}
