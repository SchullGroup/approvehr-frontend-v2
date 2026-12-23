"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  FieldRow,
  Input,
  LoadState,
  Modal,
  Switch,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiAdvancePolicy } from "@/lib/api/advances";
import { useAdvanceMutations, useAdvancePolicy } from "@/lib/store/advances";
import { policySavedToast } from "./advance-moments-copy";

type Draft = { enabled: boolean; percent: string; min: string; fee: string };

const draftOf = (policy: ApiAdvancePolicy): Draft => ({
  enabled: policy.enabled,
  percent: String(policy.maxPercentBp / 100),
  min: String(policy.minAmountKobo / 100),
  fee: String(policy.feeKobo / 100),
});

/**
 * Whether staff can draw pay early here, and how much.
 *
 * The API sends two notices and both are read before saving, never behind an
 * icon: where the money comes from, once this is on, and what charging a fee
 * means, once there is one.
 */
export function PayEarlySettings({
  open,
  switchOn = false,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** Opened from "Switch on", so it starts on. */
  switchOn?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const read = useAdvancePolicy();
  const mutations = useAdvanceMutations();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const policy = read.data;
  const state =
    draft ??
    (policy
      ? { ...draftOf(policy), enabled: policy.enabled || switchOn }
      : null);
  const change = (patch: Partial<Draft>) =>
    state && setDraft({ ...state, ...patch });

  async function save() {
    if (!state) return;
    setBusy(true);
    setRefused(null);
    try {
      await mutations.setPolicy({
        enabled: state.enabled,
        maxPercentBp: Math.round(Number(state.percent) * 100),
        minAmountKobo: Math.round(Number(state.min) * 100),
        feeKobo: Math.round(Number(state.fee) * 100),
      });
      toast.push({
        tone: "success",
        ...policySavedToast({
          enabled: state.enabled,
          maxPercent: Number(state.percent),
          minNaira: Number(state.min),
          feeNaira: Number(state.fee),
        }),
      });
      onSaved();
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pay early settings"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={state === null}
            onClick={() => void save()}
          >
            Save
          </Button>
        </>
      }
    >
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="the settings"
        onRetry={read.reload}
        skeleton="form"
      >
        {policy && state && (
          <div className="flex flex-col gap-5">
            {refused && <Callout tone="danger">{refused}</Callout>}
            <Switch
              label="Staff can draw pay they have earned"
              checked={state.enabled}
              onChange={(event) => change({ enabled: event.target.checked })}
            />
            {state.enabled && (
              <>
                <p className="text-body-sm text-body">{policy.fundingNotice}</p>
                <FieldRow phone="pair">
                  <Field
                    label="Most, % of pay earned"
                    help="Less than 100, because a payslip has tax and pension on it."
                  >
                    <Input
                      inputMode="decimal"
                      value={state.percent}
                      onChange={(event) =>
                        change({ percent: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Least, in naira">
                    <Input
                      inputMode="decimal"
                      value={state.min}
                      onChange={(event) => change({ min: event.target.value })}
                    />
                  </Field>
                </FieldRow>
                <Field label="Fee each time, in naira">
                  <Input
                    inputMode="decimal"
                    value={state.fee}
                    onChange={(event) => change({ fee: event.target.value })}
                  />
                </Field>
                {Number(state.fee) > 0 && (
                  <p className="text-body-sm text-ink">{policy.feeNotice}</p>
                )}
              </>
            )}
          </div>
        )}
      </LoadState>
    </Modal>
  );
}
