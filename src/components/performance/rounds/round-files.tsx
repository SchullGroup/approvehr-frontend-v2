"use client";

import { useState } from "react";
import { Download, Paperclip, Trash2 } from "lucide-react";
import { Button, FileField, IconButton } from "@/components/ui";
import { downloadBlob } from "@/lib/api/download";
import {
  ROUND_FILE_ACCEPT,
  ROUND_FILE_BYTES,
  fileSize,
  type ApiRoundFile,
} from "@/lib/api/review-rounds";
import type { InlineFile } from "@/lib/api/uploads";
import { useRoundActions } from "@/lib/store/review-rounds";
import { actionMessage } from "@/lib/use-action";

/**
 * The files on one response: a list with a Download on each, and, for the person whose response it
 * is while it is still theirs, a way to add one and to take one off.
 *
 * ## Opening a file is a click and nothing else
 *
 * The server writes an audit entry **before** it serves a file's bytes and serves nothing if it cannot,
 * so an open is a look somebody took. A file is therefore fetched inside the click handler, once, and
 * handed to the browser as a download: never on render, never as a prefetch, never behind a link a
 * crawler or a preview could follow. The bytes need the bearer token, which is also why this is a
 * button and not an anchor.
 *
 * ## Names stay in the row
 *
 * A file's name is the person's own. It is drawn in the file list and nowhere else: no toast, no message
 * and no title is built from one, and a refusal says what was wrong with "that file".
 *
 * ## What may be added or removed is the server's to say
 *
 * `canAdd` and `canRemove` come from the page, which had them from the server, and a refusal is the
 * server's own sentence, shown as it came.
 */
export function RoundFileList({
  roundId,
  files,
  canRemove = false,
  onChanged,
}: {
  roundId: string;
  files: readonly ApiRoundFile[];
  /** The person's own draft, before they send it. */
  canRemove?: boolean;
  /** Read the round again: the server answers a file write with the file, not the round. */
  onChanged?: () => void;
}) {
  const actions = useRoundActions();
  const [opening, setOpening] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (files.length === 0) return null;

  async function open(file: ApiRoundFile) {
    setOpening(file.id);
    setProblem(null);
    try {
      const result = await actions.fileContent(roundId, file.id);
      downloadBlob(file.filename, result.blob);
    } catch (error) {
      setProblem(actionMessage(error, "that file"));
    } finally {
      setOpening(null);
    }
  }

  async function remove(file: ApiRoundFile) {
    setRemoving(file.id);
    setProblem(null);
    try {
      await actions.removeFile(roundId, file.id);
      onChanged?.();
    } catch (error) {
      setProblem(actionMessage(error, "that file"));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
        {files.map((file) => (
          <li
            key={file.id}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2"
          >
            {/* On a phone the name keeps a line of its own, and the buttons drop under it: beside two buttons it
                was left a column about four letters wide and broke mid-word. */}
            <span className="flex min-w-0 flex-1 basis-40 items-center gap-2">
              <Paperclip
                aria-hidden="true"
                className="size-4 shrink-0 text-muted"
              />
              <span className="min-w-0 break-words text-body-sm text-ink">
                {file.filename}
              </span>
              <span className="shrink-0 text-meta text-muted">
                {fileSize(file.sizeBytes)}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                loading={opening === file.id}
                onClick={() => void open(file)}
              >
                <Download aria-hidden="true" className="size-4" />
                <span>Download</span>
              </Button>
              {canRemove && (
                <IconButton
                  label={`Remove ${file.filename}`}
                  disabled={removing === file.id}
                  onClick={() => void remove(file)}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </IconButton>
              )}
            </span>
          </li>
        ))}
      </ul>
      {problem && (
        <p role="alert" className="text-body-sm text-danger-text">
          {problem}
        </p>
      )}
    </div>
  );
}

/**
 * The person adds one file to their response. It is uploaded as soon as it is attached, so it is on
 * the server before they send the response, and only they can see it until they do.
 */
export function AttachRoundFile({
  roundId,
  fileTypes,
  maxBytes = ROUND_FILE_BYTES,
  onAttached,
}: {
  roundId: string;
  /** The labels of what the server accepts, for the line under the picker. */
  fileTypes: readonly string[];
  maxBytes?: number;
  onAttached: () => void;
}) {
  const actions = useRoundActions();
  const [picked, setPicked] = useState<InlineFile | null>(null);
  const [reading, setReading] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /* A new key is a new, empty file box: the box clears itself after an attach. */
  const [box, setBox] = useState(0);

  async function attach() {
    if (!picked) return;
    setAttaching(true);
    setProblem(null);
    try {
      await actions.addFile(roundId, {
        filename: picked.filename,
        contentBase64: picked.contentBase64,
      });
      setPicked(null);
      setBox((n) => n + 1);
      onAttached();
    } catch (error) {
      setProblem(actionMessage(error, "that file"));
    } finally {
      setAttaching(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <FileField
        key={box}
        label="Attach a file"
        help={`${fileTypes.length > 0 ? fileTypes.join(", ") : "A PDF, a picture or a Word file"}, up to ${fileSize(maxBytes)}.`}
        accept={ROUND_FILE_ACCEPT}
        maxBytes={maxBytes}
        onAttached={setPicked}
        onBusyChange={setReading}
      />
      <div>
        <Button
          variant="secondary"
          size="sm"
          disabled={!picked || reading}
          loading={attaching}
          onClick={() => void attach()}
        >
          Attach it
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-body-sm text-danger-text">
          {problem}
        </p>
      )}
    </div>
  );
}
