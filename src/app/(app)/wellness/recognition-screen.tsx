"use client";

import { useState } from "react";
import { Flag, Lock, Trash2 } from "lucide-react";
import {
  type PickerOption,
  Avatar,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  LoadState,
  Modal,
  RowActions,
  SearchPicker,
  SegmentedControl,
  SuccessMoment,
  Switch,
  Textarea,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import { LoadMore } from "@/components/portal/load-more";
import { WellnessArt } from "@/components/wellness";
import {
  REPORT_REASON_MAX,
  reportingUnavailable,
  type ApiRecognition,
} from "@/lib/api/wellness";
import { useCan } from "@/lib/permissions";
import { useEmployeeSearch } from "@/lib/store/employees-api";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import {
  useRecognitions,
  useWellnessActions,
  type RecognitionKind,
} from "@/lib/store/wellness";
import { formatDateShort } from "@/lib/time";
import { DialogActions, refusalText } from "../settings/setting-rows";
import { ReportedKudos } from "./kudos-reports";
import { WellnessAction } from "./wellness-shell";

/**
 * Recognition: thanking a colleague, in public or in private.
 *
 * ## Private means two people
 *
 * A private kudos is read by the person who gave it and the person who got it.
 * Not HR, not an administrator: to anybody else it is not there at all, and the
 * API answers a 404 rather than a refusal that would confirm it exists. That is
 * why "To you" and "From you" are the only lists that show private ones, and why
 * the company feed never does.
 *
 * ## Why there is no leaderboard
 *
 * A count of kudos per person would invite people to farm it, and the API caps
 * a giver at ten in any rolling day for the same reason. This screen lists
 * thanks as sentences and counts nobody.
 *
 * This is not health data, so there is no consent: the default is shared, and
 * the other choice is one switch in the form.
 *
 * ## Reporting
 *
 * Anybody who can see a kudos can report it, and it leaves their list once the
 * API has said it took the report (a 204), not before. Reporting sends the
 * words, the giver, the recipient and the reporter's name to the administrators
 * who manage company settings, and the dialog says so before it is sent. Those
 * administrators get one quiet line over the list while a report is open, drawn
 * only when they hold the permission **and** the API answered the list; see
 * `kudos-reports.tsx`.
 */

const KINDS: { value: RecognitionKind; label: string }[] = [
  { value: "feed", label: "Everyone" },
  { value: "received", label: "To you" },
  { value: "given", label: "From you" },
];

const EMPTY: Record<RecognitionKind, string> = {
  feed: "No kudos yet",
  received: "Nobody has thanked you yet",
  given: "You have not thanked anybody yet",
};

export function RecognitionScreen() {
  const [kind, setKind] = useState<RecognitionKind>("feed");
  const [giving, setGiving] = useState(false);
  const [removing, setRemoving] = useState<ApiRecognition | null>(null);
  const [reporting, setReporting] = useState<ApiRecognition | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const canModerate = useCan("MANAGE_SETTINGS");
  const list = useRecognitions(kind);
  const actions = useWellnessActions();
  const toast = useToast();
  const { employeeId } = useSession();

  const remove = async (row: ApiRecognition) => {
    setBusy(true);
    setRefused(null);
    try {
      await actions.removeRecognition(row.id);
      list.remove(row.id);
      setRemoving(null);
    } catch (error) {
      setRefused(refusalText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <WellnessAction>
        <Button variant="accent" onClick={() => setGiving(true)}>
          Give kudos
        </Button>
      </WellnessAction>

      <div className="flex flex-col gap-5">
        {canModerate && <ReportedKudos onRemoved={list.remove} />}

        <SegmentedControl
          label="Show"
          value={kind}
          onChange={setKind}
          options={KINDS}
          className="self-start"
        />

        <LoadState
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          hasData={list.rows.length > 0}
          subject="the kudos"
          skeleton="list"
        >
          {list.rows.length === 0 ? (
            <EmptyState
              art={<WellnessArt name="pear" mood="happy" size={112} />}
              title={EMPTY[kind]}
              compact
            />
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {list.rows.map((row) => (
                <KudosRow
                  key={row.id}
                  row={row}
                  me={employeeId}
                  onRemove={() => {
                    setRefused(null);
                    setRemoving(row);
                  }}
                  onReport={() => setReporting(row)}
                />
              ))}
            </ul>
          )}
          {list.rows.length > 0 && (
            <LoadMore
              shown={list.rows.length}
              total={list.total}
              noun={["kudos", "kudos"]}
              hasMore={list.hasMore}
              loading={list.loadingMore}
              error={list.moreError}
              onLoadMore={list.loadMore}
            />
          )}
        </LoadState>
      </div>

      {giving && (
        <GiveDialog onClose={() => setGiving(false)} onGiven={list.reload} />
      )}

      {removing && (
        <ConfirmDialog
          open
          onClose={() => setRemoving(null)}
          loading={busy}
          notice={refused}
          title="Delete this kudos?"
          body={
            removing.shared
              ? "It comes off the company feed for everybody."
              : "It is deleted for you and for them."
          }
          confirmLabel="Delete"
          onConfirm={() => void remove(removing)}
        />
      )}

      {reporting && (
        <ReportDialog
          row={reporting}
          me={employeeId}
          onClose={() => setReporting(null)}
          onReported={(row) => {
            /* The API said 204, so this is true now: it has gone to the
               administrators, and it is gone from this list. */
            list.remove(row.id);
            setReporting(null);
            toast.push({
              tone: "info",
              title: "Reported",
              detail: "It is hidden from you now.",
            });
          }}
        />
      )}
    </>
  );
}

function KudosRow({
  row,
  me,
  onRemove,
  onReport,
}: {
  row: ApiRecognition;
  /** The signed-in person's employee id, to say "You" instead of their name. */
  me: string | null;
  onRemove: () => void;
  onReport: () => void;
}) {
  const timeZone = useOrgTimezone();
  const [open, setOpen] = useState(false);
  const mine = row.fromEmployeeId === me;
  const long = row.message.length > 240;

  const items: RowActionItem[] = [
    /* Not on a kudos you gave: you can delete that one. */
    ...(mine
      ? []
      : [
          {
            key: "report",
            label: "Report",
            icon: <Flag aria-hidden="true" className="size-4" />,
            onSelect: onReport,
          },
        ]),
    ...(row.canDelete
      ? [
          {
            key: "delete",
            label: "Delete",
            icon: <Trash2 aria-hidden="true" className="size-4" />,
            tone: "danger" as const,
            onSelect: onRemove,
          },
        ]
      : []),
  ];

  return (
    <li className="flex items-start gap-4 py-5">
      <Avatar name={row.fromName} size="md" />
      <div className="min-w-0 flex-1">
        <p className="text-body-sm text-body">
          <span className="font-medium text-ink">
            {mine ? "You" : row.fromName}
          </span>{" "}
          thanked{" "}
          <span className="font-medium text-ink">
            {row.toEmployeeId === me ? "you" : row.toName}
          </span>
        </p>
        <p className="flex flex-wrap items-center gap-x-3 text-meta text-muted">
          <span>{formatDateShort(row.createdAt, timeZone)}</span>
          {!row.shared && (
            <span className="inline-flex items-center gap-1">
              <Lock aria-hidden="true" className="size-3.5" />
              Private
            </span>
          )}
        </p>
        <p
          className={
            open || !long
              ? "mt-2 max-w-prose text-body-md whitespace-pre-line text-ink [overflow-wrap:anywhere]"
              : "mt-2 line-clamp-3 max-w-prose text-body-md whitespace-pre-line text-ink [overflow-wrap:anywhere]"
          }
        >
          {row.message}
        </p>
        {long && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((was) => !was)}
            className="mt-1 text-body-sm font-medium text-accent-text underline-offset-4 hover:underline"
          >
            {open ? "Show less" : "Read all"}
          </button>
        )}
      </div>
      {items.length > 0 && (
        <RowActions
          label={`Actions for the kudos from ${row.fromName} to ${row.toName}`}
          items={items}
        />
      )}
    </li>
  );
}

/* ----------------------------------------------------------------- report */

/** How much is left to write, said only when it is nearly used up. */
function Left({ text, max }: { text: string; max: number }) {
  if (text.length < max * 0.8) return null;
  return (
    <span className="tabular text-meta text-muted">
      {text.length}/{max}
    </span>
  );
}

/**
 * Says what reporting does before it is done, and says "Reported" only when the
 * API did it. A route that is not there yet, or no connection, reads as
 * "isn't available right now" and nothing is claimed.
 */
function ReportDialog({
  row,
  me,
  onClose,
  onReported,
}: {
  row: ApiRecognition;
  me: string | null;
  onClose: () => void;
  onReported: (row: ApiRecognition) => void;
}) {
  const actions = useWellnessActions();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setRefused(null);
    try {
      await actions.reportRecognition(row.id, reason);
      onReported(row);
    } catch (error) {
      setRefused(
        reportingUnavailable(error)
          ? "Reporting isn't available right now."
          : refusalText(error),
      );
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Report this kudos"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          label="Report"
          onCancel={onClose}
          onSave={() => void send()}
        />
      }
    >
      <div className="flex flex-col gap-5">
        <blockquote className="border-l-2 border-line-strong pl-4">
          <p className="text-meta text-muted">
            {row.fromEmployeeId === me ? "You" : row.fromName} thanked{" "}
            {row.toEmployeeId === me ? "you" : row.toName}
          </p>
          <p className="mt-0.5 line-clamp-3 text-body-sm whitespace-pre-line text-ink">
            {row.message}
          </p>
        </blockquote>
        <p className="text-body-sm leading-relaxed text-body">
          This hides it from you and sends it to your company&apos;s
          administrators. They will see what it says, who gave it, who it was
          for and that you reported it.
        </p>
        <Field label="Why?" optional>
          <Textarea
            rows={3}
            maxLength={REPORT_REASON_MAX}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <Left text={reason} max={REPORT_REASON_MAX} />
        </Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------- give */

const MESSAGE_MAX = 500;

function GiveDialog({
  onClose,
  onGiven,
}: {
  onClose: () => void;
  /** Called the moment the API has the kudos, before the dialog closes. */
  onGiven: () => void;
}) {
  const actions = useWellnessActions();
  const { employeeId } = useSession();
  /* Found by typing, a handful at a time. This used to read the first two
     hundred people and filter them in the browser, so in a company of two
     hundred and one the last colleague could not be thanked. Yourself is left
     out here, and the chosen person is held below, not looked up in a list
     that changes under every search. */
  const search = useEmployeeSearch({ excludeId: employeeId });
  const [recipient, setRecipient] = useState<PickerOption | null>(null);
  const [message, setMessage] = useState("");
  const [shared, setShared] = useState(true);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<{
    name: string;
    shared: boolean;
  } | null>(null);

  const to = recipient?.value ?? "";
  const text = message.trim();

  const send = async () => {
    setShown(true);
    if (to === "" || text === "") return;
    setBusy(true);
    setRefused(null);
    try {
      await actions.giveRecognition({
        toEmployeeId: to,
        message: text,
        shared,
      });
      /* The API has answered with the saved kudos, so "sent" is true. The dialog
         says so itself, and the list behind it already shows the new one. */
      setSentTo({ name: recipient?.label ?? "your colleague", shared });
      onGiven();
    } catch (error) {
      setRefused(refusalText(error));
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <Modal open onClose={onClose} title="Give kudos" size="sm">
        <SuccessMoment
          align="center"
          headingLevel={3}
          art={<WellnessArt name="pear" mood="cheering" size={120} />}
          title={`Kudos sent to ${sentTo.name}`}
          lead={
            sentTo.shared
              ? "It is on the company feed."
              : `Only you and ${sentTo.name} can read it.`
          }
          actions={
            <Button variant="accent" onClick={onClose}>
              Done
            </Button>
          }
        />
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Give kudos"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          label="Send kudos"
          onCancel={onClose}
          onSave={() => void send()}
        />
      }
    >
      <div className="flex flex-col gap-5">
        <Field
          label="Who"
          {...(shown && to === "" ? { error: "Choose who to thank." } : {})}
        >
          <SearchPicker
            selected={recipient}
            onSelect={setRecipient}
            onQueryChange={search.search}
            options={search.options}
            pending={search.pending}
            failed={search.failed}
            onRetry={search.retry}
            more={search.more}
            placeholder="Search for a colleague"
            aria-label="Who"
          />
        </Field>
        <Field
          label="What for"
          {...(shown && text === "" ? { error: "Say what for." } : {})}
        >
          <Textarea
            rows={4}
            maxLength={MESSAGE_MAX}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          <Left text={message} max={MESSAGE_MAX} />
        </Field>
        <Switch
          label="Share on the company feed"
          /* Follows the switch (UAT 23 Nov, U108: SELF-15). It said "Off, and
             only you and Ngozi can read it" over a switch that was on, and the
             kudos went to the company feed. */
          description={
            shared
              ? "On: everyone in the company can read it."
              : `Off: only you and ${recipient?.label ?? "the person you thank"} can read it.`
          }
          checked={shared}
          onChange={(event) => setShared(event.target.checked)}
        />
      </div>
    </Modal>
  );
}
