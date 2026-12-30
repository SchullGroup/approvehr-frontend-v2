"use client";

import { useState } from "react";
import {
  ArchiveRestore,
  CircleSlash,
  Pencil,
  SearchX,
  Trash2,
  Undo2,
  UserPlus,
  Wrench,
} from "lucide-react";
import {
  Avatar,
  Button,
  Drawer,
  Fact,
  Facts,
  LedgerSection,
  LoadState,
  Money,
  RowActions,
  TextLink,
  type RowActionItem,
} from "@/components/ui";
import type { ApiRepairRequest, RepairRequestStatus } from "@/lib/api/assets";
import {
  CONDITION_LABEL,
  dayLabel,
  useEquipmentItem,
  type EquipmentDetail,
  type EquipmentItem,
  type HistoryEntry,
  type Repair,
  type SettableStatus,
} from "@/lib/store/assets";
import { ACTION_LABEL, FaultRow } from "./fault-queue";
import { ItemStatus } from "./register-table";

/** Everything HR can do to one item. A reader who may not change it gets none. */
export type ItemActions = {
  edit: (item: EquipmentItem) => void;
  handOver: (item: EquipmentItem) => void;
  takeBack: (item: EquipmentItem) => void;
  logRepair: (item: EquipmentItem) => void;
  archive: (item: EquipmentItem) => void;
  restore: (item: EquipmentItem) => void;
  setStatus: (item: EquipmentItem, status: SettableStatus) => void;
  /** Back in the store **and** working. Separate because it sets both. */
  fixed: (item: EquipmentItem) => void;
  finishRepair: (repair: Repair) => void;
  moveFault: (request: ApiRepairRequest, to: RepairRequestStatus) => void;
};

type Step = { label: string; run: () => void; onFault?: true };

/**
 * The one thing to do next, from the state the item is in.
 *
 * A damaged return sets "being fixed" without opening a repair job, so there is
 * nothing to finish and `fixed` puts it back itself. A reported fault has its own
 * steps, and moving it is what puts the item back, so it goes first: marking the
 * item fixed while its fault is still open would leave the two disagreeing.
 */
function nextStep(
  item: EquipmentDetail,
  fault: ApiRepairRequest | null,
  act: ItemActions,
): Step | null {
  if (item.archived) {
    return { label: "Bring it back", run: () => act.restore(item) };
  }
  if (item.status === "LOST") {
    return {
      label: "It has turned up",
      run: () => act.setStatus(item, "AVAILABLE"),
    };
  }
  if (item.status === "RETIRED") {
    return {
      label: "Put it back in use",
      run: () => act.setStatus(item, "AVAILABLE"),
    };
  }
  if (item.status === "IN_REPAIR") {
    const to = fault?.nextStatuses[0];
    if (fault && to) {
      return {
        label: ACTION_LABEL[to],
        run: () => act.moveFault(fault, to),
        onFault: true,
      };
    }
    if (!item.holder) {
      const jobs = item.repairs.filter((repair) => repair.open);
      /* Two jobs are two decisions: each has its own button in the list. */
      if (jobs.length > 1) return null;
      const job = jobs[0];
      return {
        label: "It is fixed",
        run: () => (job ? act.finishRepair(job) : act.fixed(item)),
      };
    }
  }
  if (item.holder) {
    return { label: "Take it back", run: () => act.takeBack(item) };
  }
  return item.handOutable
    ? { label: "Hand it over", run: () => act.handOver(item) }
    : null;
}

function menuFor(
  item: EquipmentDetail,
  main: Step | null,
  act: ItemActions,
): RowActionItem[] {
  const live = !item.archived;
  return [
    {
      label: "Hand it over",
      icon: <UserPlus />,
      available: item.handOutable && main?.label !== "Hand it over",
      onSelect: () => act.handOver(item),
    },
    {
      label: "Take it back",
      icon: <Undo2 />,
      available: item.holder !== null && main?.label !== "Take it back",
      onSelect: () => act.takeBack(item),
    },
    { label: "Edit", icon: <Pencil />, onSelect: () => act.edit(item) },
    {
      label: "Log a repair",
      icon: <Wrench />,
      available: live,
      onSelect: () => act.logRepair(item),
    },
    "separator",
    {
      /* Stays on offer while somebody holds it: they still owe it, and it has to
         keep appearing on their exit checklist. */
      label: "Mark it lost",
      icon: <SearchX />,
      available: item.status !== "LOST",
      onSelect: () => act.setStatus(item, "LOST"),
    },
    {
      label: "It has turned up",
      icon: <ArchiveRestore />,
      available: item.status === "LOST" && item.archived,
      onSelect: () => act.setStatus(item, "AVAILABLE"),
    },
    {
      label: "Write it off",
      icon: <CircleSlash />,
      available: item.status !== "RETIRED" && !item.holder,
      onSelect: () => act.setStatus(item, "RETIRED"),
    },
    {
      label: "Put it back in use",
      icon: <ArchiveRestore />,
      available: item.status === "RETIRED" && item.archived,
      onSelect: () => act.setStatus(item, "AVAILABLE"),
    },
    {
      label: "Archive",
      icon: <Trash2 />,
      tone: "danger",
      /* Refused while somebody has it: it has to come back first. */
      available: live && !item.holder,
      onSelect: () => act.archive(item),
    },
  ];
}

/**
 * One piece of equipment, beside the row it came from: who has it, the facts,
 * and who had it before. That last part answers "who had it when the screen
 * cracked", which is the only question about equipment that gets contested.
 */
export function ItemPanel({
  itemId: itemIdProp,
  open,
  faults = [],
  actions,
  onClose,
}: {
  itemId: string | null;
  open: boolean;
  /** Faults still being dealt with, for the one on this item if there is one. */
  faults?: readonly ApiRepairRequest[];
  /** Left out for a reader who may only look. */
  actions?: ItemActions;
  onClose: () => void;
}) {
  /* Keeps the last item while the panel slides away. */
  const [itemId, setItemId] = useState(itemIdProp);
  if (itemIdProp && itemIdProp !== itemId) setItemId(itemIdProp);

  const { detail, loading, error, reload } = useEquipmentItem(itemId);
  const fault =
    faults.find((request) => request.assetId === detail?.id) ?? null;
  const main = detail && actions ? nextStep(detail, fault, actions) : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={detail?.name ?? "Equipment"}
      {...(detail
        ? { description: [detail.tag, detail.kind].filter(Boolean).join(" · ") }
        : {})}
      footer={
        detail && actions ? (
          <>
            <RowActions
              label={`More for ${detail.name}`}
              items={menuFor(detail, main, actions)}
            />
            {main && (
              <Button variant="accent" onClick={main.run}>
                {main.label}
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {!detail ? (
        <LoadState
          loading={loading}
          error={error}
          subject="this item"
          onRetry={reload}
          skeleton="detail"
        >
          {null}
        </LoadState>
      ) : (
        <div className="flex flex-col gap-8">
          {detail.holder ? (
            <div className="flex flex-wrap items-center gap-3">
              <Avatar
                name={detail.holder.name}
                employeeId={detail.holder.employeeId}
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink [&_a]:text-ink">
                  <TextLink href={`/people/${detail.holder.employeeId}`}>
                    {detail.holder.name}
                  </TextLink>{" "}
                  has it
                </p>
                <p className="text-body-sm text-muted">
                  Since {dayLabel(detail.holder.assignedOn)}
                </p>
              </div>
              {detail.status !== "ASSIGNED" && <ItemStatus item={detail} />}
            </div>
          ) : (
            <ItemStatus item={detail} strong />
          )}

          {fault && (
            <LedgerSection title="Reported fault">
              <ul className="border-y border-line">
                <FaultRow
                  request={fault}
                  onItem
                  /* Its next step is the panel's own button by then. */
                  {...(actions && !main?.onFault
                    ? { onMove: actions.moveFault }
                    : {})}
                />
              </ul>
            </LedgerSection>
          )}

          <ItemFacts item={detail} />

          {detail.history.length > 0 && (
            <LedgerSection title="Who has had it">
              <ul className="divide-y divide-line border-y border-line">
                {detail.history.map((entry) => (
                  <HistoryRow key={entry.id} entry={entry} />
                ))}
              </ul>
            </LedgerSection>
          )}

          {detail.repairs.length > 0 && (
            <LedgerSection title="Repairs">
              <ul className="divide-y divide-line border-y border-line">
                {detail.repairs.map((repair) => (
                  <li key={repair.id} className="flex items-center gap-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-body-sm font-medium text-ink">
                        {repair.description}
                      </p>
                      <p className="mt-0.5 text-meta text-muted">
                        {[
                          repair.completedOn
                            ? `${dayLabel(repair.startedOn)} to ${dayLabel(repair.completedOn)}`
                            : `Since ${dayLabel(repair.startedOn)}`,
                          repair.vendor,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    {repair.cost !== null && (
                      <Money amount={repair.cost} size="sm" />
                    )}
                    {repair.open &&
                      actions &&
                      main?.label !== "It is fixed" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => actions.finishRepair(repair)}
                        >
                          It is fixed
                        </Button>
                      )}
                  </li>
                ))}
              </ul>
            </LedgerSection>
          )}
        </div>
      )}
    </Drawer>
  );
}

/** Only what somebody has recorded: a list of "not set" is a list of nothing. */
function ItemFacts({ item }: { item: EquipmentDetail }) {
  const makeAndModel = [item.make, item.model].filter(Boolean).join(" ");
  return (
    <div>
      <Facts>
        <Fact label="Condition">{CONDITION_LABEL[item.condition]}</Fact>
        {makeAndModel && <Fact label="Make and model">{makeAndModel}</Fact>}
        {item.serialNumber && (
          <Fact label="Serial number">{item.serialNumber}</Fact>
        )}
        {item.workLocation && <Fact label="Kept at">{item.workLocation}</Fact>}
        {item.department && <Fact label="Department">{item.department}</Fact>}
        {item.purchasedOn && (
          <Fact label="Bought">{dayLabel(item.purchasedOn)}</Fact>
        )}
        {item.cost !== null && (
          <Fact label="Cost">
            <Money amount={item.cost} size="inherit" />
          </Fact>
        )}
        <Fact label="Hand back on leaving">
          {item.returnRequired ? "Yes" : "No"}
        </Fact>
      </Facts>
      {item.notes && (
        <p className="mt-3 text-body-sm leading-relaxed whitespace-pre-line text-body">
          {item.notes}
        </p>
      )}
    </div>
  );
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="text-body-sm font-medium text-ink">
          {entry.employeeName}
        </p>
        <p className="tabular text-meta text-muted">
          {dayLabel(entry.assignedOn)} to{" "}
          {entry.returnedOn ? dayLabel(entry.returnedOn) : "now"}
        </p>
      </div>
      {/* Both conditions and the day they said they had it are the evidence. */}
      <p className="mt-0.5 text-meta text-muted">
        {[
          `Went out ${CONDITION_LABEL[entry.conditionOut].toLowerCase()}`,
          entry.conditionBack &&
            `came back ${CONDITION_LABEL[entry.conditionBack].toLowerCase()}`,
          entry.acknowledgedAt && `received ${dayLabel(entry.acknowledgedAt)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {entry.note && (
        <p className="mt-1 text-body-sm whitespace-pre-line text-body">
          {entry.note}
        </p>
      )}
    </li>
  );
}
