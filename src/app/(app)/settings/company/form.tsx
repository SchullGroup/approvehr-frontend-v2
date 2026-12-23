"use client";

import {
  Button,
  Fact,
  Facts,
  ListSkeleton,
  LoadState,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { NoAccess } from "@/components/portal/require-permission";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useOpened } from "@/components/payroll/use-opened";
import { usePermissions } from "@/lib/permissions";
import { useSession } from "@/lib/store/session";
import {
  useCompanySettings,
  useLiveCompanyProfile,
  type CompanyProfile,
} from "@/lib/store/company";
import { CompanyDialog, type CompanyField } from "./company-dialog";
import { CompanyLogo } from "./logo-card";

/**
 * Company profile: what is on record about the company, read first and changed
 * in one pop-up.
 *
 * ## The permission gate sits above the hooks
 *
 * The same reason `AuditScreen` and `WebhooksScreen` split their check into a
 * separate component: checking `MANAGE_SETTINGS` inside the page and returning
 * early would still run every hook below it first.
 */
export function CompanyProfileForm() {
  const { can, loading } = usePermissions();

  if (loading || !can("MANAGE_SETTINGS")) {
    return (
      <>
        <PageHeader
          title="Company profile"
          breadcrumb={[{ href: "/settings", label: "Settings" }]}
        />
        <PageBody>
          {loading ? (
            <ListSkeleton />
          ) : (
            <NoAccess
              title="You cannot change the company profile"
              what="Changing the company's registered details"
              permission="MANAGE_SETTINGS"
            />
          )}
        </PageBody>
      </>
    );
  }

  return <Profile />;
}

const LABELS: readonly [CompanyField, string][] = [
  ["legalName", "Registered name"],
  ["tradingName", "Trading name"],
  ["rcNumber", "RC number"],
  ["tin", "Company TIN"],
  ["address", "Registered address"],
  ["city", "City"],
  ["state", "Tax state"],
  ["industry", "Industry"],
  ["timezone", "Timezone"],
];

function Profile() {
  const { settings, updateProfile } = useCompanySettings();
  /**
   * The company's real profile, when there is an API to ask. Shared with the
   * payslip masthead, so the two cannot disagree about the same company.
   */
  const live = useLiveCompanyProfile();
  const { isConnected } = useSession();
  const editing = useOpened<{ field: CompanyField | null }>();

  /* Connected, the organisation's own row; offline, the demo's. Never a blend:
     a made-up RC number on screen for half a second is one somebody can read
     and act on. */
  const profile: CompanyProfile = isConnected
    ? {
        legalName: live.profile?.legalName ?? "",
        tradingName: live.profile?.tradingName ?? "",
        rcNumber: live.profile?.rcNumber ?? "",
        tin: live.profile?.tin ?? "",
        industry: live.profile?.industry ?? "",
        address: live.profile?.addressLine ?? "",
        city: live.profile?.city ?? "",
        state: live.profile?.taxState ?? "",
        timezone: live.profile?.timezone ?? "",
        entities: (live.profile?.entities ?? []).map((entity) => ({
          id: entity.id,
          name: entity.name,
          rcNumber: entity.rcNumber ?? "",
          taxState: entity.taxState,
          address: entity.addressLine ?? "",
          isPrimary: entity.isPrimary,
        })),
      }
    : settings.profile;
  const known = !isConnected || live.profile !== null;
  const edit = (field: CompanyField | null) => editing.show({ field });

  return (
    <>
      <PageHeader
        title="Company profile"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        action={
          known ? (
            <Button variant="outline" onClick={() => edit(null)}>
              Edit
            </Button>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-10">
        <LoadState
          loading={!known && !live.error}
          error={live.error}
          subject="the company profile"
          onRetry={live.reload}
          hasData={known}
        >
          <div className="max-w-3xl">
            <Facts>
              <Fact label="Logo">
                <CompanyLogo />
              </Fact>
              {LABELS.map(([field, label]) => (
                <Fact key={field} label={label}>
                  {profile[field] || (
                    <button
                      type="button"
                      onClick={() => edit(field)}
                      aria-label={`Add the ${label.replace(/^[A-Z](?=[a-z])/, (first) => first.toLowerCase())}`}
                      className="font-medium text-accent-text underline-offset-4 hover:underline"
                    >
                      Add
                    </button>
                  )}
                </Fact>
              ))}
            </Facts>
          </div>

          {/* One entity is the company itself, and says nothing the list above
              does not. */}
          {profile.entities.length > 1 && (
            <LedgerSection title="Legal entities">
              <TableWrap caption="The company's legal entities">
                <THead>
                  <TH>Entity</TH>
                  <TH className="max-sm:hidden">RC number</TH>
                  <TH>Tax state</TH>
                  <TH className="max-sm:hidden">Address</TH>
                </THead>
                <TBody>
                  {profile.entities.map((entity) => (
                    <TR key={entity.id}>
                      <TDPrimary
                        title={entity.name}
                        subtitle={entity.isPrimary ? "Main entity" : undefined}
                      />
                      <TD className="tabular max-sm:hidden">
                        {entity.rcNumber}
                      </TD>
                      <TD>{entity.taxState}</TD>
                      <TD className="text-muted max-sm:hidden">
                        {entity.address}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            </LedgerSection>
          )}
        </LoadState>
      </PageBody>

      {editing.about && (
        <CompanyDialog
          key={editing.key}
          open={editing.open}
          profile={profile}
          focus={editing.about.field}
          onSaveLocal={isConnected ? null : updateProfile}
          onSaved={live.reload}
          onClose={editing.close}
        />
      )}
    </>
  );
}
