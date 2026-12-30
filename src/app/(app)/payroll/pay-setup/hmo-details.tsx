"use client";

import Link from "next/link";
import { DescriptionList, Disclosure } from "@/components/ui";
import type { ApiComponentPeople } from "@/lib/api/pay-components";

/**
 * Who the HMO is with, and whose member ID is still missing.
 *
 * Only the HMO premium's people list carries `memberNumber` — the API leaves the
 * key off every other component's list — so its presence is how this knows it is
 * looking at the HMO. Absent and null are different: a list with no such key is
 * not claiming that nobody has an ID, so this renders nothing for it.
 *
 * It counts only people who are on it: somebody who is not has no card to enter.
 */
export function HmoDetails({ data }: { data: ApiComponentPeople }) {
  const carriesIds = data.people.some((person) => "memberNumber" in person);
  if (!carriesIds) return null;

  const covered = data.people.filter((person) => person.on);
  const missing = covered.filter((person) => !person.memberNumber);
  const onFile = covered.length - missing.length;

  return (
    <div>
      <DescriptionList
        layout="rows"
        items={[
          {
            term: "HMO provider",
            value: data.provider ? (
              data.provider
            ) : (
              <span className="text-muted">Not on file</span>
            ),
          },
          {
            term: "Member IDs",
            value:
              covered.length === 0
                ? "Nobody is on it yet"
                : `${onFile} of ${covered.length} on file`,
          },
        ]}
      />

      {missing.length > 0 && (
        <Disclosure
          level={4}
          title="Still without a member ID"
          meta={
            <span className="tabular text-meta text-muted">
              {missing.length}
            </span>
          }
          className="mt-2.5 rounded-none border-x-0"
          buttonClassName="rounded-none px-0"
          panelClassName="border-t-0 px-0 pt-0"
        >
          <ul className="flex max-h-56 flex-col divide-y divide-line overflow-y-auto">
            {missing.map((person) => (
              <li
                key={person.employeeId}
                className="flex items-center justify-between gap-3 py-2"
              >
                <span className="text-body-sm text-ink">{person.name}</span>
                <Link
                  href={`/people/${person.employeeId}`}
                  className="text-body-sm text-accent-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                >
                  Open record
                </Link>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}
