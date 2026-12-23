"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  UserCog,
  UserPlus,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  LedgerSection,
  LoadState,
  Modal,
  Money,
  RowActions,
  Select,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  Tabs,
  TextLink,
  rowClick,
  useToast,
  type TabItem,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { FeatureOffLine } from "@/components/portal/feature-off-line";
import { ApiError } from "@/lib/api/client";
import { useCan } from "@/lib/permissions";
import { isUnassigned } from "@/lib/store/demo-structure";
import { useDepartments, type DepartmentNode } from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { AssignHeadDialog } from "./assign-head-dialog";
import { AssignPeopleDialog } from "./assign-people-dialog";
import { TeamsPanel } from "./teams-panel";
import { UnassignedDialog } from "./unassigned-dialog";

/**
 * Departments and teams: two tabs, because they are two different things.
 *
 * The tree is the **cost-centre structure**: one column on the employee, and
 * every payroll report and past payslip depends on it. It nests (division,
 * department, sub-department). A team is the other thing, people working
 * together from any department, and joining one does not move anybody's pay. A
 * nested department is therefore always a "sub-department" here, never a "team".
 *
 * `useDepartments(true)` asks for archived units too, because without them
 * Restore could never be reached; they are listed under the table, not in it.
 */
export function DepartmentsScreen() {
  const departments = useDepartments(true);
  const { employees } = useEmployeeDirectory({ pageSize: 200 });
  const toast = useToast();
  /* The same split the API enforces and the Teams tab already renders:
     `MANAGE_SETTINGS` changes the structure, `EDIT_RECORDS` moves people into
     it — because that write moves a cost centre. This screen had no gate at all
     before, so it offered an office manager buttons the API would refuse. */
  const canManage = useCan("MANAGE_SETTINGS");
  const canAssign = useCan("EDIT_RECORDS");

  const [tab, setTab] = useState<"structure" | "teams">("structure");
  const [creating, setCreating] = useState<{ parentId?: string } | null>(null);
  const [editing, setEditing] = useState<DepartmentNode | null>(null);
  const [archiving, setArchiving] = useState<DepartmentNode | null>(null);
  const [assigning, setAssigning] = useState<DepartmentNode | null>(null);
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignFailed, setAssignFailed] = useState<string | null>(null);
  const [assigningHead, setAssigningHead] = useState<DepartmentNode | null>(
    null,
  );
  const [headBusy, setHeadBusy] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [placing, setPlacing] = useState(false);
  const [addingTeam, setAddingTeam] = useState(false);

  /**
   * Name, id, job title and where they are now, for both assignment dialogs.
   *
   * `toEmployee` in `lib/api/endpoints.ts` renders a missing department as the
   * em-dash placeholder `"—"` rather than null, because most screens print the
   * field straight into a table cell. Here it has to be **absent**, so the
   * dialog can say "No department" instead of "Now in —", which reads as a
   * department somebody named after a punctuation mark. `isUnassigned` is that
   * test, shared with the store, because the placeholder has been three
   * different strings and a hand-written `!== "—"` here caught one of them.
   */
  const people = useMemo(
    () =>
      employees.map((person) => ({
        id: person.id,
        name: `${person.firstName} ${person.lastName}`,
        jobTitle: person.jobTitle,
        departmentName: isUnassigned(person.department)
          ? null
          : person.department,
      })),
    [employees],
  );

  /**
   * The live tree, the archived list, and the two counts, all derived.
   *
   * `counts` from the endpoint is computed over the rows it returned, and this
   * screen asks for the archived ones — so `counts.departments` would include
   * an archived department and the stat would read one higher than the tree
   * shows. `unassignedEmployees` is taken from `counts` because it is a fact
   * about people rather than about the rows returned.
   */
  const liveTree = useMemo(
    () => withoutArchived(departments.tree),
    [departments.tree],
  );
  const archivedUnits = useMemo(
    () => departments.flat.filter((unit) => unit.archived),
    [departments.flat],
  );
  const liveUnits = useMemo(
    () => departments.flat.filter((unit) => !unit.archived),
    [departments.flat],
  );
  const departmentCount = liveUnits.filter((unit) => unit.depth === 0).length;

  /**
   * The whole company's monthly cost — or null, when this reader may not see
   * pay at all.
   *
   * Summing with `?? 0` would turn a withheld figure into a ₦0 contribution
   * and quietly report a smaller company payroll than the real one, which is
   * worse than saying nothing. The API withholds all of them or none, so one
   * null is enough to know the whole total is not ours to state.
   */
  const totalPayroll = useMemo(
    () =>
      liveTree.some((node) => node.payrollKobo === null)
        ? null
        : liveTree.reduce((sum, node) => sum + (node.payrollKobo ?? 0), 0),
    [liveTree],
  );

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /* From the same people the dialogs offer, so the line and what it opens can
     never disagree about who has no department. */
  const unplaced = people.filter((person) => person.departmentName === null);
  const headcount = liveTree.reduce(
    (sum, node) => sum + node.totalEmployees,
    0,
  );
  const answered = !departments.loading && !departments.error;

  /** Every mutation reports its own failure — the API messages are the useful part. */
  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      toast.push({ title: success, tone: "success" });
      return true;
    } catch (error) {
      toast.push({
        title: "That did not work",
        tone: "danger",
        detail:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
      return false;
    }
  };

  const tabs: TabItem[] = [
    { id: "structure", label: "Departments" },
    { id: "teams", label: "Teams" },
  ];

  return (
    <>
      <PageHeader
        title="Departments and teams"
        {...(answered && liveTree.length > 0
          ? {
              subline: (
                <>
                  <span>
                    {headcount === 1 ? "1 person" : `${headcount} people`}
                  </span>
                  {/* Absent for a reader who may not see pay. */}
                  {totalPayroll !== null && (
                    <span>
                      <Money amount={totalPayroll / 100} compact /> a month
                    </span>
                  )}
                </>
              ),
            }
          : {})}
        meta={
          DEMO_ENABLED && departments.source === "demo" ? (
            <Badge tone="warning" size="sm">
              Demo · this browser only
            </Badge>
          ) : undefined
        }
        action={
          canManage ? (
            <Button
              variant="accent"
              size="sm"
              onClick={() =>
                tab === "teams" ? setAddingTeam(true) : setCreating({})
              }
            >
              <Plus aria-hidden="true" className="size-4" />
              {tab === "teams" ? "Add team" : "Add department"}
            </Button>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-6">
        <FeatureOffLine feature="departments" />
        <Tabs
          items={tabs}
          value={tab}
          onChange={(next) => setTab(next === "teams" ? "teams" : "structure")}
        >
          {tab === "structure" ? (
            /* Nothing below is said until the read has answered: the counts, the
               ₦ total and "No departments yet" were all printed while the
               structure was still on its way, so a company of forty departments
               opened on 0 and ₦0. After a failure the same emptiness would have
               carried an "Add the first department" button. */
            <LoadState
              loading={departments.loading}
              error={departments.error}
              subject="the company structure"
              onRetry={departments.reload}
              hasData={departments.flat.length > 0}
            >
              <div className="flex flex-col gap-6">
                {unplaced.length > 0 && canAssign && liveUnits.length > 0 && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
                    {unplaced.length === 1
                      ? "1 person has no department"
                      : `${unplaced.length} people have no department`}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPlacing(true)}
                    >
                      Place them
                    </Button>
                  </p>
                )}

                {liveTree.length === 0 ? (
                  <EmptyState
                    icon={<Building2 aria-hidden="true" />}
                    title="No departments yet"
                    action={
                      canManage ? (
                        <Button
                          variant="accent"
                          onClick={() => setCreating({})}
                        >
                          Add the first department
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <TableWrap caption="Departments, who leads them and how many people they hold">
                    <THead>
                      <TH>Department</TH>
                      <TH className="hidden sm:table-cell">Led by</TH>
                      <TH align="right">People</TH>
                      {totalPayroll !== null && (
                        <TH align="right" className="hidden sm:table-cell">
                          Pay a month
                        </TH>
                      )}
                      {(canAssign || canManage) && (
                        <TH align="right">
                          <span className="sr-only">Actions</span>
                        </TH>
                      )}
                    </THead>
                    <TBody>
                      {rowsOf(liveTree, expanded).map((node) => (
                        <DepartmentRow
                          key={node.id}
                          node={node}
                          open={expanded.has(node.id)}
                          onToggle={toggle}
                          showPay={totalPayroll !== null}
                          canManage={canManage}
                          canAssign={canAssign}
                          onAddChild={(parentId) => setCreating({ parentId })}
                          onEdit={setEditing}
                          onArchive={setArchiving}
                          onAssign={setAssigning}
                          onAssignHead={setAssigningHead}
                        />
                      ))}
                    </TBody>
                  </TableWrap>
                )}

                {archivedUnits.length > 0 && (
                  <LedgerSection title="Archived">
                    <ul className="divide-y divide-line border-b border-line">
                      {archivedUnits.map((unit) => (
                        <li
                          key={unit.id}
                          className="flex items-center gap-3 py-3 text-body-sm text-ink"
                        >
                          <span className="min-w-0 flex-1">{unit.name}</span>
                          {canManage && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                void run(
                                  () => departments.restore(unit.id),
                                  `${unit.name} restored`,
                                )
                              }
                            >
                              Restore
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </LedgerSection>
                )}
              </div>
            </LoadState>
          ) : (
            <TeamsPanel
              creating={addingTeam}
              onCreating={setAddingTeam}
              departments={departments.flat.map((one) => ({
                id: one.id,
                name: one.name,
                depth: one.depth,
                archived: one.archived,
              }))}
              employees={people}
            />
          )}
        </Tabs>
      </PageBody>

      <UnassignedDialog
        open={placing}
        onClose={() => setPlacing(false)}
        people={unplaced}
        departments={liveUnits}
        onAssign={(person, departmentId) =>
          departments.assign(departmentId, [person.id])
        }
      />

      {assigning && (
        <AssignPeopleDialog
          /* Keyed so assigning to a different department remounts with fresh
             state, rather than deriving state from props during render —
             without it, the search text and the ticked selection would carry
             over onto the next department. */
          key={assigning.id}
          title={`Assign people to ${assigning.name}`}
          confirmLabel="Move them here"
          busy={assignBusy}
          failed={assignFailed}
          candidates={people.map((person) => ({
            id: person.id,
            name: person.name,
            jobTitle: person.jobTitle,
            currentLabel: person.departmentName || null,
            already: person.departmentName === assigning.name,
          }))}
          onClose={() => {
            setAssigning(null);
            setAssignFailed(null);
          }}
          onAssign={(employeeIds) => {
            setAssignBusy(true);
            setAssignFailed(null);
            void (async () => {
              try {
                const result = await departments.assign(
                  assigning.id,
                  employeeIds,
                );
                toast.push({
                  title:
                    result.moved === 1
                      ? `1 person moved into ${assigning.name}`
                      : `${result.moved} people moved into ${assigning.name}`,
                  tone: "success",
                });
                setAssigning(null);
              } catch (error) {
                setAssignFailed(
                  error instanceof ApiError
                    ? error.message
                    : "Something went wrong. Try again.",
                );
              } finally {
                setAssignBusy(false);
              }
            })();
          }}
        />
      )}

      <CreateDialog
        open={creating !== null}
        parentId={creating?.parentId}
        parentName={
          creating?.parentId
            ? departments.flat.find((d) => d.id === creating?.parentId)?.name
            : undefined
        }
        onClose={() => setCreating(null)}
        onCreate={async (body) => {
          const ok = await run(
            () => departments.create(body),
            body.parentId ? "Sub-department added" : "Department added",
          );
          if (ok) setCreating(null);
        }}
      />

      {editing && (
        <EditDialog
          node={editing}
          options={departments.flat}
          onClose={() => setEditing(null)}
          onSave={async (body, parentId) => {
            const ok = await run(async () => {
              await departments.update(editing.id, body);
              if (parentId !== undefined && parentId !== editing.parentId) {
                await departments.move(editing.id, parentId);
              }
            }, "Saved");
            if (ok) setEditing(null);
          }}
        />
      )}

      {assigningHead && (
        <AssignHeadDialog
          /* Keyed so assigning a different department's head remounts with
             fresh state, rather than deriving state from props during
             render. */
          key={assigningHead.id}
          departmentName={assigningHead.name}
          currentHeadId={assigningHead.headId}
          employees={employees.map((e) => ({
            id: e.id,
            name: `${e.firstName} ${e.lastName}`,
            jobTitle: e.jobTitle,
          }))}
          busy={headBusy}
          onClose={() => setAssigningHead(null)}
          onAssign={async (headId) => {
            setHeadBusy(true);
            const ok = await run(
              () => departments.update(assigningHead.id, { headId }),
              headId === null
                ? `${assigningHead.name} has no head now`
                : "Head assigned",
            );
            setHeadBusy(false);
            if (ok) setAssigningHead(null);
          }}
        />
      )}

      <ConfirmDialog
        open={archiving !== null}
        onClose={() => setArchiving(null)}
        title={`Archive ${archiving?.name ?? ""}?`}
        confirmLabel="Archive"
        tone="danger"
        onConfirm={async () => {
          if (!archiving) return;
          const ok = await run(
            () => departments.archive(archiving.id),
            `${archiving.name} archived`,
          );
          if (ok) setArchiving(null);
        }}
        body="Hidden, not deleted. Move anyone still in it first."
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The tree with archived units taken out, at every level.
 *
 * `useDepartments(true)` is what makes Restore reachable, and the cost is that
 * an archived unit would otherwise appear inside the tree. Archiving refuses
 * while a unit has live children, so everything pruned here is a leaf.
 */
function withoutArchived(nodes: DepartmentNode[]): DepartmentNode[] {
  return nodes
    .filter((node) => !node.archived)
    .map((node) => ({ ...node, children: withoutArchived(node.children) }));
}

/** The tree as the rows on screen: a unit's children follow it once it is open. */
function rowsOf(
  nodes: DepartmentNode[],
  expanded: ReadonlySet<string>,
): DepartmentNode[] {
  return nodes.flatMap((node) => [
    node,
    ...(expanded.has(node.id) ? rowsOf(node.children, expanded) : []),
  ]);
}

/**
 * One unit. The figures are rolled up: "how many people are in this department"
 * includes the people in its sub-departments. The row opens the department;
 * everything that changes it is in the menu.
 */
function DepartmentRow({
  node,
  open,
  onToggle,
  showPay,
  canManage,
  canAssign,
  onAddChild,
  onEdit,
  onArchive,
  onAssign,
  onAssignHead,
}: {
  node: DepartmentNode;
  open: boolean;
  onToggle: (id: string) => void;
  showPay: boolean;
  /** Changes the structure: add, rename, re-home, archive. */
  canManage: boolean;
  /** Moves people into it, which moves a cost centre. */
  canAssign: boolean;
  onAddChild: (parentId: string) => void;
  onEdit: (node: DepartmentNode) => void;
  onArchive: (node: DepartmentNode) => void;
  onAssign: (node: DepartmentNode) => void;
  onAssignHead: (node: DepartmentNode) => void;
}) {
  const router = useRouter();
  const subUnits = node.children.length;

  return (
    <TR
      interactive
      onClick={rowClick(() => router.push(`/people/departments/${node.id}`))}
    >
      <th scope="row" className="py-3 pr-4 text-left font-normal">
        <span
          className="flex items-center gap-2"
          style={{ paddingLeft: node.depth * 24 }}
        >
          <span className="min-w-0">
            <span className="block text-body-sm font-medium text-ink [&_a]:text-ink">
              <TextLink href={`/people/departments/${node.id}`}>
                {node.name}
              </TextLink>
              {node.costCentre && (
                <span className="tabular ml-2 text-meta font-normal text-muted">
                  {node.costCentre}
                </span>
              )}
            </span>
            {subUnits > 0 && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onToggle(node.id);
                }}
                aria-expanded={open}
                aria-label={`${open ? "Hide" : "Show"} what is inside ${node.name}`}
                className="mt-0.5 inline-flex min-h-6 items-center gap-1 rounded text-meta text-muted hover:text-ink"
              >
                <ChevronRight
                  aria-hidden="true"
                  className={cn(
                    "size-3.5 transition-transform duration-150",
                    open && "rotate-90",
                  )}
                />
                {subUnits === 1
                  ? "1 sub-department"
                  : `${subUnits} sub-departments`}
              </button>
            )}
          </span>
        </span>
      </th>
      <TD className="hidden sm:table-cell">
        {node.headName ?? <span className="text-muted">Nobody yet</span>}
      </TD>
      <TD align="right" className="tabular">
        {node.totalEmployees}
      </TD>
      {showPay && (
        <TD
          align="right"
          className="tabular hidden font-medium text-ink sm:table-cell"
        >
          {node.payrollKobo !== null && (
            <Money amount={node.payrollKobo / 100} compact />
          )}
        </TD>
      )}
      {(canAssign || canManage) && (
        <TD align="right">
          <RowActions
            label={`More actions for ${node.name}`}
            items={[
              {
                label: "Assign people",
                icon: <UserPlus />,
                onSelect: () => onAssign(node),
                available: canAssign,
              },
              {
                label: node.headName ? "Change the head" : "Choose a head",
                icon: <UserCog />,
                onSelect: () => onAssignHead(node),
                available: canManage,
              },
              {
                label: "Add a sub-department",
                icon: <Plus />,
                onSelect: () => onAddChild(node.id),
                available: canManage,
              },
              {
                label: "Edit",
                icon: <Pencil />,
                onSelect: () => onEdit(node),
                available: canManage,
              },
              "separator",
              {
                label: "Archive",
                icon: <Trash2 />,
                tone: "danger",
                onSelect: () => onArchive(node),
                available: canManage,
              },
            ]}
          />
        </TD>
      )}
    </TR>
  );
}

/* -------------------------------------------------------------------------- */

function CreateDialog({
  open,
  parentId,
  parentName,
  onClose,
  onCreate,
}: {
  /* Controlled by `DepartmentsScreen`. Stays mounted at all times so its own
     exit animation can run when `open` goes false. */
  open: boolean;
  parentId?: string;
  parentName?: string;
  onClose: () => void;
  onCreate: (body: {
    name: string;
    parentId?: string;
    costCentre?: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [costCentre, setCostCentre] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        parentId ? `Add a sub-department in ${parentName}` : "Add a department"
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={name.trim().length < 2 || busy}
            onClick={() => {
              setBusy(true);
              void onCreate({
                name: name.trim(),
                ...(parentId ? { parentId } : {}),
                ...(costCentre.trim() ? { costCentre: costCentre.trim() } : {}),
              }).finally(() => setBusy(false));
            }}
          >
            {busy
              ? "Adding…"
              : parentId
                ? "Add sub-department"
                : "Add department"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name" required>
          <Input
            value={name}
            autoFocus
            onChange={(e) => {
              const v = e.target.value;
              setName(v);
            }}
          />
        </Field>
        <Field
          optional
          label="Cost centre"
          help="Used to group this unit in payroll reporting."
        >
          <Input
            value={costCentre}
            placeholder="CC-ENG-01"
            onChange={(e) => {
              const v = e.target.value;
              setCostCentre(v);
            }}
          />
        </Field>
      </div>
    </Modal>
  );
}

function EditDialog({
  node,
  options,
  onClose,
  onSave,
}: {
  node: DepartmentNode;
  options: Omit<DepartmentNode, "children">[];
  onClose: () => void;
  onSave: (
    body: { name?: string; costCentre?: string | null },
    parentId?: string | null,
  ) => Promise<void>;
}) {
  const [name, setName] = useState(node.name);
  const [costCentre, setCostCentre] = useState(node.costCentre ?? "");
  const [parentId, setParentId] = useState(node.parentId ?? "");
  const [busy, setBusy] = useState(false);

  /* A unit cannot be moved under itself or its own descendants. The API refuses
     it too — this just keeps the impossible option out of the list. */
  const descendantIds = useMemo(() => {
    const ids = new Set<string>([node.id]);
    const walk = (parent: string) => {
      for (const candidate of options) {
        if (candidate.parentId === parent && !ids.has(candidate.id)) {
          ids.add(candidate.id);
          walk(candidate.id);
        }
      }
    };
    walk(node.id);
    return ids;
  }, [node.id, options]);

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${node.name}`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={name.trim().length < 2 || busy}
            onClick={() => {
              setBusy(true);
              void onSave(
                {
                  ...(name.trim() !== node.name ? { name: name.trim() } : {}),
                  costCentre:
                    costCentre.trim() === "" ? null : costCentre.trim(),
                },
                parentId === "" ? null : parentId,
              ).finally(() => setBusy(false));
            }}
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name" required>
          <Input
            value={name}
            onChange={(e) => {
              const v = e.target.value;
              setName(v);
            }}
          />
        </Field>

        <Field
          label="Sits inside"
          help="Move it under another unit, or make it a top-level department."
        >
          <Select
            value={parentId}
            onChange={(e) => {
              const v = e.target.value;
              setParentId(v);
            }}
          >
            <option value="">Top level (a department)</option>
            {options
              .filter(
                (option) => !descendantIds.has(option.id) && !option.archived,
              )
              .map((option) => (
                <option key={option.id} value={option.id}>
                  {"— ".repeat(option.depth)}
                  {option.name}
                </option>
              ))}
          </Select>
        </Field>

        <Field label="Cost centre">
          <Input
            value={costCentre}
            onChange={(e) => {
              const v = e.target.value;
              setCostCentre(v);
            }}
          />
        </Field>
      </div>
    </Modal>
  );
}
