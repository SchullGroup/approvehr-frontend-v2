"use client";

import { Button, Modal, TextLink } from "@/components/ui";
import type { AcceptWords } from "@/lib/hiring/hired/copy";

/**
 * Recording that somebody accepted their offer, and saying what that does here.
 *
 * It used to be one press with no question. It now asks, because what it does
 * changed: the person goes on the Hired list, and an employee record is made only if
 * the company's setting says so. The sentence under the title is driven by that
 * setting and by whether the company has Core HR (`whatAcceptingDoes`), and it claims
 * nothing about an employee or an email being created: that is said afterwards, from
 * the API's answer.
 *
 * It stays mounted and is told when to show, so its exit animation runs.
 */
export function AcceptOfferDialog({
  open,
  onClose,
  name,
  words,
  known,
  busy,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  words: AcceptWords;
  /** The company's setting has been read. Without it the sentence is the cautious one. */
  known: boolean;
  busy: boolean;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={`Record that ${name} accepted?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={onConfirm}>
            Record accepted
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-body-sm text-body">
        <p>{words.headline}</p>
        {words.detail && <p>{words.detail}</p>}
        <p>
          If this takes the last place on the job, the job is marked filled, any
          other open offers are withdrawn and everybody else still being
          considered is turned down.
        </p>
        {!known && (
          <p>
            <TextLink href="/hiring/settings/accepted-offers">
              See what your settings say
            </TextLink>
          </p>
        )}
      </div>
    </Modal>
  );
}
