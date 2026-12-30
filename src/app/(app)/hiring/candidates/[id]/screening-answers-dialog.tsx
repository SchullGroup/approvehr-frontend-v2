"use client";

import { useState } from "react";
import { Button, Field, Input, Modal, Select } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { kobo, naira, type ApiApplicationDetail } from "@/lib/api/recruitment";
import { useCandidateMutations } from "@/lib/store/recruitment";

/** What they want, earn and can start on. A box left empty clears what was there. */
export function ScreeningAnswersDialog({
  open,
  candidate,
  onClose,
  onSaved,
}: {
  open: boolean;
  candidate: ApiApplicationDetail["candidate"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const candidates = useCandidateMutations();
  const [notice, setNotice] = useState(
    candidate.noticeDays === null ? "" : String(candidate.noticeDays),
  );
  const [current, setCurrent] = useState(
    candidate.currentSalaryKobo === null
      ? ""
      : String(naira(candidate.currentSalaryKobo)),
  );
  const [expected, setExpected] = useState(
    candidate.expectedSalaryKobo === null
      ? ""
      : String(naira(candidate.expectedSalaryKobo)),
  );
  const [right, setRight] = useState(
    candidate.rightToWork === null ? "" : candidate.rightToWork ? "yes" : "no",
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  /* A blank box is a cleared fact, so an empty string maps to null rather than
     being dropped from the body. `Number("")` is 0, which is why this parses
     explicitly instead. */
  const numberOrNull = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (trimmed === "") return null;
    const value = Number(trimmed);
    return Number.isFinite(value) ? value : null;
  };

  const save = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const days = numberOrNull(notice);
      const now = numberOrNull(current);
      const want = numberOrNull(expected);
      await candidates.update(candidate.id, {
        noticeDays: days === null ? null : Math.round(days),
        currentSalaryKobo: now === null ? null : kobo(now),
        expectedSalaryKobo: want === null ? null : kobo(want),
        rightToWork: right === "" ? null : right === "yes",
      });
      onSaved();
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Edit their answers"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Wants, a month (₦)">
          <Input
            type="number"
            min={0}
            value={expected}
            onChange={(event) => setExpected(event.target.value)}
          />
        </Field>
        <Field label="Earns now, a month (₦)">
          <Input
            type="number"
            min={0}
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
        </Field>
        <Field
          label="Notice, in days"
          help="0 means they can start straight away."
        >
          <Input
            type="number"
            min={0}
            value={notice}
            onChange={(event) => setNotice(event.target.value)}
          />
        </Field>
        <Field label="Allowed to work here">
          <Select
            value={right}
            onChange={(event) => setRight(event.target.value)}
          >
            <option value="">Not asked</option>
            <option value="yes">Yes</option>
            <option value="no">Not confirmed</option>
          </Select>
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
