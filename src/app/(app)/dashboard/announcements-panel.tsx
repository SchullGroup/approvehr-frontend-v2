"use client";

import { useState } from "react";
import { Badge, Button, Disclosure, Drawer, StatusLine } from "@/components/ui";
import { NoticeImage } from "@/components/announcements/notice-image";
import {
  announcementsApi,
  type ApiBoard,
  type ApiBoardNotice,
} from "@/lib/api/announcements";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";

/**
 * The company noticeboard, at the foot of Home.
 *
 * One line with a count, open by itself only while a must-read is waiting. Inside,
 * a list of titles. Opening one is reading it, and that is recorded: whoever posted
 * a must-read notice sees who has opened it. An empty board draws nothing.
 */

/** Shown before the reader asks for more. Three notices is a panel; ten is a page. */
const SHOWN = 3;

export function AnnouncementsPanel({ board }: { board: ApiBoard }) {
  const [expanded, setExpanded] = useState(false);
  /* Kept after closing, so the drawer does not empty on its way out. */
  const [shown, setShown] = useState<ApiBoardNotice | null>(null);
  const [open, setOpen] = useState(false);
  /* Opened on this visit, ahead of the next read of the board. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());

  if (board.notices.length === 0) return null;

  const isRead = (notice: ApiBoardNotice) =>
    notice.read === true || opened.has(notice.id);
  const visible = expanded ? board.notices : board.notices.slice(0, SHOWN);
  const hiddenHere = board.notices.length - visible.length;
  /* The API caps one read at ten. Said, because it explains why a notice
     somebody half-remembers is not here. */
  const beyondTheCap = board.total - board.notices.length;

  const read = (notice: ApiBoardNotice) => {
    setShown(notice);
    setOpen(true);
    if (isRead(notice)) return;
    void announcementsApi
      .markRead(notice.id)
      .then(() => setOpened((was) => new Set(was).add(notice.id)))
      /* The words are on the screen either way. It stays unread, so opening it
         again asks again. */
      .catch(() => undefined);
  };

  return (
    <Disclosure
      title="Noticeboard"
      level={3}
      meta={<Badge size="sm">{board.total}</Badge>}
      defaultOpen={board.notices.some(
        (notice) => notice.mandatory && notice.read !== true,
      )}
    >
      <ul className="divide-y divide-line">
        {visible.map((notice) => (
          <NoticeRow
            key={notice.id}
            notice={notice}
            asking={notice.mandatory && !isRead(notice)}
            onOpen={() => read(notice)}
          />
        ))}
      </ul>

      {hiddenHere > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => setExpanded(true)}
        >
          Show {hiddenHere} more {hiddenHere === 1 ? "notice" : "notices"}
        </Button>
      )}
      {expanded && beyondTheCap > 0 && (
        <p className="mt-3 text-body-sm text-muted">
          Showing the {board.notices.length} most recent of {board.total}.
        </p>
      )}

      <NoticeDrawer notice={shown} open={open} onClose={() => setOpen(false)} />
    </Disclosure>
  );
}

function NoticeRow({
  notice,
  asking,
  onOpen,
}: {
  notice: ApiBoardNotice;
  /** Staff are expected to open this one, and this person has not. */
  asking: boolean;
  onOpen: () => void;
}) {
  const timeZone = useOrgTimezone();
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group flex w-full cursor-pointer flex-wrap items-baseline gap-x-6 gap-y-1 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
      >
        <span className="min-w-0 grow basis-56 font-medium text-ink underline-offset-4 group-hover:underline">
          {notice.title}
        </span>
        {asking && <StatusLine tone="waiting">Must read</StatusLine>}
        <span className="text-body-sm text-muted">
          {formatDateShort(notice.publishedAt, timeZone)}
        </span>
      </button>
    </li>
  );
}

function NoticeDrawer({
  notice: shown,
  open,
  onClose,
}: {
  notice: ApiBoardNotice | null;
  open: boolean;
  onClose: () => void;
}) {
  const timeZone = useOrgTimezone();
  const when = shown ? formatDateShort(shown.publishedAt, timeZone) : "";
  const who = !shown
    ? ""
    : shown.personal
      ? "Sent to you"
      : shown.departmentNames.length > 0
        ? `For ${shown.departmentNames.join(", ")}`
        : "";

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={shown?.title ?? "Notice"}
      description={[shown?.postedByName, when, who].filter(Boolean).join(" · ")}
    >
      {shown && (
        <div className="flex flex-col gap-4">
          {/* Plain text, paragraph breaks kept. Never `dangerouslySetInnerHTML`:
              the API stores what somebody typed, and rendering it as markup
              would put a stored-XSS surface on the screen everybody opens
              first. */}
          <p className="leading-relaxed whitespace-pre-line text-body">
            {shown.body}
          </p>
          {shown.hasImage && <NoticeImage id={shown.id} alt={shown.title} />}
        </div>
      )}
    </Drawer>
  );
}
