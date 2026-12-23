"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  ChevronRight,
  EyeOff,
  GripVertical,
  UserRound,
} from "lucide-react";
import { RowActions, rowClick } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ChartNode, ChartPerson } from "./model";

/**
 * The company by department: one list, a line for each department and a line for each person in it.
 *
 * ## A list and not a stack of cards
 *
 * It used to be a card per department holding a card per person, with a sub-department as a card
 * inside a card. Three departments deep that is six borders between the reader and a name. The
 * tree is the indent now, and the columns line up all the way down whatever the depth.
 *
 * ## The whole line does the one thing
 *
 * A department's line opens and closes it; a person's line opens their record. The button and the
 * link inside are what the keyboard and a screen reader use. For a reader who may not open records
 * a person is a name and not a link.
 *
 * ## Arranging adds to the lines, and changes nothing else about them
 *
 * A handle to drag by, and a menu that does the same without a mouse. Both are absent for a reader
 * who may not make the change: `canStructure` is the shape of the company, `canMovePeople` is who
 * sits where, and the API draws the same line.
 */

/** How many people one department shows before it says how many more there are. */
const SHOWN_AT_ONCE = 25;

/** The people with no department have a line of their own, and an id nothing in the company can have. */
const UNPLACED_ID = "unplaced";

export type Picking =
  | { kind: "person"; person: ChartPerson }
  | { kind: "department"; node: ChartNode }
  | { kind: "head"; node: ChartNode }
  | { kind: "hide"; node: ChartNode };

export type TreeActs = {
  arranging: boolean;
  canStructure: boolean;
  canMovePeople: boolean;
  /** What is being saved right now: a person's id or a department's. */
  busy: string | null;
  dragOver: string | null;
  dragging: string | null;
  onDragStart: (
    id: string,
    kind: string,
  ) => (event: React.PointerEvent<HTMLElement>) => void;
  isOpen: (id: string) => boolean;
  onToggle: (id: string) => void;
  showsAll: (id: string) => boolean;
  onShowAll: (id: string) => void;
  onPick: (picking: Picking) => void;
  /** Whether the reader may open this person's record. */
  opens: (id: string) => boolean;
};

const people = (count: number): string =>
  `${count.toLocaleString()} ${count === 1 ? "person" : "people"}`;

/* The indent is the tree, so it is worth more on a wide screen than on a phone. */
const indent = (depth: number) => ({
  paddingLeft: `calc(${String(depth)} * var(--tree-step))`,
});

export function DepartmentTree({
  nodes,
  unplaced,
  acts,
}: {
  nodes: readonly ChartNode[];
  unplaced: readonly ChartPerson[];
  acts: TreeActs;
}) {
  return (
    <ul
      aria-label="The company by department"
      className="border-t border-line [--tree-step:1.25rem] sm:[--tree-step:1.75rem]"
    >
      {nodes.map((node) => (
        <DepartmentItem
          key={node.department.id}
          node={node}
          depth={0}
          acts={acts}
        />
      ))}
      {unplaced.length > 0 && <Unplaced people={unplaced} acts={acts} />}
    </ul>
  );
}

function DepartmentItem({
  node,
  depth,
  acts,
}: {
  node: ChartNode;
  depth: number;
  acts: TreeActs;
}) {
  const { department } = node;
  const { id, name } = department;
  const holds = node.people.length + node.children.length > 0;
  const open = holds && acts.isOpen(id);
  const editing = acts.arranging && acts.canStructure;

  return (
    <li
      data-drop-id={id}
      className={cn(
        "transition-colors",
        acts.dragOver === id && "bg-accent-soft",
        acts.dragging === id && "opacity-50",
      )}
    >
      <GroupLine
        id={id}
        name={name}
        note={department.costCentre}
        depth={depth}
        led={department.headName ? `Led by ${department.headName}` : "No head"}
        count={department.totalEmployees}
        open={open}
        holds={holds}
        acts={acts}
        handle={editing}
        menu={
          editing && (
            <RowActions
              label={`More for ${name}`}
              items={[
                {
                  label: "Choose who leads it",
                  icon: <UserRound />,
                  onSelect: () => acts.onPick({ kind: "head", node }),
                },
                {
                  label: "Move it",
                  icon: <ArrowRightLeft />,
                  onSelect: () => acts.onPick({ kind: "department", node }),
                },
                "separator",
                {
                  label: "Hide it",
                  icon: <EyeOff />,
                  disabled: acts.busy === id,
                  onSelect: () => acts.onPick({ kind: "hide", node }),
                },
              ]}
            />
          )
        }
      />
      {open && (
        <ul id={`in-${id}`} aria-label={`In ${name}`}>
          <PeopleLines
            groupId={id}
            groupName={name}
            ledBy={department.headName}
            people={node.people}
            depth={depth + 1}
            acts={acts}
          />
          {node.children.map((child) => (
            <DepartmentItem
              key={child.department.id}
              node={child}
              depth={depth + 1}
              acts={acts}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function Unplaced({
  people: rows,
  acts,
}: {
  people: readonly ChartPerson[];
  acts: TreeActs;
}) {
  const open = acts.isOpen(UNPLACED_ID);
  return (
    <li>
      <GroupLine
        id={UNPLACED_ID}
        name="Not in a department"
        depth={0}
        count={rows.length}
        open={open}
        holds
        acts={acts}
        handle={false}
      />
      {open && (
        <ul id={`in-${UNPLACED_ID}`} aria-label="Not in a department">
          <PeopleLines
            groupId={UNPLACED_ID}
            groupName={null}
            ledBy={null}
            people={rows}
            depth={1}
            acts={acts}
          />
        </ul>
      )}
    </li>
  );
}

/** The line that names a group: a department, or the people who are in none. */
function GroupLine({
  id,
  name,
  note = null,
  depth,
  led,
  count,
  open,
  holds,
  acts,
  handle,
  menu,
}: {
  id: string;
  name: string;
  /** The cost centre, where the company uses them. */
  note?: string | null;
  depth: number;
  led?: string;
  count: number;
  open: boolean;
  /** There is something inside to open. */
  holds: boolean;
  acts: TreeActs;
  handle: boolean;
  menu?: React.ReactNode;
}) {
  const words = (
    <>
      <span className="font-semibold text-ink">{name}</span>
      {note !== null && note !== "" && (
        <span className="ml-2 text-muted">{note}</span>
      )}
    </>
  );
  return (
    <div
      className={cn(
        "flex min-h-12 items-center gap-x-4 border-b border-line py-2 text-body-sm transition-colors",
        holds && "cursor-pointer hover:bg-canvas",
      )}
      {...(holds
        ? { onClick: rowClick<HTMLDivElement>(() => acts.onToggle(id)) }
        : {})}
    >
      <NameCell depth={depth}>
        {handle && (
          <Handle
            label={`Move ${name}`}
            onPointerDown={acts.onDragStart(id, "department")}
          />
        )}
        {holds ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`in-${id}`}
            onClick={() => acts.onToggle(id)}
            className="flex min-w-0 items-start gap-1.5 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
          >
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "mt-0.5 size-4 shrink-0 text-muted transition-transform duration-150",
                open && "rotate-90",
              )}
            />
            <span className="min-w-0">{words}</span>
          </button>
        ) : (
          <p className="min-w-0 pl-5.5">{words}</p>
        )}
      </NameCell>
      <p className="hidden min-w-0 flex-[4_1_0%] truncate text-muted sm:block">
        {led}
      </p>
      <p className="shrink-0 text-right tabular-nums text-muted sm:flex-[4_1_0%]">
        {people(count)}
      </p>
      {menu}
      {acts.arranging && !menu && <NoMenu />}
    </div>
  );
}

function PeopleLines({
  groupId,
  groupName,
  ledBy,
  people: rows,
  depth,
  acts,
}: {
  groupId: string;
  /** Null for the people who are in no department. */
  groupName: string | null;
  ledBy: string | null;
  people: readonly ChartPerson[];
  depth: number;
  acts: TreeActs;
}) {
  const shown = acts.showsAll(groupId) ? rows : rows.slice(0, SHOWN_AT_ONCE);
  return (
    <>
      {shown.map((person) => (
        <PersonLine
          key={person.id}
          person={person}
          ledBy={ledBy}
          depth={depth}
          acts={acts}
        />
      ))}
      {shown.length < rows.length && (
        <li className="border-b border-line py-2.5" style={indent(depth)}>
          <button
            type="button"
            onClick={() => acts.onShowAll(groupId)}
            className="ml-5.5 rounded-sm text-body-sm font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
          >
            Show all {rows.length.toLocaleString()}
            {groupName !== null && <> in {groupName}</>}
          </button>
        </li>
      )}
    </>
  );
}

function PersonLine({
  person,
  ledBy,
  depth,
  acts,
}: {
  person: ChartPerson;
  /** Who leads the department, named on its own line. Reporting to them is not said again. */
  ledBy: string | null;
  depth: number;
  acts: TreeActs;
}) {
  const router = useRouter();
  const href = `/people/${person.id}`;
  const editing = acts.arranging && acts.canMovePeople;
  const opens = acts.opens(person.id);
  const does = [person.jobTitle, person.workLocation]
    .filter((part): part is string => part !== null && part !== "")
    .join(" · ");
  return (
    <li
      {...(opens
        ? { onClick: rowClick<HTMLLIElement>(() => router.push(href)) }
        : {})}
      className={cn(
        "flex min-h-11 items-center gap-x-4 border-b border-line py-2 text-body-sm transition-colors",
        opens && "cursor-pointer hover:bg-canvas",
        acts.dragging === person.id && "opacity-50",
        acts.busy === person.id && "opacity-60",
      )}
    >
      <NameCell depth={depth}>
        {editing && (
          <Handle
            label={`Move ${person.name}`}
            onPointerDown={acts.onDragStart(person.id, "person")}
          />
        )}
        <div className="min-w-0 pl-5.5">
          {opens ? (
            <Link href={href} className="text-ink hover:underline">
              {person.name}
            </Link>
          ) : (
            <p className="text-ink">{person.name}</p>
          )}
          <p className="truncate text-muted sm:hidden">{does}</p>
        </div>
      </NameCell>
      <p className="hidden min-w-0 flex-[4_1_0%] truncate text-muted sm:block">
        {does}
      </p>
      <p className="hidden min-w-0 flex-[4_1_0%] truncate text-right text-muted sm:block">
        {person.managerName === null
          ? "No manager"
          : person.managerName !== ledBy && `Reports to ${person.managerName}`}
      </p>
      {editing && (
        <RowActions
          label={`More for ${person.name}`}
          items={[
            {
              label: "Move to another department",
              icon: <ArrowRightLeft />,
              disabled: acts.busy === person.id,
              onSelect: () => acts.onPick({ kind: "person", person }),
            },
          ]}
        />
      )}
      {acts.arranging && !editing && <NoMenu />}
    </li>
  );
}

/** The first column. The indent is inside it, so the columns after it line up at every depth. */
function NameCell({
  depth,
  children,
}: {
  depth: number;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 flex-[5_1_0%]">
      <div className="flex items-center gap-1" style={indent(depth)}>
        {children}
      </div>
    </div>
  );
}

/** Keeps the columns in line on a row with no menu, while others have one. */
function NoMenu() {
  return <span aria-hidden="true" className="w-11 shrink-0 sm:w-9" />;
}

function Handle({
  label,
  onPointerDown,
}: {
  label: string;
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={onPointerDown}
      className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-faint hover:text-ink active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
    >
      <GripVertical aria-hidden="true" className="size-4" />
    </button>
  );
}
