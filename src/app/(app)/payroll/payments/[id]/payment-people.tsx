"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Button,
  FilterBar,
  LEDGER_TABLE,
  LedgerSection,
  Money,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import {
  naira,
  type ApiBatchDetail,
  type ApiPaymentInstruction,
} from "@/lib/api/payments";
import { cn } from "@/lib/cn";
import { people } from "../format";
import { groupPeople, peopleToFix, type PeopleGroup } from "./payment-copy";

/** A list longer than this is folded, and can be searched. */
const FOLD_AFTER = 20;

/**
 * Who was not paid, who is waiting, and who was, each under its own name.
 *
 * Not one list with a status on every line: "was everybody paid" is the question
 * this page is opened with, and sixty rows saying Paid with three that do not
 * hides the answer.
 */
export function PaymentPeople({ batch }: { batch: ApiBatchDetail }) {
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const whole = groupPeople(batch);
  const why = new Map(
    peopleToFix(batch).map((person) => [person.row.id, person.why]),
  );
  /* Above the first list long enough to need it, so three people who were not
     paid still come first. */
  const long = whole.find((group) => group.rows.length > FOLD_AFTER)?.label;
  const groups = whole
    .map((group) => ({
      ...group,
      count: group.rows.length,
      rows: needle
        ? group.rows.filter((row) =>
            row.payeeName.toLowerCase().includes(needle),
          )
        : group.rows,
    }))
    /* The one with the search box stays while somebody is typing in it. */
    .filter((group) => group.rows.length > 0 || group.label === long);
  const single = whole.length === 1;

  return (
    <div className="flex flex-col gap-10">
      {groups.map((group) => (
        <Group
          key={`${group.key}-${group.label}`}
          group={group}
          title={single ? "People" : `${group.label} (${String(group.count)})`}
          fold={!needle}
          why={why}
          {...(group.label === long
            ? {
                search: (
                  <FilterBar
                    search={search}
                    onSearchChange={setSearch}
                    searchPlaceholder="Find a person"
                    searchLabel="Find a person in this payment"
                    className="mb-2"
                  />
                ),
              }
            : {})}
        />
      ))}
    </div>
  );
}

function Group({
  group,
  title,
  fold,
  why,
  search,
}: {
  group: PeopleGroup;
  title: string;
  fold: boolean;
  why: ReadonlyMap<string, string>;
  search?: React.ReactNode;
}) {
  const [all, setAll] = useState(false);
  const folded = fold && !all && group.rows.length > FOLD_AFTER;
  const rows = folded ? group.rows.slice(0, FOLD_AFTER) : group.rows;
  const unpaid = group.key === "unpaid";
  return (
    <LedgerSection title={title}>
      {search}
      {rows.length === 0 ? (
        <p className="py-4 text-body-sm text-muted">Nobody by that name.</p>
      ) : (
        <TableWrap
          caption={title}
          className={cn(LEDGER_TABLE, "max-sm:[&_:is(th,td):last-child]:pr-0")}
        >
          <THead>
            <TH>Person</TH>
            {unpaid && <TH className="max-sm:hidden">Why</TH>}
            <TH align="right">Amount</TH>
          </THead>
          <TBody>
            {rows.map((row) => (
              <PersonRow key={row.id} row={row} why={why.get(row.id)} />
            ))}
          </TBody>
        </TableWrap>
      )}
      {folded && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => setAll(true)}
        >
          Show all {people(group.rows.length)}
        </Button>
      )}
    </LedgerSection>
  );
}

function PersonRow({
  row,
  why,
}: {
  row: ApiPaymentInstruction;
  /** Why they were not paid, or cannot be. */
  why: string | undefined;
}) {
  const router = useRouter();
  /* A payee with no record is a real state, and `/people/null` is not a page. */
  const href = row.employeeId ? `/people/${row.employeeId}` : null;
  /* Where it went, in full: a masked number cannot answer "did this go to the
     right account", and the file this reader can download has every digit. */
  const bank = row.bankName.trim();
  const number = row.accountNumber.trim();
  /* The number first: on a phone the end of the line is what gets cut. */
  const account =
    [number, bank].filter(Boolean).join(", ") || "No bank details";
  return (
    <TR
      {...(href
        ? { interactive: true, onClick: rowClick(() => router.push(href)) }
        : {})}
    >
      <TDPrimary
        className="w-full max-w-0 sm:w-1/2"
        avatar={row.payeeName}
        personId={row.employeeId}
        avatarTone="accent"
        title={
          href ? (
            <Link
              href={href}
              className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
            >
              {row.payeeName}
            </Link>
          ) : (
            row.payeeName
          )
        }
        subtitle={
          <>
            <span className="tabular block truncate">{account}</span>
            {why && <span className="block sm:hidden">{why}</span>}
          </>
        }
      />
      {why && (
        <TD className="max-w-80 text-body-sm text-body max-sm:hidden">{why}</TD>
      )}
      <TD align="right">
        <Money amount={naira(row.amountKobo)} decimals />
      </TD>
    </TR>
  );
}
