"use client";

import { useState } from "react";
import { Send, X } from "lucide-react";
import {
  Button,
  Checkbox,
  Field,
  FileField,
  Input,
  Modal,
  SearchPicker,
  Textarea,
  useToast,
  type PickerOption,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  MAX_SIGNABLE_BYTES,
  SIGNABLE_ACCEPT,
  SIGNABLE_CONTENT_TYPE,
  SIGNATURE_KIND,
} from "@/lib/api/signatures";
import type { InlineFile } from "@/lib/api/uploads";
import { useEmployeeSearch } from "@/lib/store/employees-api";
import { useSignatureMutations } from "@/lib/store/signatures";
import { useOpenSession } from "@/lib/use-open-session";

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
 * ## The picker is the whole directory, and here that is right
 *
 * Unlike a one-to-one, which follows the reporting line, HR sends a contract to
 * whoever the contract is with. The API's only constraint is that the person
 * exists and is not archived. `Picker` searches, which a `<select>` of two
 * hundred people does not.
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
  onSent: () => void;
};

export function SendDialog(props: SendDialogProps) {
  const session = useOpenSession(props.open);
  return <SendForm key={session} {...props} />;
}

function SendForm({ open, onClose, onSent }: SendDialogProps) {
  const mutations = useSignatureMutations();
  /* Found by typing. This was the first two hundred people, which is the API's
     page ceiling, so the two hundred and first could not be sent a contract. */
  const search = useEmployeeSearch();
  const toast = useToast();

  /* Everybody chosen so far, in the order they were picked. */
  const [signers, setSigners] = useState<PickerOption[]>([]);
  /* The whole directory, resolved on the server, instead of a list. */
  const [everyone, setEveryone] = useState(false);
  const chosen = new Set(signers.map((signer) => signer.value));

  const addSigner = (option: PickerOption) =>
    setSigners((current) =>
      current.some((signer) => signer.value === option.value)
        ? current
        : [...current, option],
    );
  const removeSigner = (value: string) =>
    setSigners((current) => current.filter((signer) => signer.value !== value));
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
    (everyone || signers.length > 0) &&
    title.trim() !== "" &&
    file !== null &&
    wrongType === null &&
    !reading;

  const send = async () => {
    if (!file) return;
    setBusy(true);
    setFailure(null);
    const recipients = everyone
      ? { everyone: true as const }
      : { signerIds: signers.map((signer) => signer.value) };
    try {
      const sent = await mutations.send({
        title: title.trim(),
        message: message.trim() === "" ? null : message.trim(),
        dueDate: dueDate === "" ? null : dueDate,
        documentBase64: file.contentBase64,
        contentType: file.mimeType,
        ...recipients,
      });
      /* Who, by name, when it is a few. A toast that says "12 people" after a
         list of twelve names is the confirmation somebody asked for; for the
         whole directory the count is the only honest thing to show. */
      const only = signers.length === 1 ? signers[0] : undefined;
      toast.push({
        tone: "success",
        title: "Sent for signature",
        detail: everyone
          ? `Everyone on the directory (${String(sent.length)} people) will see it under Signatures.`
          : only
            ? `${only.label} will see it under Signatures.`
            : `${String(sent.length)} people will see it under Signatures.`,
      });
      onSent();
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
            {everyone
              ? "Send to everyone"
              : signers.length > 1
                ? `Send to ${String(signers.length)} people`
                : "Send it"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Who signs it" required>
          <div className="flex flex-col gap-3">
            {!everyone && (
              <SearchPicker
                selected={null}
                onSelect={addSigner}
                onQueryChange={search.search}
                options={search.options.filter(
                  (option) => !chosen.has(option.value),
                )}
                pending={search.pending}
                failed={search.failed}
                onRetry={search.retry}
                more={search.more}
                placeholder="Search for somebody, then add them"
                aria-label="Who signs it"
              />
            )}
            {!everyone && signers.length > 0 && (
              <ul aria-label="Chosen to sign" className="flex flex-wrap gap-2">
                {signers.map((signer) => (
                  <li
                    key={signer.value}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-sunken py-1 pl-3 pr-1.5 text-body-sm text-ink"
                  >
                    {signer.label}
                    <button
                      type="button"
                      aria-label={`Take ${signer.label} off`}
                      onClick={() => removeSigner(signer.value)}
                      className="grid size-5 place-items-center rounded-full text-faint hover:text-ink"
                    >
                      <X aria-hidden="true" className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Checkbox
              checked={everyone}
              onChange={(event) => setEveryone(event.target.checked)}
              label="Everyone on the directory"
              description="Each active employee gets their own copy. People who have left are skipped."
            />
          </div>
        </Field>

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
