"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive } from "lucide-react";
import {
  ConfirmDialog,
  RowActions,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { StatusLine } from "@/components/ui/ledger";
import { ProjectDot } from "@/components/projects/glyphs";
import type { ProjectRollupRow } from "@/lib/projects/programs";
import { TASK, count } from "@/lib/projects/terms";
import type { Project } from "@/lib/projects/types";
import type { People } from "@/lib/store/project-session";
import { useProjectActions } from "@/lib/store/projects";

/** Only from `sm` up: on a phone a row is its name with one line under it. */
const SM = "hidden sm:table-cell";
const MD = "hidden md:table-cell";

/**
 * Projects, one to a row: My projects, a program's own, and the ones in no
 * program, so a project looks the same wherever it is listed. The whole row
 * opens it.
 *
 * `rollup` is how far each one has got, where the page has asked for it. With it
 * the row says what is done and what is late; without it, what is left.
 *
 * The menu's one item, Archive, is offered only when the API says the person may
 * manage the project.
 */
export function ProjectTable({
  projects,
  people,
  rollup,
  showProgram = false,
  caption = "Projects",
}: {
  projects: readonly Project[];
  people: People;
  rollup?: ReadonlyMap<string, ProjectRollupRow> | undefined;
  /** Names the program a project sits in, for a list that mixes them. */
  showProgram?: boolean;
  caption?: string;
}) {
  const [asking, setAsking] = useState<Project | null>(null);
  const menu = projects.some(canArchive);
  const programs = showProgram && projects.some((p) => p.programName);
  return (
    <>
      <TableWrap caption={caption}>
        <THead>
          <TH>Project</TH>
          {programs && <TH className={MD}>Program</TH>}
          <TH className={SM}>Lead</TH>
          {rollup ? (
            <>
              <TH className={SM}>Done</TH>
              <TH className={SM}>
                <span className="sr-only">Late</span>
              </TH>
            </>
          ) : (
            <TH align="right" className={SM}>
              {TASK.Many} left
            </TH>
          )}
          {menu && (
            <TH className="w-12">
              <span className="sr-only">More</span>
            </TH>
          )}
        </THead>
        <TBody>
          {projects.map((project) => (
            <Row
              key={project.id}
              project={project}
              leadName={
                people.byId.get(project.leadId)?.name ??
                project.leadName ??
                people.nameOf(project.leadId)
              }
              row={rollup?.get(project.id)}
              counted={rollup !== undefined}
              program={programs}
              menu={menu}
              onArchive={() => setAsking(project)}
            />
          ))}
        </TBody>
      </TableWrap>
      <ArchiveProject project={asking} onClose={() => setAsking(null)} />
    </>
  );
}

const canArchive = (project: Project) =>
  project.canManage === true && project.archived !== true;

function Row({
  project,
  leadName,
  row,
  counted,
  program,
  menu,
  onArchive,
}: {
  project: Project;
  leadName: string;
  row: ProjectRollupRow | undefined;
  counted: boolean;
  program: boolean;
  menu: boolean;
  onArchive: () => void;
}) {
  const router = useRouter();
  const href = `/projects/${project.id}`;
  const left = row ? row.open : project.openIssueCount;
  const late = row && row.overdue > 0 && (
    <StatusLine tone="waiting">{row.overdue} late</StatusLine>
  );
  return (
    <TR interactive onClick={rowClick(() => router.push(href))}>
      <TD className="w-full max-w-0">
        <span className="flex min-w-0 items-center gap-2.5">
          <ProjectDot color={project.color} />
          <Link
            href={href}
            className="min-w-0 truncate font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
          >
            {project.name}
          </Link>
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 pl-4.5 text-meta text-muted sm:hidden">
          <span>{leadName}</span>
          {left !== null && left > 0 && <span>{count(left, "task")} left</span>}
          {late}
        </span>
      </TD>
      {program && (
        <TD className={`${MD} whitespace-nowrap text-muted`}>
          {project.programName ?? ""}
        </TD>
      )}
      <TD className={`${SM} whitespace-nowrap`}>{leadName}</TD>
      {counted ? (
        <>
          <TD className={`${SM} whitespace-nowrap`}>
            {row && row.total > 0 && (
              <Share done={row.byCategory.DONE} total={row.total} />
            )}
          </TD>
          <TD className={SM}>{late}</TD>
        </>
      ) : (
        <TD align="right" className={`${SM} tabular`}>
          {left === null || left === 0 ? "" : left}
        </TD>
      )}
      {menu && (
        <TD className="w-12 py-1.5" onClick={(e) => e.stopPropagation()}>
          <RowActions
            label={`More actions for ${project.name}`}
            items={[
              {
                label: "Archive project",
                icon: <Archive aria-hidden="true" />,
                onSelect: onArchive,
                available: canArchive(project),
              },
            ]}
          />
        </TD>
      )}
    </TR>
  );
}

/** "8 of 12" with a hair of a bar. The words say it; the bar is for scanning. */
function Share({ done, total }: { done: number; total: number }) {
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="h-1 w-16 overflow-hidden rounded-full bg-sunken"
      >
        <span
          className="block h-full rounded-full bg-check"
          style={{ width: `${String(Math.round((done / total) * 100))}%` }}
        />
      </span>
      <span className="tabular text-muted">
        {done} of {total}
      </span>
    </span>
  );
}

/** Asked first, because it takes the project off everybody's lists. */
function ArchiveProject({
  project,
  onClose,
}: {
  project: Project | null;
  onClose: () => void;
}) {
  /* The name stays while the question fades out. */
  const [shown, setShown] = useState<Project | null>(project);
  if (project && project !== shown) setShown(project);
  const actions = useProjectActions(shown?.id ?? "");
  const [busy, setBusy] = useState(false);

  /* Nothing is said when it works: the row goes. */
  async function archive() {
    setBusy(true);
    await actions.archiveProject(true);
    setBusy(false);
    onClose();
  }

  return (
    <ConfirmDialog
      open={project !== null}
      onClose={onClose}
      onConfirm={() => void archive()}
      title={`Archive ${shown?.name ?? "this project"}?`}
      body={`It leaves everybody's lists and moves to the Archive with its ${TASK.many}. You can restore it.`}
      confirmLabel="Archive project"
      tone="primary"
      loading={busy}
    />
  );
}
