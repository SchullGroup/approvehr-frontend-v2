"use client";

import { useState } from "react";
import { Laptop, Wrench } from "lucide-react";
import {
  Button,
  EmptyState,
  LedgerSection,
  LoadState,
  Money,
  RowActions,
  StatusLine,
  useToast,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import type { ApiRepairRequest } from "@/lib/api/assets";
import { useCan } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import {
  CONDITION_LABEL,
  dayLabel,
  useMyEquipment,
  useRepairActions,
  useRepairRequests,
  type HeldItem,
  type MyEquipment,
} from "@/lib/store/assets";
import { isOpenFault } from "./fault-queue";
import { ReportFaultDialog } from "./report-fault";

/**
 * What one person is holding, as they see it: at `/equipment`, at
 * `/people/assets` for somebody who does not run the register, and on a tab of
 * their profile.
 *
 * The person who has to hand the laptop back should be able to see what "the
 * laptop" means, what it cost, and what does not have to come back. Reading your
 * own needs no permission, so this draws for everybody.
 *
 * There is no return button: somebody cannot record their own return, HR checks
 * the condition on the way back. Saying "I've received this" is theirs alone, for
 * the opposite reason.
 */
export function MyEquipmentScreen() {
  const { employeeId } = useSession();
  const mine = useMyEquipment(employeeId);
  const holding = mine.kit?.counts.holding ?? 0;
  const mustReturn = mine.kit?.counts.mustReturn ?? 0;

  return (
    <>
      <PageHeader
        title="My equipment"
        {...(holding > 0
          ? {
              subline: (
                <>
                  <span>{holding === 1 ? "1 thing" : `${holding} things`}</span>
                  <span>
                    {mustReturn === 0
                      ? "Yours to keep"
                      : `${mustReturn} to hand back if you leave`}
                  </span>
                </>
              ),
            }
          : {})}
      />
      <PageBody>
        <Kit mine={mine} />
      </PageBody>
    </>
  );
}

/** The same list on a profile tab, which has no page header of its own. */
export function MyAssets() {
  const { employeeId } = useSession();
  return <Kit mine={useMyEquipment(employeeId)} />;
}

function Kit({ mine }: { mine: ReturnType<typeof useMyEquipment> }) {
  const { kit, loading, error, reload, acknowledge } = mine;
  const { requests } = useRepairRequests();
  const reporting = useOpened<HeldItem>();
  const holding = kit?.holding ?? [];
  const returned = kit?.returned ?? [];

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="your equipment"
      onRetry={reload}
      hasData={kit !== null}
      skeleton="list"
    >
      <div className="flex flex-col gap-10">
        {holding.length === 0 ? (
          <EmptyState
            plain
            icon={<Laptop aria-hidden="true" />}
            title="You have no company equipment"
          />
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {holding.map((item) => (
              <HeldRow
                key={item.assignmentId}
                item={item}
                /* The newest: the API refuses a second open report on one item. */
                fault={
                  requests.find(
                    (request) =>
                      request.assetId === item.itemId &&
                      (isOpenFault(request) || request.status === "REJECTED"),
                  ) ?? null
                }
                onAcknowledge={() => acknowledge(item.assignmentId)}
                onReport={() => reporting.show(item)}
              />
            ))}
          </ul>
        )}

        {returned.length > 0 && <HandedBack items={returned} />}
      </div>

      {reporting.about && (
        <ReportFaultDialog
          key={reporting.key}
          open={reporting.open}
          item={{ id: reporting.about.itemId, name: reporting.about.name }}
          onClose={reporting.close}
        />
      )}
    </LoadState>
  );
}

function HeldRow({
  item,
  fault,
  onAcknowledge,
  onReport,
}: {
  item: HeldItem;
  fault: ApiRepairRequest | null;
  onAcknowledge: () => Promise<void>;
  onReport: () => void;
}) {
  const { confirmReturn } = useRepairActions();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  /* A role can be without it, and the API then refuses the report. */
  const mayReport = useCan("REPORT_EQUIPMENT_FAULT");

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
    } catch (caught) {
      toast.push({
        title: "That did not go through",
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Try again in a moment.",
      });
    } finally {
      setBusy(false);
    }
  };

  const canReport = mayReport && !(fault !== null && isOpenFault(fault));
  /* The API's answer, never worked out here: the item has been sent back, and
     this is the person who reported it. */
  const main = fault?.mayConfirmReturn
    ? {
        label: "I have it back",
        run: () => void run(() => confirmReturn(fault.id)),
      }
    : item.acknowledgedAt === null
      ? { label: "I've received this", run: () => void run(onAcknowledge) }
      : null;

  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-body-sm font-medium text-ink">
          {item.name}
          <span className="tabular ml-2 text-meta font-normal text-muted">
            {item.tag}
          </span>
        </p>
        <p className="mt-0.5 text-body-sm text-muted">
          {item.value !== null && (
            <>
              <Money amount={item.value} size="inherit" />
              {" · "}
            </>
          )}
          {[
            item.acknowledgedAt
              ? `received ${dayLabel(item.acknowledgedAt)}`
              : `given to you ${dayLabel(item.assignedOn)}`,
            `${CONDITION_LABEL[item.conditionOut].toLowerCase()} when you got it`,
            item.returnRequired ? null : "yours to keep",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {fault ? (
          <div className="mt-2">
            <StatusLine tone={isOpenFault(fault) ? "waiting" : "quiet"}>
              {/* The API's wording for the step it is at. */}
              {fault.statusLabel}
            </StatusLine>
            <p className="mt-0.5 text-body-sm text-body">{fault.fault}</p>
            {fault.note && (
              <p className="mt-0.5 text-body-sm text-muted">{fault.note}</p>
            )}
          </div>
        ) : (
          item.status === "LOST" && (
            <StatusLine tone="waiting" className="mt-2">
              Marked lost
            </StatusLine>
          )
        )}
      </div>

      <div className="flex items-center gap-2 max-sm:w-full">
        {main ? (
          <>
            <Button
              variant="outline"
              size="sm"
              className="max-sm:flex-1"
              loading={busy}
              onClick={main.run}
            >
              {main.label}
            </Button>
            <RowActions
              label={`More for ${item.name}`}
              items={[
                {
                  label: "Report a fault",
                  icon: <Wrench />,
                  available: canReport,
                  onSelect: onReport,
                },
              ]}
            />
          </>
        ) : (
          canReport && (
            <Button
              variant="outline"
              size="sm"
              className="max-sm:flex-1"
              onClick={onReport}
            >
              Report a fault
            </Button>
          )
        )}
      </div>
    </li>
  );
}

/** "I gave that back in March" is settled here. */
function HandedBack({ items }: { items: MyEquipment["returned"] }) {
  return (
    <LedgerSection title="Handed back">
      <ul className="divide-y divide-line border-y border-line">
        {items.map((item) => (
          <li
            key={item.assignmentId}
            className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-3 text-body-sm"
          >
            <span className="text-ink">
              {item.name}
              <span className="tabular ml-2 text-meta text-muted">
                {item.tag}
              </span>
            </span>
            <span className="text-muted">
              {[
                dayLabel(item.returnedOn),
                item.conditionBack &&
                  CONDITION_LABEL[item.conditionBack].toLowerCase(),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </LedgerSection>
  );
}
