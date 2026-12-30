"use client";

import { useState } from "react";
import {
  Button,
  ButtonLink,
  Checkbox,
  Disclosure,
  Field,
  FieldSet,
  Input,
  Modal,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiEventDefinition, ApiWebhookDetail } from "@/lib/api/webhooks";
import type { CatalogueView } from "@/lib/store/webhooks";
import { useWebhookActions } from "@/lib/store/webhooks";
import { DialogActions, refusalText } from "../setting-rows";
import { CodeBlock, CopyButton, PayloadBlock } from "./code";

/**
 * Adding an endpoint: a URL, and which events.
 *
 * ## Two groups, because one of them will be quiet
 *
 * The catalogue says whether anything in the product actually raises each event.
 * Most do not yet. Listing all twelve as equals would have somebody build a
 * receiver for `leave.approved`, test it with the Test button, and then wait
 * forever — so the events nothing raises are folded away under a heading that says
 * so. They are still choosable, because subscribing early is reasonable and the
 * API allows it.
 *
 * ## The sample payload is one click away, per event
 *
 * Not a link to documentation. The sample is the real shape — same keys, same
 * types, money in integer kobo — so a receiver written against it will parse the
 * real thing.
 *
 * ## The secret, after
 *
 * Shown in full with a copy button, and the line beside it is the truth rather
 * than the usual "this will never be shown again": the API returns the secret
 * whenever this webhook is fetched, because it stores it in plain text in order
 * to sign with it. Claiming otherwise would be theatre a customer discovers is
 * false the moment they reopen the page — and it would push somebody who
 * mislaid a copy into rotating a secret, which breaks a working integration for
 * no reason.
 */
export function AddWebhookModal({
  open,
  onClose,
  catalogue,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  catalogue: CatalogueView | null;
  /** Called after a successful create, so the list can reload behind the modal. */
  onCreated: () => void;
}) {
  const { create } = useWebhookActions();

  const [url, setUrl] = useState("");
  const [chosen, setChosen] = useState<string[]>(["webhook.test"]);
  const [saving, setSaving] = useState(false);
  const [urlError, setUrlError] = useState<string | undefined>(undefined);
  const [eventsError, setEventsError] = useState<string | undefined>(undefined);
  const [refused, setRefused] = useState<string | null>(null);
  const [created, setCreated] = useState<ApiWebhookDetail | null>(null);

  const submit = async () => {
    const noUrl =
      url.trim() === "" ? "Type the address to send to." : undefined;
    const noEvents = chosen.length === 0 ? "Choose at least one." : undefined;
    setUrlError(noUrl);
    setEventsError(noEvents);
    setRefused(null);
    if (noUrl || noEvents) return;
    setSaving(true);
    try {
      const webhook = await create({ url: url.trim(), events: chosen });
      setCreated(webhook);
      onCreated();
    } catch (error) {
      const forUrl =
        error instanceof ApiError ? error.messageFor("url") : undefined;
      const forEvents =
        error instanceof ApiError ? error.messageFor("events") : undefined;
      setUrlError(forUrl);
      setEventsError(forEvents);
      if (!forUrl && !forEvents) setRefused(refusalText(error));
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Endpoint added"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Done
            </Button>
            <ButtonLink
              href={`/settings/webhooks/${created.id}`}
              variant="accent"
              onClick={onClose}
            >
              Go and test it
            </ButtonLink>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-body-sm font-medium text-ink">
            Your signing secret
          </p>
          <CodeBlock className="whitespace-pre-wrap break-all">
            {created.secret ?? created.secretHint}
          </CodeBlock>
          {created.secret && (
            <CopyButton value={created.secret} label="Copy secret" />
          )}
          <p className="text-body-sm text-muted">
            Put it in your server&rsquo;s configuration. You can read it again
            on this endpoint&rsquo;s page, or replace it there if it leaks.
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add an endpoint"
      size="lg"
      footer={
        <DialogActions
          refused={refused}
          busy={saving}
          label="Add endpoint"
          onCancel={onClose}
          onSave={() => void submit()}
        />
      }
    >
      <div className="flex flex-col gap-5">
        <Field
          label="Endpoint URL"
          required
          help="It starts with https:// and has no username or password in it."
          error={urlError}
        >
          <Input
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://example.com/hooks/approvehr"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setUrlError(undefined);
            }}
          />
        </Field>

        <EventPicker
          catalogue={catalogue}
          chosen={chosen}
          onToggle={(name) =>
            setChosen((current) =>
              current.includes(name)
                ? current.filter((item) => item !== name)
                : [...current, name],
            )
          }
          error={eventsError}
        />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ groups */

/**
 * The checkbox list, in two groups.
 *
 * Exported because the detail screen changes an existing endpoint's events with
 * the same control. One list, so the two cannot describe the catalogue
 * differently.
 */
export function EventPicker({
  catalogue,
  chosen,
  onToggle,
  error,
}: {
  catalogue: CatalogueView | null;
  chosen: string[];
  onToggle: (name: string) => void;
  error?: string | undefined;
}) {
  if (!catalogue) {
    return <p className="text-body-sm text-muted">Loading the event list…</p>;
  }
  const quiet = catalogue.events.filter((event) => !event.wired);
  const rows = (events: ApiEventDefinition[]) => (
    <ul className="divide-y divide-line border-y border-line">
      {events.map((event) => (
        <EventRow
          key={event.name}
          event={event}
          checked={chosen.includes(event.name)}
          onToggle={() => onToggle(event.name)}
        />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4">
      <FieldSet legend="Send it when" error={error}>
        {rows(catalogue.events.filter((event) => event.wired))}
      </FieldSet>
      {quiet.length > 0 && (
        <Disclosure
          title="Not sent by anything yet"
          dense
          defaultOpen={quiet.some((event) => chosen.includes(event.name))}
        >
          <p className="mb-3 text-body-sm text-muted">
            Choose one now if you like. Your endpoint stays quiet until it is
            ready.
          </p>
          {rows(quiet)}
        </Disclosure>
      )}
    </div>
  );
}

function EventRow({
  event,
  checked,
  onToggle,
}: {
  event: ApiEventDefinition;
  checked: boolean;
  onToggle: () => void;
}) {
  const [showSample, setShowSample] = useState(false);

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start justify-between gap-3">
        <Checkbox
          checked={checked}
          onChange={onToggle}
          label={<span className="font-mono text-body-sm">{event.name}</span>}
          description={event.description}
        />
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showSample}
          aria-label={`${showSample ? "Hide" : "Show"} a sample of ${event.name}`}
          onClick={() => setShowSample((open) => !open)}
        >
          {showSample ? "Hide" : "Sample"}
        </Button>
      </div>
      {showSample && (
        <div className="flex flex-col gap-2">
          <p className="text-body-sm text-muted">{event.raisedWhen}</p>
          <PayloadBlock value={event.sample} copyLabel="Copy sample" />
        </div>
      )}
    </li>
  );
}
