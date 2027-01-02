"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import {
  Button,
  Field,
  FieldSet,
  FileField,
  Input,
  Modal,
  Textarea,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  MAX_SIGNABLE_BYTES,
  SIGNABLE_ACCEPT,
  SIGNABLE_CONTENT_TYPE,
  SIGNATURE_KIND,
  type ApiSentToMany,
} from "@/lib/api/signatures";
import type { InlineFile } from "@/lib/api/uploads";
import { useSignatureMutations } from "@/lib/store/signatures";
import { useOpenSession } from "@/lib/use-open-session";
import {
  NOBODY,
  SignerPicker,
  hasSigners,
  sendLabel,
  type Signers,
} from "./signer-picker";

/**
 * Send a document for signature.
 *
 * ## This is the half of the flow that did not exist
 *
 * `POST /signatures` was complete — hashing, size and type refusals, filing the
 * signed document onto the personnel file, an audit entry carrying the hash and
 * not the bytes. `signaturesApi.send` was written. `useSignatureMutations().send`
 * was written. **Nothing called it.**
 *
 * So nothing could ever be sent, so both tabs on the Signatures screen were
 * permanently empty for everybody, and the feedback was the only thing it could
 * have been: *"Why did we add signatures? I can't find any flows for signature,
 * it is just showing at the side bar for both HR and Employee."* The sidebar
 * row led to a room with nothing in it and no door out.
 *
 * ## Who can open this
 *
 * `EDIT_RECORDS`, which the API enforces with its own sentence — sending puts a
 * document in front of a named member of staff **over the company's name**, and
 * that is an act with the company's authority behind it rather than a
 * convenience. The screen does not render the button without the permission, so
 * this dialog is never the place somebody discovers they cannot.
 *
 * Note the asymmetry, because it is the point of the whole module: the
 * permission to *send* is an ordinary permission, and the ability to *sign* is
 * not a permission at all. An administrator holding everything can put a
 * contract in front of anybody and cannot sign one on their behalf.
 *
 * ## One person, a department, or everybody
 *
 * A contract goes to one person; a Code of Conduct goes to the whole company, and
 * used to mean opening this sixty times. Each person still gets their own request
 * and signs for themselves: what is shared is the document.
 *
 * ## It is a new form every time it is opened
 *
 * The screen keeps this mounted so the dialog can animate out, and `Modal`
 * unmounts its children when it closes. So the file picker started over while
 * the fields above it did not: after one contract was sent, the next open showed
 * a picker reading "Choose a file" over a button that was still live and still
 * carried the last PDF, and the last person picked. Press it and that document
 * went for signature to somebody it was never meant for, in the company's name,
 * on a record that cannot be unsent.
 *
 * So the fields, and the people search that feeds the picker, live one level
 * down, and this decides when a new form starts: the dialog opening. It does
 * not start one when the dialog closes, so what is on screen does not change
 * while it animates away. Cancel therefore discards what was typed, as every
 * other dialog here does. See `lib/use-open-session.ts`.
 */
type SendDialogProps = {
  open: boolean;
  onClose: () => void;
  /** What came of it, for the screen to show. */
  onSent: (sent: ApiSentToMany) => void;
};

export function SendDialog(props: SendDialogProps) {
  const session = useOpenSession(props.open);
  return <SendForm key={session} {...props} />;
}

function SendForm({ open, onClose, onSent }: SendDialogProps) {
  const mutations = useSignatureMutations();
  const toast = useToast();

  const [signers, setSigners] = useState<Signers>(NOBODY);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [file, setFile] = useState<InlineFile | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  /**
   * PDF only, checked on the type the browser reported.
   *
   * Belt to `accept`'s braces: `accept` filters the picker's default view and
   * does not stop a determined choice, and a file renamed to `.pdf` still
   * arrives with its real type. The API refuses either way; catching it here
   * means the refusal names the reason rather than arriving after an upload.
   */
  const wrongType =
    file !== null && file.mimeType !== SIGNABLE_CONTENT_TYPE
      ? `That is a ${file.mimeType || "file of unknown type"}. Only a PDF can be sent for signature.`
      : null;

  const ready =
    hasSigners(signers) &&
    title.trim() !== "" &&
    file !== null &&
    wrongType === null &&
    !reading;

  const send = async () => {
    if (!file) return;
    setBusy(true);
    setFailure(null);
    try {
      const sent = await mutations.send({
        title: title.trim(),
        message: message.trim() === "" ? null : message.trim(),
        audience: signers.audience,
        departmentIds:
          signers.audience === "DEPARTMENTS" ? signers.departmentIds : [],
        employeeIds:
          signers.audience === "PEOPLE" ? [...signers.people.keys()] : [],
        dueDate: dueDate === "" ? null : dueDate,
        documentBase64: file.contentBase64,
        contentType: file.mimeType,
      });
      /* To one person, who, by name: that is the thing somebody wants confirmed.
         To several, the screen says how many it reached. */
      if (sent.sent === 1) {
        const name = [...signers.people.values()][0];
        toast.push({
          tone: "success",
          title: "Sent for signature",
          detail:
            signers.audience === "PEOPLE" && signers.people.size === 1 && name
              ? `${name} will see it under Signatures.`
              : "It will appear under Signatures.",
        });
      }
      onSent(sent);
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
      title="Send a document for signature"
      footer={
        <div className="flex items-center gap-2">
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void send()}
          >
            <Send aria-hidden="true" className="size-4" />
            {sendLabel(signers)}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <FieldSet legend="Who signs it">
          <SignerPicker value={signers} onChange={setSigners} />
        </FieldSet>

        <Field label="What it is" required>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Employment contract"
          />
        </Field>

        <FileField
          label="The document"
          required
          accept={SIGNABLE_ACCEPT}
          maxBytes={MAX_SIGNABLE_BYTES}
          help={`PDF, up to ${String(Math.floor(MAX_SIGNABLE_BYTES / 1024 / 1024))}MB.`}
          onAttached={setFile}
          onBusyChange={setReading}
        />
        {wrongType && (
          <p role="alert" className="text-body-sm text-ink">
            {wrongType}
          </p>
        )}

        <Field label="A note to them" optional>
          <Textarea
            rows={3}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Please read and sign before your first day."
          />
        </Field>

        <Field label="Due by" optional>
          <Input
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </Field>

        <p className="text-meta text-faint">{SIGNATURE_KIND}</p>

        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}
