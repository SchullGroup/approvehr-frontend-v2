"use client";

import { sourceNote } from "@/lib/demo";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Star,
} from "lucide-react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  ListSkeleton,
  LoadState,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import type { ApiBankAccount } from "@/lib/api/payments";
import { usePermissions } from "@/lib/permissions";
import { useBankAccounts } from "@/lib/store/payments";
import { useStepUp } from "@/components/portal/step-up";
import { paymentsApi } from "@/lib/api/payments";
import { refusalText } from "../setting-rows";
import { AccountForm } from "./account-form";

/**
 * The company's own bank accounts — where salary money leaves from.
 *
 * ## Exactly one primary, always
 *
 * Setting a new one **demotes** the old one in the same breath. There is never a
 * moment with two, and there is no way to turn the primary flag off: a company
 * with accounts but no primary cannot build a payment batch, and a screen that
 * quietly leaves them there is a support call. So the control is "Salaries come
 * from here" on another account, not a switch on this one.
 *
 * ## Nothing is deleted
 *
 * Archiving hides an account. Past payment batches still point at it and have to
 * keep resolving, which is why the API has no delete and this screen has no
 * delete button.
 *
 * ## The refusals are the feature
 *
 * Changing an account number or switching an account off while a batch that has
 * not gone out still points at it is refused by name — that is the exact shape a
 * payroll diversion takes. The messages come from the API and are shown as they
 * are written; they name the batches.
 */
export function BankAccountsScreen() {
  const { can, loading } = usePermissions();
  /* Wherever this was reached from (the payroll run's own checks link here with
     it) beats always landing back on the generic Settings page when that is not
     where the visit started. */
  const from = useSearchParams().get("from");

  if (loading || !can("MANAGE_SETTINGS")) {
    return (
      <>
        <PageHeader title="Bank accounts" />
        <PageBody>
          {loading ? (
            <ListSkeleton />
          ) : (
            <EmptyState
              plain
              title="Bank accounts are not part of your access"
              description="Ask whoever manages settings if you need it."
              action={
                <ButtonLink href={from ?? "/settings"} variant="outline">
                  {from ? "Back" : "Back to Settings"}
                </ButtonLink>
              }
            />
          )}
        </PageBody>
      </>
    );
  }
  return <Accounts from={from} />;
}

function Accounts({ from }: { from: string | null }) {
  const [showArchived, setShowArchived] = useState(false);
  const accounts = useBankAccounts(showArchived);
  const stepUp = useStepUp();

  /* `null` is the add form; an account is the edit form for it. */
  const form = useOpened<{ account: ApiBankAccount | null }>();
  const promoting = useOpened<ApiBankAccount>();
  const archiving = useOpened<ApiBankAccount>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /** Every change reports its own failure, in the API's own words. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      return true;
    } catch (caught) {
      setRefused(refusalText(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }

  /* `ApiError.code`, the API's own word for it, and not a status match: a 403
     here is a code being asked for or a permission refusal, and they are
     different situations. */
  const needsCode =
    accounts.error instanceof ApiError &&
    accounts.error.code === "step_up_required";
  const rows = accounts.accounts;
  const primary = rows.find((account) => account.isPrimary);
  const first = rows.find((account) => account.active && !account.archived);

  const askForCode = async () => {
    try {
      await stepUp.run(() => paymentsApi.accounts(showArchived), {
        action: "BANK_DETAILS",
      });
      /* The grant is what the retry needed, not the payload: the store owns this
         data and asks for it again itself. */
      accounts.reload();
    } catch {
      /* Cancelled, or the code was never verified. The line saying what stands
         in the way is still on screen. */
    }
  };

  return (
    <>
      <PageHeader
        title="Bank accounts"
        breadcrumb={[
          from
            ? { href: from, label: "Payroll" }
            : { href: "/settings", label: "Settings" },
        ]}
        {...(sourceNote(accounts.live)
          ? { subline: sourceNote(accounts.live) }
          : {})}
        /* No "Add an account" here. Opening a wallet writes the account salaries
           are drawn on, so an Add beside a list the system fills in is an
           invitation to type a second copy. The empty list keeps it. */
        action={
          <RowActions
            label="More for bank accounts"
            items={[
              {
                label: showArchived
                  ? "Hide archived accounts"
                  : "Show archived accounts",
                icon: showArchived ? (
                  <EyeOff aria-hidden="true" />
                ) : (
                  <Eye aria-hidden="true" />
                ),
                onSelect: () => setShowArchived((was) => !was),
              },
            ]}
          />
        }
      />

      <PageBody className="flex flex-col gap-4">
        {refused && !promoting.open && !archiving.open && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}

        {/* A code being asked for is not a failure, and must not be dressed as
            one: nothing is known about how many accounts there are. Turning the
            requirement off stays offered, because somebody with no way to
            receive a code needs the other door. */}
        {needsCode ? (
          <div className="flex flex-col items-start gap-3 text-body-sm text-muted">
            <p>
              Your company asks for a code before bank details are shown. If
              nobody can receive one, change that in{" "}
              <TextLink href="/settings/security">Sign-in security</TextLink>.
            </p>
            <Button variant="accent" onClick={() => void askForCode()}>
              Enter a code
            </Button>
          </div>
        ) : (
          <LoadState
            loading={accounts.loading}
            error={accounts.error}
            subject="the accounts"
            onRetry={accounts.reload}
            hasData={rows.length > 0}
            skeleton="table"
          >
            {rows.length === 0 ? (
              <EmptyState
                title="No bank accounts yet"
                description="Add the account salaries are paid from."
                /* Kept, deliberately, and this is the one place it survives:
                   until a wallet is open there is no other way to get an account
                   in, and nobody can be paid without one. */
                action={
                  <Button
                    variant="accent"
                    onClick={() => form.show({ account: null })}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Add an account
                  </Button>
                }
              />
            ) : (
              <>
                {!primary && first && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
                    No account is set for salaries to come from.
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setRefused(null);
                        promoting.show(first);
                      }}
                    >
                      Use {first.bankName}
                    </Button>
                  </p>
                )}
                <TableWrap caption="The company's bank accounts">
                  <THead>
                    <TH>Bank</TH>
                    <TH className="max-sm:hidden">Name on the account</TH>
                    <TH>Number</TH>
                    <TH className="max-sm:hidden">Used for</TH>
                    <TH align="right">
                      <span className="sr-only">Actions</span>
                    </TH>
                  </THead>
                  <TBody>
                    {rows.map((account) => {
                      const edit = () => form.show({ account });
                      const opens = !account.archived;
                      return (
                        <TR
                          key={account.id}
                          {...(opens
                            ? { interactive: true, onClick: rowClick(edit) }
                            : {})}
                        >
                          <TDPrimary
                            title={
                              opens ? (
                                <button
                                  type="button"
                                  onClick={edit}
                                  className="text-left font-medium text-ink underline-offset-4 hover:underline"
                                >
                                  {account.bankName}
                                </button>
                              ) : (
                                account.bankName
                              )
                            }
                            subtitle={
                              <>
                                {account.accountType}
                                <span className="mt-1 block sm:hidden">
                                  <UsedFor account={account} />
                                </span>
                              </>
                            }
                          />
                          <TD className="max-sm:hidden">
                            {account.accountName}
                          </TD>
                          <TD className="tabular">
                            {account.accountNumberMasked}
                          </TD>
                          <TD className="max-sm:hidden">
                            <UsedFor account={account} />
                          </TD>
                          <TD align="right" className="w-px">
                            {/* An archived account has no actions: nothing brings
                                one back, it stays so past payments keep
                                resolving. */}
                            <RowActions
                              label={`More for ${account.bankName} ${account.accountNumberMasked}`}
                              disabled={busy}
                              items={[
                                {
                                  label: "Pay salaries from this account",
                                  icon: <Star aria-hidden="true" />,
                                  available:
                                    opens &&
                                    !account.isPrimary &&
                                    account.active,
                                  onSelect: () => {
                                    setRefused(null);
                                    promoting.show(account);
                                  },
                                },
                                {
                                  label: "Edit",
                                  icon: <Pencil aria-hidden="true" />,
                                  available: opens,
                                  onSelect: edit,
                                },
                                {
                                  label: "Switch on",
                                  icon: <RotateCcw aria-hidden="true" />,
                                  available: opens && !account.active,
                                  onSelect: () =>
                                    void run(() =>
                                      accounts.update(account.id, {
                                        active: true,
                                      }),
                                    ),
                                },
                                {
                                  label: "Archive",
                                  icon: <Archive aria-hidden="true" />,
                                  tone: "danger",
                                  /* Archiving the salary account is refused
                                     while there is another to use instead, so it
                                     is not offered there: the way to do it is to
                                     pay salaries from another account first. */
                                  available:
                                    opens &&
                                    (!account.isPrimary ||
                                      accounts.counts.active === 1),
                                  onSelect: () => {
                                    setRefused(null);
                                    archiving.show(account);
                                  },
                                },
                              ]}
                            />
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </TableWrap>
              </>
            )}
          </LoadState>
        )}
      </PageBody>

      {stepUp.dialog}

      {form.about && (
        <AccountForm
          key={form.key}
          open={form.open}
          {...(form.about.account ? { account: form.about.account } : {})}
          hasPrimary={Boolean(primary)}
          onClose={form.close}
          onSave={async (body) => {
            const account = form.about?.account;
            await (account
              ? accounts.update(account.id, body)
              : accounts.create(body));
            form.close();
          }}
        />
      )}

      <ConfirmDialog
        open={promoting.open}
        onClose={promoting.close}
        loading={busy}
        notice={refused}
        tone="primary"
        title="Pay salaries from this account?"
        confirmLabel="Yes, pay from here"
        onConfirm={() => {
          const target = promoting.about;
          if (!target) return;
          void run(() => accounts.makePrimary(target.id)).then((ok) => {
            if (ok) promoting.close();
          });
        }}
        body={
          promoting.about && (
            <>
              New payments will come out of {promoting.about.bankName}{" "}
              {promoting.about.accountNumberMasked}
              {primary && primary.id !== promoting.about.id
                ? `, and no longer out of ${primary.bankName} ${primary.accountNumberMasked}`
                : ""}
              . Payments already built keep the account they were built with,
              and everybody who can release money is told.
            </>
          )
        }
      />

      <ConfirmDialog
        open={archiving.open}
        onClose={archiving.close}
        loading={busy}
        notice={refused}
        title={`Archive ${archiving.about?.bankName ?? ""} ${archiving.about?.accountNumberMasked ?? ""}?`}
        confirmLabel="Archive it"
        onConfirm={() => {
          const target = archiving.about;
          if (!target) return;
          void run(() => accounts.archive(target.id)).then((ok) => {
            if (ok) archiving.close();
          });
        }}
        body="It is hidden, not deleted, and it cannot be brought back. Past payments still point at it."
      />
    </>
  );
}

function UsedFor({ account }: { account: ApiBankAccount }) {
  if (account.archived) return <StatusLine tone="quiet">Archived</StatusLine>;
  if (!account.active)
    return <StatusLine tone="quiet">Switched off</StatusLine>;
  return account.isPrimary ? (
    <StatusLine tone="good">Salaries</StatusLine>
  ) : null;
}
