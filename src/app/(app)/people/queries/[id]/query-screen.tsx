"use client";

import { GoHomeWhenOff } from "@/components/portal/go-home-when-off";
import { useCallback, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import {
  Button,
  Callout,
  LedgerColumns,
  LoadState,
  StatusLine,
  StepRail,
  Tabs,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { QuerySection } from "@/components/queries/section";
import {
  isModuleOff,
  queriesApi,
  type ApiQueryDetail,
  type IssueResult,
} from "@/lib/api/queries";
import { useCan } from "@/lib/permissions";
import {
  DEMO_QUERY_HEADING,
  DEMO_QUERY_REASON,
  useQueryDetail,
} from "@/lib/store/queries";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDateTime } from "@/lib/time";
import { QueriesOff } from "../queries-off";
import { queryStanding } from "../words";
import { CitedRecords } from "./cited-records";
import { DocumentsAsked } from "./documents-asked";
import { DraftEditor } from "./draft-editor";
import { Receipt, Timeline, historyEvents, useNow } from "./facts";
import { LetterDocument } from "./letter-document";
import { LetterView } from "./letter-view";
import { LinkedRecords } from "./linked-records";
import { OutcomeCard, OutcomeDialog } from "./outcome-card";
import { querySteps } from "./rail";
import { PaperReplyDialog, ReplyCard } from "./reply-card";
import { StaffActions } from "./staff-actions";

type QueryTab = "letter" | "reply" | "refs" | "history";

/** The tabs this reader has something behind. The letter is always there. */
function queryTabs(
  detail: ApiQueryDetail,
  isSubject: boolean,
): { id: QueryTab; label: string }[] {
  const draft = detail.status === "DRAFT";
  const documents =
    detail.documentRequests.length > 0 ||
    (!isSubject && (detail.leads ?? []).length > 0);
  return [
    { id: "letter", label: "Letter" },
    ...(!draft &&
    (!isSubject ||
      detail.reply?.sent === true ||
      detail.can.reply ||
      detail.outcome !== null)
      ? [
          {
            id: "reply" as const,
            label:
              isSubject && detail.outcome === null
                ? "Reply"
                : "Reply and outcome",
          },
        ]
      : []),
    /* What a draft cites is written with it, on the letter. */
    ...(documents ||
    (!draft && (detail.citations.length > 0 || detail.can.cite))
      ? [{ id: "refs" as const, label: "References and documents" }]
      : []),
    ...(historyEvents(detail, isSubject).length > 0
      ? [{ id: "history" as const, label: "History" }]
      : []),
  ];
}

/**
 * One query, for whoever the API says may read it: the letter, the reply and its outcome, what
 * it refers to and its history, a tab each, and where it has got to down the side.
 *
 * ## One route, narrowed by the API and not by the address
 *
 * The person the letter is addressed to, the issuer, the decider and HR all open the same page,
 * and the server answers each with what that reader may see: the person never gets a draft, never
 * gets anybody's user id and reads their own unsent reply; staff never read an unsent reply. A
 * colleague, a line manager or an auditor who types the address gets the answer a record that does
 * not exist gets. This screen draws what it is handed and offers only what `can` says.
 *
 * ## One main button
 *
 * Read from `can`, never from a permission. Writing (a draft, a reply) is done on the page, so its
 * button is under what was written. Recording the outcome and entering a paper reply are each
 * their own step, opened from the title row. Deciding comes first when both are open (a reply-by
 * time that has passed on somebody with no sign-in): the paper reply is then in the menu.
 *
 * ## The person's view says "A letter from HR"
 *
 * The notification they followed said only that a letter was waiting, so the heading says the same.
 * The reference and the subject line are on the page, which is the only place either appears.
 *
 * ## Printing
 *
 * Everything but the letter is `print:hidden`; the letter is `LetterDocument`, drawn only on paper.
 */
export function QueryScreen({ id }: { id: string }) {
  const { detail, loading, error, reload, publish, unavailable } =
    useQueryDetail(id);
  /* The references the server flagged, in the answer to issuing, as differing from the last preview,
     kept for as long as this screen is open. Only that answer carries the flag, so a later read would
     lose it, and a mark that vanished when the window was refocused would be a fact that went away. */
  const [changed, setChanged] = useState<ReadonlySet<string>>(new Set());
  const keepChanged = useCallback((result: IssueResult) => {
    const flagged = result.citations
      .filter((citation) => citation.changed)
      .map((citation) => citation.id);
    if (flagged.length > 0)
      setChanged((before) => new Set([...before, ...flagged]));
  }, []);
  const { employeeId, user } = useSession();
  const canDecide = useCan("DECIDE_QUERIES");
  const canSettings = useCan("MANAGE_SETTINGS");
  const [deciding, setDeciding] = useState(false);
  const [entering, setEntering] = useState(false);
  const [chosen, setChosen] = useState<QueryTab | null>(null);
  /* The notice about a reply links to `#reply`, so it opens on that tab. */
  const toReply = useSyncExternalStore(
    () => () => undefined,
    () => window.location.hash === "#reply",
    () => false,
  );

  /* A file write answers with the file, not the query, so the page reads the query again and
     shows the server's own answer with no loading flash. */
  const reread = useCallback(async () => {
    const fresh = await queriesApi.get(id);
    publish(fresh);
    return fresh;
  }, [id, publish]);
  const refresh = useCallback(async () => {
    await reread();
  }, [reread]);

  const isSubject =
    detail !== null && employeeId !== null && detail.subject.id === employeeId;
  const isStaff = detail !== null && !isSubject;
  const tabs = detail ? queryTabs(detail, isSubject) : [];
  const wanted = chosen ?? (toReply ? "reply" : "letter");
  const tab = tabs.find((one) => one.id === wanted)?.id ?? "letter";
  const mayDecide = isStaff && detail.can.decide && detail.outcome === null;
  const mayEnter =
    isStaff && detail.can.enterPaperReply && detail.reply?.sent !== true;

  if (unavailable) {
    return (
      <>
        <PageHeader title="Letter" />
        <PageBody>
          <Callout tone="info" title={DEMO_QUERY_HEADING}>
            {DEMO_QUERY_REASON}
          </Callout>
        </PageBody>
      </>
    );
  }

  if (isModuleOff(error)) {
    if (!canSettings) return <GoHomeWhenOff />;
    return (
      <>
        <PageHeader title="Letter" />
        <PageBody>
          <QueriesOff />
        </PageBody>
      </>
    );
  }

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={
            detail === null
              ? "Letter"
              : isSubject
                ? "A letter from HR"
                : `Query to ${detail.subject.name}`
          }
          breadcrumb={[{ href: "/people/queries", label: "Queries" }]}
          {...(detail
            ? { subline: <Subline detail={detail} staff={isStaff} /> }
            : {})}
          {...(isStaff
            ? {
                action: (
                  <>
                    {mayDecide ? (
                      <Button
                        size="sm"
                        variant="accent"
                        onClick={() => setDeciding(true)}
                      >
                        Record the outcome
                      </Button>
                    ) : (
                      mayEnter && (
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => setEntering(true)}
                        >
                          Enter their reply
                        </Button>
                      )
                    )}
                    <StaffActions
                      detail={detail}
                      publish={publish}
                      refresh={refresh}
                      {...(mayDecide && mayEnter
                        ? { onEnterReply: () => setEntering(true) }
                        : {})}
                    />
                  </>
                ),
              }
            : detail?.can.reply &&
                detail.reply?.sent !== true &&
                tab !== "reply"
              ? {
                  action: (
                    <Button
                      size="sm"
                      variant="accent"
                      onClick={() => {
                        /* The button goes as the tab opens, so the box takes the cursor. */
                        flushSync(() => setChosen("reply"));
                        document.getElementById("your-reply")?.focus();
                      }}
                    >
                      Write your reply
                    </Button>
                  ),
                }
              : {})}
          tabs={
            tabs.length > 1 && (
              <Tabs
                look="plain"
                items={tabs}
                value={tab}
                onChange={(next) => setChosen(next as QueryTab)}
              />
            )
          }
        />
      </div>
      <PageBody>
        <div className="print:hidden">
          <LoadState
            loading={loading}
            error={error}
            subject="this letter"
            onRetry={reload}
            hasData={detail !== null}
            skeleton="detail"
          >
            {detail && (
              <QueryBody
                detail={detail}
                isSubject={isSubject}
                tab={tab}
                publish={publish}
                refresh={refresh}
                reread={reread}
                changed={changed}
                onIssued={keepChanged}
                holdsDecide={isStaff && canDecide}
                issuedByMe={
                  detail.issuedById !== null &&
                  user !== null &&
                  detail.issuedById === user.id
                }
              />
            )}
          </LoadState>
        </div>
        {isStaff && detail.status !== "DRAFT" && (
          <LetterDocument detail={detail} />
        )}
        {isStaff && (
          <>
            <OutcomeDialog
              key={`outcome-${detail.id}`}
              open={deciding}
              onClose={() => setDeciding(false)}
              detail={detail}
              publish={publish}
            />
            <PaperReplyDialog
              key={`paper-${detail.id}`}
              open={entering}
              onClose={() => setEntering(false)}
              detail={detail}
              publish={publish}
            />
          </>
        )}
      </PageBody>
    </>
  );
}

function Subline({
  detail,
  staff,
}: {
  detail: ApiQueryDetail;
  staff: boolean;
}) {
  const standing = queryStanding(detail, !staff);
  return (
    <>
      <StatusLine tone={standing.tone}>{standing.word}</StatusLine>
      {detail.archived && <span>Archived</span>}
      {detail.reference && <span>{detail.reference}</span>}
      {staff && detail.subject.employeeNo && (
        <span>{detail.subject.employeeNo}</span>
      )}
    </>
  );
}

function QueryBody({
  detail,
  isSubject,
  tab,
  publish,
  refresh,
  reread,
  changed,
  onIssued,
  holdsDecide,
  issuedByMe,
}: {
  detail: ApiQueryDetail;
  isSubject: boolean;
  tab: QueryTab;
  publish: (detail: ApiQueryDetail) => void;
  refresh: () => Promise<void>;
  reread: () => Promise<ApiQueryDetail>;
  changed: ReadonlySet<string>;
  onIssued: (result: IssueResult) => void;
  holdsDecide: boolean;
  issuedByMe: boolean;
}) {
  const timeZone = useOrgTimezone();
  const now = useNow();
  const references = (
    <CitedRecords detail={detail} refresh={refresh} changedIds={changed} />
  );

  return (
    <LedgerColumns
      rail={
        <StepRail
          title="Where this is"
          steps={querySteps({
            detail,
            isSubject,
            now,
            at: (instant) => formatDateTime(instant, timeZone),
          })}
        />
      }
    >
      <div className="max-w-3xl">
        {/* Every tab stays mounted and the others are hidden, so what was typed
            into a reply survives a look at the letter. */}
        <Panel open={tab === "letter"}>
          {detail.withdrawn?.reason && (
            <QuerySection title="Why it was withdrawn">
              <p className="text-body-sm text-body">
                {detail.withdrawn.reason}
              </p>
            </QuerySection>
          )}
          {detail.can.edit ? (
            <DraftEditor
              key={detail.id}
              detail={detail}
              publish={publish}
              refresh={refresh}
              reread={reread}
              onIssued={onIssued}
            >
              {references}
            </DraftEditor>
          ) : (
            <LetterView detail={detail} refresh={refresh} />
          )}
          {isSubject && <Receipt detail={detail} publish={publish} />}
        </Panel>
        <Panel open={tab === "reply"}>
          {!isSubject && detail.reply?.sent !== true && (
            <p className="text-body-sm text-muted">No reply yet.</p>
          )}
          <ReplyCard
            detail={detail}
            isSubject={isSubject}
            publish={publish}
            refresh={refresh}
          />
          <OutcomeCard
            detail={detail}
            holdsDecide={holdsDecide}
            issuedByMe={issuedByMe}
          />
        </Panel>
        <Panel open={tab === "refs"}>
          {!detail.can.edit && references}
          <DocumentsAsked detail={detail} isSubject={isSubject} />
          {!isSubject && <LinkedRecords detail={detail} />}
        </Panel>
        <Panel open={tab === "history"}>
          <Timeline detail={detail} isSubject={isSubject} />
        </Panel>
      </div>
    </LedgerColumns>
  );
}

function Panel({
  open,
  children,
}: {
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <div hidden={!open}>
      <div className="flex flex-col gap-10">{children}</div>
    </div>
  );
}
