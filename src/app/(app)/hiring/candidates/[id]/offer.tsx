"use client";

import { useState } from "react";
import { nairaTyped } from "@/lib/loans/amount-text";
import {
  Button,
  Checkbox,
  Field,
  Input,
  LedgerSection,
  Modal,
  Money,
  StatusLine,
  TextLink,
  type RowActionItem,
  type StatusTone,
} from "@/components/ui";
import { AcceptOfferDialog } from "@/components/hiring/hired/accept-offer-dialog";
import { useDownload } from "@/components/portal/export-button";
import { ApiError } from "@/lib/api/client";
import { offerLetter } from "@/lib/api/exports";
import {
  kobo,
  naira,
  type ApiApplicationDetail,
  type UpdateOfferBody,
} from "@/lib/api/recruitment";
import { noticeSentence } from "@/lib/hiring/comms/status";
import { acceptedNotice, whatAcceptingDoes } from "@/lib/hiring/hired/copy";
import { useHiredSettings } from "@/lib/hiring/hired/use-hired";
import { noticeFrom } from "@/lib/hiring/pipeline/api-gateway";
import { useCan } from "@/lib/permissions";
import { useOfferMutations } from "@/lib/store/recruitment";
import { formatDay } from "@/lib/time";

/**
 * One person's offer: the figure, where it has got to, and the one thing it needs
 * next. The next thing is handed to the page, which has a single button for it.
 */

type Offer = NonNullable<ApiApplicationDetail["offer"]>;

export type NextStep = {
  label: string;
  onClick: () => void;
  tone?: "approve";
};

const WHERE: Record<Offer["status"], [StatusTone, string]> = {
  DRAFT: ["quiet", "Draft"],
  PENDING_APPROVAL: ["waiting", "Waiting for approval"],
  SENT: ["moving", "Waiting for their answer"],
  ACCEPTED: ["good", "Accepted"],
  DECLINED: ["quiet", "They said no"],
  WITHDRAWN: ["quiet", "Withdrawn"],
};

export function useOffer({
  application,
  emailsSupported,
  blockedBy,
  onChanged,
  onSaid,
}: {
  application: ApiApplicationDetail;
  emailsSupported: boolean;
  blockedBy: readonly string[];
  onChanged: () => void;
  /** What there is to say once something has been done. */
  onSaid: (tone: StatusTone, text: string) => void;
}): {
  next: NextStep | null;
  menu: RowActionItem[];
  busy: boolean;
  section: React.ReactNode;
  dialogs: React.ReactNode;
} {
  const offer = application.offer;
  const name = application.candidateName;
  const offers = useOfferMutations();
  const canApprove = useCan("APPROVE_HIRING");
  const canManage = useCan("MANAGE_HIRING");
  /* Accepting can create an employee record, which needs `EDIT_RECORDS` as well as
     `MANAGE_HIRING`. It only does so where the company's setting says it does and it
     has Core HR; until that is known, the stricter rule holds. */
  const canEditPeople = useCan("EDIT_RECORDS");
  const hired = useHiredSettings(offer?.status === "SENT");
  const words = whatAcceptingDoes({
    setting: hired.settings?.onOfferAccepted ?? null,
    coreHr: hired.settings?.coreHr ?? null,
  });
  const known = hired.settings !== null;
  const makesEmployee = !known || words.makesEmployee;
  const canRecordYes = canManage && (!makesEmployee || canEditPeople);

  const download = useDownload();
  const [open, setOpen] = useState<
    "make" | "edit" | "redo" | "send" | "accept" | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const close = () => setOpen(null);

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setRefused(null);
    try {
      const result = await action();
      onChanged();
      return result;
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const id = offer?.id ?? "";
  const approved = Boolean(offer?.approvedAt);

  const next: NextStep | null = !offer
    ? null
    : offer.status === "DRAFT" && canManage
      ? {
          label: "Send for approval",
          onClick: () => void run(() => offers.submit(id)),
        }
      : offer.status === "PENDING_APPROVAL" && !approved && canApprove
        ? {
            label: "Approve offer",
            tone: "approve",
            onClick: () => void run(() => offers.approve(id)),
          }
        : offer.status === "PENDING_APPROVAL" && approved && canManage
          ? { label: "Send offer", onClick: () => setOpen("send") }
          : offer.status === "SENT" && canRecordYes
            ? { label: "They said yes", onClick: () => setOpen("accept") }
            : null;

  const over =
    offer?.status === "ACCEPTED" ||
    offer?.status === "DECLINED" ||
    offer?.status === "WITHDRAWN";

  const menu: RowActionItem[] = [
    {
      label: "Make an offer",
      available: !offer && canManage && application.outcome === "IN_PROGRESS",
      onSelect: () => setOpen("make"),
    },
    {
      label: "They said no",
      available: offer?.status === "SENT" && canManage,
      onSelect: () => void run(() => offers.decline(id)),
    },
    {
      label: "Edit offer",
      available: offer?.status === "DRAFT" && canManage,
      onSelect: () => setOpen("edit"),
    },
    {
      label: "Make a new offer",
      available:
        (offer?.status === "DECLINED" || offer?.status === "WITHDRAWN") &&
        canManage,
      onSelect: () => setOpen("redo"),
    },
    {
      /* `approvedAt` is never cleared, so a lost letter can always be had again. */
      label: "Download offer letter",
      available: approved,
      onSelect: () =>
        void download.run(() =>
          offerLetter(id, `offer-${name.replace(/\s+/g, "-")}`),
        ),
    },
    {
      label: "Withdraw offer",
      tone: "danger",
      available: Boolean(offer) && !over && canManage,
      onSelect: () => void run(() => offers.withdraw(id)),
    },
  ];

  const [tone, where] = offer ? WHERE[offer.status] : (["quiet", ""] as const);

  const section = offer && (
    <LedgerSection
      title="Offer"
      action={
        <StatusLine
          tone={approved && offer.status === "PENDING_APPROVAL" ? "good" : tone}
        >
          {approved && offer.status === "PENDING_APPROVAL"
            ? "Approved, not sent yet"
            : where}
        </StatusLine>
      }
    >
      <div className="border-t border-line pt-4">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <Money amount={naira(offer.grossMonthlyKobo)} size="lg" />
          <span className="text-body-sm text-muted">
            a month, from {formatDay(offer.startDate)}
          </span>
        </p>
        {offer.outsideBand && !over && (
          <p className="mt-2">
            <StatusLine tone="waiting">
              Outside the pay range for this job
            </StatusLine>
          </p>
        )}
        {offer.status === "SENT" && canManage && !canRecordYes && (
          <p className="mt-2 text-body-sm text-muted">
            Recording a yes also adds them to your staff, so it needs somebody
            who can edit people.
          </p>
        )}
        {offer.status === "ACCEPTED" && (
          <p className="mt-2 text-body-sm">
            {offer.employeeId ? (
              <TextLink href={`/people/${offer.employeeId}`}>
                Open their staff record
              </TextLink>
            ) : (
              canManage && (
                <TextLink
                  href={`/hiring/hired?job=${application.requisitionId}`}
                >
                  Add them to your staff
                </TextLink>
              )
            )}
          </p>
        )}
        {refused && (
          <p role="alert" className="mt-2 text-body-sm text-ink">
            {refused}
          </p>
        )}
      </div>
    </LedgerSection>
  );

  const dialogs = (
    <>
      <OfferDialog
        open={open === "make" || open === "redo"}
        title={open === "redo" ? "Make a new offer" : `Make ${name} an offer`}
        refused={refused}
        onClose={close}
        onConfirm={async (amount, startDate) => {
          const body = { grossMonthlyKobo: kobo(amount), startDate };
          const made = await run(() =>
            open === "redo"
              ? offers.redo(id, body)
              : offers.create(application.id, body),
          );
          if (made) close();
        }}
      />
      {offer && (
        <>
          <EditOfferDialog
            key={`${offer.id}:${String(offer.grossMonthlyKobo)}:${offer.startDate}`}
            open={open === "edit"}
            offer={offer}
            refused={refused}
            onClose={close}
            onConfirm={async (body) => {
              if (await run(() => offers.update(id, body))) close();
            }}
          />
          <SendOfferDialog
            open={open === "send"}
            name={name}
            busy={busy}
            refused={refused}
            canEmail={emailsSupported}
            blockedBy={blockedBy}
            onClose={close}
            onConfirm={(tellThem) =>
              void run(() =>
                offers.send(id, tellThem ? { sendEmail: true } : {}),
              ).then((sent) => {
                if (!sent) return;
                close();
                const said = noticeSentence(noticeFrom(sent.email), name);
                if (said)
                  onSaid(
                    said.tone === "success" ? "good" : "waiting",
                    said.text,
                  );
              })
            }
          />
          <AcceptOfferDialog
            open={open === "accept"}
            onClose={close}
            name={name}
            words={words}
            known={known}
            busy={busy}
            onConfirm={() =>
              void run(() => offers.accept(id)).then((result) => {
                close();
                if (!result) return;
                /* The API says whether there is an employee record, and a job with
                   room for more says which hire this was. */
                onSaid(
                  "good",
                  acceptedNotice(name, {
                    employeeId: result.employeeId ?? null,
                    employeeCreated: result.employeeCreated,
                    note: result.onOfferAccepted?.note ?? null,
                    rejectedOthers: result.rejectedOthers,
                    withdrawnOffers: result.withdrawnOffers,
                    hiresSoFar: result.hiresSoFar,
                    headcount: result.headcount,
                    requisitionFilled: result.requisitionFilled,
                  }),
                );
              })
            }
          />
        </>
      )}
    </>
  );

  return { next, menu, busy, section, dialogs };
}

function Refused({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-body-sm text-ink">
      {children}
    </p>
  );
}

function OfferDialog({
  open,
  title,
  refused,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  refused: string | null;
  onClose: () => void;
  onConfirm: (amountNaira: number, startDate: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [startDate, setStartDate] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = nairaTyped(amount);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={parsed <= 0 || !startDate}
            onClick={() => {
              setBusy(true);
              void onConfirm(parsed, startDate).finally(() => setBusy(false));
            }}
          >
            Save offer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Gross pay a month (₦)" required>
          <Input
            autoFocus
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.currentTarget.value)}
            placeholder="1,500,000"
          />
        </Field>
        <Field label="Start date" required>
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.currentTarget.value)}
          />
        </Field>
        <Refused>{refused}</Refused>
      </div>
    </Modal>
  );
}

/** Only what moved is sent, so a date fixed alone never touches the pay. */
function EditOfferDialog({
  open,
  offer,
  refused,
  onClose,
  onConfirm,
}: {
  open: boolean;
  offer: Offer;
  refused: string | null;
  onClose: () => void;
  onConfirm: (body: UpdateOfferBody) => Promise<void>;
}) {
  const [amount, setAmount] = useState(() =>
    String(naira(offer.grossMonthlyKobo)),
  );
  const [startDate, setStartDate] = useState(offer.startDate);
  const [busy, setBusy] = useState(false);
  const parsed = nairaTyped(amount);

  const body: UpdateOfferBody = {};
  if (parsed > 0 && kobo(parsed) !== offer.grossMonthlyKobo)
    body.grossMonthlyKobo = kobo(parsed);
  if (startDate && startDate !== offer.startDate) body.startDate = startDate;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Edit offer"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={
              parsed <= 0 || !startDate || Object.keys(body).length === 0
            }
            onClick={() => {
              setBusy(true);
              void onConfirm(body).finally(() => setBusy(false));
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Gross pay a month (₦)" required>
          <Input
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.currentTarget.value)}
          />
        </Field>
        <Field label="Start date" required>
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.currentTarget.value)}
          />
        </Field>
        <Refused>{refused}</Refused>
      </div>
    </Modal>
  );
}

function SendOfferDialog({
  open,
  name,
  busy,
  refused,
  canEmail,
  blockedBy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  name: string;
  busy: boolean;
  refused: string | null;
  canEmail: boolean;
  blockedBy: readonly string[];
  onClose: () => void;
  onConfirm: (tellThem: boolean) => void;
}) {
  const [tellThem, setTellThem] = useState(false);
  const ready = blockedBy.length === 0;
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={`Send ${name} the offer?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            onClick={() => onConfirm(tellThem && ready)}
          >
            Mark as sent
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-body">
          Send the offer letter yourself, then come back when they answer.
        </p>
        {canEmail && ready && (
          <Checkbox
            label="Also email them that an offer is on its way"
            checked={tellThem}
            onChange={(event) => setTellThem(event.target.checked)}
          />
        )}
        <Refused>{refused}</Refused>
      </div>
    </Modal>
  );
}
