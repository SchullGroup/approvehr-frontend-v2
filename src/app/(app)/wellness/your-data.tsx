"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  FieldSet,
  LedgerSection,
  Modal,
  Radio,
  useToast,
} from "@/components/ui";
import type { WellnessPurpose } from "@/lib/api/wellness";
import { useWellnessActions } from "@/lib/store/wellness";
import { refusalText } from "../settings/setting-rows";

/**
 * Walking away: stop tracking, stop syncing, delete what was logged.
 *
 * All three work with the module switched off, which is why this lives apart
 * from the screens that need it on. A company that turned Wellness off the day
 * somebody asked to be forgotten cannot leave their log standing behind a
 * refusal, so the off screen offers the same rows.
 *
 * They are rows on the page, each with its button, and not a menu: how to leave
 * is part of what a person agreed to, so it is never behind three dots.
 *
 * ## Withdrawing asks, and does not guess
 *
 * Whether the log goes with the consent is the person's call, so the dialog has
 * two answers and neither is chosen for them. The API makes `erase` a required
 * field for the same reason: a client that forgot it would either destroy
 * somebody's history without asking or keep what they asked to be rid of.
 */

export function YourData({
  tracking,
  trackingText,
  deviceSyncOn = false,
  onChanged,
}: {
  /** Leave it out when it is not known, as on the switched-off screen. */
  tracking?: boolean;
  /** Since when, in words: "On since 1 Oct 2026". */
  trackingText?: string;
  /** Only offered while it is on: it is turned on from the phone app. */
  deviceSyncOn?: boolean;
  onChanged?: () => void;
}) {
  const actions = useWellnessActions();
  const toast = useToast();
  const [stopping, setStopping] = useState<WellnessPurpose | null>(null);
  const [erasing, setErasing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const erase = async () => {
    setBusy(true);
    setRefused(null);
    try {
      const { deleted } = await actions.eraseLogs();
      setErasing(false);
      toast.push({
        tone: "info",
        title:
          deleted === 0
            ? "There was nothing to delete"
            : `Deleted ${String(deleted)} ${deleted === 1 ? "entry" : "entries"}`,
      });
      onChanged?.();
    } catch (error) {
      setRefused(refusalText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <LedgerSection title="Your data">
      <ul className="divide-y divide-line border-y border-line">
        {tracking !== false && (
          <DataRow label="Tracking" detail={trackingText}>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setStopping("SELF_TRACKING")}
            >
              Stop tracking
            </Button>
          </DataRow>
        )}
        {deviceSyncOn && (
          <DataRow
            label="Steps from your phone"
            detail="Your phone sends a daily total"
          >
            <Button
              size="sm"
              variant="outline"
              onClick={() => setStopping("DEVICE_SYNC")}
            >
              Stop syncing from my phone
            </Button>
          </DataRow>
        )}
        <DataRow label="What you logged" detail="Only you can see it">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setRefused(null);
              setErasing(true);
            }}
          >
            Delete everything I logged
          </Button>
        </DataRow>
      </ul>
      {stopping && (
        <StopDialog
          purpose={stopping}
          onClose={() => setStopping(null)}
          onDone={() => {
            setStopping(null);
            onChanged?.();
          }}
        />
      )}
      <ConfirmDialog
        open={erasing}
        onClose={() => setErasing(false)}
        onConfirm={() => void erase()}
        loading={busy}
        title="Delete everything you logged?"
        body={
          tracking === false
            ? "Every water and steps entry goes, and it cannot be brought back."
            : "Every water and steps entry goes, and it cannot be brought back. Your consent stays as it is."
        }
        notice={refused}
        confirmLabel="Delete everything"
      />
    </LedgerSection>
  );
}

function DataRow({
  label,
  detail,
  children,
}: {
  label: string;
  detail?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
      <div className="min-w-0">
        <p className="text-body-sm font-medium text-ink">{label}</p>
        {detail && <p className="text-meta text-muted">{detail}</p>}
      </div>
      {children}
    </li>
  );
}

function StopDialog({
  purpose,
  onClose,
  onDone,
}: {
  purpose: WellnessPurpose;
  onClose: () => void;
  onDone: () => void;
}) {
  const actions = useWellnessActions();
  const [erase, setErase] = useState<"keep" | "erase" | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const tracking = purpose === "SELF_TRACKING";

  const submit = async () => {
    if (erase === null) {
      setMissing(true);
      return;
    }
    setBusy(true);
    setRefused(null);
    try {
      await actions.withdrawConsent(purpose, erase === "erase");
      onDone();
    } catch (error) {
      setRefused(refusalText(error));
      setBusy(false);
    }
  };

  const choose = (answer: "keep" | "erase") => {
    setErase(answer);
    setMissing(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={tracking ? "Stop tracking" : "Stop syncing from your phone"}
      size="sm"
      footer={
        <>
          {refused && (
            <p
              role="alert"
              className="mr-auto min-w-48 flex-1 text-body-sm text-ink"
            >
              {refused}
            </p>
          )}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={erase === "erase" ? "danger" : "accent"}
            loading={busy}
            onClick={() => void submit()}
          >
            {tracking ? "Stop tracking" : "Stop syncing"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {tracking && (
          <p className="text-body-sm text-body">
            Stopping also takes you out of every challenge you joined.
          </p>
        )}
        <FieldSet
          legend={
            tracking
              ? "What happens to what you logged"
              : "What happens to the totals sent from your phone"
          }
          {...(missing ? { error: "Choose one." } : {})}
        >
          <Radio
            name="erase"
            label="Keep it"
            description="It stays, and only you can see it."
            checked={erase === "keep"}
            onChange={() => choose("keep")}
          />
          <Radio
            name="erase"
            label="Delete it"
            description="It goes now and cannot be brought back."
            checked={erase === "erase"}
            onChange={() => choose("erase")}
          />
        </FieldSet>
      </div>
    </Modal>
  );
}
