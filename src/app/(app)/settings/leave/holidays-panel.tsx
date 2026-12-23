"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  IconButton,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { reasonOf } from "@/components/settings/setting-rows";
import { HOLIDAY_DELETE_EFFECTS, type PublicHolidayRow } from "@/lib/api/leave";
import { spokenDay } from "@/lib/api/shifts";
import { shortDate } from "@/lib/today";
import {
  refreshHolidayYear,
  useHolidayMutations,
  usePublicHolidays,
} from "@/lib/store/holidays";
import { RowMenu } from "../../people/attendance/page-menu";
import { ConfirmDates } from "./confirm-dates";
import { HolidayForm } from "./holiday-form";

const dates = (n: number): string =>
  `${String(n)} ${n === 1 ? "date" : "dates"}`;

/**
 * A year's public holidays: a dated list, and a row opens its form.
 *
 * Adding or removing a date changes what people are paid. Attendance, overtime,
 * payroll's unpaid days and the help desk's clock all read this table by date.
 *
 * Deleting is the dangerous one, because nothing refuses it. No request or
 * payslip points at a holiday, so the API has nothing to check. Leave already
 * granted and an approved payroll keep their figures; everything worked out live
 * starts treating the day as ordinary. The dialog says so rather than asking
 * "are you sure?".
 */
export function HolidaysPanel({
  year,
  onYear,
  adding,
}: {
  year: number;
  onYear: (year: number) => void;
  /** Opened by the button in the page's header. */
  adding: { open: boolean; key: string; close: () => void };
}) {
  const calendar = usePublicHolidays(year);
  const mutations = useHolidayMutations();
  const editing = useOpened<PublicHolidayRow>();
  const deleting = useOpened<PublicHolidayRow>();
  const confirming = useOpened<true>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const unconfirmed = calendar.holidays.filter((row) => !row.confirmed);
  const suggested = calendar.suggested ?? 0;

  /** Read again, and go to the year a date was put in so it is not out of sight. */
  const follow = (date: string) => {
    const at = Number(date.slice(0, 4));
    calendar.reload();
    if (at === year) return;
    refreshHolidayYear(at);
    onYear(at);
  };

  const remove = async () => {
    if (!deleting.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await mutations.remove(deleting.about.id);
      calendar.reload();
      deleting.close();
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <LedgerSection
        title={String(year)}
        action={
          <div className="flex items-center gap-2">
            <IconButton
              label={`Show ${String(year - 1)}`}
              onClick={() => onYear(year - 1)}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </IconButton>
            <IconButton
              label={`Show ${String(year + 1)}`}
              onClick={() => onYear(year + 1)}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </IconButton>
          </div>
        }
      >
        {/* One thing at a time: the suggestions first, since approving them is
            what puts the dates on this list. */}
        {suggested > 0 ? (
          <Waiting
            text={`${String(suggested)} suggested ${suggested === 1 ? "holiday" : "holidays"} waiting for approval`}
          >
            <ButtonLink href="/approvals" variant="outline" size="sm">
              Open approvals
            </ButtonLink>
          </Waiting>
        ) : (
          unconfirmed.length > 0 && (
            <Waiting text={`${dates(unconfirmed.length)} not confirmed yet`}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => confirming.show(true)}
              >
                Check the dates
              </Button>
            </Waiting>
          )
        )}

        <LoadState
          loading={calendar.loading}
          error={calendar.error}
          subject={`the ${String(year)} holiday calendar`}
          onRetry={calendar.reload}
          hasData={calendar.holidays.length > 0}
          skeleton="table"
        >
          {calendar.holidays.length === 0 ? (
            <p className="border-t border-line py-4 text-body-sm text-muted">
              No public holidays on file for {year}.
            </p>
          ) : (
            <TableWrap
              caption={`Public holidays for ${String(year)}`}
              className={LEDGER_TABLE}
            >
              <THead>
                <TH>Holiday</TH>
                <TH>Date</TH>
                <TH>
                  <span className="sr-only">More</span>
                </TH>
              </THead>
              <TBody>
                {calendar.holidays.map((holiday) => (
                  <TR
                    key={holiday.id}
                    interactive
                    onClick={rowClick(() => editing.show(holiday))}
                  >
                    <TDPrimary
                      title={
                        <button
                          type="button"
                          onClick={() => editing.show(holiday)}
                        >
                          {holiday.name}
                        </button>
                      }
                      subtitle={
                        holiday.confirmed ? undefined : (
                          <StatusLine tone="waiting">
                            Not confirmed yet
                          </StatusLine>
                        )
                      }
                    />
                    <TD className="tabular whitespace-nowrap">
                      <span className="max-sm:hidden">
                        {spokenDay(holiday.date)}
                      </span>
                      {/* A phone has room for "Thu 1 Jan". */}
                      <span className="sm:hidden">
                        {spokenDay(holiday.date).slice(0, 3)}{" "}
                        {shortDate(holiday.date)}
                      </span>
                    </TD>
                    <TD align="right" className="w-12">
                      <RowMenu
                        label={`More for ${holiday.name}`}
                        items={[
                          {
                            label: "Delete",
                            tone: "danger",
                            onSelect: () => {
                              setRefused(null);
                              deleting.show(holiday);
                            },
                          },
                        ]}
                      />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </LoadState>
      </LedgerSection>

      <HolidayForm
        key={adding.key}
        open={adding.open}
        holiday={null}
        onClose={adding.close}
        onSave={async (body) => {
          await mutations.create(body);
          follow(body.date);
          adding.close();
        }}
      />

      {editing.about && (
        <HolidayForm
          key={editing.key}
          open={editing.open}
          holiday={editing.about}
          onClose={editing.close}
          onSave={async (body) => {
            if (editing.about) await mutations.update(editing.about.id, body);
            follow(body.date);
            editing.close();
          }}
        />
      )}

      {confirming.about && (
        <ConfirmDates
          key={confirming.key}
          open={confirming.open}
          dates={unconfirmed}
          onConfirm={async (id) => {
            await mutations.confirm(id);
            calendar.reload();
          }}
          onClose={confirming.close}
        />
      )}

      <ConfirmDialog
        open={deleting.open}
        onClose={deleting.close}
        loading={busy}
        notice={refused}
        title={`Delete ${deleting.about?.name ?? "this holiday"}?`}
        confirmLabel="Delete the date"
        onConfirm={() => void remove()}
        body={`${HOLIDAY_DELETE_EFFECTS} This cannot be undone.`}
      />
    </>
  );
}

function Waiting({
  text,
  children,
}: {
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-body-sm text-muted">
      <span>{text}</span>
      {children}
    </div>
  );
}
