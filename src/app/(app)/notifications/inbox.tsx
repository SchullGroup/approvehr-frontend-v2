"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BellOff, Check, X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Badge,
  Button,
  EmptyState,
  RowActions,
  SegmentedControl,
  LoadState,
  Skeleton,
  StatusLine,
  type EmptyMood,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { dayHeading, dayKey, fullStamp, timeLabel } from "@/lib/audit/language";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDay, formatMonth } from "@/lib/time";
import {
  useNotifications,
  type InboxItem,
  type InboxTab,
  type NotificationSeverity,
} from "@/lib/store/notifications";

/**
 * The notification inbox.
 *
 * ## What a row has to contain
 *
 * Four things, in this order: what happened, who or what it concerns, when, and
 * — where a decision is waiting — the button that goes straight to it. Anything
 * else is a row explaining itself, which is the failure mode `PARITY.md` Rule 4
 * exists to prevent. "Ngozi Eze's bank account changed" with **Open record**
 * beside it, not a paragraph about why bank changes are notified.
 *
 * The verb on the button comes from `entityType`, so it names the destination
 * rather than the mechanism. "Review payroll" tells you where you are about to land;
 * "View notification" would not.
 *
 * ## Unread, without relying on colour
 *
 * Three redundant channels, because one of them is colour and colour alone is
 * not a status:
 *
 * 1. **A dot.** Present when unread, absent when read — a difference in shape
 *    and presence, legible in greyscale and to anyone colour-blind.
 * 2. **Weight.** Unread titles are semibold, read titles are not.
 * 3. **Ground.** Unread rows sit on `surface`, read rows on `canvas`.
 *
 * And for a screen reader, which sees none of that: every unread row opens with
 * a visually hidden "Unread." so the state is announced with the message rather
 * than inferred from a decoration.
 *
 * ## Grouping by day
 *
 * Rows are grouped under Today / Yesterday / a weekday / a date. "Today" is
 * relative to `notifications.now`, which is the wall clock when connected and
 * the demo dataset's own day otherwise — see the note in
 * `lib/store/notifications.ts` for why the demo does not read the clock.
 *
 * ## Mark all read is deliberately quiet
 *
 * It is a ghost button beside the filters, not a primary action in the header.
 * The point of this page is to deal with things; clearing the badge without
 * reading them is an escape hatch, and an escape hatch should not be the most
 * prominent control on the screen.
 */

const TABS: { value: InboxTab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "action", label: "Needs you" },
  { value: "unread", label: "Unread" },
];

/** Most of these are news and say nothing. Only what asks something is marked. */
const ASKS: Record<NotificationSeverity, string | null> = {
  CRITICAL: "Urgent",
  ACTION: "Needs you",
  WARNING: "Check this",
  INFO: null,
};

/**
 * Notifications that are the message and nothing more, so the row has no button.
 *
 * A birthday greeting arrives with `actionHref: "/dashboard"`, and the greeting on
 * the dashboard is there for one day. A button to it would be a link to nowhere
 * from the second morning on, and there is nothing there to open the day it
 * arrives either: the words are already in the row. Matched on `entityType`, what
 * the message is about, and never on `ruleId`, which is the event key only until a
 * company adds a rule row of its own and is that row's id after.
 */
const MESSAGE_ONLY = new Set(["birthday"]);

const EMPTY_COPY: Record<
  InboxTab,
  { title: string; description?: string; mood: EmptyMood }
> = {
  all: {
    title: "Nothing here yet",
    description:
      "Approvals, payslips and filing reminders will appear here as they happen.",
    mood: "nothing",
  },
  action: {
    title: "Nothing needs you",
    mood: "caught-up",
  },
  unread: {
    title: "All read",
    mood: "caught-up",
  },
};

export function NotificationsInbox() {
  const [tab, setTab] = useState<InboxTab>("all");
  const notifications = useNotifications(tab);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const timeZone = useOrgTimezone();

  const groups = useMemo(
    () => groupByDay(notifications.items, notifications.now, timeZone),
    [notifications.items, notifications.now, timeZone],
  );

  /* Mutations report their own failure — the API's message is the useful part. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(null);
    try {
      await action();
    } catch (error) {
      setFailed(
        error instanceof ApiError
          ? error.message
          : "That did not go through. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        meta={
          DEMO_ENABLED &&
          !notifications.live && (
            <Badge tone="neutral" size="sm">
              Demo data, this browser only
            </Badge>
          )
        }
        {...(notifications.unread > 0
          ? {
              subline: `${String(notifications.unread)} unread`,
              action: (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void run(() => notifications.markAllRead())}
                >
                  Mark all read
                </Button>
              ),
            }
          : {})}
      />

      <PageBody className="flex flex-col gap-5">
        <div>
          <SegmentedControl
            options={TABS}
            value={tab}
            onChange={setTab}
            label="Filter notifications"
          />
        </div>
        {failed && (
          <p role="alert" className="text-body-sm text-ink">
            {failed}
          </p>
        )}

        {/* The one loading and failure rule. After a failed read this used to
            print the failure and then "Nothing here yet" under it, which is a
            claim about the inbox that the page cannot make. */}
        <LoadState
          loading={notifications.loading}
          error={notifications.error}
          subject="your notifications"
          onRetry={notifications.reload}
          hasData={notifications.items.length > 0}
          skeleton={
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-[4.5rem] w-full" />
              <Skeleton className="h-[4.5rem] w-full" />
              <Skeleton className="h-[4.5rem] w-full" />
            </div>
          }
        >
          {notifications.items.length === 0 ? (
            <EmptyState
              plain
              icon={<BellOff aria-hidden="true" />}
              mood={EMPTY_COPY[tab].mood}
              title={EMPTY_COPY[tab].title}
              description={EMPTY_COPY[tab].description}
            />
          ) : (
            <div className="flex flex-col gap-8">
              {groups.map((group) => (
                <section key={group.key} aria-labelledby={`day-${group.key}`}>
                  <h2
                    id={`day-${group.key}`}
                    className="border-b border-line pb-2 text-body-sm font-semibold text-ink"
                  >
                    {group.heading}
                  </h2>
                  <ul role="list" className="divide-y divide-line">
                    {group.items.map((item) => (
                      <Row
                        key={item.id}
                        item={item}
                        now={notifications.now}
                        timeZone={timeZone}
                        busy={busy}
                        onOpen={() => {
                          /* Following the action is reading it. Fire and forget:
                           navigation has already started and a failed mark-read
                           must not hold up the page you asked for. */
                          if (!item.read) void notifications.markRead(item.id);
                        }}
                        onMarkRead={() =>
                          void run(() => notifications.markRead(item.id))
                        }
                        onDismiss={() =>
                          void run(() => notifications.remove(item.id))
                        }
                      />
                    ))}
                  </ul>
                </section>
              ))}

              {notifications.hasMore && (
                <div className="flex justify-center">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={notifications.loading}
                    onClick={notifications.showMore}
                  >
                    {notifications.loading ? "Loading…" : "Show older"}
                  </Button>
                </div>
              )}
            </div>
          )}
        </LoadState>
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

function Row({
  item,
  now,
  timeZone,
  busy,
  onOpen,
  onMarkRead,
  onDismiss,
}: {
  item: InboxItem;
  now: Date;
  timeZone: string;
  busy: boolean;
  onOpen: () => void;
  onMarkRead: () => void;
  onDismiss: () => void;
}) {
  const asks = ASKS[item.severity];
  const destination =
    item.entityType !== null && MESSAGE_ONLY.has(item.entityType)
      ? null
      : item.actionHref;
  const title = readableDates(item.title);

  return (
    <li className="group relative flex items-start gap-3 py-3.5">
      {/* Presence, not hue: the dot is there when unread and gone when read. */}
      <span
        aria-hidden="true"
        className="mt-2 flex size-2 shrink-0 items-center justify-center"
      >
        {!item.read && <span className="size-2 rounded-full bg-accent" />}
      </span>

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-ink",
            item.read ? "font-normal" : "font-semibold",
          )}
        >
          {/* The one channel a screen reader can actually use. */}
          {!item.read && <span className="sr-only">Unread.</span>}
          {destination ? (
            /* The whole row opens it; the menu sits above. */
            <Link
              href={destination}
              onClick={onOpen}
              className="underline-offset-4 group-hover:underline after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent-text"
            >
              {title}
            </Link>
          ) : (
            title
          )}
        </p>

        {item.body && (
          <p className="mt-0.5 text-body-sm leading-relaxed text-body">
            {readableDates(item.body)}
          </p>
        )}

        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-muted">
          <time
            dateTime={item.createdAt}
            title={fullStamp(item.createdAt, timeZone)}
          >
            {timeLabel(item.createdAt, now, timeZone)}
          </time>
          {asks && (
            <StatusLine tone={item.read ? "quiet" : "waiting"}>
              {asks}
            </StatusLine>
          )}
        </p>
      </div>

      <div className="relative z-1 shrink-0">
        <RowActions
          label={`More for “${title}”`}
          disabled={busy}
          items={[
            ...(!item.read
              ? [
                  {
                    label: "Mark read",
                    icon: <Check aria-hidden="true" className="size-4" />,
                    onSelect: onMarkRead,
                  },
                ]
              : []),
            {
              label: "Remove",
              icon: <X aria-hidden="true" className="size-4" />,
              onSelect: onDismiss,
            },
          ]}
        />
      </div>
    </li>
  );
}

/**
 * "Due 2026-12-08" as "Due 8 Dec 2026", and "2026-11 payroll" as "Nov 2026
 * payroll". The sentence comes written from the API, dates and all.
 */
export function readableDates(text: string): string {
  return text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (day) => formatDay(day))
    .replace(/(?<![-\w])\d{4}-(?:0[1-9]|1[0-2])\b(?!-)/g, (month) =>
      formatMonth(month),
    );
}

/* ------------------------------------------------------------ day grouping */

type DayGroup = { key: string; heading: string; items: InboxItem[] };

/**
 * Newest day first, and unread first **inside** each day.
 *
 * The store hands rows over in the API's order — unread first, then newest —
 * which is right for a badge and wrong for a page grouped by day: an unread
 * message from Tuesday sorts above Wednesday's read ones, so the headings come
 * out "Today, Yesterday, Today, Yesterday" and the reader assumes the screen is
 * broken. It was doing exactly that before this function re-sorted.
 *
 * So the grouping is strictly chronological and the unread priority applies
 * within a day. Nothing is lost: an unread row still carries a dot, a heavier
 * title and its own ground, and "Needs you" and "Unread" are one click away for
 * anyone who wants only those. A heading that appears twice is a bug; a heading
 * that appears once with the unread rows at its top is an inbox.
 */
function groupByDay(
  items: InboxItem[],
  now: Date,
  timeZone: string,
): DayGroup[] {
  const groups = new Map<string, DayGroup>();

  /* Days in reverse-chronological order, whatever order the rows arrived in. */
  for (const item of [...items].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )) {
    const day = dayKey(item.createdAt, timeZone);
    const group = groups.get(day);
    if (group) {
      group.items.push(item);
      continue;
    }
    groups.set(day, {
      key: day,
      heading: dayHeading(item.createdAt, now, timeZone),
      items: [item],
    });
  }

  return [...groups.values()].map((group) => ({
    ...group,
    items: group.items.sort((a, b) =>
      a.read === b.read ? 0 : a.read ? 1 : -1,
    ),
  }));
}
