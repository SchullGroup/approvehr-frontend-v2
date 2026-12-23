"use client";

import { useState } from "react";
import {
  Button,
  Field,
  Input,
  LedgerSection,
  LoadState,
  Switch,
  TextLink,
  Textarea,
  useToast,
} from "@/components/ui";
import { HiringSettingsShell, SaveBar } from "../../settings/settings-shell";
import type {
  ApiCareersSettings,
  UpdateCareersSettingsBody,
} from "@/lib/api/careers";
import { ApiError } from "@/lib/api/client";
import { whyNotSent } from "@/lib/hiring/comms/why-not-sent";
import { accentFor } from "@/lib/marketing/accent";
import { logoSrc } from "@/lib/marketing/careers";
import { useCan } from "@/lib/permissions";
import { useCareersSettings } from "@/lib/store/careers-form";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";

/**
 * How the company appears on its careers page, and what applicants are told.
 *
 * ## What lives here, and not on an advert
 *
 * The company's name on the page, its logo, its one-line description, its colour,
 * the privacy notice applicants are asked to accept, and the confirmation email
 * they are sent are properties of the **company**, not of any one job. They are
 * set once and every advert carries them.
 *
 * ## The privacy notice is not legal advice
 *
 * Until the company writes its own, applicants are shown ApproveHR's standard
 * wording, and this screen says in plain words that nobody has reviewed it for this
 * company. The API sends that sentence (`needsReview`); it is shown as written
 * every time the standard text is in use.
 *
 * ## Said, not assumed
 *
 * Whether a confirmation email would go out right now is the API's answer. While the
 * switch is on and it would not, one line under it says why, rather than a switch that
 * looks on and does nothing.
 */

type Draft = {
  displayName: string;
  description: string;
  websiteUrl: string;
  accentColor: string;
  replyToEmail: string;
  privacyNotice: string;
  privacyNoticeUrl: string;
  consentRequired: boolean;
  ackEmailEnabled: boolean;
  searchIndexing: boolean;
};

const fromSettings = (settings: ApiCareersSettings): Draft => ({
  displayName: settings.branding.displayName ?? "",
  description: settings.branding.description ?? "",
  websiteUrl: settings.branding.websiteUrl ?? "",
  accentColor: settings.branding.accentColor ?? "",
  replyToEmail: settings.contact.replyToEmail ?? "",
  privacyNotice: settings.consent.customText ?? "",
  privacyNoticeUrl: settings.consent.url ?? "",
  consentRequired: settings.consent.required,
  ackEmailEnabled: settings.acknowledgement.enabled,
  searchIndexing: settings.search.indexable,
});

/** What changed, as the API takes it: `null` clears a text field. */
export function changesFrom(
  base: Draft,
  draft: Draft,
): UpdateCareersSettingsBody {
  const body: UpdateCareersSettingsBody = {};
  const text = (
    key:
      | "displayName"
      | "description"
      | "websiteUrl"
      | "accentColor"
      | "replyToEmail"
      | "privacyNotice"
      | "privacyNoticeUrl",
  ) => {
    if (draft[key].trim() === base[key].trim()) return;
    body[key] = draft[key].trim() === "" ? null : draft[key].trim();
  };
  text("displayName");
  text("description");
  text("websiteUrl");
  text("accentColor");
  text("replyToEmail");
  text("privacyNotice");
  text("privacyNoticeUrl");
  if (draft.consentRequired !== base.consentRequired)
    body.consentRequired = draft.consentRequired;
  if (draft.ackEmailEnabled !== base.ackEmailEnabled)
    body.ackEmailEnabled = draft.ackEmailEnabled;
  if (draft.searchIndexing !== base.searchIndexing)
    body.searchIndexing = draft.searchIndexing;
  return body;
}

/** Checked here so the button is not offered for a body that will be refused. */
export function problemsWith(
  draft: Draft,
): Partial<Record<keyof Draft, string>> {
  const found: Partial<Record<keyof Draft, string>> = {};
  if (draft.displayName.trim().length > 80)
    found.displayName = "Keep the name under 80 characters.";
  if (draft.description.trim().length > 600)
    found.description = "Keep it under 600 characters, a couple of sentences.";
  if (
    draft.accentColor.trim() !== "" &&
    !/^#[0-9a-fA-F]{6}$/.test(draft.accentColor.trim())
  )
    found.accentColor = "Use a six-digit colour like #2b3990.";
  if (
    draft.replyToEmail.trim() !== "" &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(draft.replyToEmail.trim())
  )
    found.replyToEmail = "Enter a valid email address.";
  const notice = draft.privacyNotice.trim();
  if (notice !== "" && notice.length < 40)
    found.privacyNotice =
      "A privacy notice is a few sentences. Write more, or clear it to use the standard wording.";
  if (notice.length > 6000)
    found.privacyNotice =
      "Keep the notice under 6,000 characters and link to your full policy instead.";
  return found;
}

export function CareersSettingsScreen() {
  return (
    <HiringSettingsShell title="Careers page">
      <Settings />
    </HiringSettingsShell>
  );
}

function Settings() {
  const store = useCareersSettings();
  const toast = useToast();
  const canEditCompany = useCan("MANAGE_SETTINGS");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [saving, setSaving] = useState(false);
  const [writingNotice, setWritingNotice] = useState(false);
  const [notSaved, setNotSaved] = useState<string | null>(null);
  const [refused, setRefused] = useState<Partial<Record<keyof Draft, string>>>(
    {},
  );

  const settings = store.settings;
  const dirty =
    settings !== null &&
    draft !== null &&
    Object.keys(changesFrom(fromSettings(settings), draft)).length > 0;
  useUnsavedGuard(dirty);

  /* The one loading and failure rule, as a gate: nothing is said about the
     settings until they have been read, and a failure is the whole page. */
  if (!settings)
    return (
      <LoadState
        loading={!store.error}
        error={store.error}
        subject="these settings"
        onRetry={store.reload}
        skeleton="detail"
      >
        {null}
      </LoadState>
    );

  const base = fromSettings(settings);
  const current = draft ?? base;
  const changes = changesFrom(base, current);

  const found = { ...problemsWith(current), ...refused };
  const problem = (key: keyof Draft) =>
    showProblems ? found[key] : refused[key];

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setNotSaved(null);
    setDraft({ ...current, [key]: value });
    setRefused((existing) => {
      const { [key]: _gone, ...rest } = existing;
      void _gone;
      return rest;
    });
  };

  async function save() {
    setNotSaved(null);
    if (Object.keys(problemsWith(current)).length > 0) {
      setShowProblems(true);
      setNotSaved("Fix what is marked above first.");
      return;
    }
    setSaving(true);
    try {
      await store.save(changes);
      setDraft(null);
      setShowProblems(false);
      setRefused({});
      setWritingNotice(false);
      toast.push({ title: "Saved", tone: "success" });
    } catch (error) {
      if (error instanceof ApiError) {
        const fields: Partial<Record<keyof Draft, string>> = {};
        for (const detail of error.fieldErrors) {
          if (detail.field in current)
            fields[detail.field as keyof Draft] = detail.message;
        }
        setRefused(fields);
        setShowProblems(true);
        setNotSaved(error.message);
      } else {
        setNotSaved("Something went wrong. Try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  const accent = accentFor(current.accentColor);
  const logo = logoSrc(settings.branding);
  const why = current.ackEmailEnabled
    ? whyNotSent({ blockedBy: settings.acknowledgement.blockedBy })
    : null;
  /** The company's own words as typed, before they are saved. */
  const drafted =
    current.privacyNotice.trim() !== base.privacyNotice.trim()
      ? current.privacyNotice.trim()
      : "";
  const noticeOpen = writingNotice || current.privacyNotice !== "";

  return (
    <>
      {DEMO_ENABLED && !store.editable && (
        <p className="text-body-sm text-body">
          These are read-only in demo mode, because a demo has no company to
          have told applicants anything.
        </p>
      )}

      <LedgerSection title="How you appear">
        <div className="flex flex-col gap-5">
          <Field
            label="Name on the page"
            help={`Leave blank to use ${settings.branding.companyName}.`}
            error={problem("displayName")}
          >
            <Input
              value={current.displayName}
              disabled={!store.editable}
              maxLength={90}
              placeholder={settings.branding.companyName}
              onChange={(event) => set("displayName", event.target.value)}
            />
          </Field>

          <Field
            label="About the company"
            help="A line or two, shown under the name."
            error={problem("description")}
          >
            <Textarea
              rows={3}
              value={current.description}
              disabled={!store.editable}
              onChange={(event) => set("description", event.target.value)}
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Website" error={problem("websiteUrl")}>
              <Input
                value={current.websiteUrl}
                disabled={!store.editable}
                placeholder="https://example.com"
                onChange={(event) => set("websiteUrl", event.target.value)}
              />
            </Field>
            <Field
              label="Colour"
              help="A six-digit colour like #2b3990."
              error={problem("accentColor")}
            >
              <div className="flex items-center gap-2">
                <Input
                  value={current.accentColor}
                  disabled={!store.editable}
                  placeholder="#2b3990"
                  onChange={(event) => set("accentColor", event.target.value)}
                />
                {accent && (
                  <span
                    data-testid="accent-swatch"
                    aria-hidden="true"
                    className="size-9 shrink-0 rounded-md border border-line"
                    style={{ backgroundColor: accent.decorative }}
                  />
                )}
              </div>
            </Field>
          </div>
          {accent && accent.button !== accent.decorative && (
            <p data-testid="accent-note" className="text-body-sm text-muted">
              White text on that colour would be hard to read, so the Send
              button uses a slightly deeper shade of it.
            </p>
          )}

          <div className="flex items-center gap-4 text-body-sm">
            {logo && (
              // eslint-disable-next-line @next/next/no-img-element -- the company's own logo, served by the API
              <img
                src={logo}
                alt=""
                className="size-12 shrink-0 rounded-md border border-line bg-white object-contain p-1"
              />
            )}
            <p className="text-body">
              {logo
                ? "Your logo comes from your company profile."
                : "No logo yet. It comes from your company profile."}{" "}
              {canEditCompany && (
                <TextLink href="/settings/company">
                  {logo ? "Change" : "Add one"}
                </TextLink>
              )}
            </p>
          </div>
        </div>
      </LedgerSection>

      <LedgerSection title="Privacy notice">
        <div className="flex flex-col gap-5">
          <Switch
            label="Ask applicants to accept the notice"
            description="A box they have to tick. What they accepted is kept with the application, word for word."
            checked={current.consentRequired}
            disabled={!store.editable}
            onChange={(event) => set("consentRequired", event.target.checked)}
          />

          <div className="text-body-sm">
            <h3 className="font-medium text-ink">
              {drafted !== ""
                ? "What applicants will see once you save"
                : settings.consent.isDefault
                  ? "What applicants see now: our standard wording"
                  : "What applicants see now: your notice"}
            </h3>
            <p
              data-testid="notice-in-use"
              className="mt-1 leading-relaxed whitespace-pre-line text-body"
            >
              {drafted !== "" ? drafted : settings.consent.text}
            </p>
            {drafted === "" &&
              settings.consent.needsReview &&
              settings.consent.reviewNote && (
                <p className="mt-2 text-ink">{settings.consent.reviewNote}</p>
              )}
          </div>

          {noticeOpen ? (
            <Field
              label="Your own notice"
              help="Clear it to go back to our standard wording."
              error={problem("privacyNotice")}
            >
              <Textarea
                rows={7}
                value={current.privacyNotice}
                disabled={!store.editable}
                onChange={(event) => set("privacyNotice", event.target.value)}
              />
            </Field>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              disabled={!store.editable}
              onClick={() => setWritingNotice(true)}
            >
              Write your own notice
            </Button>
          )}

          <Field
            label="Link to your full policy"
            error={problem("privacyNoticeUrl")}
          >
            <Input
              value={current.privacyNoticeUrl}
              disabled={!store.editable}
              placeholder="https://example.com/privacy"
              onChange={(event) => set("privacyNoticeUrl", event.target.value)}
            />
          </Field>
        </div>
      </LedgerSection>

      <LedgerSection title="After somebody applies">
        <div className="flex flex-col gap-5">
          <Switch
            label="Email them to say it arrived"
            description="With their reference, from your company's name."
            checked={current.ackEmailEnabled}
            disabled={!store.editable}
            onChange={(event) => set("ackEmailEnabled", event.target.checked)}
          />
          {why && (
            <p className="text-body-sm text-body">
              For now it is not sent. {why.text} Applications still arrive.
            </p>
          )}
          <Field
            label="Email address for replies"
            help="Where a candidate's reply goes. Nothing is emailed to candidates without one."
            error={problem("replyToEmail")}
          >
            <Input
              type="email"
              value={current.replyToEmail}
              disabled={!store.editable}
              placeholder="careers@example.com"
              onChange={(event) => set("replyToEmail", event.target.value)}
            />
          </Field>
        </div>
      </LedgerSection>

      <LedgerSection title="Search engines">
        <Switch
          label="Show your adverts in search results"
          description="When off, anyone with the link can still read them."
          checked={current.searchIndexing}
          disabled={!store.editable}
          onChange={(event) => set("searchIndexing", event.target.checked)}
        />
      </LedgerSection>

      <SaveBar
        dirty={dirty}
        saving={saving}
        refused={notSaved}
        onSave={() => void save()}
        onDiscard={() => {
          setDraft(null);
          setShowProblems(false);
          setRefused({});
          setNotSaved(null);
          setWritingNotice(false);
        }}
      />
    </>
  );
}
