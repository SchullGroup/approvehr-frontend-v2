"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import {
  tidyApi,
  type ApiTidyFinding,
  type TidyAccepted,
} from "@/lib/api/tidy";
import { tidyFindings, type TidyPatch } from "@/lib/tidy-rules";
import { todayDate } from "@/lib/today";
import type { Employee } from "@/lib/types";
import { useFetched } from "@/lib/use-fetched";
import { useEmployeeStore } from "./employees";
import { createPersistedState } from "./persisted";
import { useSession } from "./session";

/**
 * "Tidy records", from whichever source is live.
 *
 * Connected, the API finds the mistakes, saves what is accepted and remembers what is left. The
 * demo does the same with its own copy of the rules over the records in this browser.
 */

const EMPTY: { left: string[] } = { left: [] };
const demoLeft = createPersistedState({
  key: "approvehr.tidy.store",
  empty: EMPTY,
});

const listOf = (signal: AbortSignal) => tidyApi.list(signal);

export function useTidyRecords() {
  const { isConnected, isLoading } = useSession();
  const { directory, update } = useEmployeeStore();
  const { left } = useSyncExternalStore(
    demoLeft.subscribe,
    demoLeft.read,
    demoLeft.getServerSnapshot,
  );
  const fetched = useFetched("tidy", isConnected && !isLoading, listOf);
  const { data, reload } = fetched;
  /* Taken off the screen as they are dealt with, so the list does not blank and come back for
     every one of them. */
  const [gone, setGone] = useState<readonly string[]>([]);

  const demo = useMemo(
    () => (isConnected ? null : tidyFindings(directory.map(row), todayDate())),
    [isConnected, directory],
  );

  const findings: ApiTidyFinding[] = demo
    ? demo.filter((one) => !left.includes(one.key))
    : (data?.findings ?? []).filter((one) => !gone.includes(one.key));

  const accept = useCallback(
    async (key: string): Promise<TidyAccepted> => {
      if (demo) {
        const changes = demo.find((one) => one.key === key)?.changes ?? [];
        for (const { employeeId, patch } of changes)
          update(employeeId, recordPatch(patch));
        return { changed: changes.length, refused: [] };
      }
      const answer = await tidyApi.accept(key);
      /* What is left of a group that was partly refused is a new finding. */
      if (answer.refused.length > 0) reload();
      else setGone((was) => [...was, key]);
      return answer;
    },
    [demo, update, reload],
  );

  const leave = useCallback(
    async (key: string, take = true) => {
      if (demo) {
        const was = demoLeft.current().left.filter((one) => one !== key);
        demoLeft.commit({ left: take ? [...was, key] : was });
        return;
      }
      await tidyApi.leave(key, take);
      setGone((was) =>
        take ? [...was, key] : was.filter((one) => one !== key),
      );
      /* Read again since it was left, so the list no longer holds it. */
      if (!take && !data?.findings.some((one) => one.key === key)) reload();
    },
    [demo, data, reload],
  );

  return {
    findings,
    loading: isLoading || fetched.loading,
    error: fetched.error,
    connected: isConnected,
    reload,
    accept,
    /** Take one off the list for good, or put it back with `false`. */
    leave,
  };
}

const row = (person: Employee) => ({
  id: person.id,
  firstName: person.firstName,
  lastName: person.lastName,
  middleName: person.middleName ?? null,
  jobTitle: person.jobTitle,
  email: person.email || null,
  personalEmail: person.personalEmail ?? null,
  workEmail: null,
  addressLine: person.addressLine,
  dateOfBirth: person.dateOfBirth ?? null,
  startDate: person.startDate,
});

/** The demo's record has one work address, and keeps it where a suggestion would clear it. */
function recordPatch(patch: TidyPatch): Partial<Employee> {
  const { email, ...rest } = patch;
  delete rest.workEmail;
  return { ...rest, ...(email ? { email } : {}) };
}
