"use client";

import { useMemo, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  TextCursorInput,
  Users,
} from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FilterBar,
  LoadState,
  RowActions,
  StatusLine,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type { ApiPolicy } from "@/lib/api/conduct";
import { sourceNote } from "@/lib/demo";
import { useCan } from "@/lib/permissions";
import {
  acceptanceLabel,
  useMyPolicies,
  usePolicies,
} from "@/lib/store/conduct";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { refusalText } from "../setting-rows";
import { AcceptedDrawer } from "./accepted-drawer";
import { PolicyDrawer } from "./policy-drawer";
import {
  EditSectionModal,
  RewordModal,
  WriteSectionModal,
  publishLine,
} from "./policy-forms";

/**
 * The handbook.
 *
 * ## One route, two readers
 *
 * Reading the handbook needs no permission, a policy you are required to accept but
 * not allowed to open would be an absurd product, so this screen renders the list
 * for anybody and the authoring controls only for `MANAGE_SETTINGS`.
 *
 * ## This is where people accept it
 *
 * The notice sent on publishing and the "Review" button on Today both land here, so
 * what is waiting on the person reading comes first, and opening it is how it is
 * accepted. A section published again with new words comes back onto that list
 * saying which version they did accept, so it does not read as though they never
 * bothered.
 *
 * ## The fraction
 *
 * "22 of 31 accepted" counts acceptances of the version *in force* against current
 * staff. Somebody who accepted version 1 of a section now on version 2 is in the 9,
 * not the 22, and that is the entire point of the number.
 */

/** The acts that are asked about before they are done. */
type Asking = { act: "publish" | "withdraw" | "restore"; policy: ApiPolicy };

export function PoliciesScreen() {
  const mayManage = useCan("MANAGE_SETTINGS");
  const timeZone = useOrgTimezone();
  const [query, setQuery] = useState("");
  const [withdrawn, setWithdrawn] = useState(false);
  const looking = query.trim();

  /* A draft is always listed for whoever can publish it. It used to be behind a
     switch, so a section saved as a draft vanished the moment it was saved. */
  const policies = usePolicies({
    pageSize: 100,
    q: looking || undefined,
    includeDrafts: mayManage,
    includeArchived: mayManage && withdrawn,
  });
  const mine = useMyPolicies();
  const canManage = mayManage && policies.editable;

  const writing = useOpened<true>();
  const reading = useOpened<{ id: string; title: string; subtitle?: string }>();
  const editing = useOpened<ApiPolicy>();
  const rewording = useOpened<ApiPolicy>();
  const accepted = useOpened<ApiPolicy>();
  const asking = useOpened<Asking>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const groups = new Map<string, ApiPolicy[]>();
    for (const policy of policies.policies) {
      const name = policy.category ?? "Everything else";
      const list = groups.get(name);
      if (list) list.push(policy);
      else groups.set(name, [policy]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [policies.policies]);
  const groups = useMemo(
    () => [
      ...new Set(
        policies.policies.flatMap((row) =>
          row.category ? [row.category] : [],
        ),
      ),
    ],
    [policies.policies],
  );

  const read = (policy: {
    id: string;
    title: string;
    version: number;
    publishedAt: string | null;
  }) =>
    reading.show({
      id: policy.id,
      title: policy.title,
      subtitle: versionLine(policy, timeZone),
    });

  const ask = (act: Asking["act"], policy: ApiPolicy) => {
    setRefused(null);
    asking.show({ act, policy });
  };
  const confirm = async () => {
    if (!asking.about) return;
    const { act, policy } = asking.about;
    setBusy(true);
    setRefused(null);
    try {
      if (act === "publish") await policies.publish(policy.id, {});
      else await policies.update(policy.id, { archived: act === "withdraw" });
      mine.reload();
      asking.close();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  const nothing =
    !policies.loading &&
    !policies.error &&
    policies.policies.length === 0 &&
    !looking;
  const write = (
    <Button variant="accent" onClick={() => writing.show(true)}>
      <Plus aria-hidden="true" className="size-4" />
      Write a section
    </Button>
  );
  const note = sourceNote(policies.editable);
  const waiting = looking ? [] : mine.outstanding;
  const toAccept = mine.outstanding.find((row) => row.id === reading.about?.id);

  return (
    <>
      <PageHeader
        title="Handbook"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        {...(note ? { subline: note } : {})}
        action={
          canManage ? (
            <div className="flex items-center gap-2">
              {!nothing && write}
              <RowActions
                label="More on the handbook"
                items={[
                  {
                    label: withdrawn
                      ? "Hide withdrawn sections"
                      : "Show withdrawn sections",
                    icon: withdrawn ? <EyeOff /> : <Eye />,
                    onSelect: () => setWithdrawn((was) => !was),
                  },
                ]}
              />
            </div>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-10">
        {/* Somebody with no staff record is refused this list, and has nothing to
            accept. Anything else going wrong is said, because an empty space here
            would read as nothing waiting. */}
        {mine.error && mine.error.status >= 500 && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
            What is waiting for you to accept did not load.
            <Button variant="outline" size="sm" onClick={mine.reload}>
              Try again
            </Button>
          </p>
        )}
        {waiting.length > 0 && (
          <LedgerSection title="Waiting for you">
            <Sections>
              {waiting.map((policy) => (
                <Section
                  key={policy.id}
                  title={policy.title}
                  subtitle={
                    policy.previouslyAcceptedVersion !== null
                      ? `You accepted version ${String(policy.previouslyAcceptedVersion)}. The wording has changed.`
                      : versionLine(policy, timeZone)
                  }
                  onOpen={() => read(policy)}
                >
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Read and accept ${policy.title}`}
                    onClick={() => read(policy)}
                  >
                    Read and accept
                  </Button>
                </Section>
              ))}
            </Sections>
          </LedgerSection>
        )}

        <div className="flex flex-col gap-8">
          {!nothing && (
            <FilterBar
              search={query}
              onSearchChange={setQuery}
              searchPlaceholder="Search the handbook"
              searchLabel="Search the handbook"
              applied={[]}
            />
          )}

          <LoadState
            loading={policies.loading}
            error={policies.error}
            subject="the handbook"
            onRetry={policies.reload}
            hasData={policies.policies.length > 0}
            skeleton="list"
          >
            {policies.policies.length === 0 ? (
              <EmptyState
                plain
                title={looking ? "Nothing matched" : "No sections yet"}
                {...(looking || !canManage
                  ? {}
                  : {
                      description:
                        "Working hours, expenses, company phones: write the first one.",
                    })}
                action={nothing && canManage ? write : undefined}
              />
            ) : (
              grouped.map(([group, rows]) => (
                <LedgerSection key={group} title={group}>
                  <Sections>
                    {rows.map((policy) => (
                      <Section
                        key={policy.id}
                        title={policy.title}
                        subtitle={
                          policy.published
                            ? versionLine(policy, timeZone)
                            : undefined
                        }
                        onOpen={() => read(policy)}
                      >
                        {mayManage ? (
                          <Standing policy={policy} />
                        ) : (
                          <MyStanding
                            acceptedAt={
                              mine.accepted.find((row) => row.id === policy.id)
                                ?.acceptedAt
                            }
                            timeZone={timeZone}
                          />
                        )}
                        {canManage && (
                          <span className="flex items-center gap-1.5">
                            {!policy.published && !policy.archived && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => ask("publish", policy)}
                              >
                                Publish
                              </Button>
                            )}
                            <RowActions
                              label={`More actions for ${policy.title}`}
                              items={[
                                {
                                  label: "Read",
                                  icon: <BookOpen />,
                                  onSelect: () => read(policy),
                                },
                                {
                                  label: "Who has accepted it",
                                  icon: <Users />,
                                  available:
                                    policy.published &&
                                    !policy.archived &&
                                    policy.requiresAcknowledgement,
                                  onSelect: () => accepted.show(policy),
                                },
                                {
                                  label: "Edit",
                                  icon: <Pencil />,
                                  available: !policy.archived,
                                  onSelect: () => editing.show(policy),
                                },
                                {
                                  label: "Change the wording",
                                  icon: <TextCursorInput />,
                                  available:
                                    policy.published && !policy.archived,
                                  onSelect: () => rewording.show(policy),
                                },
                                {
                                  label: "Withdraw",
                                  icon: <Archive />,
                                  available: !policy.archived,
                                  onSelect: () => ask("withdraw", policy),
                                },
                                {
                                  label: "Bring back",
                                  icon: <ArchiveRestore />,
                                  available: policy.archived,
                                  onSelect: () => ask("restore", policy),
                                },
                              ]}
                            />
                          </span>
                        )}
                      </Section>
                    ))}
                  </Sections>
                </LedgerSection>
              ))
            )}
          </LoadState>
        </div>
      </PageBody>

      {writing.about && (
        <WriteSectionModal
          key={writing.key}
          open={writing.open}
          groups={groups}
          onClose={writing.close}
          onSave={async (body) => {
            await policies.create(body);
            mine.reload();
          }}
        />
      )}

      {editing.about && (
        <EditSectionModal
          key={editing.key}
          open={editing.open}
          policy={editing.about}
          groups={groups}
          onClose={editing.close}
          onSave={(body) =>
            editing.about
              ? policies.update(editing.about.id, body)
              : Promise.resolve()
          }
          onReword={() => {
            const target = editing.about;
            editing.close();
            if (target) rewording.show(target);
          }}
        />
      )}

      {rewording.about && (
        <RewordModal
          key={rewording.key}
          open={rewording.open}
          policy={rewording.about}
          onClose={rewording.close}
          onPublish={async (wording) => {
            if (!rewording.about) return;
            await policies.publish(
              rewording.about.id,
              wording === undefined ? {} : { body: wording },
            );
            mine.reload();
          }}
        />
      )}

      {reading.about && (
        <PolicyDrawer
          key={reading.key}
          open={reading.open}
          policyId={reading.about.id}
          title={reading.about.title}
          subtitle={reading.about.subtitle}
          onClose={reading.close}
          onAccept={
            toAccept
              ? async () => {
                  await mine.accept(toAccept.id);
                  policies.reload();
                }
              : undefined
          }
        />
      )}

      {accepted.about && (
        <AcceptedDrawer
          key={accepted.key}
          open={accepted.open}
          policy={accepted.about}
          onClose={accepted.close}
        />
      )}

      {asking.about && (
        <ConfirmDialog
          key={asking.key}
          open={asking.open}
          onClose={asking.close}
          tone="primary"
          loading={busy}
          {...(refused ? { notice: refused } : {})}
          {...question(asking.about)}
          onConfirm={() => void confirm()}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

function question({ act, policy }: Asking): {
  title: string;
  confirmLabel: string;
  body: string;
} {
  if (act === "publish") {
    return {
      title: `Publish ${policy.title}?`,
      confirmLabel: "Publish",
      body: publishLine(policy),
    };
  }
  if (act === "withdraw") {
    return {
      title: `Withdraw ${policy.title}?`,
      confirmLabel: "Withdraw",
      body: "It leaves the handbook and nobody is asked for it again. Who accepted it is kept.",
    };
  }
  return {
    title: `Bring back ${policy.title}?`,
    confirmLabel: "Bring back",
    body: policy.requiresAcknowledgement
      ? "It goes back in the handbook. Anybody who had not accepted it is asked again."
      : "It goes back in the handbook.",
  };
}

const versionLine = (
  policy: { version: number; publishedAt: string | null },
  timeZone: string,
): string =>
  policy.publishedAt
    ? `Version ${String(policy.version)}, published ${formatDateShort(policy.publishedAt, timeZone)}`
    : "Draft, not published";

function Sections({ children }: { children: React.ReactNode }) {
  return (
    <ul className="divide-y divide-line border-y border-line">{children}</ul>
  );
}

/** One section: its name opens it, and what is said about it is on the right. */
function Section({
  title,
  subtitle,
  onOpen,
  children,
}: {
  title: string;
  subtitle?: string | undefined;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-body-sm">
      <button
        type="button"
        onClick={onOpen}
        className="group min-w-0 flex-1 basis-60 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
      >
        <span className="block font-medium text-ink underline-offset-4 group-hover:underline">
          {title}
        </span>
        {subtitle && <span className="block text-muted">{subtitle}</span>}
      </button>
      <span className="flex items-center justify-between gap-4 max-sm:w-full">
        {children}
      </span>
    </li>
  );
}

/** How it stands, for whoever runs the handbook. */
function Standing({ policy }: { policy: ApiPolicy }) {
  if (policy.archived) return <StatusLine tone="quiet">Withdrawn</StatusLine>;
  if (!policy.published) return <StatusLine tone="quiet">Draft</StatusLine>;
  /* Only where there was somebody to ask. A section that is there to read is
     "fully accepted" by construction, and saying so would read as an achievement
     rather than a category. */
  if (!policy.requiresAcknowledgement)
    return <span className="text-muted">To read</span>;
  if (policy.fullyAccepted)
    return <StatusLine tone="good">Everybody accepted</StatusLine>;
  return (
    <StatusLine tone={policy.outstandingCount > 0 ? "waiting" : "quiet"}>
      {acceptanceLabel(policy)}
    </StatusLine>
  );
}

/** And for everybody else, only their own. */
function MyStanding({
  acceptedAt,
  timeZone,
}: {
  acceptedAt: string | undefined;
  timeZone: string;
}) {
  return acceptedAt ? (
    <span className="tabular text-muted">
      You accepted it {formatDateShort(acceptedAt, timeZone)}
    </span>
  ) : null;
}
