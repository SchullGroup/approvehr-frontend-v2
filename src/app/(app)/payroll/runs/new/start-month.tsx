"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ButtonLink,
  Card,
  CardBody,
  Field,
  Input,
} from "@/components/ui";
import {
  periodLabel,
  pickRun,
  runHref,
  type PayrollRun,
} from "@/lib/api/payroll";
import { openElsewhere } from "@/lib/payroll/run-stage";
import { defaultPayDate, payDateForMonth } from "./pay-date";
import { useStartPayroll } from "./use-start-payroll";

/**
 * Starting a month: which one, and when people are paid.
 *
 * The API runs one month at a time, so a month still open is said here, with
 * the way to it, rather than after the button has been pressed.
 */
export function StartMonth({
  runs,
  startWith,
  onStarted,
}: {
  runs: readonly PayrollRun[];
  /** Read the list of payrolls again, before the page moves to the new one. */
  onStarted: () => void | Promise<void>;
  /** The month the page opens on. */
  startWith: string;
}) {
  const router = useRouter();
  const { start, starting } = useStartPayroll(onStarted);
  const [period, setPeriod] = useState(startWith);
  const [payDate, setPayDate] = useState(() => defaultPayDate(startWith));

  const there = pickRun(runs, period, null);
  const blocking = there ? null : openElsewhere(runs, period);

  return (
    <Card className="max-w-xl">
      <CardBody className="flex flex-col gap-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Month" required>
            <Input
              type="month"
              value={period}
              onChange={(event) => {
                const next = event.target.value;
                if (!next) return;
                setPayDate(payDateForMonth(payDate, period, next));
                setPeriod(next);
              }}
            />
          </Field>
          {!there && (
            <Field label="Pay day" required>
              <Input
                type="date"
                value={payDate}
                onChange={(event) =>
                  event.target.value && setPayDate(event.target.value)
                }
              />
            </Field>
          )}
        </div>

        {blocking && (
          <p className="text-body-sm text-body">
            {periodLabel(blocking.period)} is not finished. Approve or cancel it
            first.
          </p>
        )}

        <div>
          {there ? (
            <Button
              variant="accent"
              onClick={() => router.push(runHref(there))}
            >
              Open {periodLabel(period)} payroll
            </Button>
          ) : blocking ? (
            <ButtonLink variant="accent" href={runHref(blocking)}>
              Open {periodLabel(blocking.period)} payroll
            </ButtonLink>
          ) : (
            <Button
              variant="accent"
              loading={starting}
              onClick={() => void start({ period, payDate })}
            >
              Run {periodLabel(period)} payroll
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
