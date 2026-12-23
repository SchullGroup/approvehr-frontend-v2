"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ButtonLink, Disclosure, TextLink } from "@/components/ui";
import { StatusLine } from "@/components/ui/ledger";
import { readableDates } from "@/lib/time";
import type {
  CompanyReport,
  NamedLine,
  ReportAxis,
  ReportFinding,
} from "@/lib/api/company-report";

/**
 * The Overview tab: findings, what is working, what to do, and how this was
 * worked out.
 *
 * The three axes are the fixed order and the only encoding. Position and plain
 * words carry them: each finding sits under its axis heading, and its status is
 * written as muted text. There are no coloured pills and no hue that follows an
 * axis (OWI's report uses three; this one deliberately does not), and the one
 * ochre dot is reserved for a finding that blocks something.
 */

const AXES: { id: ReportAxis; label: string }[] = [
  { id: "results", label: "Results" },
  { id: "process", label: "Process" },
  { id: "fairness", label: "Fairness" },
];

export function Overview({ report }: { report: CompanyReport }) {
  return (
    <div className="flex flex-col gap-10 pt-4">
      {report.actions.length > 0 && <Actions actions={report.actions} />}
      <Findings report={report} />
      {report.strengths && report.strengths.length > 0 && (
        <Strengths strengths={report.strengths} />
      )}
      <Method />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

export function Findings({
  report,
  print = false,
}: {
  report: CompanyReport;
  /** On paper: no links to act, which lead nowhere from a sheet of paper. */
  print?: boolean;
}) {
  if (report.findings.length === 0) {
    return <p className="py-4 text-muted">Nothing to look at.</p>;
  }
  return (
    <section aria-label="Findings" className="flex flex-col gap-10">
      {AXES.map((axis) => {
        const findings = report.findings.filter((f) => f.axis === axis.id);
        if (findings.length === 0) return null;
        return (
          <section key={axis.id} aria-label={axis.label}>
            <h2 className="border-b border-line pb-2.5 text-body-sm font-semibold text-ink">
              {axis.label}
            </h2>
            <div className="divide-y divide-line">
              {findings.map((finding) => (
                <FindingBlock
                  key={finding.id}
                  finding={finding}
                  print={print}
                />
              ))}
            </div>
          </section>
        );
      })}
    </section>
  );
}

/**
 * One finding: a sentence with its figure, then the evidence, then what follows
 * if nothing changes (only where a rule of the system backs it), then where to
 * act on it as a plain link.
 *
 * Status is muted text, with a single ochre dot when something is blocked. There
 * is no probability or impact: nothing here has a basis for one.
 */
function FindingBlock({
  finding,
  print,
}: {
  finding: ReportFinding;
  print: boolean;
}) {
  return (
    <article className="flex flex-wrap items-start justify-between gap-x-10 gap-y-3 py-5">
      <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1.5">
        <h3 className="font-medium text-ink">{finding.title}</h3>
        {finding.ifNothingChanges && (
          <p className="text-body-sm text-body">{finding.ifNothingChanges}</p>
        )}
        {finding.lines && finding.lines.length > 0 && (
          <NamedLines lines={finding.lines} />
        )}
        {[...finding.evidence, ...(finding.caveats ?? [])].length > 0 && (
          <ul className="flex flex-col gap-0.5 text-body-sm text-muted">
            {[...finding.evidence, ...(finding.caveats ?? [])].map((line) => (
              <li key={line}>{readableDates(line)}</li>
            ))}
          </ul>
        )}
        <StatusLine
          tone={finding.status === "blocks" ? "waiting" : "quiet"}
          className="mt-0.5"
        >
          {finding.statusLabel}
        </StatusLine>
      </div>
      {finding.act && !print && (
        <ButtonLink href={finding.act.href} variant="outline" size="sm">
          {finding.act.label}
        </ButtonLink>
      )}
    </article>
  );
}

/**
 * The named lines of F10 and F11, grouped by department.
 *
 * Sorted by the server by department and then name, and drawn in that order:
 * never by score, and never as one list for the company. Each person carries
 * the one sentence that is the basis for their being here, and the name links to
 * their history so the basis can be checked.
 */
function NamedLines({ lines }: { lines: NamedLine[] }) {
  const groups = new Map<string, NamedLine[]>();
  for (const line of lines) {
    groups.set(line.department, [...(groups.get(line.department) ?? []), line]);
  }
  return (
    <div className="mt-1 flex flex-col gap-3">
      {[...groups.entries()].map(([department, people]) => (
        <div key={department} className="flex flex-col gap-1">
          <p className="text-body-sm font-medium text-ink">{department}</p>
          <ul className="flex flex-col gap-1">
            {people.map((line) => (
              <li
                key={`${line.employeeId}|${line.basis}`}
                className="text-body-sm text-body"
              >
                <TextLink href={`/performance/history/${line.employeeId}`}>
                  {line.name}
                </TextLink>
                <span className="text-muted"> {readableDates(line.basis)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

export function Strengths({
  strengths,
}: {
  strengths: NonNullable<CompanyReport["strengths"]>;
}) {
  return (
    <section aria-label="What is working">
      <h2 className="border-b border-line pb-2.5 text-body-sm font-semibold text-ink">
        What is working
      </h2>
      <div className="divide-y divide-line">
        {strengths.map((strength) => (
          <div key={strength.id} className="flex flex-col gap-0.5 py-3.5">
            <p className="font-medium text-ink">{strength.title}</p>
            <p className="text-body-sm text-muted">
              {readableDates(strength.evidence)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Up to five buttons, blockers first.
 *
 * The server has already left out anything this person may not do, so every
 * button here works. The first is the primary; the rest are secondary.
 */
function Actions({ actions }: { actions: CompanyReport["actions"] }) {
  return (
    <section aria-label="Priority actions">
      <h2 className="border-b border-line pb-2.5 text-body-sm font-semibold text-ink">
        Do these first
      </h2>
      <ul className="divide-y divide-line">
        {actions.map((action) => (
          <li key={action.id}>
            <Link
              href={action.href}
              className="group flex items-center justify-between gap-4 py-3.5 font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent-text"
            >
              <span className="underline-offset-4 group-hover:underline">
                {action.label}
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * How this was worked out, and what it does not do.
 *
 * Closed by default: it is reference, and the headline already says it is
 * worked out by fixed rules. It is here so the claim can be checked rather than
 * taken on trust. It says what is left out and why, because a report that does
 * not say what it cannot see invites being read as if it could.
 */
function Method() {
  return (
    <Disclosure title="Method and privacy" level={2}>
      <MethodText />
    </Disclosure>
  );
}

/** The method and privacy copy, on screen behind a disclosure and printed in full. */
export function MethodText() {
  return (
    <div className="flex max-w-3xl flex-col gap-3 text-body-sm text-body">
      <p>
        <span className="font-medium text-ink">What this is.</span> A count of
        what is on record in ApproveHR for the period shown, worked out by fixed
        rules. No model writes any of it. It cannot see anything that was never
        recorded.
      </p>
      <p>
        <span className="font-medium text-ink">What it leaves out.</span> Groups
        of fewer than five people are never averaged or compared, and where
        leaving one out would let another be worked out, that one is left out
        too. Religion and state of origin are not checked. The report lists what
        it did not measure.
      </p>
      <p>
        <span className="font-medium text-ink">Scores.</span> While a period has
        not been published, scores can still move. Scores are not adjusted for
        how each manager rates, which is a question the Fairness check looks at.
      </p>
      <p>
        <span className="font-medium text-ink">Names.</span> Names appear only
        on the two lists that say why a person is there, and in each
        department&apos;s side panel, and only for people who can already open
        the register. No review answers, comments or quotes appear anywhere in
        this report.
      </p>
      <p className="font-medium text-ink">Use it as a guide, not a verdict.</p>
    </div>
  );
}
