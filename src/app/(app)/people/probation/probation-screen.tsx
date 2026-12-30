"use client";

import { formatDay } from "@/lib/time";
import { useState } from "react";
import { CalendarClock, Settings2 } from "lucide-react";
import {
  Button,
  ButtonLink,
  EmptyState,
  Field,
  Input,
  LedgerSection,
  Modal,
  RowActions,
  StatusLine,
  Switch,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  useToast,
  LoadState,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useCan } from "@/lib/permissions";
import { useFeatureSettings } from "@/lib/store/features";
import { useProbation } from "@/lib/store/probation";
import type { ApiProbationRow } from "@/lib/api/endpoints";
import { ProbationDecisionDialog } from "./decision-dialog";

/** Said once at the top when there is no API behind the list. */
const READ_ONLY_NOTE =
  "Probation decisions need the API, so nothing can be decided here.";

/**
 * Whose probation is ending, and who is on one nobody dated.
 *
 * Both answer "what does probation need from me". The second matters because
 * anybody imported as "probation" arrives with no date, and nothing would ever
 * prompt a decision about them. Overdue people lead.
 */
export function ProbationScreen() {
  const { due, needsADate, loading, error, readOnly, reload } = useProbation();
  const [deciding, setDeciding] = useState<ApiProbationRow | null>(null);

  const [settings, setSettings] = useState(false);
  const mayDecide = useCan("EDIT_RECORDS");

  const rows = [...due].sort((a, b) => a.daysRemaining - b.daysRemaining);

  return (
    <>
      <PageHeader
        title="Probation"
        action={
          <RowActions
            label="More for probation"
            items={[
              {
                label: "Probation settings",
                icon: <Settings2 />,
                onSelect: () => setSettings(true),
              },
            ]}
          />
        }
      />
      <PageBody className="flex flex-col gap-10">
        <LoadState
          loading={loading}
          error={error}
          subject="the probation list"
          onRetry={reload}
          skeleton="table"
        >
          {readOnly && (
            <p className="text-body-sm text-muted">{READ_ONLY_NOTE}</p>
          )}
          {rows.length === 0 && needsADate.length === 0 ? (
            <EmptyState
              mood="all-clear"
              icon={<CalendarClock aria-hidden="true" />}
              title="No probations ending in the next 30 days"
            />
          ) : (
            <>
              {rows.length > 0 && (
                <TableWrap caption="Probations ending in the next 30 days or already past">
                  <THead>
                    <TH>Employee</TH>
                    <TH className="hidden sm:table-cell">Ends</TH>
                    <TH className="hidden sm:table-cell">Status</TH>
                    {mayDecide && (
                      <TH align="right">
                        <span className="sr-only">Decide</span>
                      </TH>
                    )}
                  </THead>
                  <TBody>
                    {rows.map((row) => (
                      <TR key={row.employeeId}>
                        <TDPrimary
                          avatar={row.name}
                          personId={row.employeeId}
                          title={
                            <TextLink href={`/people/${row.employeeId}`}>
                              {row.name}
                            </TextLink>
                          }
                          subtitle={
                            <>
                              {row.jobTitle}
                              <span className="block sm:hidden">
                                <Ends row={row} />
                              </span>
                            </>
                          }
                        />
                        <TD className="tabular hidden text-muted sm:table-cell">
                          {formatDay(row.probationEndsAt)}
                        </TD>
                        <TD className="hidden sm:table-cell">
                          <Ends row={row} />
                        </TD>
                        {mayDecide && (
                          <TD align="right">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={readOnly}
                              onClick={() => setDeciding(row)}
                            >
                              Decide
                            </Button>
                          </TD>
                        )}
                      </TR>
                    ))}
                  </TBody>
                </TableWrap>
              )}

              {needsADate.length > 0 && (
                <LedgerSection title="No end date yet">
                  <TableWrap caption="People on probation with no end date recorded">
                    <THead>
                      <TH>Employee</TH>
                      <TH className="hidden sm:table-cell">Started</TH>
                      <TH>On probation for</TH>
                      {mayDecide && (
                        <TH align="right">
                          <span className="sr-only">Set a date</span>
                        </TH>
                      )}
                    </THead>
                    <TBody>
                      {needsADate.map((row) => (
                        <TR key={row.employeeId}>
                          <TDPrimary
                            avatar={row.name}
                            personId={row.employeeId}
                            title={
                              <TextLink href={`/people/${row.employeeId}`}>
                                {row.name}
                              </TextLink>
                            }
                            subtitle={row.jobTitle}
                          />
                          <TD className="tabular hidden text-muted sm:table-cell">
                            {formatDay(row.startDate)}
                          </TD>
                          <TD className="tabular">
                            {row.daysSinceStart >= 60
                              ? `${Math.floor(row.daysSinceStart / 30)} months`
                              : `${row.daysSinceStart} days`}
                          </TD>
                          {mayDecide && (
                            <TD align="right">
                              <ButtonLink
                                size="sm"
                                variant="outline"
                                href={`/people/${row.employeeId}?tab=employment`}
                              >
                                Set a date
                              </ButtonLink>
                            </TD>
                          )}
                        </TR>
                      ))}
                    </TBody>
                  </TableWrap>
                </LedgerSection>
              )}
            </>
          )}
        </LoadState>
      </PageBody>

      <ProbationSettings
        open={settings}
        onClose={() => setSettings(false)}
        demo={readOnly}
      />

      {deciding && (
        <ProbationDecisionDialog
          row={deciding}
          onClose={() => setDeciding(null)}
        />
      )}
    </>
  );
}

function whenItEnds(days: number): string {
  if (days < 0) return days === -1 ? "1 day overdue" : `${-days} days overdue`;
  if (days === 0) return "Ends today";
  return days === 1 ? "Ends tomorrow" : `In ${days} days`;
}

/**
 * The company's probation rule, in a pop-up on the module's own screen: this is
 * the only probation surface in the product, so there is no settings page for
 * it.
 *
 * `MANAGE_SETTINGS`, not `EDIT_RECORDS`: deciding one person's probation and
 * deciding the company's policy are different acts. Demo mode refuses it,
 * because what the switch does is put an end date on a new hire, and that
 * happens on the API and nowhere else.
 */
function ProbationSettings({
  open,
  onClose,
  demo,
}: {
  open: boolean;
  onClose: () => void;
  demo: boolean;
}) {
  const features = useFeatureSettings();
  const toast = useToast();
  const tracking = features.flags.probationTracking;
  const locked = demo || !features.editable;

  const [months, setMonths] = useState<string | null>(null);
  const shown = months ?? String(features.probationMonths);
  const parsed = Number(shown);
  /* The API's own clamp. Refused here as well as there so somebody is told
     before they press rather than by a 422 afterwards. */
  const monthsProblem =
    !Number.isInteger(parsed) || parsed < 1 || parsed > 24
      ? "A probation runs between 1 and 24 months."
      : null;
  const dirty = months !== null && parsed !== features.probationMonths;

  async function set(next: boolean) {
    try {
      await features.setFeature("probationTracking", next);
      toast.push({
        tone: "success",
        title: next
          ? "New hires will be given a probation end date"
          : "New hires will not be given a probation end date",
      });
    } catch (error) {
      toast.push({
        tone: "danger",
        title: "That was refused",
        ...(error instanceof Error ? { detail: error.message } : {}),
      });
    }
  }

  async function saveMonths() {
    if (monthsProblem) return;
    try {
      await features.setProbationMonths(parsed);
      setMonths(null);
      toast.push({
        tone: "success",
        title: `A probation here now runs ${parsed} months`,
        detail: "Nobody already on one has moved.",
      });
    } catch (error) {
      toast.push({
        tone: "danger",
        title: "That was refused",
        ...(error instanceof Error ? { detail: error.message } : {}),
      });
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Probation settings">
      <div className="flex flex-col gap-5">
        <Switch
          label="Give new hires a probation end date"
          checked={tracking}
          disabled={
            locked ||
            features.loading ||
            features.saving === "probationTracking"
          }
          onChange={(event) => void set(event.target.checked)}
        />

        {tracking && !demo && (
          <div className="flex flex-col gap-2">
            <Field
              label="Months on probation"
              {...(monthsProblem
                ? { error: monthsProblem }
                : {
                    help: "People already on probation keep their date.",
                  })}
            >
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={24}
                  className="w-24"
                  value={shown}
                  disabled={locked}
                  onChange={(e) => setMonths(e.currentTarget.value)}
                />
                {dirty && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={
                      monthsProblem !== null ||
                      features.saving === "probationTracking"
                    }
                    onClick={() => void saveMonths()}
                  >
                    Save
                  </Button>
                )}
              </div>
            </Field>
          </div>
        )}

        {locked && (
          <p className="text-body-sm text-muted">
            {demo
              ? "This needs the API."
              : "Only somebody who manages settings can change this."}
          </p>
        )}
      </div>
    </Modal>
  );
}

function Ends({ row }: { row: { daysRemaining: number } }) {
  return (
    <StatusLine tone={row.daysRemaining <= 7 ? "waiting" : "quiet"}>
      {whenItEnds(row.daysRemaining)}
    </StatusLine>
  );
}
