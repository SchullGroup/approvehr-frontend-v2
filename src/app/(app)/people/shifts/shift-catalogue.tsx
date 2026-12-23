"use client";

import { useMemo, useState } from "react";
import {
  Button,
  ConfirmDialog,
  Field,
  FieldRow,
  Input,
  LEDGER_TABLE,
  LedgerSection,
  Modal,
  Select,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  crossesMidnight,
  hoursLabel,
  timesLabel,
  type ApiPattern,
  type ApiShift,
} from "@/lib/api/shifts";
import { useShiftMutations } from "@/lib/store/shifts";
import { cn } from "@/lib/cn";
import { RowMenu } from "../attendance/page-menu";
import { useOpened } from "../attendance/use-opened";
import { CycleStrip } from "./cycle-strip";
import { colourFor, shiftColours, type ShiftColour } from "./palette";

/**
 * The shifts a company has, and the cycles built out of them.
 *
 * Two lists rather than two routes: a cycle is a sequence of shifts and cannot
 * be written without them in front of you.
 *
 * ## Three refusals that are features
 *
 * - **A shift's start and end move together.** Sending one without the other
 *   changes how long every future shift lasts and leaves `crossesMidnight`
 *   derived from a half-updated pair, so the API refuses it and this form always
 *   sends both.
 * - **Archiving is refused while the shift is on a future rota or inside a
 *   cycle**, and the message names which. Rotas already worked still point at
 *   it, so nothing is ever deleted.
 * - **Editing a cycle does not rewrite anybody's existing rota.** A cycle is a
 *   template; the rota is the record. Putting people on the new one is a
 *   deliberate second act, and the form says how many are on the old.
 */
export function ShiftCatalogue({
  shifts,
  patterns,
  editable,
  onChanged,
}: {
  shifts: ApiShift[];
  patterns: ApiPattern[];
  /**
   * `MANAGE_SHIFTS`, not the rota grant. This tab defines what a shift *is*,
   * and changing a shift's hours moves every rota already built on it. A
   * supervisor who rosters people every week needs `MANAGE_ROTA` and should not
   * be able to redefine the night shift under everybody at the same time.
   *
   * Controls the reader cannot use are simply absent.
   */
  editable: boolean;
  onChanged: () => void;
}) {
  const { archiveShift } = useShiftMutations();
  const colours = useMemo(() => shiftColours(shifts), [shifts]);

  const shiftForm = useOpened<ApiShift | "new">();
  const patternForm = useOpened<ApiPattern | "new">();
  const archiving = useOpened<ApiShift>();
  const [busy, setBusy] = useState(false);
  /* A refused archive is said in the dialog: it names the blocker ("Nights is
     on the rota 94 times from 19 Aug"), and that is the thing to act on. */
  const [blocked, setBlocked] = useState<string | null>(null);

  const archive = async () => {
    if (!archiving.value) return;
    setBusy(true);
    setBlocked(null);
    try {
      await archiveShift(archiving.value.id);
      archiving.hide();
      onChanged();
    } catch (caught) {
      setBlocked(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-12">
      <LedgerSection
        title="Shifts"
        action={
          editable ? (
            <Button
              variant="accent"
              size="sm"
              onClick={() => shiftForm.show("new")}
            >
              Add a shift
            </Button>
          ) : undefined
        }
      >
        {shifts.length === 0 ? (
          <Nothing>No shifts yet.</Nothing>
        ) : (
          <>
            <div className="max-sm:hidden">
              <TableWrap className={LEDGER_TABLE} caption="Shifts">
                <THead>
                  <TH>Shift</TH>
                  <TH>Hours</TH>
                  <TH align="right">Paid</TH>
                  <TH align="right">Unpaid break</TH>
                  <TH align="right">Days on the rota</TH>
                  <TH align="right">
                    <span className="sr-only">Actions</span>
                  </TH>
                </THead>
                <TBody>
                  {shifts.map((shift) => (
                    <TR key={shift.id}>
                      <TDPrimary
                        title={<ShiftName shift={shift} colours={colours} />}
                      />
                      <TD className="tabular">{timesLabel(shift)}</TD>
                      <TD align="right" className="tabular text-ink">
                        {hoursLabel(shift.paidMinutes)}
                      </TD>
                      <TD align="right" className="tabular">
                        {shift.unpaidBreakMinutes > 0
                          ? hoursLabel(shift.unpaidBreakMinutes)
                          : ""}
                      </TD>
                      <TD align="right" className="tabular">
                        {shift.timesRostered > 0 ? shift.timesRostered : ""}
                      </TD>
                      <TD align="right" className="w-16 py-1">
                        {menuFor(shift)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            </div>
            <ul className="divide-y divide-line border-y border-line sm:hidden">
              {shifts.map((shift) => (
                <li
                  key={shift.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-body-sm font-medium text-ink">
                      <ShiftName shift={shift} colours={colours} />
                    </p>
                    <p className="tabular mt-0.5 text-meta text-muted">
                      {`${timesLabel(shift)}, ${hoursLabel(shift.paidMinutes)} paid`}
                    </p>
                  </div>
                  {menuFor(shift)}
                </li>
              ))}
            </ul>
          </>
        )}
      </LedgerSection>

      {(patterns.length > 0 || (editable && shifts.length > 0)) && (
        <LedgerSection
          title="Cycles"
          action={
            editable && shifts.length > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => patternForm.show("new")}
              >
                Add a cycle
              </Button>
            ) : undefined
          }
        >
          {patterns.length === 0 ? (
            <Nothing>
              For a rotation that does not fit a week, like four on, four off.
            </Nothing>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {patterns.map((pattern) => (
                <li
                  key={pattern.id}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-8 gap-y-2">
                    <div className="min-w-0 sm:w-56">
                      <p className="text-body-sm font-medium text-ink">
                        {pattern.name}
                      </p>
                      <p className="tabular mt-0.5 text-meta text-muted">
                        {[
                          `${String(pattern.shiftDaysPerCycle)} on, ${String(pattern.cycleDays - pattern.shiftDaysPerCycle)} off`,
                          pattern.peopleOn > 0 &&
                            `${String(pattern.peopleOn)} ${pattern.peopleOn === 1 ? "person" : "people"}`,
                          pattern.archived && "archived",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                    <CycleStrip pattern={pattern} colours={colours} />
                  </div>
                  <RowMenu
                    label={`Actions for ${pattern.name}`}
                    items={[
                      {
                        label: "Edit",
                        available: editable && !pattern.archived,
                        onSelect: () => patternForm.show(pattern),
                      },
                    ]}
                  />
                </li>
              ))}
            </ul>
          )}
        </LedgerSection>
      )}

      {shiftForm.value && (
        <ShiftForm
          key={`shift-${String(shiftForm.key)}`}
          open={shiftForm.open}
          existing={shiftForm.value === "new" ? null : shiftForm.value}
          onClose={shiftForm.hide}
          onDone={onChanged}
        />
      )}
      {patternForm.value && (
        <PatternForm
          key={`cycle-${String(patternForm.key)}`}
          open={patternForm.open}
          existing={patternForm.value === "new" ? null : patternForm.value}
          shifts={shifts.filter((row) => !row.archived)}
          colours={colours}
          onClose={patternForm.hide}
          onDone={onChanged}
        />
      )}
      <ConfirmDialog
        open={archiving.open}
        onClose={() => {
          archiving.hide();
          setBlocked(null);
        }}
        onConfirm={() => void archive()}
        title={`Archive ${archiving.value?.name ?? "this shift"}?`}
        confirmLabel="Archive"
        tone="primary"
        loading={busy}
        {...(blocked ? { notice: blocked } : {})}
        body="It comes off the lists you pick from. Days already worked keep pointing at it, so no old rota or payslip changes."
      />
    </div>
  );

  function menuFor(shift: ApiShift) {
    return (
      <RowMenu
        label={`Actions for ${shift.name}`}
        items={[
          {
            label: "Edit",
            available: editable && !shift.archived,
            onSelect: () => shiftForm.show(shift),
          },
          {
            label: "Archive",
            available: editable && !shift.archived,
            onSelect: () => archiving.show(shift),
          },
        ]}
      />
    );
  }
}

function Nothing({ children }: { children: React.ReactNode }) {
  return (
    <p className="border-t border-line py-5 text-body-sm text-muted">
      {children}
    </p>
  );
}

function ShiftName({
  shift,
  colours,
}: {
  shift: ApiShift;
  colours: Map<string, ShiftColour>;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className={cn(
          "size-3 shrink-0 rounded-sm",
          colourFor(colours, shift.id).swatch,
        )}
      />
      {shift.name}
      {(shift.archived || !shift.active) && (
        <span className="font-normal text-muted">
          {shift.archived ? "archived" : "switched off"}
        </span>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- shift form */

/** What fits in a square when nobody has said: the first letter. */
const shortFor = (name: string) => name.trim().slice(0, 1).toUpperCase();

function ShiftForm({
  open,
  existing,
  onClose,
  onDone,
}: {
  open: boolean;
  existing: ApiShift | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { createShift, updateShift } = useShiftMutations();

  const [name, setName] = useState(existing?.name ?? "");
  /* Follows the name until somebody types one of their own. */
  const [ownShort, setOwnShort] = useState(existing?.shortName ?? null);
  const shortName = ownShort ?? shortFor(name);
  const [startTime, setStartTime] = useState(existing?.startTime ?? "06:00");
  const [endTime, setEndTime] = useState(existing?.endTime ?? "14:00");
  const [breakMinutes, setBreakMinutes] = useState(
    String(existing?.unpaidBreakMinutes ?? 30),
  );
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const crosses = crossesMidnight(startTime, endTime);

  const submit = async () => {
    setBusy(true);
    setRefused(null);
    try {
      const body = {
        name: name.trim(),
        shortName: shortName.trim(),
        /* Both times, always. One without the other is refused. */
        startTime,
        endTime,
        unpaidBreakMinutes: Number(breakMinutes) || 0,
      };
      if (existing) await updateShift(existing.id, body);
      else await createShift(body);
      onDone();
      onClose();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : "Add a shift"}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void submit()}
            loading={busy}
            disabled={name.trim().length < 2 || shortName.trim().length < 1}
          >
            {existing ? "Save" : "Add shift"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Name" required>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nights"
            maxLength={60}
          />
        </Field>
        <FieldRow phone="pair">
          <Field label="Starts" required>
            <Input
              type="time"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
            />
          </Field>
          <Field
            label="Ends"
            required
            {...(crosses ? { help: "Ends the next morning" } : {})}
          >
            <Input
              type="time"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
            />
          </Field>
        </FieldRow>
        <FieldRow phone="pair">
          <Field label="Unpaid break, minutes">
            <Input
              type="number"
              min={0}
              max={480}
              value={breakMinutes}
              onChange={(event) => setBreakMinutes(event.target.value)}
            />
          </Field>
          <Field label="Short name, for the rota" required>
            <Input
              value={shortName}
              onChange={(event) => setOwnShort(event.target.value)}
              placeholder="N"
              maxLength={4}
            />
          </Field>
        </FieldRow>
        {existing && existing.timesRostered > 0 && (
          <p className="text-body-sm text-muted">
            New hours apply to every day already on the rota.
          </p>
        )}
        {refused && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------- pattern form */

const REST = "";

/**
 * Building a cycle.
 *
 * One choice per day, and the number of days **is** the cycle length: there is no
 * separate field for it to contradict. Four on, four off is eight entries, the
 * same way the API holds it.
 */
function PatternForm({
  open,
  existing,
  shifts,
  colours,
  onClose,
  onDone,
}: {
  open: boolean;
  existing: ApiPattern | null;
  shifts: ApiShift[];
  colours: Map<string, ShiftColour>;
  onClose: () => void;
  onDone: () => void;
}) {
  const { createPattern, updatePattern } = useShiftMutations();

  const [name, setName] = useState(existing?.name ?? "");
  const [days, setDays] = useState<string[]>(
    existing
      ? existing.sequence.map((entry) => entry ?? REST)
      : [shifts[0]?.id ?? REST, shifts[0]?.id ?? REST, REST, REST],
  );
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const working = days.filter((entry) => entry !== REST).length;

  const setDay = (index: number, value: string) =>
    setDays((current) =>
      current.map((entry, i) => (i === index ? value : entry)),
    );

  const submit = async () => {
    setBusy(true);
    setRefused(null);
    try {
      const sequence = days.map((entry) => (entry === REST ? null : entry));
      if (existing) {
        await updatePattern(existing.id, { name: name.trim(), sequence });
      } else {
        await createPattern({ name: name.trim(), sequence });
      }
      onDone();
      onClose();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : "Add a cycle"}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void submit()}
            loading={busy}
            disabled={name.trim().length < 2 || working === 0}
          >
            {existing ? "Save cycle" : "Add cycle"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Name" required>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Four on, four off"
            maxLength={60}
          />
        </Field>

        <div>
          <p className="text-body-sm font-medium text-ink">
            {`${String(days.length)} days, ${String(working)} on`}
          </p>
          <FieldRow phone="pair" className="mt-2 gap-y-2 sm:grid-cols-4">
            {days.map((entry, index) => (
              <div key={index} className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "tabular flex size-7 shrink-0 items-center justify-center rounded-sm border text-meta font-medium",
                    entry === REST
                      ? "border-transparent bg-canvas text-muted"
                      : colourFor(colours, entry).block,
                  )}
                >
                  {index + 1}
                </span>
                <Select
                  aria-label={`Day ${String(index + 1)}`}
                  value={entry}
                  onChange={(event) => setDay(index, event.target.value)}
                >
                  <option value={REST}>Off</option>
                  {shifts.map((shift) => (
                    <option key={shift.id} value={shift.id}>
                      {shift.name}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </FieldRow>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDays((current) => [...current, REST])}
              disabled={days.length >= 42}
            >
              Add a day
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDays((current) => current.slice(0, -1))}
              disabled={days.length <= 1}
            >
              Remove the last day
            </Button>
          </div>
        </div>

        {existing && existing.peopleOn > 0 && (
          <p className="text-body-sm text-muted">
            {`${String(existing.peopleOn)} ${existing.peopleOn === 1 ? "person is" : "people are"} on this cycle. Saving does not move their rota.`}
          </p>
        )}
        {refused && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}
      </div>
    </Modal>
  );
}
