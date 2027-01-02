"use client";

import { useState } from "react";
import {
  ApprovalMark,
  Button,
  ButtonLink,
  EmptyState,
  LoadState,
  TextLink,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import type { ApiTidyFinding, TidyAccepted } from "@/lib/api/tidy";
import { sourceNote } from "@/lib/demo";
import { useTidyRecords } from "@/lib/store/tidy";
import { fieldHref, saysNow, whatIsWrong, wouldSay } from "./words";

const refusalOf = (error: unknown) =>
  error instanceof ApiError ? error.message : "That was not saved. Try again.";

/** Names shown before the rest are asked for. */
const NAMES = 12;

/**
 * Old mistakes in staff records, one row each, with what it should say.
 *
 * Accept saves it on the record. Leave it takes the row away for good. A date of birth or a start
 * date is never guessed: the row opens the field instead.
 */
export function TidyRecordsScreen() {
  const { findings, loading, error, connected, reload, accept, leave } =
    useTidyRecords();
  const [left, setLeft] = useState<ApiTidyFinding | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const undo = async () => {
    if (!left) return;
    setRefused(null);
    try {
      await leave(left.key, false);
      setLeft(null);
    } catch (caught) {
      setRefused(refusalOf(caught));
    }
  };

  return (
    <>
      <PageHeader
        title="Tidy records"
        breadcrumb={[
          { href: "/people", label: "Employees" },
          { href: "/people/tidy", label: "Tidy records" },
        ]}
        {...(sourceNote(connected)
          ? {
              meta: (
                <span className="text-meta text-muted">
                  {sourceNote(connected)}
                </span>
              ),
            }
          : {})}
      />
      <PageBody className="flex flex-col gap-4">
        {left && (
          <p
            role="status"
            className="flex flex-wrap items-center gap-x-3 text-body-sm text-muted"
          >
            {`Left as it is: ${whatIsWrong(left).toLowerCase()}.`}
            <Button size="sm" variant="ghost" onClick={() => void undo()}>
              Undo
            </Button>
          </p>
        )}
        {refused && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}
        <LoadState
          loading={loading}
          error={error}
          subject="the records to tidy"
          onRetry={reload}
          skeleton="table"
          hasData={findings.length > 0}
        >
          {findings.length === 0 ? (
            <EmptyState
              art={<ApprovalMark state="done" size={104} />}
              title="Nothing to tidy"
            />
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {findings.map((finding) => (
                <Finding
                  key={finding.key}
                  finding={finding}
                  onAccept={() => accept(finding.key)}
                  onLeave={async () => {
                    await leave(finding.key);
                    setLeft(finding);
                  }}
                />
              ))}
            </ul>
          )}
        </LoadState>
      </PageBody>
    </>
  );
}

function Finding({
  finding,
  onAccept,
  onLeave,
}: {
  finding: ApiTidyFinding;
  onAccept: () => Promise<TidyAccepted>;
  onLeave: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<"accept" | "leave" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const { people, byHand } = finding;
  const shown = all ? people : people.slice(0, NAMES);
  const suggested = wouldSay(finding);
  /* Which row a button is for, said to somebody who hears the buttons alone. */
  const forWhom = (
    <span className="sr-only">
      {`, ${people.length === 1 ? people[0]!.name : whatIsWrong(finding).toLowerCase()}`}
    </span>
  );

  const run = async (what: "accept" | "leave") => {
    setBusy(what);
    setRefused(null);
    try {
      if (what === "leave") {
        await onLeave();
        return;
      }
      const answer = await onAccept();
      if (answer.refused.length > 0)
        setRefused(
          answer.refused.map((one) => `${one.name}: ${one.reason}`).join(" "),
        );
    } catch (caught) {
      setRefused(refusalOf(caught));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 py-4 text-body-sm">
      <div className="min-w-0 flex-1 basis-72">
        <p className="font-medium text-ink">{whatIsWrong(finding)}</p>
        <p className="mt-1 text-muted">
          {shown.map((person, index) => (
            <span key={person.id}>
              {index > 0 && ", "}
              <TextLink
                href={
                  byHand ? fieldHref(person.id, byHand) : `/people/${person.id}`
                }
              >
                {person.name}
              </TextLink>
            </span>
          ))}
          {people.length > shown.length && (
            <>
              {" "}
              <button
                type="button"
                className="font-medium text-accent-text underline-offset-2 hover:underline"
                onClick={() => setAll(true)}
              >
                {`and ${String(people.length - shown.length)} more`}
              </button>
            </>
          )}
        </p>
      </div>
      <dl className="grid min-w-0 flex-1 basis-72 grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted">Now</dt>
        <dd className="break-words text-ink">{saysNow(finding)}</dd>
        {suggested !== null && (
          <>
            <dt className="text-muted">Change to</dt>
            <dd className="break-words font-medium text-ink">{suggested}</dd>
          </>
        )}
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {suggested !== null ? (
          <Button
            size="sm"
            variant="outline"
            loading={busy === "accept"}
            disabled={busy !== null}
            onClick={() => void run("accept")}
          >
            Accept
            {forWhom}
          </Button>
        ) : (
          byHand &&
          people.length === 1 && (
            <ButtonLink
              size="sm"
              variant="outline"
              href={fieldHref(people[0]!.id, byHand)}
            >
              Correct it
              {forWhom}
            </ButtonLink>
          )
        )}
        <Button
          size="sm"
          variant="ghost"
          loading={busy === "leave"}
          disabled={busy !== null}
          onClick={() => void run("leave")}
        >
          Leave it
          {forWhom}
        </Button>
      </div>
      {refused && (
        <p role="alert" className="basis-full text-ink">
          {refused}
        </p>
      )}
    </li>
  );
}
