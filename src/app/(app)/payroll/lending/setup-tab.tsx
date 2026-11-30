"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Field,
  Input,
  LoadState,
  Modal,
  Switch,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type {
  ApiCompanyLending,
  ApiEnrolment,
  ApiLendingPolicy,
} from "@/lib/api/lending";
import { useCompanyLending, useLendingMutations } from "@/lib/store/lending";
import {
  AGREEMENT_POINTS,
  enrolmentCopy,
  isTestLender,
  switchHelp,
  termsLine,
} from "./lending-copy";

/**
 * Setting it up: which lender the company has accepted, and who may borrow.
 *
 * Two decisions, and the order is the page's order. Accepting a lender comes
 * first because nothing else can be switched on without one, and the switch
 * says so rather than refusing when it is pressed.
 */

const sentenceOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";

export function SetupTab() {
  const read = useCompanyLending(true);
  const data = read.data;

  if (read.error || read.loading || !data) {
    return (
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="the lender loan settings"
        onRetry={read.reload}
        skeleton="detail"
      >
        {null}
      </LoadState>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Lenders data={data} onChanged={read.reload} />
      <PolicyCard
        /* A new copy of the settings starts a new form: what was saved is what
           the form shows, not what it was holding. */
        key={JSON.stringify(data.policy)}
        policy={data.policy}
        hasAccepted={data.lenders.some((l) => l.status === "ACTIVE")}
        onChanged={read.reload}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lenders
// ---------------------------------------------------------------------------

function Lenders({
  data,
  onChanged,
}: {
  data: ApiCompanyLending;
  onChanged: () => void;
}) {
  const [accepting, setAccepting] = useState<ApiEnrolment | null>(null);

  return (
    <Card>
      <CardHeader
        level={2}
        title="Lenders"
        description="The lenders ApproveHR has opened to your company. Staff can borrow only from one you have accepted."
      />
      <CardBody className="flex flex-col gap-3">
        {data.lenders.length === 0 ? (
          <p className="text-body-sm text-faint">
            ApproveHR has not opened a lender to your company yet. When it does,
            it appears here for you to accept.
          </p>
        ) : (
          data.lenders.map((lender) => {
            const state = enrolmentCopy(lender);
            return (
              <div
                key={lender.enrolmentId}
                className="flex flex-wrap items-center gap-3 border-b border-line pb-3 last:border-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-body">
                    {lender.name}
                    {isTestLender(lender) && (
                      <Badge tone="info">Test lender</Badge>
                    )}
                  </p>
                  <p className="text-meta text-faint">
                    {termsLine(lender.terms) || "Terms are set by the lender."}
                  </p>
                  {isTestLender(lender) && (
                    <p className="text-meta text-faint">
                      A test lender. No real money moves.
                    </p>
                  )}
                </div>
                <Badge tone={state.tone}>{state.label}</Badge>
                {lender.status !== "ACTIVE" &&
                  lender.lenderStatus !== "SUSPENDED" && (
                    <Button
                      size="sm"
                      variant="accent"
                      onClick={() => setAccepting(lender)}
                    >
                      Read and accept
                    </Button>
                  )}
              </div>
            );
          })
        )}
      </CardBody>
      <AgreementDialog
        lender={accepting}
        version={data.agreementVersion}
        onClose={() => setAccepting(null)}
        onDone={() => {
          setAccepting(null);
          onChanged();
        }}
      />
    </Card>
  );
}

function AgreementDialog({
  lender,
  version,
  onClose,
  onDone,
}: {
  lender: ApiEnrolment | null;
  version: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useLendingMutations();
  const toast = useToast();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  return (
    <Modal
      open={lender !== null}
      onClose={onClose}
      title={lender ? `Accept ${lender.name}` : "Accept a lender"}
      description={`Agreement version ${version}`}
      footer={
        <div className="flex items-center gap-2">
          <Button
            variant="accent"
            loading={busy}
            disabled={!agreed || !lender}
            onClick={() => {
              if (!lender) return;
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.acceptAgreement(lender.lenderId, {
                    agreementVersion: version,
                  });
                  toast.push({
                    tone: "success",
                    title: `${lender.name} accepted`,
                  });
                  setAgreed(false);
                  onDone();
                } catch (error) {
                  setFailure(sentenceOf(error));
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Accept
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      }
    >
      {lender && (
        <div className="flex flex-col gap-4">
          <p className="text-body-sm text-body">
            By accepting, your company agrees that:
          </p>
          <ul className="flex list-disc flex-col gap-2 pl-5">
            {AGREEMENT_POINTS(lender.name).map((point) => (
              <li key={point} className="text-body-sm text-body">
                {point}
              </li>
            ))}
          </ul>
          <Checkbox
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
            label={`I am allowed to accept this for the company, and I agree.`}
          />
          {failure && (
            <Callout tone="danger" title="That was refused">
              {failure}
            </Callout>
          )}
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Who may borrow
// ---------------------------------------------------------------------------

type Draft = {
  enabled: boolean;
  minMonths: string;
  sharePercent: string;
  capPercent: string;
  maxOpen: string;
  pilotReview: boolean;
};

const DEFAULTS: ApiLendingPolicy = {
  enabled: false,
  minMonthsOnPayroll: 3,
  maxPercentOfNetBp: 5000,
  capBp: 3333,
  maxOpenLoans: 1,
  pilotReview: false,
};

const toDraft = (p: ApiLendingPolicy): Draft => ({
  enabled: p.enabled,
  minMonths: String(p.minMonthsOnPayroll),
  sharePercent: String(p.maxPercentOfNetBp / 100),
  capPercent: String(p.capBp / 100),
  maxOpen: String(p.maxOpenLoans),
  pilotReview: p.pilotReview,
});

function PolicyCard({
  policy,
  hasAccepted,
  onChanged,
}: {
  policy: ApiLendingPolicy | null;
  hasAccepted: boolean;
  onChanged: () => void;
}) {
  const mutations = useLendingMutations();
  const toast = useToast();
  const saved = policy ?? DEFAULTS;
  const [draft, setDraft] = useState<Draft>(toDraft(saved));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const patch = (): Partial<ApiLendingPolicy> => {
    const next: Partial<ApiLendingPolicy> = {};
    const months = Number(draft.minMonths);
    const share = Math.round(Number(draft.sharePercent) * 100);
    const cap = Math.round(Number(draft.capPercent) * 100);
    const open = Number(draft.maxOpen);
    if (draft.enabled !== saved.enabled) next.enabled = draft.enabled;
    if (months !== saved.minMonthsOnPayroll) next.minMonthsOnPayroll = months;
    if (share !== saved.maxPercentOfNetBp) next.maxPercentOfNetBp = share;
    if (cap !== saved.capBp) next.capBp = cap;
    if (open !== saved.maxOpenLoans) next.maxOpenLoans = open;
    if (draft.pilotReview !== saved.pilotReview)
      next.pilotReview = draft.pilotReview;
    return next;
  };
  const changes = patch();
  const dirty = Object.keys(changes).length > 0;

  const invalid =
    !Number.isInteger(Number(draft.minMonths)) ||
    Number(draft.minMonths) < 0 ||
    Number(draft.minMonths) > 24 ||
    !(Number(draft.sharePercent) >= 1 && Number(draft.sharePercent) <= 100) ||
    !(Number(draft.capPercent) >= 5 && Number(draft.capPercent) <= 100) ||
    !Number.isInteger(Number(draft.maxOpen)) ||
    Number(draft.maxOpen) < 1 ||
    Number(draft.maxOpen) > 5;

  return (
    <Card>
      <CardHeader
        level={2}
        title="Who can borrow"
        description="These rules apply to everyone at the company. A lender may add its own."
      />
      <CardBody className="flex flex-col gap-4">
        <Switch
          label="Let staff borrow"
          description={switchHelp(
            { ...saved, enabled: draft.enabled },
            hasAccepted,
          )}
          checked={draft.enabled}
          disabled={!hasAccepted}
          onChange={(event) =>
            setDraft((d) => ({ ...d, enabled: event.target.checked }))
          }
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Months on payroll first"
            help="How many paid months before somebody can borrow."
          >
            <Input
              inputMode="numeric"
              value={draft.minMonths}
              onChange={(event) =>
                setDraft((d) => ({ ...d, minMonths: event.target.value }))
              }
            />
          </Field>
          <Field
            label="Loans at once"
            help="How many a person can have open at the same time."
          >
            <Input
              inputMode="numeric"
              value={draft.maxOpen}
              onChange={(event) =>
                setDraft((d) => ({ ...d, maxOpen: event.target.value }))
              }
            />
          </Field>
          <Field
            label="Most one loan can be (% of take-home pay)"
            help="Half is usual."
          >
            <Input
              inputMode="decimal"
              value={draft.sharePercent}
              onChange={(event) =>
                setDraft((d) => ({ ...d, sharePercent: event.target.value }))
              }
            />
          </Field>
          <Field
            label="Most that can come off pay (% of take-home pay)"
            help="All deductions together, including loans. A third is usual."
          >
            <Input
              inputMode="decimal"
              value={draft.capPercent}
              onChange={(event) =>
                setDraft((d) => ({ ...d, capPercent: event.target.value }))
              }
            />
          </Field>
        </div>

        <Switch
          label="Review each application first"
          description="Somebody at the company approves each application before it goes to the lender. They see the amount and the facts, never the lender's reasons."
          checked={draft.pilotReview}
          onChange={(event) =>
            setDraft((d) => ({ ...d, pilotReview: event.target.checked }))
          }
        />

        {failure && (
          <Callout tone="danger" title="That was refused">
            {failure}
          </Callout>
        )}

        <div>
          <Button
            variant="accent"
            loading={busy}
            disabled={!dirty || invalid}
            onClick={() => {
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.setPolicy(changes);
                  toast.push({ tone: "success", title: "Saved" });
                  onChanged();
                } catch (error) {
                  setFailure(sentenceOf(error));
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Save
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
