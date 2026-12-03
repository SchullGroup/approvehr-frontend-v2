"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Network } from "lucide-react";
import {
  AttentionMark,
  Button,
  Checkbox,
  EmptyState,
  Input,
  LoadState,
  Modal,
  SegmentedControl,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  Switch,
  useToast,
} from "@/components/ui";
import { NoticeLine } from "@/components/portal/notice-line";
import {
  TIER_LABEL,
  splitWords,
  type ApiTierBody,
  type ApiTierInRow,
  type ApiTierMap,
  type ApiTierMapRow,
  type ApiTierPerson,
  type Tier,
} from "@/lib/api/appraiser-tiers";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import type { useAppraiserTiers } from "@/lib/store/appraiser-tiers";
import { useOpenSession } from "@/lib/use-open-session";

/**
 * Who is in each tier for each person in a period that uses tiers, and the one way to change it.
 *
 * ## What it draws, and what it does not decide
 *
 * Everything is the server's: which tiers the period uses, who is in each, where each person comes from, the
 * warning for every empty spot, the sentence for the whole period, and what the split does not reach. Nothing
 * here works out a tier, a share or a score. A person's tier starts from the reporting line (`from`), and
 * **Change** lets somebody choose the people in a tier, or send it back to the reporting line.
 *
 * ## An empty spot is a mark beside the place, not a banner
 *
 * The warning for an empty tier is the server's sentence behind a small mark in the cell it is about, so it sits
 * where the empty spot is. The one sentence for the whole period, which says this never stops the period from
 * starting, is plain text above the table.
 *
 * ## The table is the first fifty, then more
 *
 * A company of thousands is a long table. It shows fifty rows and asks for more, and a search narrows it.
 */
export function AppraiserTiers({
  tiers,
  cycleName,
}: {
  /** The one read for this period, from `useAppraiserTiers`, so the screen above and this share it. */
  tiers: ReturnType<typeof useAppraiserTiers>;
  cycleName: string;
}) {
  const { map, loading, error, reload } = tiers;
  const [query, setQuery] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [shown, setShown] = useState(50);
  const [editing, setEditing] = useState<ApiTierMapRow | null>(null);

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (map?.rows ?? []).filter(
      (row) =>
        (!onlyEmpty || row.warnings.length > 0) &&
        (term === "" || row.employeeName.toLowerCase().includes(term)),
    );
  }, [map, query, onlyEmpty]);

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="the appraiser tiers"
      onRetry={reload}
      hasData={map !== null}
      skeleton="table"
    >
      {map === null ? null : (
        <div className="flex flex-col gap-5">
          <Intro map={map} cycleName={cycleName} />
          {map.summary !== null && (
            <NoticeLine tone="muted">
              <span>{map.summary}</span>
            </NoticeLine>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-full max-w-xs">
              <Input
                aria-label="Search people"
                placeholder="Search by name"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setShown(50);
                }}
              />
            </div>
            {map.counts !== null && map.counts.withWarnings > 0 && (
              <Switch
                label="Only people with an empty tier"
                checked={onlyEmpty}
                onChange={(event) => {
                  setOnlyEmpty(event.target.checked);
                  setShown(50);
                }}
              />
            )}
          </div>
          {rows.length === 0 ? (
            <EmptyState
              compact
              icon={<Network aria-hidden="true" />}
              title={
                query.trim() !== "" || onlyEmpty
                  ? "Nobody matches"
                  : "Nobody in this period"
              }
            />
          ) : (
            <TableWrap>
              <THead>
                <TH>Person</TH>
                {map.used.map((tier) => (
                  <TH key={tier}>{TIER_LABEL[tier]}</TH>
                ))}
                {map.editable && <TH align="right">Change</TH>}
              </THead>
              <TBody>
                {rows.slice(0, shown).map((row) => (
                  <TR key={row.employeeId}>
                    <TDPrimary
                      avatar={row.employeeName}
                      title={row.employeeName}
                      subtitle={[row.jobTitle, row.departmentName]
                        .filter((part): part is string => !!part)
                        .join(" · ")}
                    />
                    {map.used.map((tier) => (
                      <TD key={tier}>
                        <TierCell
                          tier={row.tiers.find((one) => one.tier === tier)}
                          warning={
                            row.warnings.find((one) => one.tier === tier)
                              ?.message ?? null
                          }
                        />
                      </TD>
                    ))}
                    {map.editable && (
                      <TD align="right">
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Change tiers, ${row.employeeName}`}
                          onClick={() => setEditing(row)}
                        >
                          Change
                        </Button>
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
          {rows.length > shown && (
            <div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShown((count) => count + 50)}
              >
                Show 50 more
              </Button>
            </div>
          )}
          {map.notes.map((note) => (
            <p key={note} className="text-meta text-muted">
              {note}
            </p>
          ))}
          <ChangeTiersDialog
            map={map}
            row={editing}
            onClose={() => setEditing(null)}
            onSaved={() => setEditing(null)}
            setTiers={tiers.setTiers}
          />
        </div>
      )}
    </LoadState>
  );
}

/** The sections this period splits, in the server's words, and where to change them. */
function Intro({ map, cycleName }: { map: ApiTierMap; cycleName: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-body-sm text-muted">
        {cycleName} splits scores across tiers of appraiser. Each person&apos;s
        tiers start from the reporting line, and you can choose different people
        for one person at a time.
      </p>
      {map.splits.length > 0 && (
        <ul className="flex flex-col gap-1 text-body-sm text-ink">
          {map.splits.map((one) => (
            <li key={one.sectionId}>
              <span className="font-medium">{one.name}</span>
              <span className="text-muted">: {splitWords(one.split)}</span>
            </li>
          ))}
          {map.questionSplits > 0 && (
            <li className="text-muted">
              {map.questionSplits === 1
                ? "1 question has a split of its own."
                : `${String(map.questionSplits)} questions have a split of their own.`}
            </li>
          )}
        </ul>
      )}
      <p className="text-meta text-muted">
        {map.started ? (
          "These splits were copied onto the period when it started."
        ) : (
          <>
            These are the company&apos;s splits today.{" "}
            <Link
              href="/settings/performance?tab=sections"
              className="font-medium text-accent-text underline-offset-2 hover:underline"
            >
              Change the splits
            </Link>
          </>
        )}
      </p>
    </div>
  );
}

const FROM_WORDS: Record<ApiTierPerson["from"], string> = {
  REPORTING_LINE: "From the reporting line",
  TEAM: "From their team",
  DEPARTMENT_HEAD: "From the department head",
  CHOSEN: "Chosen",
};

/** The people in one tier for one person, or the empty spot with the server's warning behind a mark. */
function TierCell({
  tier,
  warning,
}: {
  tier: ApiTierInRow | undefined;
  warning: string | null;
}) {
  if (!tier) return null;
  if (tier.people.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-body-sm text-muted">
        Nobody
        <AttentionMark text={warning} />
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      {tier.people.map((one) => (
        <div key={one.appraiserId} className="min-w-0">
          <p className="text-body-sm text-ink">
            {one.name}
            {one.unavailable && <span className="text-muted"> (has left)</span>}
          </p>
          <p className="text-meta text-muted">
            {FROM_WORDS[one.from]}
            {one.submitted ? " · Sent" : ""}
          </p>
        </div>
      ))}
      {tier.empty && <AttentionMark text={warning} />}
    </div>
  );
}

/* ------------------------------------------------------------- the dialog */

type Mode = "line" | "people";

type TierChoice = { mode: Mode; ids: string[] };

/**
 * Change the people in one or more tiers for one person. Each tier is either **from the reporting line** or a
 * list chosen here (one to five people). A tier the person left as it was is not sent, so nothing is changed by
 * opening this and pressing Save. The server's refusal is shown where it was made, with what was chosen.
 */
function ChangeTiersDialog(props: {
  map: ApiTierMap;
  row: ApiTierMapRow | null;
  onClose: () => void;
  onSaved: () => void;
  setTiers: ReturnType<typeof useAppraiserTiers>["setTiers"];
}) {
  const session = useOpenSession(props.row !== null, props.row?.employeeId);
  return <ChangeTiersForm key={session} {...props} />;
}

const MAX_PER_TIER = 5;

function ChangeTiersForm({
  map,
  row,
  onClose,
  onSaved,
  setTiers,
}: {
  map: ApiTierMap;
  row: ApiTierMapRow | null;
  onClose: () => void;
  onSaved: () => void;
  setTiers: ReturnType<typeof useAppraiserTiers>["setTiers"];
}) {
  const toast = useToast();
  const { people } = useEmployeeDirectory({ pageSize: 200 });
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const start = (tier: Tier): TierChoice => {
    const now = row?.tiers.find((one) => one.tier === tier);
    return now?.chosen
      ? { mode: "people", ids: now.people.map((one) => one.appraiserId) }
      : { mode: "line", ids: [] };
  };
  const [choice, setChoice] = useState<Record<Tier, TierChoice>>(() => ({
    MANAGER: start("MANAGER"),
    TEAM_LEAD: start("TEAM_LEAD"),
    MANAGEMENT: start("MANAGEMENT"),
  }));

  const term = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      people
        .filter((one) => one.id !== row?.employeeId)
        .filter(
          (one) =>
            term === "" ||
            `${one.fullName} ${one.jobTitle}`.toLowerCase().includes(term),
        )
        .slice(0, 40),
    [people, row?.employeeId, term],
  );
  const nameOf = (id: string): string =>
    people.find((one) => one.id === id)?.fullName ??
    row?.tiers
      .flatMap((one) => one.people)
      .find((one) => one.appraiserId === id)?.name ??
    "Somebody";

  /* What would be sent: only the tiers that changed. */
  const body: ApiTierBody = {};
  for (const tier of map.used) {
    const was = start(tier);
    const now = choice[tier];
    if (now.mode === "line") {
      if (was.mode === "people") body[tier] = null;
    } else {
      const same =
        was.mode === "people" &&
        was.ids.length === now.ids.length &&
        was.ids.every((id) => now.ids.includes(id));
      if (!same && now.ids.length > 0) body[tier] = now.ids;
    }
  }
  const incomplete = map.used.some(
    (tier) => choice[tier].mode === "people" && choice[tier].ids.length === 0,
  );
  const canSave = Object.keys(body).length > 0 && !incomplete;

  const save = async () => {
    if (row === null) return;
    setSaving(true);
    setRefusal(null);
    try {
      const written = await setTiers(row.employeeId, body);
      toast.push({
        title: `Tiers saved for ${row.employeeName}`,
        tone: "success",
        ...(written.formsCreated > 0
          ? {
              detail: `${written.formsCreated} ${written.formsCreated === 1 ? "form" : "forms"} written for the people just added.`,
            }
          : {}),
      });
      onSaved();
    } catch (caught) {
      setRefusal(
        caught instanceof Error
          ? caught.message
          : "That did not save. Try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={row !== null}
      onClose={saving ? () => undefined : onClose}
      title={`Tiers for ${row?.employeeName ?? ""}`}
      description="Each tier starts from the reporting line. Choose the people yourself where it is wrong. A tier holds at most five people, and one person fills one tier."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!canSave}
            onClick={() => void save()}
          >
            Save tiers
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {refusal && (
          <p role="alert" className="text-body-sm text-danger-text">
            {refusal}
          </p>
        )}
        {row?.setOneByOne && (
          <p className="text-meta text-muted">
            Their appraisers were set one by one, so they count as the manager
            tier. Saving a tier here replaces that.
          </p>
        )}
        {map.used.map((tier) => {
          const now = row?.tiers.find((one) => one.tier === tier);
          const current = choice[tier];
          return (
            <fieldset key={tier} className="flex flex-col gap-3">
              <legend className="text-body-md font-semibold text-ink">
                {TIER_LABEL[tier]}
              </legend>
              <p className="text-body-sm text-muted">
                Now:{" "}
                {now && now.people.length > 0
                  ? now.people.map((one) => one.name).join(", ")
                  : "nobody"}
              </p>
              <SegmentedControl
                label={`Who is in the ${TIER_LABEL[tier]} tier`}
                value={current.mode}
                options={[
                  { value: "line", label: "Reporting line" },
                  { value: "people", label: "Choose people" },
                ]}
                onChange={(mode: Mode) =>
                  setChoice((all) => ({
                    ...all,
                    [tier]: { ...all[tier], mode },
                  }))
                }
              />
              {current.mode === "people" && (
                <div className="flex flex-col gap-2">
                  {current.ids.length > 0 && (
                    <p className="text-body-sm text-ink">
                      Chosen: {current.ids.map(nameOf).join(", ")}
                    </p>
                  )}
                  <Input
                    aria-label={`Search people for the ${TIER_LABEL[tier]} tier`}
                    placeholder="Search by name"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                    {matches.map((one) => {
                      const ticked = current.ids.includes(one.id);
                      const full =
                        !ticked && current.ids.length >= MAX_PER_TIER;
                      return (
                        <li key={one.id}>
                          <Checkbox
                            label={`${one.fullName}, ${one.jobTitle}`}
                            checked={ticked}
                            disabled={full}
                            onChange={(event) =>
                              setChoice((all) => ({
                                ...all,
                                [tier]: {
                                  ...all[tier],
                                  ids: event.target.checked
                                    ? [...all[tier].ids, one.id]
                                    : all[tier].ids.filter(
                                        (id) => id !== one.id,
                                      ),
                                },
                              }))
                            }
                          />
                        </li>
                      );
                    })}
                  </ul>
                  {current.ids.length >= MAX_PER_TIER && (
                    <p className="text-meta text-muted">
                      A tier holds at most five people.
                    </p>
                  )}
                  {current.ids.length === 0 && (
                    <p className="text-meta text-muted">
                      Choose at least one person, or go back to the reporting
                      line.
                    </p>
                  )}
                </div>
              )}
            </fieldset>
          );
        })}
      </div>
    </Modal>
  );
}
