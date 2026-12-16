"use client";

import { GoHomeWhenOff } from "@/components/portal/go-home-when-off";
import { useCallback, useState } from "react";
import { flushSync } from "react-dom";
import { MessageSquareText } from "lucide-react";
import {
  Callout,
  Card,
  CardBody,
  EmptyState,
  LoadState,
  NextStep,
  Tabs,
  TextLink,
  type TabItem,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  ONCE_SENT,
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
import { useSession } from "@/lib/store/session";
import { CitedRecords } from "./cited-records";
import { DocumentsAsked } from "./documents-asked";
import { DraftEditor } from "./draft-editor";
import { StatusCard, Timeline, historyEvents } from "./facts";
import { LetterDocument } from "./letter-document";
import { LetterView } from "./letter-view";
import { LinkedRecords } from "./linked-records";
import { OutcomeCard } from "./outcome-card";
import { ReplyCard } from "./reply-card";
import { StaffActions } from "./staff-actions";
import { StepProvider, useStepRegistry } from "./step";

type TabId = "letter" | "reply" | "refs" | "history";
type StepKind = "issue" | "reply" | "paper" | "outcome";

/**
 * What is needed of this reader now, if anything: the one next step of the page, whose button is
 * its one primary. It is read from `can` (the server's word for what this reader may do) and
 * never from a permission, so a step is never offered that would be refused. Deciding comes before
 * entering a paper reply when both are open (a reply-by time that has passed on somebody with no
 * sign-in): the paper form then keeps a quiet button of its own.
 */
function stepKind(detail: ApiQueryDetail, isSubject: boolean): StepKind | null {
  const sent = detail.reply?.sent === true;
  if (detail.status === "DRAFT")
    return detail.can.edit && detail.can.issue ? "issue" : null;
  if (isSubject) return detail.can.reply && !sent ? "reply" : null;
  if (detail.can.decide && detail.outcome === null) return "outcome";
  if (detail.can.enterPaperReply && !sent) return "paper";
  return null;
}

/**
 * One query, for whoever the API says may read it.
 *
 * ## One route, narrowed by the API and not by the address
 *
 * The person the letter is addressed to, the issuer, the decider and HR all open the same page,
 * and the server answers each with what that reader may see: the person never gets a draft, never
 * gets anybody's user id and reads their own unsent reply; staff never read an unsent reply. A
 * colleague, a line manager or an auditor who types the address gets the answer a record that does
 * not exist gets. This screen draws what it is handed and offers only what `can` says.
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
  const registry = useStepRegistry();
  /* Which tab is open. Chosen once, on arrival, as the one the next step points at, and kept from
     then on: sending a reply must not throw the reader to another tab. An address ending `#reply`
     (the register's "Read the reply") opens the reply: a hidden tab cannot be scrolled to. */
  const [chosen, setChosen] = useState<TabId | null>(null);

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
  const kind = detail ? stepKind(detail, isSubject) : null;
  if (detail && chosen === null)
    setChosen(
      kind === "reply" ||
        kind === "paper" ||
        kind === "outcome" ||
        (detail.reply?.sent === true && window.location.hash === "#reply")
        ? "reply"
        : "letter",
    );
  const title = isSubject
    ? "A letter from HR"
    : (detail?.reference ?? (detail ? "Draft query" : "Letter"));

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
          <EmptyState
            icon={<MessageSquareText aria-hidden="true" className="size-5" />}
            title="Queries are switched off for your company"
            description="Nothing has been deleted. An administrator can turn them on under Settings."
            {...(canSettings
              ? {
                  action: (
                    <TextLink href="/settings/queries">
                      Open Queries settings
                    </TextLink>
                  ),
                }
              : {})}
          />
        </PageBody>
      </>
    );
  }

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={title}
          breadcrumb={
            isSubject
              ? [{ href: "/people/queries", label: "Queries" }]
              : [
                  { href: "/people", label: "Employees" },
                  { href: "/people/queries", label: "Queries" },
                ]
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
            skeleton="page"
          >
            {detail && (
              <QueryBody
                detail={detail}
                isSubject={isSubject}
                kind={kind}
                tab={chosen ?? "letter"}
                onTab={setChosen}
                registry={registry}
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
        {detail && isStaff && detail.status !== "DRAFT" && (
          <LetterDocument detail={detail} />
        )}
      </PageBody>
    </>
  );
}

function QueryBody({
  detail,
  isSubject,
  kind,
  tab,
  onTab,
  registry,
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
  kind: StepKind | null;
  tab: TabId;
  onTab: (tab: TabId) => void;
  registry: ReturnType<typeof useStepRegistry>;
  publish: (detail: ApiQueryDetail) => void;
  refresh: () => Promise<void>;
  reread: () => Promise<ApiQueryDetail>;
  changed: ReadonlySet<string>;
  onIssued: (result: IssueResult) => void;
  holdsDecide: boolean;
  issuedByMe: boolean;
}) {
  const isStaff = !isSubject;
  const sent = detail.reply?.sent === true;

  /* A tab that would be empty is not offered. The letter is always there. */
  const hasReplyTab =
    detail.status !== "DRAFT" &&
    (isStaff || sent || detail.can.reply || detail.outcome !== null);
  const hasRefsTab =
    detail.citations.length > 0 ||
    detail.can.cite ||
    detail.documentRequests.length > 0 ||
    detail.can.askForDocument ||
    (isStaff && (detail.leads ?? []).length > 0);
  const hasHistoryTab = historyEvents(detail, isSubject).length > 0;

  const items: TabItem[] = [
    { id: "letter", label: "Letter" },
    ...(hasReplyTab
      ? [
          {
            id: "reply",
            label: isSubject ? "Reply" : "Reply and outcome",
          },
        ]
      : []),
    ...(hasRefsTab ? [{ id: "refs", label: "References and documents" }] : []),
    ...(hasHistoryTab ? [{ id: "history", label: "History" }] : []),
  ];
  const active = items.some((item) => item.id === tab) ? tab : "letter";

  const step = nextStep(detail, kind, registry.note);
  function press() {
    /* The form lives in a tab: open it first, so a form that is not ready can take focus. */
    flushSync(() => onTab(kind === "issue" ? "letter" : "reply"));
    registry.press();
  }

  const panel = (id: TabId, children: React.ReactNode) => (
    /* Every offered tab stays mounted and the others are hidden, so what was typed into the reply
       or the outcome survives a look at the letter. */
    <div key={id} hidden={active !== id}>
      <Card>
        <CardBody className="flex flex-col gap-6 [&>section+section]:border-t [&>section+section]:border-line [&>section+section]:pt-6">
          {children}
        </CardBody>
      </Card>
    </div>
  );

  return (
    <StepProvider value={registry}>
      <div className="flex flex-col gap-4">
        {step && (
          <NextStep
            title={step.title}
            detail={step.detail}
            action={{ label: step.label, onClick: press }}
          />
        )}

        <StatusCard
          detail={detail}
          isSubject={isSubject}
          publish={publish}
          actions={
            isStaff ? (
              <StaffActions detail={detail} publish={publish} />
            ) : undefined
          }
        />

        <Tabs
          items={items}
          value={active}
          onChange={(id) => onTab(id as TabId)}
        >
          {panel(
            "letter",
            detail.can.edit ? (
              <DraftEditor
                key={detail.id}
                detail={detail}
                publish={publish}
                refresh={refresh}
                reread={reread}
                onIssued={onIssued}
              />
            ) : (
              <LetterView detail={detail} refresh={refresh} />
            ),
          )}
          {hasReplyTab &&
            panel(
              "reply",
              <>
                <ReplyCard
                  detail={detail}
                  isSubject={isSubject}
                  publish={publish}
                  refresh={refresh}
                  ownsStep={kind === "paper" || kind === "reply"}
                />
                <OutcomeCard
                  detail={detail}
                  holdsDecide={holdsDecide}
                  issuedByMe={issuedByMe}
                  publish={publish}
                />
              </>,
            )}
          {hasRefsTab &&
            panel(
              "refs",
              <>
                {/* Each draws nothing when it has nothing to say and no control to offer. */}
                <CitedRecords
                  detail={detail}
                  refresh={refresh}
                  changedIds={changed}
                />
                <DocumentsAsked
                  detail={detail}
                  isSubject={isSubject}
                  refresh={refresh}
                />
                {isStaff && <LinkedRecords detail={detail} />}
              </>,
            )}
          {hasHistoryTab &&
            panel(
              "history",
              <Timeline detail={detail} isSubject={isSubject} />,
            )}
        </Tabs>
      </div>
    </StepProvider>
  );
}

/**
 * The words of the next step: what is needed, one quiet line beside the button, and the button.
 * "Once sent, a reply cannot be changed" is said here, beside the one button that sends it, and
 * nowhere else on the page.
 */
function nextStep(
  detail: ApiQueryDetail,
  kind: StepKind | null,
  note: string | null,
): { title: string; detail: string; label: string } | null {
  switch (kind) {
    case "issue":
      return {
        title: "Issue the query when the letter is ready",
        detail: note ?? "Nothing is sent until you issue it.",
        label: "Issue the query",
      };
    case "reply":
      return {
        title: "Your reply is needed",
        detail: ONCE_SENT,
        label: "Send your reply",
      };
    case "paper":
      return {
        title: "This person cannot reply here: enter their reply from paper",
        detail:
          "Once entered, the reply cannot be changed. The record says it came from paper and who entered it.",
        label: "Enter the reply",
      };
    case "outcome":
      return {
        title:
          detail.reply?.sent === true
            ? "They have replied: record the outcome"
            : "The reply-by time has passed: record the outcome",
        detail: "Recording the outcome closes the query.",
        label: "Record the outcome",
      };
    default:
      return null;
  }
}
