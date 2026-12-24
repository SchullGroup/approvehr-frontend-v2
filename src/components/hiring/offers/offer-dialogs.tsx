"use client";

import { useState, type ReactNode } from "react";
import {
  Button,
  Callout,
  Field,
  Modal,
  Money,
  Switch,
  Textarea,
} from "@/components/ui";
import { ExportButton } from "@/components/portal/export-button";
import { WhyNot } from "@/components/hiring/interviews/send-choice";
import { ApiError } from "@/lib/api/client";
import { offerLetter } from "@/lib/api/exports";
import { whyNotSent } from "@/lib/hiring/comms/why-not-sent";
import type { AcceptWords } from "@/lib/hiring/hired/copy";
import { useEmailReadiness } from "@/lib/hiring/pipeline/use-comms";
import { formatDay } from "@/lib/time";
import type { OfferRow } from "./use-offer-rows";

/**
 * The one next step of an offer, asked for with the figure in front of the person.
 *
 * Every one of these says the pay and the start date before the button, because pressing
 * it commits the company to them. A refusal is said beside the button and nothing is lost.
 */

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** The pay, the day and whether it is outside what the job was approved to pay. */
function OfferFigure({ offer }: { offer: OfferRow }) {
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <Money amount={offer.gross} decimals size="lg" />
        <span className="text-body-sm text-muted">a month</span>
      </p>
      <p className="text-body-sm text-muted">
        {offer.job}, starting {formatDay(offer.startDate)}
      </p>
      {offer.outsideBand && (
        <p className="mt-1 text-body-sm text-ink">
          This is outside the pay band for the job.
        </p>
      )}
    </div>
  );
}

/** Runs one press, holds its refusal, and starts clean each time a dialog opens. */
function usePress(open: boolean) {
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setBusy(null);
      setRefused(null);
    }
  }
  return {
    busy,
    refused,
    press: async (which: string, act: () => Promise<void>) => {
      setBusy(which);
      setRefused(null);
      try {
        await act();
      } catch (error) {
        setRefused(
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
        );
      } finally {
        setBusy(null);
      }
    },
  };
}

/** Keeps the last offer while a dialog leaves, so its words do not vanish first. */
function useKept(offer: OfferRow | null): OfferRow | null {
  const [kept, setKept] = useState(offer);
  if (offer && offer !== kept) setKept(offer);
  return offer ?? kept;
}

/* ------------------------------------------------- ask, approve, pull back */

export function OfferStepDialog({
  offer,
  title,
  button,
  danger = false,
  reason,
  children,
  onClose,
  onConfirm,
}: {
  /** `null` is closed. */
  offer: OfferRow | null;
  title: (offer: OfferRow) => string;
  button: string;
  danger?: boolean;
  /** Asks why, and will not go on without it. */
  reason?: string;
  children?: (offer: OfferRow) => ReactNode;
  onClose: () => void;
  /** Rejects with the API's refusal. */
  onConfirm: (offer: OfferRow, reason: string) => Promise<void>;
}) {
  const shown = useKept(offer);
  const { busy, refused, press } = usePress(offer !== null);
  const [why, setWhy] = useState("");
  const [asked, setAsked] = useState(offer);
  if (offer !== asked) {
    setAsked(offer);
    if (offer) setWhy("");
  }
  if (!shown) return null;
  return (
    <Modal
      open={offer !== null}
      onClose={onClose}
      size="md"
      title={title(shown)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy !== null}>
            Cancel
          </Button>
          <Button
            variant={danger ? "danger" : "accent"}
            loading={busy !== null}
            disabled={reason !== undefined && why.trim() === ""}
            onClick={() =>
              void press("go", async () => {
                await onConfirm(shown, why.trim());
                onClose();
              })
            }
          >
            {button}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <OfferFigure offer={shown} />
        {children?.(shown)}
        {reason !== undefined && (
          <Field label="Reason" required>
            <Textarea
              rows={3}
              value={why}
              placeholder={reason}
              onChange={(event) => setWhy(event.currentTarget.value)}
            />
          </Field>
        )}
        {refused && <Callout tone="danger">{refused}</Callout>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- sending it */

/**
 * Sending an offer is a person's own act: the server sends no letter. So this gives them
 * the letter, says so, and records that it went. The short email that an offer is on its
 * way is a separate choice, and off.
 */
export function SendOfferDialog({
  offer,
  onClose,
  onConfirm,
}: {
  offer: OfferRow | null;
  onClose: () => void;
  /** Rejects with the API's refusal. */
  onConfirm: (
    offer: OfferRow,
    tellThem: boolean,
    /** An email can leave this server at all. */
    canLeave: boolean,
  ) => Promise<void>;
}) {
  const shown = useKept(offer);
  const open = offer !== null;
  const { busy, refused, press } = usePress(open);
  const readiness = useEmailReadiness(open);
  const [tellThem, setTellThem] = useState(false);
  const [asked, setAsked] = useState(offer);
  if (offer !== asked) {
    setAsked(offer);
    if (offer) setTellThem(false);
  }
  if (!shown) return null;
  const first = firstName(shown.name);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={`Send the offer to ${shown.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy !== null}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy !== null}
            onClick={() =>
              void press("send", async () => {
                await onConfirm(
                  shown,
                  tellThem,
                  whyNotSent(readiness.data) === null,
                );
                onClose();
              })
            }
          >
            Mark as sent
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <OfferFigure offer={shown} />
        <div className="flex flex-col items-start gap-3">
          <p className="text-body-sm text-body">
            Download the letter and send it to{" "}
            {shown.email ? (
              <span className="font-medium wrap-anywhere text-ink">
                {shown.email}
              </span>
            ) : (
              first
            )}{" "}
            yourself. ApproveHR does not email it.
          </p>
          <ExportButton
            label="Offer letter"
            download={() =>
              offerLetter(shown.id, `offer-${shown.name.replace(/\s+/g, "-")}`)
            }
          />
        </div>
        {readiness.data?.supported && (
          <div className="flex flex-col gap-1.5 border-t border-line pt-4 text-body-sm text-muted">
            <Switch
              label={`Email ${first} that it is on its way`}
              description="A short note with no figure and no letter."
              checked={tellThem}
              disabled={busy !== null}
              onChange={(event) => setTellThem(event.currentTarget.checked)}
            />
            {tellThem && (
              <WhyNot
                readiness={readiness.data}
                instead={`The offer is marked as sent all the same, so tell ${first} yourself.`}
              />
            )}
          </div>
        )}
        {refused && <Callout tone="danger">{refused}</Callout>}
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------- their answer */

/** They said yes or no. What a yes does to the job is said before it is pressed. */
export function OfferAnswerDialog({
  offer,
  words,
  canAccept,
  onClose,
  onAccept,
  onDecline,
}: {
  offer: OfferRow | null;
  /** What recording an acceptance does at this company. */
  words: AcceptWords;
  /** It can also make an employee record, which needs permission to edit people. */
  canAccept: boolean;
  onClose: () => void;
  onAccept: (offer: OfferRow) => Promise<void>;
  onDecline: (offer: OfferRow) => Promise<void>;
}) {
  const shown = useKept(offer);
  const { busy, refused, press } = usePress(offer !== null);
  if (!shown) return null;
  const first = firstName(shown.name);
  return (
    <Modal
      open={offer !== null}
      onClose={onClose}
      size="md"
      title={`What did ${shown.name} say?`}
      footer={
        <>
          <Button
            variant="ghost"
            loading={busy === "no"}
            disabled={busy !== null}
            onClick={() =>
              void press("no", async () => {
                await onDecline(shown);
                onClose();
              })
            }
          >
            They said no
          </Button>
          {canAccept && (
            <Button
              variant="accent"
              loading={busy === "yes"}
              disabled={busy !== null}
              onClick={() =>
                void press("yes", async () => {
                  await onAccept(shown);
                  onClose();
                })
              }
            >
              They accepted
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <OfferFigure offer={shown} />
        {canAccept ? (
          <div className="flex flex-col gap-2 text-body-sm text-body">
            <p>
              <span className="font-medium text-ink">If they accepted:</span>{" "}
              {words.headline}
            </p>
            <p>
              If this takes the last place on the job, the job is marked filled,
              any other open offers are withdrawn and everybody else still being
              considered is turned down.
            </p>
          </div>
        ) : (
          <p className="text-body-sm text-body">
            Recording that {first} accepted also creates their employee record,
            so it needs permission to edit people as well as to manage hiring.
          </p>
        )}
        {refused && <Callout tone="danger">{refused}</Callout>}
      </div>
    </Modal>
  );
}
