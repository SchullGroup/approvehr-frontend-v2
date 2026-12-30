"use client";

import {
  Card,
  CardBody,
  CardHeader,
  ColumnChart,
  Spinner,
} from "@/components/ui";
import { useAttendanceMonth } from "@/lib/store/attendance-history";
import { useOrgTimezone } from "@/lib/store/session";
import { todayIn } from "@/lib/time";

/**
 * Who came in on each of the last working days, as columns.
 *
 * One request for the month (the same one the attendance calendar makes), the last
 * ten working days up to today. A day nothing was recorded for is left out rather
 * than drawn as nobody coming in: an absence of records is not an absence of people.
 *
 * The API counts late people apart from `present`, so everybody who came in is the
 * two together, with the late ones shown as part of the column.
 */
export function AttendanceByDay() {
  const timeZone = useOrgTimezone();
  const today = todayIn(timeZone);
  const month = useAttendanceMonth(today.slice(0, 7));

  if (month.loading) {
    return (
      <Card as="article" className="h-full">
        <CardHeader title="Attendance by day" level={3} />
        <CardBody>
          <div className="flex items-center gap-2 py-6 text-body-sm text-muted">
            <Spinner size="sm" />
            Working it out
          </div>
        </CardBody>
      </Card>
    );
  }

  const days = month.days
    .filter(
      (day) =>
        day.kind === "WORKING" &&
        day.tracked &&
        !day.future &&
        day.date <= today,
    )
    .slice(-10);
  /* Nobody clocks in here, so ten empty columns would say nothing. */
  if (month.error || days.every((day) => day.present + day.late === 0))
    return null;

  return (
    <Card as="article" className="h-full">
      <CardHeader title="Attendance by day" level={3} />
      <CardBody>
        <ColumnChart
          shape="pill"
          height={170}
          points={days.map((day) => ({
            label: String(Number(day.date.slice(8, 10))),
            value: day.present + day.late,
            part: day.late,
          }))}
          partLabel="Late"
          restLabel="On time"
          format={(n) => String(n)}
          caption={`People who clocked in on each of the last ${String(days.length)} working days.`}
        />
      </CardBody>
    </Card>
  );
}
