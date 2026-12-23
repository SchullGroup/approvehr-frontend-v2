"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  DescriptionList,
  Drawer,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  type RowActionItem,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import {
  payComponentsApi,
  type ApiPayComponent,
} from "@/lib/api/pay-components";
import {
  amountLine,
  basisOf,
  flagChips,
  money,
  percent,
  type FlagChip,
} from "@/lib/pay/flags";
import { scheduleText } from "@/lib/pay/schedule";
import {
  useAssignManyToComponent,
  usePayComponentDetail,
} from "@/lib/store/pay-components";
import { shortDate } from "@/lib/today";
import { useOpened } from "@/components/payroll/use-opened";
import { HMO_CODE, type Rates } from "./component-form";
import { HmoDetails } from "./hmo-details";
import { useComponentPeople } from "./use-component-people";
import { ChoosePeople, GiveToPeople, hasOwnFigure } from "./who-gets-it";

/**
 * One allowance or deduction: how much, how it is taxed, and who is on it.
 *
 * `start` opens straight onto choosing people, for one that was just added for
 * "people I choose" and so goes to nobody yet.
 */
export function ComponentDrawer({
  open,
  component,
  rates,
  editable,
  actions,
  start = false,
  onClose,
  onEdit,
  onChanged,
}: {
  open: boolean;
  component: ApiPayComponent;
  rates: Rates;
  /** May define a component. */
  editable: boolean;
  /** The row's own menu, so the two cannot offer different things. */
  actions: RowActionItem[];
  start?: boolean;
  onClose: () => void;
  onEdit: () => void;
  /** Somebody was added or taken off. */
  onChanged: () => void;
}) {
  const { detail, loading, error, reload } = usePayComponentDetail(
    component.id,
  );
  const isHmo = component.code === HMO_CODE;
  const hmo = useComponentPeople(component.id, isHmo && editable);
  const { editable: canAssign } = useAssignManyToComponent();
  const choosing = useOpened<"all" | "some">();
  const [removing, setRemoving] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const allowance = component.kind === "ALLOWANCE";
  const everyone = component.applyMode === "PERMANENT";
  const onIt = detail?.assignees ?? [];
  /* The amount above is everybody's unless somebody has their own. */
  const own = onIt.some(
    (person) => person.amountKobo !== null || person.rate !== null,
  );
  const live = !component.archived;

  /* The tick list pays everybody the component's own amount, so it needs one;
     without it each person is added with an amount. */
  const canTick = live && editable && hasOwnFigure(component);
  const canGive = live && canAssign;
  const first = canTick ? "all" : canGive ? "some" : null;

  const [started, setStarted] = useState(false);
  if (start && !started) {
    setStarted(true);
    if (first) choosing.show(first);
  }

  const changed = () => {
    reload();
    onChanged();
    if (isHmo) hmo.reload();
  };

  async function takeOff(assignmentId: string) {
    setRemoving(assignmentId);
    setRefused(null);
    try {
      await payComponentsApi.removeAssignment(assignmentId);
      changed();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setRemoving(null);
    }
  }

  const facts = flagChips(
    {
      kind: component.kind,
      taxable: component.taxable,
      pensionable: component.pensionable,
      preTax: component.preTax,
    },
    rates,
  );
  const terms = allowance ? ["Tax", "Pension"] : ["Tax"];

  const menu: RowActionItem[] = [
    ...(first === "all" && canGive
      ? [
          {
            label: "Add people at another amount",
            onSelect: () => choosing.show("some"),
          },
        ]
      : []),
    ...actions,
  ];

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title={component.name}
        footer={
          first || menu.length > 0 ? (
            <div className="flex w-full items-center gap-2">
              {first && (
                <Button variant="accent" onClick={() => choosing.show(first)}>
                  {first === "all"
                    ? allowance
                      ? "Choose who gets it"
                      : "Choose who pays it"
                    : "Add people"}
                </Button>
              )}
              {live && editable && (
                <Button variant="outline" onClick={onEdit}>
                  Edit
                </Button>
              )}
              {menu.length > 0 && (
                <RowActions
                  className="ml-auto"
                  label={`More for ${component.name}`}
                  items={menu}
                />
              )}
            </div>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-8">
          <div>
            <p className="tabular text-h4 font-semibold text-ink">
              {amountLine(component)}
            </p>
            {!component.active && !component.archived && (
              <StatusLine tone="quiet" className="mt-1.5">
                Switched off
              </StatusLine>
            )}
            {component.archived && (
              <StatusLine tone="quiet" className="mt-1.5">
                Archived
              </StatusLine>
            )}
            <DescriptionList
              layout="rows"
              className="mt-6 border-y border-line py-2.5"
              items={[
                ...facts.map((fact, i) => ({
                  term: terms[i] ?? fact.label,
                  value: <Fact fact={fact} />,
                })),
                ...(allowance
                  ? [{ term: "Paid", value: scheduleText(component.schedule) }]
                  : []),
              ]}
            />
          </div>

          {isHmo && hmo.data && <HmoDetails data={hmo.data} />}

          <LedgerSection title={allowance ? "Who gets it" : "Who pays it"}>
            {refused && (
              <Callout tone="danger" className="mb-3">
                {refused}
              </Callout>
            )}
            {everyone && (
              <p className="text-body-sm text-ink">
                Everyone on the payroll.
                {onIt.length > 0 && " These people were also added by name."}
              </p>
            )}
            {!(everyone && !loading && !error && onIt.length === 0) && (
              <LoadState
                loading={loading}
                error={error}
                subject="who is on it"
                onRetry={reload}
                skeleton="list"
              >
                {onIt.length === 0 ? (
                  <p className="text-body-sm text-muted">Nobody yet.</p>
                ) : (
                  <TableWrap
                    caption={`Who is on ${component.name}`}
                    className={LEDGER_TABLE}
                  >
                    <THead>
                      <TH>Person</TH>
                      {own && <TH align="right">How much</TH>}
                      {canGive && (
                        <TH>
                          <span className="sr-only">Take off</span>
                        </TH>
                      )}
                    </THead>
                    <TBody>
                      {onIt.map((person) => (
                        <TR key={person.assignmentId}>
                          <TDPrimary
                            title={person.name}
                            {...(person.effectiveTo
                              ? {
                                  subtitle: `Until ${shortDate(person.effectiveTo)}`,
                                }
                              : {})}
                          />
                          {own && (
                            <TD align="right" className="tabular">
                              {person.amountKobo !== null
                                ? money(person.amountKobo)
                                : person.rate !== null
                                  ? `${percent(person.rate)} of ${basisOf(component.basis)}`
                                  : null}
                            </TD>
                          )}
                          {canGive && (
                            <TD align="right">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={removing !== null}
                                loading={removing === person.assignmentId}
                                aria-label={`Take ${person.name} off ${component.name}`}
                                onClick={() =>
                                  void takeOff(person.assignmentId)
                                }
                              >
                                Take off
                              </Button>
                            </TD>
                          )}
                        </TR>
                      ))}
                    </TBody>
                  </TableWrap>
                )}
              </LoadState>
            )}
          </LedgerSection>
        </div>
      </Drawer>

      {choosing.about === "all" && (
        <ChoosePeople
          key={choosing.key}
          open={choosing.open}
          component={component}
          onClose={choosing.close}
          onSaved={changed}
        />
      )}
      {choosing.about === "some" && (
        <GiveToPeople
          key={choosing.key}
          open={choosing.open}
          component={component}
          onIt={new Set(onIt.map((person) => person.employeeId))}
          onClose={choosing.close}
          onSaved={changed}
        />
      )}
    </>
  );
}

/** "Taxed", with what that does to somebody's pay behind the grey icon. */
function Fact({ fact }: { fact: FlagChip }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {fact.label}
      <InfoTooltip label={`What "${fact.label}" means`} text={fact.why} />
    </span>
  );
}
