"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { StatusLine } from "@/components/ui/ledger";
import { ProgramDot } from "@/components/projects/program-parts";
import type { Program } from "@/lib/projects/programs";
import {
  PROGRAM,
  PROJECT,
  TASK,
  UNASSIGNED,
  UNASSIGNED_ID,
  count,
} from "@/lib/projects/terms";

const SM = "hidden sm:table-cell";

export type LooseProjects = {
  projects: number;
  open: number | null;
  overdue: number | null;
};

/**
 * Programs, one to a row, and the projects in none as the last row. The same on
 * the Programs page and on the Overview. The whole row opens it.
 *
 * What is left and what is late are of the work the person reading can open.
 */
export function ProgramTable({
  programs,
  lateOf,
  loose,
}: {
  programs: readonly Program[];
  lateOf: ReadonlyMap<string, number>;
  /** The projects in no program, for the people who can put them in one. */
  loose?: LooseProjects | null;
}) {
  return (
    <TableWrap caption={PROGRAM.Many}>
      <THead>
        <TH>{PROGRAM.One}</TH>
        <TH className={SM}>Lead</TH>
        <TH align="right" className={SM}>
          {PROJECT.Many}
        </TH>
        <TH align="right" className={SM}>
          {TASK.Many} left
        </TH>
        <TH className={SM}>
          <span className="sr-only">Late</span>
        </TH>
      </THead>
      <TBody>
        {programs.map((program) => (
          <Row
            key={program.id}
            href={`/projects/programs/${program.id}`}
            name={program.name}
            color={program.color}
            lead={program.leadName}
            projects={program.projectCount}
            open={program.openTaskCount}
            late={lateOf.get(program.id) ?? 0}
          />
        ))}
        {loose && loose.projects > 0 && (
          <Row
            href={`/projects/programs/${UNASSIGNED_ID}`}
            name={UNASSIGNED}
            color={null}
            lead={null}
            projects={loose.projects}
            open={loose.open}
            late={loose.overdue ?? 0}
          />
        )}
      </TBody>
    </TableWrap>
  );
}

function Row({
  href,
  name,
  color,
  lead,
  projects,
  open,
  late,
}: {
  href: string;
  name: string;
  color: string | null;
  lead: string | null;
  projects: number;
  open: number | null;
  late: number;
}) {
  const router = useRouter();
  const lateLine = late > 0 && (
    <StatusLine tone="waiting">{late} late</StatusLine>
  );
  return (
    <TR interactive onClick={rowClick(() => router.push(href))}>
      <TD className="w-full max-w-0">
        <span className="flex min-w-0 items-center gap-2.5">
          {color ? (
            <ProgramDot color={color} className="size-2" />
          ) : (
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full border border-line-strong"
            />
          )}
          <Link
            href={href}
            className="min-w-0 truncate font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
          >
            {name}
          </Link>
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 pl-4.5 text-meta text-muted sm:hidden">
          <span>{count(projects, "project")}</span>
          {open !== null && open > 0 && <span>{count(open, "task")} left</span>}
          {lateLine}
        </span>
      </TD>
      <TD className={`${SM} whitespace-nowrap`}>{lead ?? ""}</TD>
      <TD align="right" className={`${SM} tabular`}>
        {projects === 0 ? "" : projects}
      </TD>
      <TD align="right" className={`${SM} tabular`}>
        {open === null || open === 0 ? "" : open}
      </TD>
      <TD className={SM}>{lateLine}</TD>
    </TR>
  );
}
