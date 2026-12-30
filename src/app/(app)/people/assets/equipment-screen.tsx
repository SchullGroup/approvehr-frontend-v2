"use client";

import { useMemo, useState } from "react";
import { Boxes, Plus, Upload } from "lucide-react";
import {
  Badge,
  Button,
  ConfirmDialog,
  Field,
  FilterBar,
  ListSkeleton,
  Money,
  RowActions,
  Select,
  Switch,
  Tabs,
  type AppliedFilter,
  useToast,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import type { ApiRepairRequest, RepairRequestStatus } from "@/lib/api/assets";
import { usePermissions } from "@/lib/permissions";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import {
  STATUS_LABEL,
  today,
  useEquipment,
  useEquipmentKinds,
  useEquipmentSummary,
  useRepairRequests,
  useRepairs,
  type AssetListParams,
  type EquipmentItem,
  type Repair,
  type SettableStatus,
} from "@/lib/store/assets";
import { useListQuery } from "@/lib/use-list-query";
import { MoveFaultDialog, isOpenFault } from "./fault-queue";
import { HandOverDialog } from "./hand-over-dialog";
import { ItemForm } from "./item-form";
import { ItemPanel, type ItemActions } from "./item-panel";
import { AddKindDialog, KindsDialog } from "./kinds-dialog";
import { MyEquipmentScreen } from "./my-equipment";
import { RegisterTable } from "./register-table";
import { RepairDialog } from "./repair-dialog";
import { RepairsTab } from "./repairs-panel";
import { TakeBackDialog } from "./take-back-dialog";
import { TeamEquipment } from "./team-equipment";

/**
 * Equipment: one address, drawn by role.
 *
 * With `EDIT_RECORDS` it is the register: every laptop, phone and SIM card, and
 * who has each. A department lead gets their team's, to read. Everybody else gets
 * their own, because `GET /assets/employees/:id` needs no permission for your own
 * id, so a link shared with a colleague works for them too.
 *
 * The register exists for exits. "Give back company property" can only be checked
 * if something knows what a person has, and the exit checklist is built from the
 * hand-overs recorded here.
 *
 * The word "asset" does not appear on screen: an owner says "the laptop".
 */
export function EquipmentScreen() {
  const { can, loading } = usePermissions();

  /* Nothing is granted while the session resolves, so a register drawn on the
     first pass would flash the employee's own view at an HR user. */
  if (loading) {
    return (
      <>
        <PageHeader title="Equipment" />
        <PageBody>
          <ListSkeleton rows={7} />
        </PageBody>
      </>
    );
  }

  if (can("EDIT_RECORDS")) return <Register />;
  if (can("VIEW_EQUIPMENT_DEPARTMENT") || can("VIEW_EQUIPMENT_ALL")) {
    return <TeamEquipment />;
  }
  return <MyEquipmentScreen />;
}

/* ------------------------------------------------------------- the register */

/** `FREE` is the API's `unassigned`, which also catches what is being fixed or
 *  written off. It is not "free to hand out", which is `status=AVAILABLE`. */
type Filter = "ALL" | "FREE" | "ASSIGNED" | "IN_REPAIR" | "LOST";

const FILTER_LABEL: Record<Filter, string> = {
  ALL: "Anywhere",
  FREE: "Nobody has it",
  ASSIGNED: STATUS_LABEL.ASSIGNED,
  IN_REPAIR: STATUS_LABEL.IN_REPAIR,
  LOST: STATUS_LABEL.LOST,
};

const said = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";

function Register() {
  const { mode } = useSession();
  const timeZone = useOrgTimezone();
  const toast = useToast();
  const [tab, setTab] = useState<"register" | "repairs">("register");

  /* Filter, sort and page all go to the API, so a register of 300 laptops is
     searched as 300 and not as the page that happened to arrive. */
  const list = useListQuery<{
    filter: Filter;
    kindId: string;
    archived: boolean;
  }>({
    filters: { filter: "ALL", kindId: "", archived: false },
    sort: "tag",
    pageSize: 25,
  });
  const { filter, kindId, archived: includeArchived } = list.filters;

  const params: AssetListParams = useMemo(
    () => ({
      page: list.page,
      pageSize: list.pageSize,
      ...(filter === "FREE" ? { unassigned: true } : {}),
      ...(filter === "ASSIGNED" ? { status: "ASSIGNED" as const } : {}),
      ...(filter === "IN_REPAIR" ? { status: "IN_REPAIR" as const } : {}),
      ...(filter === "LOST" ? { status: "LOST" as const } : {}),
      ...(kindId ? { categoryId: kindId } : {}),
      ...(list.params.q ? { q: list.params.q } : {}),
      ...(includeArchived ? { includeArchived: true } : {}),
      ...(list.sort ? { sort: list.sort as AssetListParams["sort"] } : {}),
      order: list.order,
    }),
    [
      list.page,
      list.pageSize,
      list.params.q,
      list.sort,
      list.order,
      filter,
      kindId,
      includeArchived,
    ],
  );

  const kinds = useEquipmentKinds();
  const register = useEquipment(params);
  const { counts, totalValue, ...summary } = useEquipmentSummary();
  const faults = useRepairRequests();
  const { saveRepair } = useRepairs({ state: "open" }, false);
  const openFaults = faults.requests.filter(isOpenFault);

  const [panelId, setPanelId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addKey, setAddKey] = useState(0);
  const [showingKinds, setShowingKinds] = useState(false);
  const addingKind = useOpened<true>();
  const editing = useOpened<EquipmentItem>();
  const handingOver = useOpened<EquipmentItem>();
  const takingBack = useOpened<EquipmentItem>();
  const repairing = useOpened<EquipmentItem>();
  const archiving = useOpened<EquipmentItem>();
  const moving = useOpened<{
    request: ApiRepairRequest;
    to: RepairRequestStatus;
  }>();

  const openAdd = () => {
    setAddKey((was) => was + 1);
    setAdding(true);
  };

  /** For the acts with no dialog to be refused in. */
  async function run(action: () => Promise<unknown>, done?: string) {
    try {
      await action();
      if (done) toast.push({ title: done, tone: "success" });
    } catch (error) {
      toast.push({
        title: "That did not work",
        tone: "danger",
        detail: said(error),
      });
    }
  }

  const finishRepair = (repair: Repair) =>
    run(() => saveRepair(repair.id, { completedOn: today(timeZone) }));
  const moveFault = (request: ApiRepairRequest, to: RepairRequestStatus) =>
    moving.show({ request, to });

  /* The panel shows the result of each of these, so nothing else says it. */
  const actions: ItemActions = {
    edit: editing.show,
    handOver: handingOver.show,
    takeBack: takingBack.show,
    logRepair: repairing.show,
    archive: archiving.show,
    restore: (item) => void run(() => register.restoreItem(item.id)),
    setStatus: (item, status: SettableStatus) =>
      void run(() => register.editItem(item.id, { status })),
    /* The words on the button are "it is fixed", so the condition goes with the
       status: "in the store, broken" gets handed to somebody. Anything short of
       working goes through Edit. */
    fixed: (item) =>
      void run(() =>
        register.editItem(item.id, { status: "AVAILABLE", condition: "GOOD" }),
      ),
    finishRepair: (repair) => void finishRepair(repair),
    moveFault,
  };

  /* Drawn outside the closed filter menu, so a list narrowed last week never
     reads as the whole register. */
  const applied: AppliedFilter[] = [
    ...(filter !== "ALL"
      ? [
          {
            label: "Where it is",
            value: FILTER_LABEL[filter],
            onClear: () => list.setFilter("filter", "ALL" as Filter),
          },
        ]
      : []),
    ...(kindId
      ? [
          {
            label: "Kind",
            value: kinds.kinds.find((k) => k.id === kindId)?.name ?? "Selected",
            onClear: () => list.setFilter("kindId", ""),
          },
        ]
      : []),
    ...(includeArchived
      ? [
          {
            label: "Archived",
            value: "Shown",
            onClear: () => list.setFilter("archived", false),
          },
        ]
      : []),
  ];
  const narrowed = applied.length > 0 || Boolean(list.params.q);
  const waiting = openFaults.length + counts.openRepairs;

  return (
    <>
      <PageHeader
        title="Equipment"
        {...(counts.total > 0 && !summary.error
          ? {
              subline: (
                <>
                  <span>
                    {counts.total === 1 ? "1 thing" : `${counts.total} things`}
                  </span>
                  {totalValue > 0 && <Money amount={totalValue} compact />}
                  {/* `status = AVAILABLE`: in the store and working. */}
                  {counts.available > 0 && (
                    <span>{counts.available} free to hand out</span>
                  )}
                </>
              ),
            }
          : {})}
        meta={
          DEMO_ENABLED && mode === "offline" ? (
            <Badge tone="warning" size="sm">
              Demo · this browser only
            </Badge>
          ) : undefined
        }
        action={
          <>
            <Button variant="accent" size="sm" onClick={openAdd}>
              <Plus aria-hidden="true" className="size-4" />
              Add equipment
            </Button>
            <RowActions
              label="More for equipment"
              items={[
                {
                  label: "Import from a spreadsheet",
                  icon: <Upload />,
                  href: "/people/assets/import",
                },
                {
                  label: "Kinds of equipment",
                  icon: <Boxes />,
                  onSelect: () => setShowingKinds(true),
                },
              ]}
            />
          </>
        }
      />

      <PageBody className="flex flex-col gap-6">
        <Tabs
          items={[
            { id: "register", label: "Everything" },
            {
              id: "repairs",
              label: "Repairs",
              ...(waiting > 0 ? { count: waiting } : {}),
            },
          ]}
          value={tab}
          onChange={(next) => setTab(next as typeof tab)}
        />
        {tab === "register" ? (
          <RegisterTable
            caption="Every piece of equipment, who has it and where it is"
            items={register.items}
            loading={register.loading}
            error={register.error}
            onRetry={register.reload}
            onOpen={(item) => setPanelId(item.id)}
            empty={
              narrowed
                ? { title: "Nothing matches that" }
                : {
                    title: "No equipment yet",
                    action: (
                      <Button variant="accent" onClick={openAdd}>
                        Add the first one
                      </Button>
                    ),
                  }
            }
            paging={{
              sort: list.sort,
              order: list.order,
              onSort: list.toggleSort,
              page: list.page,
              pageSize: list.pageSize,
              total: register.total,
              onPageChange: list.setPage,
              onPageSizeChange: list.setPageSize,
            }}
            filters={
              (counts.total > 0 || narrowed) && (
                <FilterBar
                  search={list.search}
                  onSearchChange={list.setSearch}
                  searchPlaceholder="Name, tag or serial"
                  searchLabel="Search by tag, name, serial number, make or model"
                  applied={applied}
                  onClearAll={list.clearFilters}
                  {...(narrowed
                    ? { count: register.total, noun: ["thing", "things"] }
                    : {})}
                >
                  <Field label="Where it is">
                    <Select
                      value={filter}
                      onChange={(event) =>
                        list.setFilter("filter", event.target.value as Filter)
                      }
                    >
                      {Object.entries(FILTER_LABEL).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Kind">
                    <Select
                      value={kindId}
                      onChange={(event) =>
                        list.setFilter("kindId", event.target.value)
                      }
                    >
                      <option value="">Every kind</option>
                      {kinds.kinds.map((kind) => (
                        <option key={kind.id} value={kind.id}>
                          {kind.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Switch
                    label="Show archived too"
                    checked={includeArchived}
                    onChange={(event) =>
                      list.setFilter("archived", event.target.checked)
                    }
                  />
                </FilterBar>
              )
            }
          />
        ) : (
          <RepairsTab
            faults={faults}
            onFinish={(repair) => void finishRepair(repair)}
            onMoveFault={moveFault}
          />
        )}
      </PageBody>

      <ItemPanel
        itemId={panelId}
        open={panelId !== null}
        faults={openFaults}
        actions={actions}
        onClose={() => setPanelId(null)}
      />

      <KindsDialog open={showingKinds} onClose={() => setShowingKinds(false)} />

      <ItemForm
        key={`add-${String(addKey)}`}
        open={adding}
        kinds={kinds.usable}
        onCreateKind={() => addingKind.show(true)}
        onClose={() => setAdding(false)}
        onCreate={async (input, assignTo) => {
          const id = await register.addItem(input);
          if (!assignTo) {
            toast.push({ title: `${input.name} added`, tone: "success" });
            return;
          }
          /* It is on the register by now, so a refusal here must not read as
             "not saved". */
          try {
            await register.handOver(id, {
              employeeId: assignTo.employeeId,
              ...(input.condition ? { condition: input.condition } : {}),
            });
            toast.push({
              title: `${input.name} added for ${assignTo.name}`,
              tone: "success",
            });
          } catch (error) {
            toast.push({
              title: `${input.name} was added but not handed over`,
              tone: "warning",
              detail: said(error),
            });
          }
        }}
      />

      {editing.about && (
        <ItemForm
          key={editing.key}
          open={editing.open}
          item={editing.about}
          /* Its own kind stays on the list after that kind is switched off. */
          kinds={kinds.kinds.filter(
            (kind) => kind.usable || kind.id === editing.about?.kindId,
          )}
          onCreateKind={() => addingKind.show(true)}
          onClose={editing.close}
          onSave={(patch) => register.editItem(editing.about!.id, patch)}
        />
      )}

      {addingKind.about && (
        <AddKindDialog
          key={addingKind.key}
          open={addingKind.open}
          onClose={addingKind.close}
          onAdd={kinds.addKind}
        />
      )}

      {handingOver.about && (
        <HandOverDialog
          key={handingOver.key}
          open={handingOver.open}
          item={handingOver.about}
          onClose={handingOver.close}
          onHandOver={(input) =>
            register.handOver(handingOver.about!.id, input)
          }
        />
      )}

      {takingBack.about && (
        <TakeBackDialog
          key={takingBack.key}
          open={takingBack.open}
          item={takingBack.about}
          onClose={takingBack.close}
          onTakeBack={async (input) => {
            await register.takeBack(takingBack.about!.id, input);
          }}
        />
      )}

      {repairing.about && (
        <RepairDialog
          key={repairing.key}
          open={repairing.open}
          item={repairing.about}
          onClose={repairing.close}
          onLog={(input) => register.logRepair(repairing.about!.id, input)}
        />
      )}

      {moving.about && (
        <MoveFaultDialog
          key={moving.key}
          open={moving.open}
          request={moving.about.request}
          to={moving.about.to}
          onClose={moving.close}
        />
      )}

      <ConfirmDialog
        open={archiving.open}
        onClose={archiving.close}
        title={`Archive ${archiving.about?.name ?? ""}?`}
        confirmLabel="Archive"
        tone="danger"
        body="It is kept, and past hand-overs still show who had it."
        onConfirm={() => {
          const item = archiving.about;
          if (!item) return;
          void run(async () => {
            await register.archiveItem(item.id);
            archiving.close();
            setPanelId(null);
          }, `${item.name} archived`);
        }}
      />
    </>
  );
}
