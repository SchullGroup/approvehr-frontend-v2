"use client";

import { useState } from "react";
import {
  ConfirmDialog,
  EmptyState,
  LedgerSection,
  LoadState,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import {
  SettingRow,
  SettingRows,
  SettingSwitchRow,
} from "@/components/settings/setting-rows";
import type { ApiQuerySettings } from "@/lib/api/queries";
import { useFeatureSettings } from "@/lib/store/features";
import {
  DEMO_QUERY_HEADING,
  DEMO_QUERY_REASON,
  useQueriesSwitch,
  useQuerySettings,
  useQueryActions,
} from "@/lib/store/queries";
import { actionMessage } from "@/lib/use-action";
import { EditTimes, hours } from "./edit-times";
import { LetterTemplates } from "./letter-templates";

/**
 * Queries in Settings: the switch, the rules beside it, and the company's own
 * letters. Every answer is on the page; the switches save where they stand.
 *
 * The rules work while the switch is off. A company sets its reply time before
 * it switches on, and nothing here reaches anybody. They are written by
 * `MANAGE_SETTINGS` alone; anybody else reads the server's refusal as it came.
 */
export function QueriesSettingsScreen() {
  const settings = useQuerySettings();
  const { editable } = useQueriesSwitch();

  if (settings.unavailable)
    return (
      <EmptyState title={DEMO_QUERY_HEADING} description={DEMO_QUERY_REASON} />
    );

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        {!editable && (
          <p className="text-body-sm text-muted">
            Changing these needs the “Change company settings” permission.
          </p>
        )}
        <SettingRows>
          <UseQueries />
          <SettingRow
            label="Who may issue, decide or draft a query"
            value="Set on Roles"
            href="/settings/roles"
          />
        </SettingRows>
      </div>

      <LedgerSection title="Rules">
        <LoadState
          loading={settings.loading}
          error={settings.error}
          subject="the rules for queries"
          onRetry={settings.reload}
          hasData={settings.data != null}
          skeleton="list"
        >
          {settings.data && (
            <Rules
              settings={settings.data}
              editable={editable}
              reload={settings.reload}
            />
          )}
        </LoadState>
      </LedgerSection>

      <LetterTemplates editable={editable} />
    </div>
  );
}

/**
 * The switch. Both directions ask first, and turning it on ends with the two
 * things nobody should skip: tell staff, and have counsel review the wording.
 *
 * `queriesSaid` is false when the server did not say. That is not a company's
 * answer, so no switch is offered for it and it is never read as "off".
 */
function UseQueries() {
  const features = useFeatureSettings();
  const turningOn = useOpened<true>();
  const turningOff = useOpened<true>();
  const [refused, setRefused] = useState<string | null>(null);

  const said = features.queriesSaid;
  const connected = features.source === "api";
  const saving = features.saving === "queries";
  const label = "Use queries in this company";

  if (!(connected && said)) {
    const why =
      features.loading && !said
        ? "Loading"
        : features.error != null
          ? "This could not be loaded. Reload the page to try again."
          : connected
            ? "This setting is not available yet."
            : "This setting is not available here.";
    return <SettingRow label={label} value={why} />;
  }

  async function save(next: boolean) {
    setRefused(null);
    try {
      await features.setFeature("queries", next);
      turningOn.close();
      turningOff.close();
    } catch (error) {
      setRefused(actionMessage(error, "that setting"));
    }
  }

  return (
    <>
      <SettingSwitchRow
        label={label}
        description="Off, nobody sees them. Turning it off deletes nothing."
        checked={features.flags.queries === true}
        busy={!features.editable || saving}
        save={(next) => {
          setRefused(null);
          (next ? turningOn : turningOff).show(true);
          return Promise.resolve();
        }}
      />

      {/* Neither closes while the save is out, so an answer is never lost behind
          a closed dialog. */}
      <ConfirmDialog
        open={turningOn.open}
        onClose={() => {
          if (!saving) turningOn.close();
        }}
        onConfirm={() => void save(true)}
        title="Turn queries on?"
        confirmLabel="Switch it on"
        tone="primary"
        loading={saving}
        notice={refused}
        body={
          <div className="flex flex-col gap-3">
            <p>
              From now on, people who hold Issue queries can write a query to a
              member of staff, and that person can read it and send one written
              reply. One outcome, with written reasons, closes it.
            </p>
            <ul className="list-disc pl-5">
              <li>
                Nothing reaches anybody until a query is issued. A notification
                or an email says only that a letter from HR is waiting for them
                and when to reply by, never what it is about.
              </li>
              <li>
                A query changes no pay, no employment status and no exit.
                Whatever follows is a separate decision, made by a person.
              </li>
              <li>
                The person who issued a query cannot decide it, unless nobody
                else could.
              </li>
              <li>Turning it off later deletes nothing.</li>
            </ul>
            <p className="font-medium text-ink">
              Tell your staff before you use it, and have your counsel review
              the letter wording and the privacy line before this is switched on
              for real staff.
            </p>
          </div>
        }
      />
      <ConfirmDialog
        open={turningOff.open}
        onClose={() => {
          if (!saving) turningOff.close();
        }}
        onConfirm={() => void save(false)}
        title="Turn queries off?"
        confirmLabel="Switch it off"
        tone="primary"
        loading={saving}
        notice={refused}
        body="Nobody will see Queries. Nothing is deleted, and you can switch it back on any time."
      />
    </>
  );
}

/**
 * The rules themselves.
 *
 * `managersMayDraft` is `null` for a server that did not say: no switch is
 * offered for a setting that does not exist, and it is never read as off.
 * Turning it on asks first and says what a manager can and cannot do. Turning it
 * off is one press: the server cuts every manager off at once.
 */
function Rules({
  settings,
  editable,
  reload,
}: {
  settings: ApiQuerySettings;
  editable: boolean;
  reload: () => void;
}) {
  const actions = useQueryActions();
  const times = useOpened<true>();
  const drafting = useOpened<true>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const editTimes = editable ? () => times.show(true) : undefined;

  async function letManagersDraft() {
    setBusy(true);
    setRefused(null);
    try {
      await actions.updateSettings({ managersMayDraft: true });
      drafting.close();
      reload();
    } catch (error) {
      setRefused(actionMessage(error, "that setting"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SettingRows>
        <SettingRow
          label="Usual time to reply"
          value={hours(settings.replyHours)}
          onOpen={editTimes}
        />
        <SettingRow
          label="Warn if they are given less than"
          value={hours(settings.warnHours)}
          onOpen={editTimes}
        />
        <SettingSwitchRow
          label="The person who issued a query may decide it if nobody else can"
          description="Off, a second person has to be given Decide queries first."
          checked={settings.issuerMayDecideIfSole}
          busy={!editable}
          save={async (next) => {
            /* The API takes the three together. */
            await actions.updateSettings({
              replyHours: settings.replyHours,
              warnHours: settings.warnHours,
              issuerMayDecideIfSole: next,
            });
            reload();
          }}
        />
        {settings.managersMayDraft === null ? (
          <SettingRow
            label="Let managers draft queries"
            value="This setting is not available yet."
          />
        ) : (
          <SettingSwitchRow
            label="Let managers draft queries"
            description="About their own reports, for HR to review and issue. Nobody holds Draft queries until you give it on Roles."
            checked={settings.managersMayDraft}
            busy={!editable || busy}
            save={async (next) => {
              if (next) {
                setRefused(null);
                drafting.show(true);
                return;
              }
              await actions.updateSettings({ managersMayDraft: false });
              reload();
            }}
          />
        )}
      </SettingRows>
      {settings.retention === "archive_only" && (
        <p className="text-body-sm text-muted">
          A closed query is archived and never deleted. How long a closed file
          is kept is a matter for your counsel.
        </p>
      )}

      {times.about && (
        <EditTimes
          key={times.key}
          open={times.open}
          onClose={times.close}
          settings={settings}
          onSaved={reload}
        />
      )}

      <ConfirmDialog
        open={drafting.open}
        onClose={() => {
          if (!busy) drafting.close();
        }}
        onConfirm={() => void letManagersDraft()}
        title="Let managers draft queries?"
        confirmLabel="Switch it on"
        tone="primary"
        loading={busy}
        notice={refused}
        body={
          <div className="flex flex-col gap-3">
            <p>
              Managers you give Draft queries to can write the letter of a query
              about somebody who reports to them. HR reviews it and issues it.
            </p>
            <ul className="list-disc pl-5">
              <li>
                A manager sees only their own drafts about their own reports,
                and never a query once it has been issued or withdrawn.
              </li>
              <li>
                They cannot issue, extend, decide or withdraw one, cite a
                record, attach a file or ask for a document.
              </li>
              <li>
                The moment the person stops reporting to them, or you switch
                this off, they lose the draft.
              </li>
              <li>Nobody holds Draft queries until you give it on Roles.</li>
            </ul>
            <p className="font-medium text-ink">
              Tell your managers what they may and may not do before you use it,
              and have your counsel review it.
            </p>
          </div>
        }
      />
    </div>
  );
}
