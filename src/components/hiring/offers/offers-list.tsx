"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ButtonLink,
  Disclosure,
  EmptyState,
  LEDGER_TABLE,
  LoadState,
  Money,
  RowActions,
  StatusLine,
  SuccessDialog,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
  useToast,
  type StatusTone,
} from "@/components/ui";
import { ApprovedScene } from "@/components/ui/success-scenes";
import { useDownload } from "@/components/portal/export-button";
import { offerLetter } from "@/lib/api/exports";
import { noticeSentence } from "@/lib/hiring/comms/status";
import { acceptedNotice, whatAcceptingDoes } from "@/lib/hiring/hired/copy";
import { useHiredSettings } from "@/lib/hiring/hired/use-hired";
import { noticeFrom } from "@/lib/hiring/pipeline/api-gateway";
import { useCan } from "@/lib/permissions";
import { useOfferMutations } from "@/lib/store/recruitment";
import { useSession } from "@/lib/store/session";
import { formatDay } from "@/lib/time";
import {
  OfferAnswerDialog,
  OfferStepDialog,
  SendOfferDialog,
} from "./offer-dialogs";
import { PracticeBand } from "./practice-band";
import { useOfferRows, type OfferRow, type OfferStep } from "./use-offer-rows";

/**
 * Offers, each with where it stands and the one thing to do next.
 *
 * ## The step, not the status
 *
 * The API calls an approved offer PENDING_APPROVAL until it is sent, so what is shown is
 * read from `approvedAt` as well. The rules are the API's: a draft is put forward,
 * somebody with permission to approve hiring approves it, whoever manages hiring sends it
 * and records the answer, and only a sent offer can be answered. A button that would be
 * refused is not drawn.
 *
 * Turning an offer down before it is sent is withdrawing it, and needs permission to
 * manage hiring: the API has no "not approved".
 */

const STANDS: Record<OfferStep, [StatusTone, string]> = {
  draft: ["quiet", "Not sent for approval"],
  approval: ["waiting", "Waiting for approval"],
  approved: ["moving", "Approved, ready to send"],
  sent: ["moving", "Sent, waiting for an answer"],
  declined: ["quiet", "They said no"],
  withdrawn: ["quiet", "Withdrawn"],
};

type Asked = {
  what: "submit" | "approve" | "send" | "answer" | "withdraw" | "turn-down";
  offer: OfferRow;
};

export function OffersList() {
  const { isConnected } = useSession();
  const canApprove = useCan("APPROVE_HIRING");
  const canManage = useCan("MANAGE_HIRING");
  const canEditPeople = useCan("EDIT_RECORDS");
  const offers = useOfferMutations();
  const toast = useToast();
  const { rows, closed, loading, error, reload } = useOfferRows();

  const [asked, setAsked] = useState<Asked | null>(null);
  const [accepted, setAccepted] = useState<{
    offer: OfferRow;
    line: string;
    employeeId: string | null;
  } | null>(null);
  const [welcoming, setWelcoming] = useState(false);
  /* A practice offer is decided on this screen and nowhere else. */
  const [decided, setDecided] = useState<Record<string, OfferStep>>({});

  /* What recording a yes does here. Where it is not known, the stricter rule holds: it
     may make an employee record, which needs permission to edit people as well. */
  const hired = useHiredSettings(isConnected && canManage);
  const words = whatAcceptingDoes({
    setting: hired.settings?.onOfferAccepted ?? null,
    coreHr: hired.settings?.coreHr ?? null,
  });
  const canAccept =
    canManage &&
    ((hired.settings !== null && !words.makesEmployee) || canEditPeople);

  const ask = (what: Asked["what"], offer: OfferRow) =>
    setAsked({ what, offer });
  const about = (what: Asked["what"]) =>
    asked?.what === what ? asked.offer : null;
  const close = () => setAsked(null);

  const shown = rows.map((offer) =>
    decided[offer.id] ? { ...offer, step: decided[offer.id]! } : offer,
  );

  const buttonFor = (offer: OfferRow): [string, Asked["what"]] | null => {
    switch (offer.step) {
      case "draft":
        return canManage ? ["Send for approval", "submit"] : null;
      case "approval":
        return canApprove ? ["Approve", "approve"] : null;
      case "approved":
        return canManage && isConnected ? ["Send", "send"] : null;
      case "sent":
        return canManage && isConnected ? ["Record answer", "answer"] : null;
      default:
        return null;
    }
  };

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="offers"
      onRetry={reload}
      skeleton="table"
      hasData={rows.length > 0}
    >
      <div className="flex flex-col gap-8">
        {shown.length === 0 ? (
          <EmptyState mood="nothing" title="No offers are open" />
        ) : (
          <OfferTable
            caption="Offers that are not settled"
            rows={shown}
            canManage={canManage && isConnected}
            action={(offer) => {
              const next = buttonFor(offer);
              return (
                next && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`${next[0]}: ${offer.name}`}
                    onClick={() => ask(next[1], offer)}
                  >
                    {next[0]}
                  </Button>
                )
              );
            }}
            onWithdraw={(offer) => ask("withdraw", offer)}
            {...(!isConnected && canApprove
              ? { onTurnDown: (offer: OfferRow) => ask("turn-down", offer) }
              : {})}
          />
        )}
        {closed.length > 0 && (
          <Disclosure
            title="Turned down or withdrawn"
            meta={
              <span className="tabular text-body-sm text-muted">
                {closed.length}
              </span>
            }
            region={false}
            chevron="start"
            className="rounded-none border-0"
            buttonClassName="w-auto rounded-sm px-0 py-1.5 hover:bg-transparent"
            panelClassName="border-t-0 px-0 pt-2 pb-0"
          >
            <OfferTable
              caption="Offers turned down or withdrawn"
              rows={closed}
              canManage={false}
            />
          </Disclosure>
        )}
      </div>

      <OfferStepDialog
        offer={about("submit")}
        title={(offer) => `Send ${offer.name}'s offer for approval?`}
        button="Send for approval"
        onClose={close}
        onConfirm={async (offer) => {
          await offers.submit(offer.id);
          reload();
        }}
      />
      <OfferStepDialog
        offer={about("approve")}
        title={(offer) => `Approve this offer for ${offer.name}?`}
        button="Approve offer"
        onClose={close}
        onConfirm={async (offer) => {
          if (offer.card) {
            setDecided((now) => ({ ...now, [offer.id]: "approved" }));
            return;
          }
          await offers.approve(offer.id);
          reload();
        }}
      >
        {(offer) => (offer.card ? <PracticeBand offer={offer} /> : null)}
      </OfferStepDialog>
      <OfferStepDialog
        offer={about("withdraw")}
        title={(offer) => `Withdraw ${offer.name}'s offer?`}
        button="Withdraw the offer"
        danger
        onClose={close}
        onConfirm={async (offer) => {
          await offers.withdraw(offer.id);
          reload();
        }}
      >
        {(offer) => (
          <p className="text-body-sm text-body">
            Nobody is told.{" "}
            {offer.step === "sent" &&
              "They have already been sent it, so tell them yourself. "}
            You can make them a new offer from their page.
          </p>
        )}
      </OfferStepDialog>
      <OfferStepDialog
        offer={about("turn-down")}
        title={(offer) => `Turn down this offer for ${offer.name}?`}
        button="Turn it down"
        danger
        reason="Higher than we pay for this job. Bring it down and send it again."
        onClose={close}
        onConfirm={async (offer) => {
          setDecided((now) => ({ ...now, [offer.id]: "withdrawn" }));
        }}
      />
      <SendOfferDialog
        offer={about("send")}
        onClose={close}
        onConfirm={async (offer, tellThem, canLeave) => {
          const sent = await offers.send(
            offer.id,
            tellThem ? { sendEmail: true } : {},
          );
          const said = noticeSentence(noticeFrom(sent.email), offer.name);
          /* Where email cannot leave, that was said before the button was pressed. */
          if (said && canLeave)
            toast.push({
              title: said.text,
              tone:
                said.tone === "success" || said.tone === "info"
                  ? said.tone
                  : "info",
            });
          reload();
        }}
      />
      <OfferAnswerDialog
        offer={about("answer")}
        words={words}
        canAccept={canAccept}
        onClose={close}
        onAccept={async (offer) => {
          const result = await offers.accept(offer.id);
          /* Said from the API's answer: an employee record is claimed only if it came
             back with one. */
          setAccepted({
            offer,
            employeeId: result.employeeId ?? null,
            line: acceptedNotice(offer.name, {
              employeeId: result.employeeId ?? null,
              employeeCreated: result.employeeCreated,
              note: result.onOfferAccepted?.note ?? null,
              rejectedOthers: result.rejectedOthers,
              withdrawnOffers: result.withdrawnOffers,
              hiresSoFar: result.hiresSoFar,
              headcount: result.headcount,
              requisitionFilled: result.requisitionFilled,
            }),
          });
          setWelcoming(true);
          reload();
        }}
        onDecline={async (offer) => {
          await offers.decline(offer.id);
          reload();
        }}
      />
      <SuccessDialog
        open={welcoming}
        onClose={() => setWelcoming(false)}
        scene={<ApprovedScene />}
        tone="green"
        title={accepted ? `${accepted.offer.name} accepted` : ""}
        line={accepted?.line}
        actions={
          accepted && (
            <>
              {accepted.employeeId ? (
                <ButtonLink
                  href={`/people/${accepted.employeeId}`}
                  variant="accent"
                >
                  Open their employee record
                </ButtonLink>
              ) : (
                <ButtonLink
                  href={`/hiring/hired?job=${accepted.offer.requisitionId}`}
                  variant="accent"
                >
                  See who is hired for this job
                </ButtonLink>
              )}
              <Button variant="ghost" onClick={() => setWelcoming(false)}>
                Done
              </Button>
            </>
          )
        }
      />
    </LoadState>
  );
}

function OfferTable({
  caption,
  rows,
  canManage,
  action,
  onWithdraw,
  onTurnDown,
}: {
  caption: string;
  rows: readonly OfferRow[];
  canManage: boolean;
  action?: (offer: OfferRow) => React.ReactNode;
  onWithdraw?: (offer: OfferRow) => void;
  /** Practice only: see the note at the top. */
  onTurnDown?: (offer: OfferRow) => void;
}) {
  const router = useRouter();
  const download = useDownload();
  const { isConnected } = useSession();
  return (
    <TableWrap caption={caption} className={LEDGER_TABLE}>
      <THead>
        <TH>Person</TH>
        <TH align="right" className="max-sm:hidden">
          Pay a month
        </TH>
        <TH className="max-md:hidden">Starts</TH>
        <TH className="max-sm:hidden">Status</TH>
        <TH>
          <span className="sr-only">Next step</span>
        </TH>
      </THead>
      <TBody>
        {rows.map((offer) => {
          const [tone, word] = STANDS[offer.step];
          const status = (
            <>
              <StatusLine tone={tone}>{word}</StatusLine>
              {offer.turnedAway && (
                <span className="mt-0.5 block text-body-sm text-muted">
                  Since turned down for this job
                </span>
              )}
            </>
          );
          return (
            <TR
              key={offer.id}
              interactive
              onClick={rowClick(() => router.push(offer.href))}
            >
              <TDPrimary
                avatar={offer.name}
                avatarTone="accent"
                title={
                  <TextLink href={offer.href} className="text-ink">
                    {offer.name}
                  </TextLink>
                }
                subtitle={
                  <>
                    {offer.job}
                    {/* The columns after this one are not on a phone. */}
                    <span className="block sm:hidden">
                      <Money amount={offer.gross} decimals /> a month
                    </span>
                    <span className="block md:hidden">
                      Starts {formatDay(offer.startDate)}
                    </span>
                    <span className="mt-1 block sm:hidden">{status}</span>
                  </>
                }
              />
              <TD align="right" className="max-sm:hidden">
                <Money amount={offer.gross} decimals className="text-ink" />
                {offer.outsideBand && (
                  <span className="block text-meta text-muted">
                    Outside the pay band
                  </span>
                )}
              </TD>
              <TD className="whitespace-nowrap max-md:hidden">
                {formatDay(offer.startDate)}
              </TD>
              <TD className="max-sm:hidden">{status}</TD>
              <TD align="right">
                <span className="flex items-center justify-end gap-1 max-sm:flex-col max-sm:items-end">
                  {action?.(offer)}
                  <RowActions
                    label={`More for ${offer.name}'s offer`}
                    items={[
                      {
                        label: "Download the offer letter",
                        /* Only once approved, which is the API's own gate. */
                        available: offer.approved && isConnected,
                        disabled: download.busy,
                        onSelect: () =>
                          void download.run(() =>
                            offerLetter(
                              offer.id,
                              `offer-${offer.name.replace(/\s+/g, "-")}`,
                            ),
                          ),
                      },
                      {
                        label: "Open the job",
                        href: `/hiring/requisitions/${offer.requisitionId}`,
                      },
                      "separator",
                      {
                        label: "Withdraw the offer",
                        tone: "danger",
                        available: canManage && onWithdraw !== undefined,
                        onSelect: () => onWithdraw?.(offer),
                      },
                      {
                        label: "Turn it down",
                        tone: "danger",
                        available:
                          onTurnDown !== undefined && offer.step === "approval",
                        onSelect: () => onTurnDown?.(offer),
                      },
                    ]}
                  />
                </span>
              </TD>
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
  );
}
