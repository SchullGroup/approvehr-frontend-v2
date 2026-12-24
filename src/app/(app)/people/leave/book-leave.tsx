"use client";

import { leaveLabel } from "@/lib/leave-label";
import { useMemo, useState } from "react";
import {
  Button,
  ButtonLink,
  Field,
  FieldRow,
  Input,
  Modal,
  SearchPicker,
  Select,
  SentScene,
  SuccessDialog,
  Textarea,
  type PickerOption,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { UploadBlockedError } from "@/lib/api/uploads";
import { daysLabel, type LeaveRow } from "@/lib/api/leave";
import {
  fileProblem,
  fileRoute,
  uploadLeaveFile,
  type FileRef,
} from "@/lib/api/leave-files";
import { LINKED_FILES_NOTE } from "@/lib/api/linked-upload";
import {
  LeaveFilePicker,
  useStagedLeaveFiles,
} from "@/components/leave/leave-file-picker";
import { useAttachmentRule, useLeaveFileLimits } from "@/lib/store/leave-files";
import {
  useEmployee,
  useEmployeeDirectory,
  useEmployeeSearch,
} from "@/lib/store/employees-api";
import {
  useEmployeeLeaveBalances,
  useLeaveMutations,
  useLeaveTypes,
} from "@/lib/store/leave-api";
import {
  workingDaysBetween,
  validateLeave,
  type LeaveError,
  type NewLeaveRequest,
} from "@/lib/store/leave";
import { useAttendancePolicy } from "@/lib/store/attendance";
import { usePublicHolidays } from "@/lib/store/holidays";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { useCan } from "@/lib/permissions";
import { noticeLine } from "@/lib/leave-notice";
import { formatDay, formatDayRange, todayIn } from "@/lib/time";

type Draft = {
  employeeId: string;
  /** The type's name. Its id is looked up when connected, where one exists. */
  type: string;
  from: string;
  to: string;
  reason: string;
};

/** Said under the Reason field. The server's own sentence replaces it if the
 *  server is the one to refuse. */
const REASON_MISSING = "Say why you are asking for this leave.";

const BLANK: Draft = {
  employeeId: "",
  type: "Annual",
  from: "",
  to: "",
  reason: "",
};

/** What was just sent. While it is set the form has done its job. */
type Sent = { request: LeaveRow; warnings: string[] };

/**
 * Book leave, for yourself or on somebody's behalf.
 *
 * One form: the kind of leave, the dates, and what that leaves. The days left are
 * counted down as the dates are chosen, because that is the number somebody is
 * deciding on.
 *
 * The employee list, the leave types and the balance all come from whichever
 * source is live — so connected this posts real uuids to `POST /leave/requests`,
 * and in demo mode it writes to this browser's store. The dialog does not know
 * which, and neither does the screen behind it.
 *
 * ## Checked twice, on purpose
 *
 * `validateLeave` runs before the request goes anywhere, because the two
 * mistakes people make — booking over leave they already have, and booking days
 * they do not have — are worth catching while the dates are still in front of
 * them. The API checks both again and its answer wins: an overlap comes back as
 * a 409 naming the request it clashes with, and that message is shown verbatim
 * because it names the fix.
 *
 * Going over an entitlement is **not** refused by either side. A company may
 * allow unpaid overdraw and maternity leave is statutory, so the API returns a
 * warning with the created request and the warning is what the approver sees.
 *
 * ## Changing one
 *
 * `changing` opens the same form filled in with a request nobody has decided yet. What
 * is sent takes its place. Whose leave it is does not change.
 */
export function BookLeaveDialog({
  open,
  onClose,
  onCreated,
  requests,
  forSelf = false,
  changing = null,
}: {
  open: boolean;
  onClose: () => void;
  /** Reload the screen behind, so a new request appears without a refresh. */
  onCreated: () => void;
  /** What already exists, for the overlap check before submitting. */
  requests: readonly LeaveRow[];
  /** Opened from somebody's own list: start on them, whoever they may book for. */
  forSelf?: boolean;
  /** A request still waiting for its first decision, to ask for differently. */
  changing?: LeaveRow | null;
}) {
  const session = useSession();
  const timeZone = useOrgTimezone();
  const { employees } = useEmployeeDirectory({ pageSize: 200 });
  const { types } = useLeaveTypes();
  const mutations = useLeaveMutations();
  const search = useEmployeeSearch();
  const { policy: attendancePolicy } = useAttendancePolicy();
  /* Load the current and next year's holidays so a leave range spanning
     Dec–Jan still nets off public holidays correctly. The company's year,
     not the browser's: someone booking leave from another timezone close to
     31 December could otherwise have their own "current year" disagree with
     the company's, and load the wrong pair of holiday calendars. */
  const currentYear = Number(todayIn(timeZone).slice(0, 4));
  const cal0 = usePublicHolidays(currentYear);
  const cal1 = usePublicHolidays(currentYear + 1);
  const confirmedHolidays = [...cal0.holidays, ...cal1.holidays]
    .filter((h) => h.confirmed)
    .map((h) => h.date);

  /**
   * Whether this person may raise leave for somebody other than themselves.
   *
   * These are the two permissions the API itself checks, and they are named here
   * rather than approximated because the two must not disagree. `leave/router.ts`
   * on `POST /requests`:
   *
   * ```
   * Booking for somebody else is an HR action. Booking for yourself is not.
   * ```
   *
   * So an ordinary employee is not offered the picker at all, rather than
   * filling the form in for a colleague and being refused at the end.
   */
  /* Both hooks called unconditionally, then combined. Written as
     `useCan(a) || useCan(b)` the `||` short-circuits, so the second hook runs on
     some renders and not others — which is the rules-of-hooks violation, and it
     would have desynchronised the hook order the first time somebody held the
     first permission. */
  const mayApproveAnyLeave = useCan("APPROVE_LEAVE_ALL");
  const mayEditRecords = useCan("EDIT_RECORDS");
  const canBookForOthers = mayApproveAnyLeave || mayEditRecords;

  /**
   * The caller's own record, and the only permission-safe source for who their
   * manager is.
   *
   * The directory list is **not** that source. `GET /employees` answers for
   * everybody, but it withholds `managerId` from a reader without
   * `VIEW_SALARIES` — the field is absent from the row, not null. Reading that
   * absence as "they have no manager" raised every self-booked request
   * **unrouted**: `PENDING` for ever, in nobody's queue, while the employee's
   * own screen said "Waiting". `leave/service.ts` names no approver of its own
   * and says so — "a request with no approver named has nowhere to go".
   *
   * `GET /employees/:id` is `requirePermissionOrSelf`, so your own record always
   * answers and carries `managerId`. Absent is not the same claim as none; this
   * is the one read that can tell them apart.
   */
  const mine = useEmployee(session.employeeId ?? "");

  /* Their own record, for the prefilled case. */
  const me = session.employeeId ?? "";

  const [draft, setDraft] = useState<Draft>(() =>
    /* Prefilled from the start rather than on first render or in an effect. An
       employee who may only book for themselves has exactly one valid answer to
       this question, and asking it at all is the bug. */
    changing
      ? {
          employeeId: changing.employeeId,
          type: changing.leaveType,
          from: changing.from,
          to: changing.to,
          reason: changing.reason ?? "",
        }
      : canBookForOthers && !forSelf
        ? BLANK
        : { ...BLANK, employeeId: me },
  );
  const [person, setPerson] = useState<PickerOption | null>(
    canBookForOthers && forSelf && me
      ? { value: me, label: session.displayName ?? "You" }
      : null,
  );
  const [errors, setErrors] = useState<LeaveError[]>([]);
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);

  /**
   * The gender a type's "Who" is checked against.
   *
   * Your own from your own record: an employee reading the directory gets
   * name-only rows with no gender, so filtering on the directory offered a man
   * Maternity leave when he booked his own (U55). Somebody else's from the
   * directory, or from their record where the company is larger than one page of
   * it.
   */
  const theirs = useEmployee(draft.employeeId !== me ? draft.employeeId : "");
  const listed = employees.find((row) => row.id === draft.employeeId)?.gender;
  const gender =
    draft.employeeId === ""
      ? undefined
      : draft.employeeId === me
        ? (mine.employee?.gender ?? listed)
        : (listed ?? theirs.employee?.gender);

  /**
   * Who this request is routed to.
   *
   * Your own goes to your manager: the API refuses a self-approval, so routing
   * it to yourself put a row in your own inbox with an Approve button that could
   * only ever fail. Somebody with no manager is raised unrouted, which is true.
   *
   * Booking for somebody else names nobody, and the API sends it to that
   * person's manager. It only takes an approver who manages them or heads their
   * department or office, so naming the HR person at the keyboard was refused
   * for almost everybody they could pick. The demo has no server to route it.
   */
  const approverFor = (subjectId: string) => {
    if (!session.employeeId) return {};
    if (subjectId !== session.employeeId) {
      return mutations.connected ? {} : { approverId: session.employeeId };
    }
    /* Their own record first — see `mine` above for why the directory cannot
       answer this for an ordinary employee. The directory stays as the fallback
       for a reader who can see `managerId` on it, so nothing that worked before
       depends on the extra read landing. */
    const manager =
      mine.employee?.managerId ??
      employees.find((person) => person.id === subjectId)?.managerId;
    return manager ? { approverId: manager } : {};
  };

  const days =
    draft.from && draft.to
      ? workingDaysBetween(
          draft.from,
          draft.to,
          attendancePolicy.workingWeekdays,
          confirmedHolidays,
        )
      : 0;

  /**
   * Only the types this person could actually take.
   *
   * `employees` already carries `gender` as one of the three words a
   * `LeaveType.eligibleGender` is set to, or `undefined` — no free-text
   * normalising needed here the way the API needs it for older records, since
   * this list is this session's own read of the directory. Unset on either
   * side means no restriction: an employee with no gender on file, or a type
   * with none set, is never the reason a type is hidden.
   */
  const availableTypes = types.filter(
    (type) => !type.eligibleGender || !gender || type.eligibleGender === gender,
  );

  /* A type chosen for one person can stop applying to the next, so the choice is
     held against what they can take rather than left pointing at a kind of leave
     the list no longer has. */
  const chosenType =
    availableTypes.find((type) => type.name === draft.type) ??
    availableTypes[0];
  const typeName = chosenType?.name ?? draft.type;
  /** The type asks for a reason. Absent or false asks for none. */
  const reasonRequired = chosenType?.reasonRequired === true;
  /** What the type's notice setting says about these dates. Guidance only. */
  const notice = chosenType
    ? noticeLine({
        typeName: chosenType.name,
        minNoticeDays: chosenType.minNoticeDays,
        from: draft.from,
        today: todayIn(timeZone),
        timeZone,
      })
    : null;

  /* Files: offered only where there is a way to keep one (the server's own
     storage, or a link to a file uploaded elsewhere), and required only where
     the API says so for these dates. Neither is worked out here.

     `apiLimits` is what the server said and is what an upload is given;
     `limits` is what the picker shows and checks with, which on the linked
     route is narrower (see `fileRoute`). */
  const { limits: apiLimits } = useLeaveFileLimits();
  const route = useMemo(() => fileRoute(apiLimits), [apiLimits]);
  const limits = route.limits;
  const canAttach = mutations.connected && limits !== null;
  const staged = useStagedLeaveFiles(limits);
  const { rule } = useAttachmentRule(
    mutations.connected && chosenType?.id && draft.from && draft.to
      ? {
          leaveTypeId: chosenType.id,
          startDate: draft.from,
          endDate: draft.to,
        }
      : null,
  );
  const missing = rule?.notOnCalendar ?? [];
  /* The files on the request being changed stay with it. */
  const needsFile =
    canAttach && rule?.required === true && !changing?.attachmentCount;
  /** A refusal that belongs to the files as a group, said under them. */
  const [fileError, setFileError] = useState<string | null>(null);
  /* What the picker is handed. Choosing a file or taking one off answers
     whatever was said about the files after the last send, so that is taken
     down then. Left up, "A supporting file is required" stays in red under the
     file somebody has just attached, and "Fix or remove the file above" under
     a list that no longer has it. */
  const pickerFiles = {
    ...staged,
    add: (files: Iterable<File>) => {
      setFileError(null);
      return staged.add(files);
    },
    remove: (id: string) => {
      setFileError(null);
      staged.remove(id);
    },
  };
  /* The balance the leave will really come off: a request that starts in January
     is drawn from next year's days, not from what is left of this one. Asked only
     where the API would answer, which is your own or with See salaries. */
  const seesBalance = useCan("VIEW_SALARIES") || draft.employeeId === me;
  const { balances } = useEmployeeLeaveBalances(
    draft.employeeId && seesBalance ? draft.employeeId : null,
    /^\d{4}-/.test(draft.from) ? Number(draft.from.slice(0, 4)) : undefined,
  );
  const held = balances.find((row) => row.leaveType === typeName);
  /* A request that is waiting holds its days back. The one being changed gives its
     own back, or moving it by a day would read as two lots of leave. */
  const givenBack =
    changing?.leaveType === typeName &&
    changing.from.slice(0, 4) === draft.from.slice(0, 4)
      ? changing.days
      : 0;
  const balance = held && { ...held, remaining: held.remaining + givenBack };
  const others = changing
    ? requests.filter((request) => request.id !== changing.id)
    : requests;

  /* The dates are checked as they are typed (UAT 23 Nov, U65: SELF-23): a range
     that ends before it starts showed nothing at all, and an overlap with leave
     already booked was refused only on Send. The same rule Send runs, on the
     two date fields only, once both are filled in. */
  const live =
    draft.from && draft.to
      ? validateLeave(
          {
            employeeId: draft.employeeId,
            type: typeName,
            from: draft.from,
            to: draft.to,
          },
          others,
          days,
        ).filter((e) => e.field === "from" || e.field === "to")
      : [];

  /* With both dates in, what they say now is the answer. What Send found is about
     the dates that were there then, and stayed in red under corrected ones. */
  const errorFor = (field: keyof NewLeaveRequest) =>
    live.find((e) => e.field === field)?.message ??
    errors.find((e) => e.field === field)?.message;
  const changeDates = (next: (d: Draft) => Draft) => {
    setDraft(next);
    setErrors((now) =>
      now.filter((e) => e.field !== "from" && e.field !== "to"),
    );
  };

  async function submit() {
    const found = validateLeave(
      {
        employeeId: draft.employeeId,
        type: typeName,
        from: draft.from,
        to: draft.to,
      },
      others,
      days,
    );
    /* Only `true` is a rule. An absent setting (an older server, the demo) is
       not "optional by default" and is not a reason to hold the form either. */
    if (reasonRequired && draft.reason.trim() === "") {
      found.push({ field: "reason", message: REASON_MISSING });
    }
    setErrors(found);
    setFileError(null);
    /* Before anything is uploaded or sent: a request that is going to be
       refused for a missing reason is not worth a file left in a bucket. */
    if (found.length > 0) return;

    const toSend = canAttach ? staged.sendable : [];
    if (
      changing &&
      toSend.length === 0 &&
      typeName === changing.leaveType &&
      draft.from === changing.from &&
      draft.to === changing.to &&
      draft.reason.trim() === (changing.reason ?? "").trim()
    ) {
      onClose();
      return;
    }
    if (needsFile && toSend.length === 0) {
      setFileError(
        "A supporting file is required. Attach one and send the request again.",
      );
      return;
    }

    setSaving(true);
    try {
      /* Uploaded now, one at a time, and the request goes only once every file
         is in storage: a request naming a file that is not there is refused
         whole. A file already uploaded for this person is not sent twice. */
      const refs: FileRef[] = [];
      for (const item of toSend) {
        if (item.uploaded?.employeeId === draft.employeeId) {
          refs.push(item.uploaded.ref);
          continue;
        }
        staged.patch(item.id, { progress: 0, error: null });
        try {
          const ref = await uploadLeaveFile(item.file, apiLimits, {
            employeeId: draft.employeeId,
            onProgress: (progress) => staged.patch(item.id, { progress }),
          });
          staged.patch(item.id, {
            progress: null,
            uploaded: { employeeId: draft.employeeId, ref },
          });
          refs.push(ref);
        } catch (failure) {
          staged.patch(item.id, {
            progress: null,
            error: fileProblem(failure),
          });
          /* Said under the file already, in full. A block by this site's own
             policy is not the file's fault and not the person's to fix, so
             "fix or remove the file" would send them in a circle; what they
             need here is whether the request can go at all. */
          setFileError(
            failure instanceof UploadBlockedError
              ? needsFile
                ? "The request was not sent. This leave needs a file, so it cannot be raised until this site is set up to send files."
                : "The request was not sent. Remove the file to send it without one."
              : "The request was not sent. Fix or remove the file above, then send it again.",
          );
          return;
        }
      }

      const asked = {
        employeeId: draft.employeeId,
        leaveTypeId: chosenType?.id ?? null,
        leaveType: typeName,
        from: draft.from,
        to: draft.to,
        ...(draft.reason.trim() ? { reason: draft.reason.trim() } : {}),
        ...approverFor(draft.employeeId),
        ...(refs.length > 0 ? { attachments: refs } : {}),
      };
      const result = changing
        ? await mutations.change(changing.id, asked)
        : await mutations.create(asked);

      setSent({ request: result.request, warnings: result.warnings });
      onCreated();
    } catch (failure) {
      /* A refusal about the files belongs under the files, not under the dates:
         the person has nothing to change in the dates. */
      if (
        failure instanceof ApiError &&
        (failure.code.startsWith("attachment_") ||
          failure.code.startsWith("storage_"))
      ) {
        setFileError(fileProblem(failure));
        return;
      }
      /* A refusal the API attributes to the reason goes under the reason, in its
         own words. */
      const aboutReason =
        failure instanceof ApiError ? failure.messageFor("reason") : undefined;
      if (aboutReason) {
        setErrors([{ field: "reason", message: aboutReason }]);
        return;
      }
      /* The API's own words. An overlap names the request it clashes with and
         the dates, which is exactly what the person needs to change. */
      setErrors([
        {
          field: "from",
          message:
            failure instanceof ApiError
              ? failure.message
              : "That did not save. Try again.",
        },
      ]);
    } finally {
      setSaving(false);
    }
  }

  if (sent) {
    return (
      <SentLeave
        open={open}
        onClose={onClose}
        sent={sent}
        readerId={session.employeeId}
      />
    );
  }

  /* The same count without the holidays, less the real one: how many of the days
     between the two dates are holidays rather than leave. */
  const holidaysInside =
    draft.from && draft.to
      ? workingDaysBetween(
          draft.from,
          draft.to,
          attendancePolicy.workingWeekdays,
        ) - days
      : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={changing ? "Change this leave" : "Book leave"}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => void submit()}
            loading={saving}
          >
            {changing ? "Send the change" : "Send request"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Only for somebody who may book for others. For anybody else the form
            is theirs, and asking who it is for would offer one answer. */}
        {canBookForOthers && !changing && (
          <Field label="Who is it for?" required error={errorFor("employeeId")}>
            <SearchPicker
              selected={person}
              onSelect={(option) => {
                setPerson(option);
                setDraft((d) => ({ ...d, employeeId: option?.value ?? "" }));
              }}
              onQueryChange={search.search}
              options={search.options}
              pending={search.pending}
              failed={search.failed}
              onRetry={search.retry}
              more={search.more}
              placeholder="Search for somebody"
              aria-label="Who is it for?"
            />
          </Field>
        )}

        <Field label="Type">
          <Select
            value={typeName}
            onChange={(e) => {
              /* Read the value before the updater runs: React nulls out
                 currentTarget once the synthetic event finishes dispatching. */
              const type = e.target.value;
              setDraft((d) => ({ ...d, type }));
            }}
          >
            {availableTypes.map((type) => (
              <option key={type.name} value={type.name}>
                {type.name}
              </option>
            ))}
          </Select>
        </Field>

        <div className="flex flex-col gap-3">
          <FieldRow phone="pair">
            <Field label="From" required error={errorFor("from")}>
              <Input
                type="date"
                value={draft.from}
                onChange={(e) => {
                  const from = e.target.value;
                  changeDates((d) => ({ ...d, from, to: d.to || from }));
                }}
              />
            </Field>
            <Field label="To" required error={errorFor("to")}>
              <Input
                type="date"
                value={draft.to}
                min={draft.from || undefined}
                onChange={(e) => {
                  const to = e.target.value;
                  changeDates((d) => ({ ...d, to }));
                }}
              />
            </Field>
          </FieldRow>
          <DaysLeft
            typeName={typeName}
            days={days}
            holidays={holidaysInside}
            balance={balance}
            yearly={chosenType?.entitledDays}
          />
          {notice && <p className="text-meta text-muted">{notice.text}</p>}
          {missing.map((holiday) => (
            <p key={holiday.date} className="text-meta text-muted">
              {`${holiday.name}, ${formatDay(holiday.date)}, is not on the company calendar yet, so it counts as a working day.`}
            </p>
          ))}
        </div>

        <Field
          required={reasonRequired}
          label="Reason"
          error={errorFor("reason")}
        >
          <Textarea
            rows={2}
            value={draft.reason}
            onChange={(e) => {
              const reason = e.target.value;
              setDraft((d) => ({ ...d, reason }));
              /* Typing is the answer to the refusal under it. */
              setErrors((now) => now.filter((e) => e.field !== "reason"));
            }}
          />
        </Field>

        {canAttach && limits && (
          <LeaveFilePicker
            staged={pickerFiles}
            limits={limits}
            required={needsFile}
            note={route.kind === "linked" ? LINKED_FILES_NOTE : undefined}
            error={fileError}
            disabled={saving}
          />
        )}

        {/* The demo has nowhere to keep a file, and its types carry only the
            old informational flag. Connected, whether a file is asked for is
            the leave type's setting and the picker above says so. */}
        {!mutations.connected && chosenType?.requiresEvidence && (
          <p className="text-body-sm text-body">
            {`${leaveLabel(chosenType.name)} needs evidence. Add the note or certificate to their record after sending this.`}
          </p>
        )}
      </div>
    </Modal>
  );
}

/**
 * The number somebody is deciding on, counted down as the dates are chosen: how
 * many working days this is, and what it leaves.
 */
function DaysLeft({
  typeName,
  days,
  holidays,
  balance,
  yearly,
}: {
  typeName: string;
  /** Working days between the two dates. 0 until both are chosen. */
  days: number;
  /** Public holidays among them, which are not counted. */
  holidays: number;
  balance: { remaining: number; entitled: number } | undefined;
  /** The type's own entitlement, for when nobody is chosen yet. */
  yearly: number | undefined;
}) {
  const measured = balance !== undefined && balance.entitled > 0;
  if (days === 0 && !measured && !yearly) return null;
  const fits = measured && days <= balance.remaining;
  return (
    <div
      aria-live="polite"
      className="flex flex-wrap items-baseline justify-between gap-x-4 border-y border-line py-3"
    >
      <p className="text-body-sm text-muted">
        {days > 0 ? (
          <>
            <span className="tabular font-semibold text-ink">
              {`${String(days)} working ${days === 1 ? "day" : "days"}`}
            </span>
            {holidays > 0 &&
              `, ${String(holidays)} public ${holidays === 1 ? "holiday" : "holidays"} not counted`}
          </>
        ) : (
          leaveLabel(typeName)
        )}
      </p>
      {measured ? (
        <p className="tabular text-body-sm text-muted">
          <span className="text-h4 font-semibold text-ink">
            {fits ? balance.remaining - days : days - balance.remaining}
          </span>
          {/* More than is left is a request like any other: the approver is told
              and decides, so it is said here and not refused. */}
          {fits
            ? ` of ${String(balance.entitled)} left${days > 0 ? " after this" : ""}`
            : " more than is left"}
        </p>
      ) : yearly ? (
        <p className="tabular text-body-sm text-muted">
          {`${daysLabel(yearly)} a year`}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Sent, and to whom.
 *
 * `approverId` rather than `approverName`, because the comparison is with an id:
 * a name can be blank on a row that is routed perfectly well, and two people can
 * share one. Nobody to decide it is said plainly: somebody has to route it, and
 * they cannot if they think it is done.
 */
function SentLeave({
  open,
  onClose,
  sent: { request, warnings },
  readerId,
}: {
  open: boolean;
  onClose: () => void;
  sent: Sent;
  readerId: string | null;
}) {
  const toMe = request.approverId !== null && request.approverId === readerId;
  const own = request.employeeId === readerId;
  return (
    <SuccessDialog
      open={open}
      onClose={onClose}
      scene={<SentScene />}
      title={
        !request.approverId
          ? "Leave request sent"
          : toMe
            ? "Waiting in My approvals"
            : request.approverName
              ? `Sent to ${request.approverName}`
              : "Sent to their approver"
      }
      figure={
        <span className="tabular text-h2 font-semibold tracking-[-0.03em]">
          {daysLabel(request.days)}
        </span>
      }
      line={[
        own ? null : request.employeeName,
        leaveLabel(request.leaveType),
        formatDayRange(request.from, request.to),
      ]
        .filter(Boolean)
        .join(", ")}
      actions={
        toMe ? (
          <>
            <ButtonLink variant="accent" href="/approvals">
              Go to My approvals
            </ButtonLink>
            <Button variant="ghost" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        )
      }
    >
      {(warnings.length > 0 || !request.approverId) && (
        <div className="mt-4 flex flex-col gap-1 border-t border-line pt-4 text-body-sm text-body">
          {!request.approverId && <p>Nobody is set to decide it yet.</p>}
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}
    </SuccessDialog>
  );
}
