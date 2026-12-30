"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { periodLabel } from "@/lib/api/payroll";
import { usePayrollActions } from "@/lib/store/payroll";

/**
 * Work a month out and open it. The home page and "Another month" both do this.
 *
 * `reload` is for the run page itself, which is already open: without it the page
 * moved to the new month and did not know it had been run.
 */
export function useStartPayroll(reload?: () => void | Promise<void>) {
  const router = useRouter();
  const actions = usePayrollActions();
  const { push } = useToast();
  /** The month being worked out, for `StartingPage`. */
  const [starting, setStarting] = useState<string | null>(null);

  async function start(input: { period: string; payDate: string }) {
    setStarting(input.period);
    try {
      await actions.prepare(input);
      await reload?.();
      router.push(`/payroll/runs/new?period=${input.period}`);
    } catch (caught) {
      setStarting(null);
      push({
        title: `${periodLabel(input.period)} payroll did not start`,
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    }
  }

  return { start, starting };
}
