"use client";

import { useState } from "react";
import { useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { payrollApi, type PayrollRunDetail } from "@/lib/api/payroll";
import {
  bankPaymentFilename,
  bankPaymentSheets,
  unpayableCount,
} from "@/lib/payroll/bank-payment-schedule";
import { useCan } from "@/lib/permissions";
import { downloadXlsx, writeXlsx } from "@/lib/xlsx";

/** The Excel schedule a bank takes: one line per person, with their account. */
export function useBankSchedule(run: PayrollRunDetail | null) {
  const allowed = useCan("RUN_PAYROLL");
  const { push } = useToast();
  const [busy, setBusy] = useState(false);

  async function download(): Promise<boolean> {
    if (!run) return false;
    setBusy(true);
    try {
      const register = await payrollApi.bankRegister(run.id);
      downloadXlsx(
        bankPaymentFilename(register),
        writeXlsx(bankPaymentSheets(register)),
      );
      const missing = unpayableCount(register);
      push({
        tone: "success",
        title: "Bank schedule downloaded",
        ...(missing > 0
          ? {
              detail: `${String(missing)} ${missing === 1 ? "person needs" : "people need"} bank details before the bank can pay them.`,
            }
          : {}),
      });
      return true;
    } catch (error) {
      push({
        tone: "danger",
        title: "Bank schedule not downloaded",
        detail:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    available: allowed && Boolean(run?.preparedAt),
    busy,
    download,
  };
}
