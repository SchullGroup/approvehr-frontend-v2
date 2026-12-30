"use client";

import { useEffect, useState } from "react";
import { Button, Modal } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { lendingApi, type ApiClearanceLetter } from "@/lib/api/lending";
import { dateText } from "@/lib/lending/words";

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * Prints the letter on its own, without the app around it. A hidden frame carries only the
 * letter, so nothing but the letter reaches the page or the PDF, and no pop-up can be blocked.
 */
export function printLetter(letter: ApiClearanceLetter): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(letter.title)}</title>` +
      `<style>body{font:15px/1.6 system-ui,sans-serif;color:#111;max-width:34rem;margin:3rem auto;padding:0 1rem}` +
      `h1{font-size:1.25rem;margin:0 0 .25rem}p{margin:0 0 1rem}.meta{color:#555;font-size:.875rem}</style></head><body>` +
      `<h1>${escapeHtml(letter.company)}</h1>` +
      `<p class="meta">${escapeHtml(letter.title)} · ${escapeHtml(dateText(letter.issuedAt))}</p>` +
      `<p class="meta">${escapeHtml(letter.borrower)} · ${escapeHtml(letter.lender)} · reference ${escapeHtml(letter.reference)}</p>` +
      letter.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("") +
      `</body></html>`,
  );
  doc.close();
  win.addEventListener("afterprint", () => frame.remove());
  win.focus();
  win.print();
}

export function ClearanceLetterDialog({
  open,
  onClose,
  loanId,
}: {
  open: boolean;
  onClose: () => void;
  loanId: string;
}) {
  /* Kept with the loan it was fetched for, so a different loan never shows another's letter
     and nothing is set from the effect body, only from the request settling. */
  const [fetched, setFetched] = useState<{
    loanId: string;
    letter: ApiClearanceLetter | null;
    problem: string | null;
  } | null>(null);
  const current = fetched?.loanId === loanId ? fetched : null;
  const letter = current?.letter ?? null;
  const problem = current?.problem ?? null;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    lendingApi
      .clearanceLetter(loanId)
      .then((l) => {
        if (!cancelled) setFetched({ loanId, letter: l, problem: null });
      })
      .catch((caught: unknown) => {
        if (!cancelled)
          setFetched({
            loanId,
            letter: null,
            problem:
              caught instanceof ApiError
                ? caught.message
                : "Could not load the letter.",
          });
      });
    return () => {
      cancelled = true;
    };
  }, [open, loanId]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Loan clearance letter"
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {letter ? (
            <Button variant="accent" onClick={() => printLetter(letter)}>
              Print
            </Button>
          ) : null}
        </>
      }
    >
      {problem ? (
        <p className="text-body-sm text-ink">{problem}</p>
      ) : letter ? (
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-body-md font-medium text-ink">
              {letter.company}
            </p>
            <p className="text-body-sm text-muted">
              {letter.borrower}, {letter.lender}, reference {letter.reference},{" "}
              {dateText(letter.issuedAt)}
            </p>
          </div>
          {letter.paragraphs.map((p) => (
            <p key={p} className="text-body-sm text-body">
              {p}
            </p>
          ))}
        </div>
      ) : (
        <p className="text-body-sm text-muted">Preparing your letter</p>
      )}
    </Modal>
  );
}
