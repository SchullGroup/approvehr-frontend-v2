import { MODULE_FEATURE_KEYS, type FeatureKey } from "@/lib/api/setup";
import type { SetupFacts } from "@/lib/store/setup-checklist";
import type { SettingAnswer } from "./setting-rows";

/**
 * What each settings page is set to, in a few words, for the list on the
 * Settings page.
 *
 * Only from what that page has already read: the one setup request, the switches
 * the menu is drawn from, and this browser's own choices. A page that would need
 * a request of its own says nothing here, and so does one whose answer could not
 * be read: a wrong answer beside a name is worse than none.
 */

const many = (count: number, one: string, more: string): string =>
  `${count.toLocaleString("en-NG")} ${count === 1 ? one : more}`;

function company(facts: SetupFacts, name: string | null): SettingAnswer | null {
  const { rcNumber, addressLine, taxState } = facts.company;
  const missing = [
    rcNumber ? null : "an RC number",
    addressLine ? null : "an address",
    taxState ? null : "a tax state",
  ].filter((item): item is string => item !== null);
  if (missing.length > 0)
    return {
      text:
        missing.length === 1
          ? `Needs ${missing[0]}`
          : `${String(missing.length)} details missing`,
      waiting: true,
    };
  return name ? { text: name } : null;
}

function leave({ types, holidays, year }: SetupFacts["leave"]): SettingAnswer {
  if (types === 0) return { text: "No leave types yet", waiting: true };
  const said = many(types, "leave type", "leave types");
  return holidays === 0
    ? { text: `No holidays for ${String(year)} yet`, waiting: true }
    : { text: `${said}, ${many(holidays, "holiday", "holidays")}` };
}

function bank(pay: SetupFacts["pay"]): SettingAnswer | null {
  /* Null is "could not be asked", which is not "none". */
  if (pay.bankAccounts === null || pay.hasPrimaryBankAccount === null)
    return null;
  if (pay.bankAccounts === 0) return { text: "None yet", waiting: true };
  if (!pay.hasPrimaryBankAccount)
    return { text: "No salary account chosen", waiting: true };
  return { text: many(pay.bankAccounts, "account", "accounts") };
}

function access(facts: SetupFacts["access"]): SettingAnswer {
  const { roles, canApprovePayroll, usersWithoutRole, unlinkedAccounts } =
    facts;
  if (roles === 0) return { text: "No roles yet", waiting: true };
  if (canApprovePayroll === 0)
    return { text: "Nobody can approve payroll", waiting: true };
  if (usersWithoutRole > 0)
    return {
      text: `${many(usersWithoutRole, "account has", "accounts have")} no role`,
      waiting: true,
    };
  if (unlinkedAccounts > 0)
    return {
      text: `${many(unlinkedAccounts, "account", "accounts")} to link`,
      waiting: true,
    };
  return { text: many(roles, "role", "roles") };
}

/** Answers that come from the one setup request, so they arrive together. */
export function setupAnswers(
  facts: SetupFacts,
  companyName: string | null,
): Record<string, SettingAnswer | null> {
  const { total } = facts.locations;
  return {
    "/settings/company": company(facts, companyName),
    "/settings/locations":
      total === 0
        ? { text: "None yet", waiting: true }
        : { text: many(total, "location", "locations") },
    "/settings/leave": leave(facts.leave),
    "/payroll/pay-setup": facts.pay.settings
      ? null
      : { text: "Not set up", waiting: true },
    "/settings/bank-accounts": bank(facts.pay),
    "/settings/roles": access(facts.access),
  };
}

/** The addresses above, so a row can keep its place while they are read. */
export const SETUP_ANSWERED: ReadonlySet<string> = new Set([
  "/settings/company",
  "/settings/locations",
  "/settings/leave",
  "/settings/bank-accounts",
  "/settings/roles",
]);

export function featuresAnswer(
  flags: Partial<Record<FeatureKey, boolean>>,
): SettingAnswer {
  const on = MODULE_FEATURE_KEYS.filter((key) => flags[key]).length;
  return {
    text:
      on === MODULE_FEATURE_KEYS.length
        ? "All on"
        : on === 0
          ? "All off"
          : `${String(on)} of ${String(MODULE_FEATURE_KEYS.length)} on`,
  };
}
