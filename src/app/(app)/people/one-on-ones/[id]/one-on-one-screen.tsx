"use client";

import { useState } from "react";
import { CalendarX2, Check, MessagesSquare, Plus, Trash2 } from "lucide-react";
import {
  Button,
  Checkbox,
  Disclosure,
  EmptyState,
  Field,
  Input,
  LedgerSection,
  Modal,
  RowActions,
  Select,
  StatusLine,
  Textarea,
  useToast,
  LoadState,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDay, todayIn } from "@/lib/time";
import {
  meetingState,
  oneOnOneTitle,
  type ApiItemKind,
  type ApiOneOnOneItem,
  type ApiOneOnOneMeeting,
} from "@/lib/api/one-on-ones";
import {
  useMyOneOnOnes,
  useOneOnOneMeetings,
  useOneOnOneMutations,
} from "@/lib/store/one-on-ones";

/**
 * One standing one-to-one.
 *
 * ## The refusal is the interesting state
 *
 * Anybody who is not one of the two people gets a 403 with the API's own
 * sentence, and it is rendered **verbatim** rather than as a generic "could not
 * load". "A one-to-one is between two people, and only those two can read it"
 * is the whole explanation, and a reader needs to understand it is the design
 * rather than a bug — otherwise the first thing they do is ask somebody to
 * grant them a permission that does not exist.
 *
 * ## Notes and "we met" are two separate acts
 *
 * Typing an agenda three days early must not mark a meeting as having happened:
 * held is what the coverage report counts. So the notes save on their own
 * button and there is a separate checkbox, and the API keeps them apart too.
 */
export function OneOnOneScreen({ seriesId }: { seriesId: string }) {
  const mine = useMyOneOnOnes();
  const read = useOneOnOneMeetings(seriesId);
  const [scheduling, setScheduling] = useState(false);
  const { employeeId: me } = useSession();

  const series = mine.data?.find((each) => each.id === seriesId) ?? null;

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/people/one-on-ones", label: "One-to-ones" }]}
        title={series ? oneOnOneTitle(series, me) : "One-to-one"}
        subline={
          <>
            {series && <span>{series.cadenceLabel}</span>}
            <span>Only the two of you can read this</span>
          </>
        }
        action={
          read.data ? (
            <Button
              size="sm"
              variant="accent"
              onClick={() => setScheduling(true)}
            >
              <Plus aria-hidden="true" className="size-4" />
              Add a meeting
            </Button>
          ) : undefined
        }
      />
      <PageBody>
        {!read.available ? (
          <EmptyState
            plain
            icon={<MessagesSquare aria-hidden="true" />}
            title={read.refusal}
          />
        ) : read.error || read.loading || !read.data ? (
          /* The one loading and failure rule, as a gate. The 403 sentence is
             the API's and is shown as written — see the header. */
          <LoadState
            loading={read.loading}
            error={read.error}
            subject="this one-to-one"
            onRetry={read.reload}
            skeleton="list"
          >
            {null}
          </LoadState>
        ) : read.data.length === 0 ? (
          <EmptyState
            icon={<MessagesSquare aria-hidden="true" />}
            title="No meetings yet"
          />
        ) : (
          <Meetings meetings={read.data} onChanged={read.reload} />
        )}
      </PageBody>
      {/* No `{scheduling && (...)}` gate — `Modal` inside decides visibility
          from its own `open` prop, so this stays mounted. `seriesId` is the
          route's own id, always available regardless of `scheduling`. */}
      <ScheduleDialog
        open={scheduling}
        seriesId={seriesId}
        onClose={() => setScheduling(false)}
        onDone={() => {
          setScheduling(false);
          read.reload();
        }}
      />
    </>
  );
}

/**
 * What is coming or still open is written out in full; what has been held is a
 * closed line, because it is read once in a while and never first.
 */
function Meetings({
  meetings,
  onChanged,
}: {
  meetings: ApiOneOnOneMeeting[];
  onChanged: () => void;
}) {
  const open = meetings
    .filter((meeting) => meeting.heldAt === null)
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  const held = meetings.filter((meeting) => meeting.heldAt !== null);

  return (
    <div className="flex flex-col gap-10">
      {open.map((meeting) => (
        <Meeting key={meeting.id} meeting={meeting} onChanged={onChanged} />
      ))}
      {held.length > 0 && (
        <LedgerSection title="Past meetings">
          <div className="divide-y divide-line border-b border-line">
            {held.map((meeting, index) => (
              <Disclosure
                key={meeting.id}
                title={formatDay(meeting.scheduledFor)}
                meta={itemsLine(meeting)}
                defaultOpen={open.length === 0 && index === 0}
              >
                <Meeting meeting={meeting} onChanged={onChanged} inside />
              </Disclosure>
            ))}
          </div>
        </LedgerSection>
      )}
    </div>
  );
}

/** "2 still to do", or nothing. */
function itemsLine(meeting: ApiOneOnOneMeeting): string | undefined {
  const left = meeting.items.filter(
    (item) => item.kind === "ACTION" && item.doneAt === null,
  ).length;
  return left > 0 ? `${left} still to do` : undefined;
}

function Meeting({
  meeting,
  onChanged,
  inside = false,
}: {
  meeting: ApiOneOnOneMeeting;
  onChanged: () => void;
  /** Within a past meeting's own line, which already says the date. */
  inside?: boolean;
}) {
  const mutations = useOneOnOneMutations();
  const toast = useToast();
  const [notes, setNotes] = useState(meeting.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const dirty = notes !== (meeting.notes ?? "");
  const state = meetingState(meeting, todayIn(useOrgTimezone()));

  /** `done` is null where the page itself shows what happened. */
  const run = async (work: () => Promise<unknown>, done: string | null) => {
    setBusy(true);
    setFailure(null);
    try {
      await work();
      if (done) toast.push({ tone: "success", title: done });
      onChanged();
    } catch (error) {
      setFailure(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const actions = meeting.items.filter((item) => item.kind === "ACTION");
  const points = meeting.items.filter((item) => item.kind === "TALKING_POINT");

  const body = (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-start gap-2">
        <Field label="Notes" className="w-full">
          <Textarea
            rows={inside ? 3 : 4}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="What you talked about"
          />
        </Field>
        {/* Its own act, and only once there is something to save. Saving notes
            must never mark a meeting held: held is what the company list
            counts. */}
        {dirty && (
          <Button
            size="sm"
            variant="accent"
            loading={busy}
            onClick={() =>
              void run(
                () => mutations.updateMeeting(meeting.id, { notes }),
                "Notes saved",
              )
            }
          >
            Save notes
          </Button>
        )}
      </div>

      {meeting.items.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {[...actions, ...points].map((item) => (
            <Item
              key={item.id}
              item={item}
              busy={busy}
              {...(item.kind === "ACTION"
                ? {
                    onDone: (done: boolean) =>
                      void run(
                        () => mutations.setItemDone(item.id, done),
                        null,
                      ),
                  }
                : {})}
              onRemove={() =>
                void run(() => mutations.removeItem(item.id), null)
              }
            />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {state !== "held" && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(
                () => mutations.updateMeeting(meeting.id, { held: true }),
                "Marked as held",
              )
            }
          >
            <Check aria-hidden="true" className="size-4" />
            We had this one
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Add something to do or discuss
        </Button>
        {state === "held" && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(
                () => mutations.updateMeeting(meeting.id, { held: false }),
                "No longer marked as held",
              )
            }
          >
            We did not have this one
          </Button>
        )}
      </div>

      {failure && (
        <p role="alert" className="text-body-sm text-ink">
          {failure}
        </p>
      )}
      {/* No `{adding && (...)}` gate, for the same reason as `ScheduleDialog`
          above: `Modal` decides from `open`. */}
      <AddItemDialog
        open={adding}
        meetingId={meeting.id}
        onClose={() => setAdding(false)}
        onDone={() => {
          setAdding(false);
          onChanged();
        }}
      />
    </div>
  );

  if (inside) return body;

  return (
    <LedgerSection
      title={formatDay(meeting.scheduledFor)}
      action={
        <span className="flex items-center gap-2">
          <StatusLine tone={state === "missed" ? "waiting" : "moving"}>
            {state === "missed" ? "Did you have it?" : "Coming up"}
          </StatusLine>
          <RowActions
            label={`More for ${formatDay(meeting.scheduledFor)}`}
            items={[
              {
                label: "Cancel this meeting",
                icon: <CalendarX2 />,
                disabled: busy,
                available: state === "upcoming",
                onSelect: () =>
                  void run(
                    () => mutations.cancelMeeting(meeting.id),
                    "Meeting cancelled",
                  ),
              },
            ]}
          />
        </span>
      }
    >
      <div className="border-t border-line pt-4">{body}</div>
    </LedgerSection>
  );
}

function Item({
  item,
  busy,
  onDone,
  onRemove,
}: {
  item: ApiOneOnOneItem;
  busy: boolean;
  onDone?: (done: boolean) => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        {item.kind === "ACTION" && onDone ? (
          <Checkbox
            label={
              <span className={item.doneAt !== null ? "text-muted" : ""}>
                {item.text}
              </span>
            }
            /* An action always has an owner: the API refuses one without. */
            description={[
              item.ownerName,
              item.dueDate ? `by ${formatDay(item.dueDate)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            checked={item.doneAt !== null}
            disabled={busy}
            onChange={(event) => onDone(event.target.checked)}
          />
        ) : (
          <>
            <p className="text-body-sm font-medium text-ink">{item.text}</p>
            <p className="text-meta text-muted">To discuss</p>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onRemove}
        disabled={busy}
        aria-label={`Remove: ${item.text}`}
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-faint transition-colors hover:bg-sunken hover:text-ink"
      >
        <Trash2 aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

function ScheduleDialog({
  open,
  seriesId,
  onClose,
  onDone,
}: {
  open: boolean;
  seriesId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useOneOnOneMutations();
  const toast = useToast();
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a meeting"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={day === ""}
            onClick={() => {
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.schedule(seriesId, day);
                  toast.push({ tone: "success", title: "Meeting added" });
                  onDone();
                } catch (error) {
                  setFailure(
                    error instanceof ApiError
                      ? error.message
                      : "Something went wrong. Try again.",
                  );
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Add it
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Which day">
          <Input
            type="date"
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </Field>
        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}

/**
 * Add an action or a talking point.
 *
 * The owner is not offered: the API defaults an action to whoever adds it and
 * **refuses an owner who was not in the room**. Offering a picker of the whole
 * company here would put a control on screen whose only outcome, for most of
 * its options, is a refusal.
 */
function AddItemDialog({
  open,
  meetingId,
  onClose,
  onDone,
}: {
  open: boolean;
  meetingId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useOneOnOneMutations();
  const toast = useToast();
  const [kind, setKind] = useState<ApiItemKind>("ACTION");
  const [text, setText] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add to this one-to-one"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={text.trim() === ""}
            onClick={() => {
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.addItem(meetingId, {
                    kind,
                    text,
                    ...(kind === "ACTION" && dueDate ? { dueDate } : {}),
                  });
                  toast.push({ tone: "success", title: "Added" });
                  onDone();
                } catch (error) {
                  setFailure(
                    error instanceof ApiError
                      ? error.message
                      : "Something went wrong. Try again.",
                  );
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <Check aria-hidden="true" className="size-4" />
            Add it
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="What kind">
          <Select
            value={kind}
            onChange={(event) => setKind(event.target.value as ApiItemKind)}
          >
            <option value="ACTION">Something to do</option>
            <option value="TALKING_POINT">Something to discuss</option>
          </Select>
        </Field>
        <Field label="What">
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={
              kind === "ACTION" ? "Send the Kano numbers" : "The Kano rollout"
            }
          />
        </Field>
        {kind === "ACTION" && (
          <>
            <Field label="By when" optional>
              <Input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </Field>
            <p className="text-body-sm text-muted">It will be yours to do.</p>
          </>
        )}
        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}
