"use client";

import { useState } from "react";
import {
  Avatar,
  Button,
  Checkbox,
  Drawer,
  ProgressMeter,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
} from "@/components/ui";

/** One line of a starter's checklist, from either source. */
export type StarterStep = {
  id: string;
  label: string;
  done: boolean;
  /** Answered by their record, so it is not ticked here. */
  fromRecord: boolean;
  /** Said after the label: "HR · due 12 Jan". */
  note?: string;
  /** Their own profile, which HR can send back to them with a note. */
  canSendBack?: boolean;
};

export type Starter = {
  id: string;
  employeeId: string;
  name: string;
  /** "Product Designer · Product". */
  role: string;
  started: string;
  steps: StarterStep[];
};

/**
 * People still settling in: one row each, with what is left, and the checklist
 * in a side panel. The ticks and the finish are the caller's, because the
 * server's checklists and the demo's are kept in different places.
 */
export function StarterList({
  starters,
  canEdit,
  busyStep,
  finishing,
  refusal,
  onToggle,
  onFinish,
  onSendBack,
}: {
  starters: readonly Starter[];
  canEdit: boolean;
  busyStep?: string | null;
  /** The starter being finished, so only their button spins. */
  finishing: string | null;
  /** Why finishing was refused, for the starter it was refused for. */
  refusal?: { id: string; text: string } | null;
  onToggle: (starter: Starter, step: StarterStep, done: boolean) => void;
  onFinish: (starter: Starter) => void;
  /** Absent where there is no server to send it. */
  onSendBack?: (starter: Starter, step: StarterStep) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  /* Kept while the panel closes, and once they have dropped off the list. */
  const [last, setLast] = useState<Starter | null>(null);
  const open = starters.find((one) => one.id === openId) ?? null;
  const shown = open ?? last;

  const show = (starter: Starter) => {
    setLast(starter);
    setOpenId(starter.id);
  };

  const done = shown?.steps.filter((step) => step.done).length ?? 0;
  const complete = shown !== null && done === shown.steps.length;

  return (
    <>
      <TableWrap caption="People still onboarding, with what is left to do">
        <THead>
          <TH>Person</TH>
          <TH className="hidden sm:table-cell">Started</TH>
          <TH>Progress</TH>
          <TH className="hidden md:table-cell">Next</TH>
        </THead>
        <TBody>
          {starters.map((starter) => {
            const ticked = starter.steps.filter((step) => step.done).length;
            const next = starter.steps.find((step) => !step.done);
            return (
              <TR
                key={starter.id}
                interactive
                onClick={rowClick(() => show(starter))}
              >
                <TDPrimary
                  avatar={starter.name}
                  personId={starter.id}
                  title={
                    <button
                      type="button"
                      className="text-left font-medium text-ink hover:underline"
                      onClick={() => show(starter)}
                    >
                      {starter.name}
                    </button>
                  }
                  subtitle={starter.role}
                />
                <TD className="tabular hidden text-muted sm:table-cell">
                  {starter.started}
                </TD>
                <TD>
                  {starter.steps.length > 0 && (
                    <span className="flex items-center gap-3">
                      <span className="hidden w-24 sm:block">
                        <ProgressMeter
                          value={ticked}
                          max={starter.steps.length}
                          size="sm"
                          showValue={false}
                          tone={
                            ticked === starter.steps.length
                              ? "success"
                              : "accent"
                          }
                        />
                      </span>
                      <span className="tabular whitespace-nowrap text-muted">
                        {ticked} of {starter.steps.length}
                      </span>
                    </span>
                  )}
                  {starter.steps.length === 0 && (
                    <span className="text-muted">No checklist</span>
                  )}
                </TD>
                <TD className="hidden text-muted md:table-cell">
                  {next ? (
                    next.label
                  ) : canEdit ? (
                    <span className="flex flex-col items-start gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Finish ${starter.name}'s onboarding`}
                        loading={finishing === starter.id}
                        onClick={() => onFinish(starter)}
                      >
                        Finish onboarding
                      </Button>
                      {/* In the panel when it is open, so it is said once. */}
                      {refusal?.id === starter.id && open === null && (
                        <span role="alert" className="text-body-sm text-ink">
                          {refusal.text}
                        </span>
                      )}
                    </span>
                  ) : (
                    "Ready to finish"
                  )}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </TableWrap>

      <Drawer
        open={open !== null}
        onClose={() => setOpenId(null)}
        title={shown?.name ?? ""}
        {...(shown ? { description: shown.role } : {})}
        footer={
          shown && canEdit ? (
            <div className="flex flex-col gap-3">
              {refusal?.id === shown.id && (
                <p role="alert" className="text-body-sm text-ink">
                  {refusal.text}
                </p>
              )}
              <div className="flex justify-end">
                <Button
                  variant={complete ? "accent" : "secondary"}
                  loading={finishing === shown.id}
                  onClick={() => onFinish(shown)}
                >
                  Finish onboarding
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {shown && (
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <Avatar name={shown.name} employeeId={shown.id} />
              <p className="text-body-sm text-muted">
                Started {shown.started}
                <br />
                <TextLink href={`/people/${shown.employeeId}`}>
                  Open their record
                </TextLink>
              </p>
            </div>
            <ul className="flex flex-col divide-y divide-line border-y border-line empty:hidden">
              {shown.steps.map((step) => (
                <li
                  key={step.id}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <Checkbox
                    checked={step.done}
                    disabled={
                      step.fromRecord || !canEdit || busyStep === step.id
                    }
                    onChange={(event) =>
                      onToggle(shown, step, event.target.checked)
                    }
                    label={step.label}
                    {...(step.note ? { description: step.note } : {})}
                  />
                  {canEdit && step.canSendBack && onSendBack && (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Send ${shown.name}'s profile back`}
                      onClick={() => onSendBack(shown, step)}
                    >
                      Send back
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Drawer>
    </>
  );
}
