"use client";

import { useState } from "react";
import {
  Button,
  Checkbox,
  Disclosure,
  Field,
  FieldSet,
  Input,
  Modal,
  SegmentedControl,
  Switch,
  Textarea,
} from "@/components/ui";
import { NoticeImageField } from "@/components/announcements/notice-image-field";
import {
  PeoplePicker,
  type ChosenPerson,
} from "@/components/announcements/people-picker";
import {
  DRAFT_EFFECT,
  MANDATORY_CHANGE_RECORDED,
  MANDATORY_EFFECT,
  type AnnouncementAudience,
  type ApiAnnouncement,
  type NoticeImageUpload,
} from "@/lib/api/announcements";
import { refusalText } from "../setting-rows";

/**
 * Writing a notice.
 *
 * ## The two buttons are the feature
 *
 * "Save as a draft" and "Publish" are separate, both on a new notice and on an
 * existing draft, because they are separate decisions with different audiences:
 * one reaches nobody, the other reaches everybody. A single Save with a
 * "published" switch would hide the moment the company started speaking inside a
 * field assignment, and somebody would flip it while tidying up.
 *
 * Editing a **live** notice has one button, because it is already published and
 * saving does not change that. Correcting the wrong date on the closure notice
 * everybody is reading is exactly what this form is for — unlike a policy, whose
 * wording is frozen once somebody has accepted it.
 *
 * ## The audience refusal is shown here as well as enforced there
 *
 * "Departments" with nothing ticked is refused by the API, and pressing a button
 * says the same under the list. Both, never one: a form that only checks locally is
 * a form that disagrees with the server the first time a department is archived, and
 * a form that only checks remotely makes somebody submit to find out.
 *
 * ## No rich text
 *
 * A plain `Textarea`. The API stores plain text and everything that renders a
 * notice renders it as paragraphs, so an editor offering bold would be offering
 * markup that comes out as literal asterisks. Blank lines make paragraphs and
 * that is the whole format.
 */

/** Matches the API's cap. Beyond this it is a policy, and there is a screen for that. */
const BODY_LIMIT = 4_000;
const TITLE_LIMIT = 140;

export type Draft = {
  title: string;
  body: string;
  audience: AnnouncementAudience;
  departmentIds: string[];
  /** Named staff, for `PEOPLE`. */
  employeeIds: string[];
  /** `undefined` keeps the stored picture, `null` removes it. */
  image: NoticeImageUpload | null | undefined;
  pinned: boolean;
  /** Staff must open it. */
  mandatory: boolean;
  /** `YYYY-MM-DD`, or empty for no date. */
  expiresOn: string;
};

type AnnouncementFormProps = {
  /** Absent when writing a new one. */
  notice?: ApiAnnouncement;
  departments: { id: string; name: string }[];
  open: boolean;
  onClose: () => void;
  /** `publish` is what the pressed button asked for. Throws what the API said. */
  onSave: (draft: Draft, publish: boolean) => Promise<void>;
};

/**
 * A fresh form each time it is opened.
 *
 * The screen keeps this mounted so the dialog can animate out, and a component
 * that stays mounted keeps its `useState`s. `Modal` unmounts its children when it
 * closes, so every control inside it starts over: but the fields are held here,
 * above it, and they did not. After a notice with a picture was saved, the next
 * "Write a notice" opened with the previous title and text still in it, and its
 * picture still attached while the file field read "Choose a file". The next
 * notice then went out carrying a picture nobody could see. Editing had the
 * smaller version of the same fault: type over a notice, cancel, and the typing
 * was there next time.
 *
 * So the fields live one level down, and this decides when a new session starts:
 * the dialog opening. It does not start one when `notice` is handed over again
 * (the board refreshes when the window is focused, and a new object for the same
 * notice must not wipe what somebody is typing), and it does not start one when
 * the dialog closes, so what is on screen does not change while it animates out.
 * Cancel therefore discards what was typed, as every other dialog here does;
 * "Save as a draft" is the way to keep it.
 */
export function AnnouncementForm(props: AnnouncementFormProps) {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession((n) => n + 1);
  }
  return <AnnouncementFormBody key={session} {...props} />;
}

function AnnouncementFormBody({
  notice,
  departments,
  open,
  onClose,
  onSave,
}: AnnouncementFormProps) {
  const editing = notice !== undefined;
  const live = notice?.published === true;

  const [title, setTitle] = useState(notice?.title ?? "");
  const [body, setBody] = useState(notice?.body ?? "");
  const [audience, setAudience] = useState<AnnouncementAudience>(
    notice?.audience ?? "EVERYONE",
  );
  const [departmentIds, setDepartmentIds] = useState<string[]>(
    notice?.departmentIds ?? [],
  );
  const [people, setPeople] = useState<ChosenPerson[]>(() =>
    (notice?.employeeIds ?? []).map((id, index) => ({
      id,
      name: notice?.employeeNames?.[index] ?? "Somebody no longer on file",
    })),
  );
  const [image, setImage] = useState<NoticeImageUpload | null | undefined>(
    undefined,
  );
  const [reading, setReading] = useState(false);
  const [pinned, setPinned] = useState(notice?.pinned ?? false);
  const [mandatory, setMandatory] = useState(notice?.mandatory ?? false);
  const [expiresOn, setExpiresOn] = useState(notice?.expiresOn ?? "");
  /** Which button is working, so only that one says so. */
  const [busy, setBusy] = useState<"save" | "publish" | null>(null);
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();

  /* A field is only called wrong once a button has been pressed, except for the
     two lengths, which somebody would want to know while still typing. */
  const titleError =
    title.length > TITLE_LIMIT
      ? "Shorten the title, it has to read on one line on the home page."
      : tried && trimmedTitle.length < 3
        ? "Give it a title of at least three characters."
        : undefined;
  const bodyError =
    body.length > BODY_LIMIT
      ? "That is longer than a notice. A policy or a handbook section goes in the Handbook."
      : tried && trimmedBody.length === 0
        ? "Write the notice."
        : undefined;
  const audienceProblem =
    audience === "DEPARTMENTS" && departmentIds.length === 0
      ? "Choose at least one department."
      : audience === "PEOPLE" && people.length === 0
        ? "Add at least one person."
        : undefined;

  const complete =
    trimmedTitle.length >= 3 &&
    title.length <= TITLE_LIMIT &&
    trimmedBody.length > 0 &&
    body.length <= BODY_LIMIT &&
    audienceProblem === undefined;

  function toggleDepartment(id: string, on: boolean) {
    setDepartmentIds((current) =>
      on ? [...current, id] : current.filter((existing) => existing !== id),
    );
  }

  async function save(publish: boolean) {
    setTried(true);
    if (!complete) return;
    setBusy(publish ? "publish" : "save");
    setRefused(null);
    try {
      await onSave(
        {
          title: trimmedTitle,
          body: trimmedBody,
          audience,
          departmentIds: audience === "DEPARTMENTS" ? departmentIds : [],
          employeeIds: audience === "PEOPLE" ? people.map((p) => p.id) : [],
          image,
          pinned,
          mandatory,
          expiresOn,
        },
        publish,
      );
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? `Edit “${notice.title}”` : "Write a notice"}
      description={
        live
          ? "People are reading this one. Saving changes it for them now."
          : DRAFT_EFFECT
      }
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
          <Button variant="ghost" onClick={onClose} disabled={busy !== null}>
            Cancel
          </Button>
          {live ? (
            <Button
              variant="accent"
              disabled={reading}
              loading={busy === "save"}
              onClick={() => void save(false)}
            >
              Save changes
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                disabled={reading || busy === "publish"}
                loading={busy === "save"}
                onClick={() => void save(false)}
              >
                Save as a draft
              </Button>
              <Button
                variant="accent"
                disabled={reading || busy === "save"}
                loading={busy === "publish"}
                onClick={() => void save(true)}
              >
                Publish it
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Title" required error={titleError}>
          <Input
            value={title}
            autoFocus={!editing}
            maxLength={TITLE_LIMIT + 20}
            placeholder="Payday moves to the 27th this month"
            onChange={(event) => {
              const next = event.target.value;
              setTitle(next);
            }}
          />
        </Field>

        <Field
          label="The notice"
          required
          error={bodyError}
          help={`Plain text, up to ${BODY_LIMIT.toLocaleString("en-NG")} characters. A blank line starts a new paragraph.`}
        >
          <Textarea
            value={body}
            rows={6}
            placeholder={
              "The 28th falls on a Sunday, so salaries go out on Friday the 27th.\n\nNothing else about the run changes."
            }
            onChange={(event) => {
              const next = event.target.value;
              setBody(next);
            }}
          />
        </Field>

        {/* Not under "More": closing that would throw the file field away while the
            form still held the picture, and it would go out unseen. */}
        <NoticeImageField
          current={notice?.image ?? null}
          value={image}
          onChange={setImage}
          onBusyChange={setReading}
        />

        <FieldSet
          legend="Who it is for"
          error={tried ? audienceProblem : undefined}
        >
          <div className="flex flex-col items-start gap-3">
            <SegmentedControl<AnnouncementAudience>
              label="Who it is for"
              options={[
                { value: "EVERYONE", label: "Everybody" },
                { value: "DEPARTMENTS", label: "Departments" },
                { value: "PEOPLE", label: "Named people" },
              ]}
              value={audience}
              onChange={setAudience}
            />
            {audience === "PEOPLE" && (
              <div className="w-full">
                <PeoplePicker value={people} onChange={setPeople} />
              </div>
            )}
            {audience === "DEPARTMENTS" &&
              (departments.length === 0 ? (
                <p className="text-body-sm text-muted">
                  There are no departments yet.
                </p>
              ) : (
                <div className="grid w-full gap-2 sm:grid-cols-2">
                  {departments.map((department) => (
                    <Checkbox
                      key={department.id}
                      label={department.name}
                      checked={departmentIds.includes(department.id)}
                      onChange={(event) =>
                        toggleDepartment(department.id, event.target.checked)
                      }
                    />
                  ))}
                </div>
              ))}
          </div>
        </FieldSet>

        <Switch
          label="Must be read"
          help={MANDATORY_CHANGE_RECORDED}
          description={
            /* Said beside the switch at the moment it matters: on a live notice,
               a change is the thing that gets recorded. */
            live && mandatory !== notice.mandatory
              ? mandatory
                ? "Saving will turn this on, and that is recorded."
                : "Saving will turn this off, and that is recorded."
              : MANDATORY_EFFECT
          }
          checked={mandatory}
          onChange={(event) => setMandatory(event.target.checked)}
        />

        <Disclosure
          title="More"
          dense
          defaultOpen={Boolean(notice && (notice.expiresOn || notice.pinned))}
        >
          <div className="flex flex-col gap-5">
            <Field
              label="Take it down on"
              help="It stays up all of that day. Leave it empty and it stays until somebody takes it down."
            >
              <Input
                type="date"
                value={expiresOn}
                onChange={(event) => setExpiresOn(event.target.value)}
              />
            </Field>
            <Checkbox
              label="Pin it to the top, above newer notices"
              checked={pinned}
              onChange={(event) => setPinned(event.target.checked)}
            />
          </div>
        </Disclosure>
      </div>
    </Modal>
  );
}
