"use client";

import type { DirectoryPerson, Employee, RecordGap } from "@/lib/types";
import { request, requestPaged, tokens, type Paged } from "./client";

/**
 * Typed wrappers, one per endpoint.
 *
 * The shapes here are hand-written rather than generated. That is a deliberate
 * choice for now: the API is in the same head as this client, and a generator
 * would add a build step and a drift window for no benefit at this size. When
 * the surface stops moving weekly, generating from the zod schemas is the right
 * next step — the schemas already exist for it.
 *
 * ## Money
 *
 * The API speaks integer **kobo**. This file is the boundary where it becomes
 * naira for the frontend's existing domain types, and the only place that
 * conversion happens. Every API type below uses a `Kobo` suffix so a mistake is
 * visible: `grossMonthlyKobo` and `grossMonthly` cannot be confused at a glance.
 */

export const toNaira = (kobo: number): number => Math.round(kobo) / 100;
export const toKobo = (naira: number): number => Math.round(naira * 100);

/* --------------------------------------------------------------------- auth */

/** `/auth/me`'s billing block. Null or absent = show nothing (demo, older API, or a failed read). */
export type ApiBilling = {
  status: "TRIALING" | "ACTIVE" | "GRACE" | "LOCKED" | "CANCELLED";
  entitled: boolean;
  enforced: boolean;
  reason: "no_subscription" | "expired" | null;
  plan: { name: string; priceKobo: number | null } | null;
  modules: (
    | "CORE_HR"
    | "PAYROLL"
    | "TIME_AND_LEAVE"
    | "RECRUITMENT"
    | "PERFORMANCE"
    | "HELPDESK"
  )[];
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  graceEndsAt: string | null;
  lockedSince: string | null;
  cancelledAt: string | null;
  order: {
    /**
     * Optional because an API a deploy behind this frontend hands back the
     * same four fields with no `id` — see `pay-screen.tsx`'s latch, which is
     * the one reader that needs it and falls back when it is absent.
     */
    id?: string;
    planId: string;
    planName: string;
    months: number;
    amountKobo: number;
  } | null;
  /** Money received into the subscription account that nothing has been applied to yet (short, or unexpected). 0 when none. */
  unappliedKobo: number;
};

export type ApiUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  organizationId: string;
  /**
   * The company this account belongs to, by name.
   *
   * Optional because only `GET /auth/me` returns it — sign-in and refresh hand
   * back the account alone. Every page load restores through `/auth/me`, so in
   * practice it is present; a screen reading it must still handle the gap by
   * showing **nothing** rather than a guess, which is the point of the field
   * existing at all. See `CompanySwitcher`.
   */
  organization?: {
    id: string;
    legalName: string;
    tradingName: string | null;
    /** IANA zone name. Every date on every screen is formatted in it. */
    timezone: string;
  };
  employeeId: string | null;
  permissions: string[];
  /**
   * The roles behind those permissions, by their human names.
   *
   * A permission set cannot be read back into a role — `VIEW_SALARIES` does not
   * say whether its holder is the owner or the payroll officer — so anything
   * that wants to state *which lens* somebody is looking through needs the name
   * rather than the set. `lib/roles.ts` is the only consumer.
   *
   * All three endpoints that hand back an account now agree on this shape:
   * sign-in, register and `/auth/me`. `/auth/me` used to nest it one level
   * deeper, as the join table does.
   *
   * Possibly empty. An account in no role is a state the API can describe, and
   * it is not the same as being an employee.
   */
  roles: { id: string; name: string }[];
  /**
   * `null` means genuinely unverified. `undefined` means an API a deploy
   * behind this frontend didn't send the field at all — `/auth/me` has
   * carried it for a while, `sign-in` and `register` are catching up. Treat
   * the two differently: see `useSession()`'s `emailVerified`, which follows
   * the same defaulting reasoning as `roles` above rather than assuming
   * `Boolean(undefined)` is a safe stand-in for "unverified".
   */
  emailVerifiedAt?: string | null;
  /**
   * When this person finished or skipped the guided tour, or `null`.
   *
   * Absence is what makes the tour appear, the same way
   * `OrgFeatures.setupCompletedAt` being null is what routes a new company
   * into setup. Per person rather than per company: a teammate invited six
   * months later has not seen it either.
   */
  tourDismissedAt: string | null;
  /**
   * The signed-in account's subscription state, or `null` for a demo account,
   * an API a deploy behind this frontend, or a billing read that failed.
   *
   * Only `GET /auth/me` returns it — sign-in, register and a token refresh
   * hand back the account alone, so it is `undefined` on those until the next
   * restore. See `ApiUser.organization` for the same reasoning.
   */
  billing?: ApiBilling | null;
};

/**
 * What a sign-in answers with.
 *
 * A **discriminated union**, mirroring the API's. A shape with optional tokens
 * would let a screen render a signed-in state from a response that granted
 * nothing, which is the one mistake this feature cannot survive.
 */
export type SignInOutcome =
  | { kind: "signed-in"; user: ApiUser }
  | {
      kind: "two-factor";
      challengeId: string;
      expiresAt: string;
      /** The code itself, where the server has no mail transport. */
      delivery: { token: string; expiresAt: string; note: string } | null;
      recoveryCodesLeft: number;
    };

export const auth = {
  async signIn(email: string, password: string): Promise<SignInOutcome> {
    const result = await request<
      | { accessToken: string; refreshToken: string; user: ApiUser }
      | {
          twoFactorRequired: true;
          challengeId: string;
          expiresAt: string;
          delivery: { token: string; expiresAt: string; note: string } | null;
          recoveryCodesLeft: number;
        }
    >("/auth/sign-in", {
      method: "POST",
      body: { email, password },
      anonymous: true,
    });

    /* No token is stored on the challenge arm, because there is none to store —
       the API mints nothing until the code is verified. */
    if ("twoFactorRequired" in result) {
      return {
        kind: "two-factor",
        challengeId: result.challengeId,
        expiresAt: result.expiresAt,
        delivery: result.delivery,
        recoveryCodesLeft: result.recoveryCodesLeft,
      };
    }

    tokens.set(result.accessToken, result.refreshToken);
    return { kind: "signed-in", user: result.user };
  },

  /** Finish a challenged sign-in, with the emailed code or a recovery code. */
  async completeTwoFactor(input: {
    challengeId: string;
    code?: string;
    recoveryCode?: string;
  }): Promise<ApiUser> {
    const result = await request<{
      accessToken: string;
      refreshToken: string;
      user: ApiUser;
    }>("/auth/two-factor", {
      method: "POST",
      body: input,
      anonymous: true,
    });
    tokens.set(result.accessToken, result.refreshToken);
    return result.user;
  },

  /** This account's own two-factor state. See `twoFactorStatus` on the API. */
  twoFactorStatus: () =>
    request<{
      enabled: boolean;
      enabledAt: string | null;
      recoveryCodesLeft: number;
      /** Whether an emailed code could actually arrive. */
      emailWorks: boolean;
    }>("/auth/two-factor"),

  /**
   * Turn it on. The recovery codes come back **once** and never again.
   *
   * The caller must show them and must not discard them silently — they are
   * ten live credentials and the only way in if the email never arrives.
   */
  enrolTwoFactor: (challengeId: string, code: string) =>
    /* `/enrol`, not `/two-factor` — that path is the sign-in completion, and
       mounting both on it made enrolment unreachable. A wrong code is a 401
       about the code, not the session (`codeCheck`, U10). */
    request<{ recoveryCodes: string[]; enabledAt: string }>(
      "/auth/two-factor/enrol",
      { method: "POST", body: { challengeId, code }, codeCheck: true },
    ),

  /**
   * Email the code that turning two-factor on asks for (U10). Two-factor stays
   * off until that code is typed, so somebody whose email does not arrive
   * cannot lock themselves out. 409 if it is already on.
   */
  sendTwoFactorEnrolCode: () =>
    request<{ challengeId: string; expiresAt: string; delivery: string }>(
      "/auth/two-factor/enrol/code",
      { method: "POST" },
    ),

  /**
   * Turn it off, with the account's own password, so a computer left unlocked
   * cannot do it in one press. A wrong password is a 401 about the password,
   * not the session (`codeCheck`).
   */
  disableTwoFactor: (password: string) =>
    request<{ enabled: false }>("/auth/two-factor", {
      method: "DELETE",
      body: { password },
      codeCheck: true,
    }),

  async signOut(): Promise<void> {
    const refreshToken = tokens.refresh();
    /* Told to the server so the session is revoked rather than merely
       forgotten. A token dropped from localStorage is still valid for 30 days. */
    if (refreshToken) {
      await request<void>("/auth/sign-out", {
        method: "POST",
        body: { refreshToken },
        anonymous: true,
      }).catch(() => {
        /* Already invalid, or offline. Clearing locally is what matters. */
      });
    }
    tokens.clear();
  },

  me: () =>
    request<
      ApiUser & {
        organization: {
          id: string;
          legalName: string;
          tradingName: string | null;
          /** IANA zone name. Every date on every screen is formatted in it. */
          timezone: string;
        };
      }
    >("/auth/me"),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>("/auth/change-password", {
      method: "POST",
      body: { currentPassword, newPassword },
    }),

  /** Finished or skipped — both count as shown. Idempotent on the API. */
  dismissTour: () =>
    request<{ tourDismissedAt: string }>("/auth/tour/dismiss", {
      method: "POST",
    }),
};

/* ---------------------------------------------------------------- employees */

/**
 * What `POST /employees` says about the invitation it just tried, when the
 * request asked for one at all — `approvehr-api/src/modules/invites/on-join.ts#InviteOutcome`.
 *
 * Absent when the create did not ask to invite anybody, which is most
 * creates: a payroll record for somebody with no work email carries no
 * `invite`, and nothing here is worth a caller checking.
 *
 * Present and worth reading whenever it is: `sent === 0` alongside a present
 * `email` on the record means an invitation was attempted and did not go
 * out, and `failed`/`skippedEntirely` say why. A caller that discards this —
 * keeping only the created record — is the exact shape of bug this type
 * exists to stop: a screen that says "Added!" while nobody was actually
 * invited.
 */
export type ApiCreateInviteOutcome = {
  sent: number;
  noEmail: number;
  alreadyHadLogin: number;
  failed: { name: string; reason: string }[];
  skippedEntirely?: string;
};

/**
 * What `GET /employees` answers a caller **without** `EDIT_RECORDS`: who
 * somebody is and where they sit (`serializeLookup` in the API), and the one
 * pay figure for a caller holding `VIEW_SALARIES`. No staff number, email,
 * phone, status or payroll readiness — those are HR administration, and are
 * *absent* here rather than null.
 *
 * `departmentId` and `managerId` are optional only because an API that
 * predates them sends neither; the current one always sends both.
 */
export type ApiEmployeeLookup = {
  id: string;
  fullName: string;
  jobTitle: string;
  department: string | null;
  departmentId?: string | null;
  managerId?: string | null;
  grossMonthlyKobo?: number | null;
  /** For somebody paid by the day. Absent from an older API. */
  dailyRateKobo?: number | null;
};

export type ApiEmployee = {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  middleName: string | null;
  fullName: string;
  email: string | null;
  /** Absent from an API that predates it (U16). */
  personalEmail?: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  /** Absent from an API that predates it. */
  maritalStatus?: string | null;
  jobTitle: string;
  departmentId: string | null;
  department: string | null;
  managerId: string | null;
  managerName: string | null;
  workLocationId: string | null;
  workLocation: string | null;
  employmentType: string;
  status: string;
  startDate: string;
  endDate: string | null;
  /**
   * The pay band this role sits in, or null on nobody. Never used to derive
   * `grossMonthlyKobo` — the two are independent figures, set independently,
   * so two people on the same grade can be paid differently.
   */
  salaryGradeId: string | null;
  salaryGrade: { id: string; code: string; name: string } | null;
  /** Whether a payroll run should open this person's PAYE editable by
   *  default. See `Employee.payeManualOverride`. */
  payeManualOverride: boolean;
  /**
   * Whether this record is entitled to a login at all. Most staff are not —
   * this is a payroll and HR record first, and a portal account is opt-in,
   * granted by an invitation (`@/lib/api/invites`). `true` does not mean an
   * account exists yet: it can mean invited-and-not-accepted just as well as
   * signed-in-for-years. There is no field on this type for which of those it
   * is — ask `GET /invites` for the pending half.
   */
  canLogin: boolean;
  /**
   * Never paid through payroll, set by hand on the record. Optional because an API that predates it
   * does not send it, and absent reads as paid. See `Employee.notOnPayroll`.
   */
  notOnPayroll?: boolean;
  notOnPayrollReason?: string | null;
  /** Not a member of staff. See `Employee.notStaff`. */
  notStaff?: boolean;
  /** Null where nobody has agreed a figure. Never rendered as ₦0.00. */
  grossMonthlyKobo: number | null;
  /** What a day pays, for somebody paid by the day. Absent from an older API. */
  dailyRateKobo?: number | null;
  /**
   * Present only from the directory list, where the real fields below are
   * redacted (see `serializeDirectory` in the API). Whether each is on file,
   * never what it is. Absent (not `false`) from a single-record read, where
   * the real fields answer the same question directly.
   */
  hasBankAccount?: boolean;
  hasPensionPin?: boolean;
  hasTin?: boolean;
  bankName: string | null;
  bankAccount: string | null;
  addressLine: string | null;
  nin: string | null;
  stateOfOrigin: string | null;
  lgaOfOrigin: string | null;
  religion: string | null;
  pensionPin: string | null;
  pensionProvider: string | null;
  pensionExempt?: boolean;
  taxState: string;
  tin: string | null;
  nhfNumber: string | null;
  /** Member ID on the HMO card. Absent from an API that predates the field. */
  hmoNumber?: string | null;
  /** Integer kobo, or null for undeclared. See `Employee.annualRentKobo`. */
  annualRentKobo: number | null;
  rentDeclaredAt: string | null;
  nextOfKin: {
    name: string;
    relationship: string | null;
    phone: string | null;
  } | null;
  avatarUrl: string | null;
  archived: boolean;
  missingForPayroll: string[];
  payrollReady: boolean;
  /** Every gap with how much it matters. Absent from an API that predates it. */
  payrollGaps?: RecordGap[];

  /**
   * Whether they can sign in, and where their invitation has got to.
   *
   * The feedback asks for exactly this on the record — *"invitation status
   * (Sent / Accepted / In Progress / Expired)"* — and nothing in the product
   * could say it: the invite existed, the token existed, and no screen read
   * either, so an invitation sent six weeks ago and one sent this morning were
   * indistinguishable.
   *
   * `SENT` is the feedback's "In Progress", named after what is true — the mail
   * has gone — rather than after a guess about what the recipient is doing.
   * `EXPIRED` is the state somebody has to act on and the reason a resend
   * exists.
   *
   * Derived by the API from the account and its token, never stored, so it
   * cannot go stale the moment somebody accepts.
   */
  access: {
    state: "NONE" | "SENT" | "EXPIRED" | "ACCEPTED" | "DISABLED";
    /** When the live invitation runs out. Null unless `SENT`. */
    expiresAt: string | null;
    /** The roles the account actually holds. */
    roles: string[];
  };
};

/** One personal detail, by API field name and label. */
export type ApiDetailField = { field: string; label: string };

/** Mirrors `mineRequired`: what the company requires, and what of it is still blank. */
export type ApiMyRequired = {
  required: ApiDetailField[];
  /** Blank and not waiting on HR's approval. */
  missing: ApiDetailField[];
};

/** Mirrors `overview` in `employees/required-details.ts`. */
export type ApiRequiredOverview = {
  required: ApiDetailField[];
  /** Every detail HR may require. */
  options: ApiDetailField[];
  /** Current staff with at least one required detail blank. Names only. */
  outstanding: {
    employeeId: string;
    name: string;
    employeeNo: string;
    missing: ApiDetailField[];
  }[];
  /** Current staff in all. */
  staff: number;
};

export type EmployeeListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
  departmentId?: string;
  /** Which site or branch. */
  workLocationId?: string;
  status?: string;
  employmentType?: string;
  /** Widens the set to include archived records. */
  includeArchived?: boolean;
  /** Narrows it to *only* the archived ones. A different question. */
  archivedOnly?: boolean;
  /** Only the records marked as not a member of staff, which every other list leaves out. */
  notStaff?: boolean;
  /**
   * Completeness. Three states, not two.
   *
   * `true` — only records payroll cannot file. `false` **with**
   * `payrollReady: true` — only the ready ones. Omitted — do not filter on it.
   * A bare `false` reads as omitted on the wire, which is why readiness needs
   * its own flag rather than being the other half of this one.
   */
  payrollBlocked?: boolean;
  payrollReady?: boolean;
  sort?: string;
  order?: "asc" | "desc";
};

export type ApiOrgNode = {
  id: string;
  employeeNo: string;
  name: string;
  jobTitle: string;
  department: string | null;
  workLocation: string | null;
  status: string;
  reports: ApiOrgNode[];
  /** Everybody below them at any depth, not only their direct reports. */
  totalBelow: number;
};

export type ApiOrgChart = {
  roots: ApiOrgNode[];
  covered: number;
  /** People whose reporting line loops. Rendered as roots and named, never dropped. */
  detached: { id: string; name: string }[];
};

/**
 * The directory's header counts, from the API, under the caller's own filter.
 *
 * `total`, `departments` and `grossMonthlyKobo` follow the filter;
 * `archived` and `payrollBlocked` are whole-company counts, because they sit on
 * the view switcher and have to say how many rows are behind the tab you are
 * not looking at. `payrollBlockedInFilter` is the one for the stat card.
 */
export type EmployeeSummary = {
  total: number;
  /**
   * Of `total`, how many are paid through payroll and how many are not. `total` is the rows the
   * table pages through and keeps counting everybody; a headline "Employees" reads `onPayroll`.
   * Optional because an API that predates the flag does not send them.
   */
  onPayroll?: number;
  notOnPayroll?: number;
  /** Records marked as not a member of staff, in no other figure here. */
  notStaff?: number;
  archived: number;
  payrollBlocked: number;
  payrollBlockedInFilter: number;
  departments: number;
  /** Integer kobo, summed in the database. */
  grossMonthlyKobo: number;
  byStatus: Record<string, number>;
};

/**
 * `EmployeeListParams` as a query string the API will accept.
 *
 * The booleans have to go over the wire as `"true"` / `"false"` strings because
 * zod's `enum(["true","false"])` is what parses them — and `payrollBlocked`
 * needs its `false` sent explicitly, since it is the half of a three-state
 * filter that means "only the ready ones". Dropping a false here would silently
 * turn "show me who is ready" into "show me everybody".
 */
/**
 * The directory filter, as query parameters.
 *
 * Exported so the staff export sends **this** object rather than building its
 * own. Two serialisations of one filter is how a downloaded file comes to cover
 * a different set of people than the table it was downloaded from, and the file
 * is the copy that gets emailed.
 */
export function employeeQuery(params: EmployeeListParams) {
  return {
    ...params,
    includeArchived: params.includeArchived ? "true" : undefined,
    archivedOnly: params.archivedOnly ? "true" : undefined,
    notStaff: params.notStaff ? "true" : undefined,
    payrollBlocked:
      params.payrollBlocked === undefined
        ? undefined
        : params.payrollBlocked
          ? "true"
          : "false",
    payrollReady: params.payrollReady ? "true" : undefined,
  };
}

/** A detail somebody asked to change, waiting on payroll. */
export type ApiPendingChange = {
  id: string;
  field: string;
  /** "Account number". The API's wording, so the two cannot drift. */
  label: string;
  /** "••••4471 → ••••5566". Already masked server-side. */
  summary: string;
  requestedAt: string;
};

export type ApiSelfUpdateOutcome = {
  /** Written to the record just now. */
  applied: string[];
  /** Now waiting on somebody. */
  pending: { id: string; field: string; label: string }[];
  /** Sent, but nobody's to change from here — each with who can. */
  refused: { field: string; reason: string }[];
};

/**
 * Whether a row from `GET /employees` is the full directory row or the
 * lookup row. Every full row carries `status`; a lookup row never does.
 */
export function isFullEmployeeRow(
  row: ApiEmployee | ApiEmployeeLookup,
): row is ApiEmployee {
  return "status" in row && typeof row.status === "string";
}

export const employees = {
  /**
   * The directory. **Two shapes, by who is asking**: the full row for a
   * caller with `EDIT_RECORDS`, `ApiEmployeeLookup` for everybody else. Narrow
   * with `isFullEmployeeRow` before reading anything that is not on both.
   */
  list: (params: EmployeeListParams = {}, signal?: AbortSignal) =>
    requestPaged<ApiEmployee | ApiEmployeeLookup>("/employees", {
      query: employeeQuery(params),
      ...(signal ? { signal } : {}),
    }),

  /**
   * The header counts, sent the **same** params as the list.
   *
   * Deliberately the same object: the numbers above a filtered table have to be
   * numbers of that filter, and the only way to guarantee they agree is to ask
   * one question twice rather than two questions once.
   */
  summary: (params: EmployeeListParams = {}, signal?: AbortSignal) =>
    request<EmployeeSummary>("/employees/summary", {
      query: employeeQuery(params),
      ...(signal ? { signal } : {}),
    }),

  /**
   * The reporting line, as a tree.
   *
   * Assembled on the API rather than walked here — a second implementation is
   * how two screens come to disagree about who somebody reports to, and it is
   * one request rather than one per level. **No salary is in this payload at
   * any permission**; a caller wanting pay asks the directory, which withholds
   * it properly.
   */
  orgChart: (signal?: AbortSignal) =>
    request<ApiOrgChart>("/employees/org-chart", {
      ...(signal ? { signal } : {}),
    }),

  get: (id: string, signal?: AbortSignal) =>
    request<ApiEmployee>(`/employees/${id}`, { ...(signal ? { signal } : {}) }),

  /**
   * Move several people into a department or an office at once.
   *
   * One request, not one per person: two hundred `PATCH`es is two hundred round
   * trips and a partial state if the twelfth fails — the lesson
   * `payroll/adjustments` already paid for.
   *
   * The result counts what actually **moved**, which is not the number of ids
   * sent: somebody already in that department is not a move, and the sentence
   * under the button has to be true of what happened.
   */
  bulkAssign: (input: {
    employeeIds: string[];
    departmentId?: string | null;
    workLocationId?: string | null;
  }) =>
    request<{ requested: number; moved: number; alreadyThere: number }>(
      "/employees/bulk-assign",
      { method: "POST", body: input },
    ),

  /** Put people in or out of the pension scheme. `exempt: true` takes them out. */
  bulkPensionScheme: (input: { employeeIds: string[]; exempt: boolean }) =>
    request<{ requested: number; changed: number; unchanged: number }>(
      "/employees/bulk-pension-scheme",
      { method: "POST", body: input },
    ),

  /**
   * `invited` rides on the same object as the created record — see
   * `ApiCreateInviteOutcome` for why a caller must not discard it the way
   * `toEmployee` alone would.
   */
  create: (body: Record<string, unknown>) =>
    request<ApiEmployee & { invited?: ApiCreateInviteOutcome }>("/employees", {
      method: "POST",
      body,
    }),

  update: (id: string, body: Record<string, unknown>) =>
    request<ApiEmployee & { invited?: ApiCreateInviteOutcome }>(
      `/employees/${id}`,
      { method: "PATCH", body },
    ),

  /**
   * The caller's own record, changed by them.
   *
   * Separate from `update` and deliberately so: that one takes an id and can
   * change anybody's salary, this one takes no id and can change only what
   * `self-service.ts` on the API lists. The response is a three-way outcome
   * rather than the employee, because that is what happened — some fields
   * landed, some are waiting on payroll, and some were never the caller's to
   * send. Returning the record alone would show the bank account unchanged
   * with nothing to say why.
   */
  updateMine: (body: Record<string, unknown>) =>
    request<ApiSelfUpdateOutcome>("/employees/me", { method: "PATCH", body }),

  /** The details the caller's company requires, and which they still owe. */
  myRequired: (signal?: AbortSignal) =>
    request<ApiMyRequired>("/employees/me/required", {
      ...(signal ? { signal } : {}),
    }),

  /** For HR: what is required, what can be, and who still has gaps. */
  requiredDetails: (signal?: AbortSignal) =>
    request<ApiRequiredOverview>("/employees/required-details", {
      ...(signal ? { signal } : {}),
    }),

  setRequiredDetails: (fields: string[]) =>
    request<ApiRequiredOverview>("/employees/required-details", {
      method: "PUT",
      body: { fields },
    }),

  /** What the caller has waiting on somebody. */
  myChanges: (signal?: AbortSignal) =>
    request<{ changes: ApiPendingChange[] }>("/employees/me/changes", {
      ...(signal ? { signal } : {}),
    }),

  archive: (id: string) =>
    request<ApiEmployee>(`/employees/${id}`, { method: "DELETE" }),

  restore: (id: string) =>
    request<ApiEmployee>(`/employees/${id}/restore`, { method: "POST" }),

  history: (id: string) =>
    requestPaged<{
      id: string;
      action: string;
      at: string;
      by: string;
      diff: unknown;
    }>(`/employees/${id}/history`),

  /**
   * Probations ending, and the people who have one with no date on it.
   *
   * Both halves in one call because they are one question. `needsADate` is the
   * population this feature inherited rather than created — anybody imported
   * as "probation", which the importer maps onto `status: ONBOARDING` — and a
   * screen that showed the queue without them would repeat the defect the
   * feature exists to close.
   */
  probationDue: (signal?: AbortSignal) =>
    request<ApiProbationDue>("/employees/probation/due", {
      ...(signal ? { signal } : {}),
    }),

  employmentChanges: (id: string, signal?: AbortSignal) =>
    request<ApiEmploymentChange[]>(`/employees/${id}/employment-changes`, {
      ...(signal ? { signal } : {}),
    }),

  decideProbation: (id: string, body: ProbationDecisionBody) =>
    request<{ id: string; kind: string; effectiveOn: string }>(
      `/employees/${id}/probation-decision`,
      { method: "POST", body },
    ),

  /* ------------------------ promotions, transfers and pay changes --------- */

  /** Proposed, or agreed and not yet in effect. Never the applied ones. */
  employmentChangesInFlight: (signal?: AbortSignal) =>
    request<ApiEmploymentChangeRow[]>("/employees/employment-changes", {
      ...(signal ? { signal } : {}),
    }),

  proposeEmploymentChange: (body: EmploymentChangeBody) =>
    request<ApiEmploymentChangeDetail>("/employees/employment-changes", {
      method: "POST",
      body,
    }),

  decideEmploymentChange: (
    id: string,
    body: { approve: boolean; note?: string },
  ) =>
    request<ApiEmploymentChangeDetail>(
      `/employees/employment-changes/${id}/decision`,
      { method: "POST", body },
    ),

  cancelEmploymentChange: (id: string, note: string) =>
    request<ApiEmploymentChangeDetail>(
      `/employees/employment-changes/${id}/cancel`,
      { method: "POST", body: { note } },
    ),
};

export type ApiProbationRow = {
  employeeId: string;
  employeeNo: string;
  name: string;
  jobTitle: string;
  startDate: string;
  probationEndsAt: string;
  /** Negative once it is overdue, which is the state that matters most. */
  daysRemaining: number;
};

export type ApiProbationUndated = {
  employeeId: string;
  employeeNo: string;
  name: string;
  jobTitle: string;
  startDate: string;
  daysSinceStart: number;
};

export type ApiProbationDue = {
  due: ApiProbationRow[];
  needsADate: ApiProbationUndated[];
};

/**
 * Every kind of thing that has happened to somebody's employment.
 *
 * One union, not two, because there is one table and one timeline behind it.
 * The three probation members and the four change members differ in what
 * produced them and in nothing a reader cares about: each is a dated decision
 * with a before, an after and somebody's name on it.
 */
export type ApiEmploymentChangeKind =
  | "CONFIRMATION"
  | "PROBATION_EXTENDED"
  | "PROBATION_FAILED"
  | "PROMOTION"
  | "TRANSFER"
  | "GRADE_CHANGE"
  | "PAY_CHANGE";

/**
 * Where a change is in its life.
 *
 * `SCHEDULED` is the one worth reading the API's own docs about: it means
 * **agreed and not yet written**. A screen that renders it as done would be
 * claiming somebody's salary had moved a month before it does.
 */
export type ApiEmploymentChangeStatus =
  "PENDING_APPROVAL" | "SCHEDULED" | "APPLIED" | "REJECTED" | "CANCELLED";

/**
 * The fields a change moved, either side of it.
 *
 * Every member is optional and the absence is meaningful: a key that is not
 * here is a field this change did not touch, and `null` is a field moved to
 * nothing. Rendering the two the same way would turn "we did not change their
 * department" into "we removed them from their department".
 */
export type ApiFieldSnapshot = {
  jobTitle?: string | null;
  departmentId?: string | null;
  salaryGradeId?: string | null;
  /** Integer kobo, like every money figure on this API. */
  grossMonthlyKobo?: number | null;
  /** Paid by the day instead. Setting either one ends the other. */
  dailyRateKobo?: number | null;
  managerId?: string | null;
  workLocationId?: string | null;
};

export type ApiEmploymentChange = {
  id: string;
  kind: ApiEmploymentChangeKind;
  effectiveOn: string;
  decidedAt: string;
  decidedById: string | null;
  note: string | null;
  fromValue: ApiFieldSnapshot | null;
  toValue: ApiFieldSnapshot | null;
  /** The query this followed, as a note. Staff only, and absent on a server a deploy behind. */
  queryId?: string | null;
  queryReference?: string | null;
};

/** A row in the in-flight queue. Carries the person, so a list needs no join. */
export type ApiEmploymentChangeRow = {
  id: string;
  employeeId: string;
  employeeNo: string | null;
  name: string;
  jobTitle: string | null;
  kind: ApiEmploymentChangeKind;
  kindLabel: string;
  status: ApiEmploymentChangeStatus;
  effectiveOn: string;
  /**
   * Negative once the date has passed.
   *
   * A `SCHEDULED` row with a negative number means the sweep has not run, which
   * is worth being able to see rather than infer from two timestamps.
   */
  daysUntilEffective: number;
  requestedById: string | null;
  requestedAt: string;
  note: string | null;
  fromValue: ApiFieldSnapshot | null;
  toValue: ApiFieldSnapshot | null;
  /** The query this followed, as a note. Staff only, and absent on a server a deploy behind. */
  queryId?: string | null;
  queryReference?: string | null;
};

export type ApiEmploymentChangeDetail = ApiEmploymentChangeRow & {
  decidedById: string | null;
  decidedAt: string;
  /** Null until it is written. Never derived from `effectiveOn` — a sweep that
   *  was down applies late, and the row says so. */
  appliedAt: string | null;
  decisionNote: string | null;
};

export type EmploymentChangeBody = {
  employeeId: string;
  kind: "PROMOTION" | "TRANSFER" | "GRADE_CHANGE" | "PAY_CHANGE";
  /** When it takes effect, not when it was agreed. The API refuses the past. */
  effectiveOn: string;
  to: ApiFieldSnapshot;
  note: string;
  /** A note that this followed a query. The server refuses it for any change that moves pay. */
  queryId?: string;
};

export type ProbationDecisionBody =
  | { outcome: "confirm"; note?: string }
  | { outcome: "extend"; extendTo: string; note: string }
  | { outcome: "not_confirmed"; note: string };

/* -------------------------------------------------------------------- leave */

export type ApiLeaveType = {
  id: string;
  name: string;
  entitledDays: number;
  accrual: string;
  carryOverMax: number;
  carryOverExpiresMonths: number;
  requiresEvidence: boolean;
  minNoticeDays: number;
  isPaid: boolean;
};

export type ApiLeaveRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeJobTitle: string;
  leaveTypeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: "PENDING" | "APPROVED" | "DECLINED" | "CANCELLED";
  approverId: string | null;
  approverName: string | null;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
};

export type ApiBalance = {
  leaveTypeId: string;
  leaveType: string;
  year: number;
  entitled: number;
  taken: number;
  pending: number;
  remaining: number;
};

export const leave = {
  types: (signal?: AbortSignal) =>
    request<ApiLeaveType[]>("/leave/types", { ...(signal ? { signal } : {}) }),

  updateType: (id: string, body: Record<string, unknown>) =>
    request<{
      type: ApiLeaveType;
      overdrawn: { employeeId: string; name: string; remaining: number }[];
    }>(`/leave/types/${id}`, { method: "PATCH", body }),

  requests: (
    params: { employeeId?: string; status?: string; pageSize?: number } = {},
    signal?: AbortSignal,
  ) =>
    requestPaged<ApiLeaveRequest>("/leave/requests", {
      query: { pageSize: 200, ...params },
      ...(signal ? { signal } : {}),
    }),

  create: (body: {
    employeeId: string;
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    reason?: string;
  }) =>
    request<{ request: ApiLeaveRequest; warnings: string[] }>(
      "/leave/requests",
      {
        method: "POST",
        body,
      },
    ),

  decide: (id: string, decision: "approve" | "decline", note?: string) =>
    request<ApiLeaveRequest>(`/leave/requests/${id}/decide`, {
      method: "POST",
      body: { decision, ...(note ? { note } : {}) },
    }),

  reopen: (id: string) =>
    request<ApiLeaveRequest>(`/leave/requests/${id}/reopen`, {
      method: "POST",
    }),

  cancel: (id: string) =>
    request<ApiLeaveRequest>(`/leave/requests/${id}/cancel`, {
      method: "POST",
    }),

  balances: (employeeId: string, signal?: AbortSignal) =>
    request<ApiBalance[]>(`/leave/balances/${employeeId}`, {
      ...(signal ? { signal } : {}),
    }),
};

/* ---------------------------------------------------------------- approvals */

export type ApiApproval = {
  id: string;
  kind: string;
  subjectType: string;
  subjectId: string;
  title: string;
  summary: string | null;
  amountKobo: number | null;
  deadlineAt: string | null;
  status: string;
  requestedAt: string;
  waitingDays: number;
};

export const approvals = {
  list: (
    params: { kind?: string; movesMoney?: boolean; overdue?: boolean } = {},
    signal?: AbortSignal,
  ) =>
    requestPaged<ApiApproval>("/approvals", {
      query: {
        pageSize: 100,
        kind: params.kind,
        movesMoney: params.movesMoney ? "true" : undefined,
        overdue: params.overdue ? "true" : undefined,
      },
      ...(signal ? { signal } : {}),
    }),

  summary: (signal?: AbortSignal) =>
    request<{
      pending: number;
      withDeadline: number;
      ageing: number;
      atStakeKobo: number;
      byKind: Record<string, number>;
    }>("/approvals/summary", { ...(signal ? { signal } : {}) }),

  decide: (id: string, decision: "approve" | "decline", note?: string) =>
    request<{ approval: ApiApproval | null; subject: unknown; note?: string }>(
      `/approvals/${id}/decide`,
      { method: "POST", body: { decision, ...(note ? { note } : {}) } },
    ),

  reopen: (id: string) =>
    request<ApiApproval | null>(`/approvals/${id}/reopen`, { method: "POST" }),
};

/* --------------------------------------------------------------- attendance */

export type ApiRosterRow = {
  employeeId: string;
  employeeName: string;
  jobTitle: string;
  status: "PRESENT" | "LATE" | "ABSENT" | "ON_LEAVE" | "HOLIDAY" | "REST_DAY";
  clockIn: string | null;
  clockOut: string | null;
  lateByMinutes: number;
  workLocation: string | null;
  leave: { id: string; type: string; endDate: string } | null;
  anomaly: string | null;
  correctionNote: string | null;
};

export type ApiAttendancePolicy = {
  id: string;
  shiftStart: string;
  shiftEnd: string;
  graceMinutes: number;
  workingWeekdays: number[];
  selfServiceClockIn: boolean;
};

export type ApiTimesheetRow = {
  employeeId: string;
  employeeName: string;
  workingDays: number;
  daysPresent: number;
  daysLate: number;
  daysOnLeave: number;
  daysUnexplained: number;
  hours: number;
  proration: {
    unpaidDays: number;
    workingDaysPerMonth: number;
    amountKobo: number;
  };
};

export const attendance = {
  locations: (signal?: AbortSignal) =>
    request<
      {
        id: string;
        name: string;
        addressLine: string | null;
        remoteAllowed: boolean;
      }[]
    >("/attendance/locations", { ...(signal ? { signal } : {}) }),

  policy: (signal?: AbortSignal) =>
    request<ApiAttendancePolicy>("/attendance/policy", {
      ...(signal ? { signal } : {}),
    }),

  updatePolicy: (body: Record<string, unknown>) =>
    request<ApiAttendancePolicy>("/attendance/policy", {
      method: "PATCH",
      body,
    }),

  roster: (date?: string, signal?: AbortSignal) =>
    request<{
      date: string;
      policy: ApiAttendancePolicy;
      rows: ApiRosterRow[];
    }>("/attendance/roster", {
      query: { date },
      ...(signal ? { signal } : {}),
    }),

  timesheet: (days = 15, signal?: AbortSignal) =>
    request<{
      from: string;
      to: string;
      workingDays: number;
      rows: ApiTimesheetRow[];
    }>("/attendance/timesheet", {
      query: { days },
      ...(signal ? { signal } : {}),
    }),

  clockIn: (body: { employeeId?: string; workLocationId?: string } = {}) =>
    request<{ employeeId: string; date: string; clockIn: string }>(
      "/attendance/clock-in",
      { method: "POST", body },
    ),

  clockOut: (body: { employeeId?: string } = {}) =>
    request<{ employeeId: string; date: string; clockOut: string }>(
      "/attendance/clock-out",
      { method: "POST", body },
    ),

  correct: (
    employeeId: string,
    date: string,
    body: {
      clockIn?: string | null;
      clockOut?: string | null;
      workLocationId?: string | null;
      note: string;
    },
  ) =>
    request<{
      id: string;
      employeeId: string;
      date: string;
      clockIn: string | null;
      clockOut: string | null;
      workLocation: string | null;
      correctionNote: string | null;
    }>(`/attendance/entries/${employeeId}/${date}`, { method: "PATCH", body }),
};

/* -------------------------------------------------------------- departments */

export type ApiDepartment = {
  id: string;
  name: string;
  parentId: string | null;
  costCentre: string | null;
  headId: string | null;
  headName: string | null;
  /** Assigned to this unit only. */
  directEmployees: number;
  /** Including every team beneath it. */
  totalEmployees: number;
  childCount: number;
  /** 0 is a department; 1+ is a team. */
  depth: number;
  archived: boolean;
  /**
   * Monthly cost of this unit and everything under it, in kobo.
   *
   * **Null when the caller may not see pay.** `VIEW_SALARIES` decides on the
   * API, and the structure stays readable either way — the org chart is not
   * privileged, the money on it is. Render an absence, never `₦0.00`: a zero
   * says this department costs nothing, which is a claim rather than a
   * withholding.
   */
  payrollKobo: number | null;
  children: ApiDepartment[];
};

export type ApiDepartmentDetail = Omit<ApiDepartment, "children"> & {
  ancestors: { id: string; name: string }[];
  employees: {
    id: string;
    name: string;
    jobTitle: string;
    grossMonthlyKobo: number | null;
  }[];
};

export const departments = {
  tree: (includeArchived = false, signal?: AbortSignal) =>
    request<{
      tree: ApiDepartment[];
      flat: Omit<ApiDepartment, "children">[];
      counts: {
        departments: number;
        teams: number;
        unassignedEmployees: number;
      };
    }>("/departments", {
      query: { includeArchived: includeArchived ? "true" : undefined },
      ...(signal ? { signal } : {}),
    }),

  get: (id: string, signal?: AbortSignal) =>
    request<ApiDepartmentDetail>(`/departments/${id}`, {
      ...(signal ? { signal } : {}),
    }),

  create: (body: {
    name: string;
    parentId?: string;
    headId?: string;
    costCentre?: string;
  }) => request<ApiDepartmentDetail>("/departments", { method: "POST", body }),

  update: (
    id: string,
    body: { name?: string; headId?: string | null; costCentre?: string | null },
  ) =>
    request<ApiDepartmentDetail>(`/departments/${id}`, {
      method: "PATCH",
      body,
    }),

  /** `null` promotes it to a top-level department. */
  move: (id: string, parentId: string | null) =>
    request<ApiDepartmentDetail>(`/departments/${id}/move`, {
      method: "POST",
      body: { parentId },
    }),

  archive: (id: string) =>
    request<{ id: string; archived: boolean; note: string }>(
      `/departments/${id}`,
      { method: "DELETE" },
    ),

  restore: (id: string) =>
    request<ApiDepartmentDetail>(`/departments/${id}/restore`, {
      method: "POST",
    }),

  assign: (id: string, employeeIds: string[]) =>
    request<{ moved: number; departmentId: string | null }>(
      `/departments/${id}/employees`,
      { method: "POST", body: { employeeIds } },
    ),

  unassign: (employeeIds: string[]) =>
    request<{ moved: number; departmentId: string | null }>(
      "/departments/unassign",
      { method: "POST", body: { employeeIds } },
    ),
};

/* ------------------------------------------------------------------ company */

export type ApiCompanyProfile = {
  id: string;
  slug: string;
  legalName: string;
  tradingName: string | null;
  rcNumber: string | null;
  tin: string | null;
  industry: string | null;
  addressLine: string | null;
  city: string | null;
  /** An image `data:` URI, or null. Rendered on the payslip masthead. */
  logoUrl: string | null;
  taxState: string | null;
  timezone: string;
  currency: string;
  entities: {
    id: string;
    name: string;
    rcNumber: string | null;
    taxState: string;
    addressLine: string | null;
    isPrimary: boolean;
    employeeCount: number;
  }[];
};

export type ApiRole = {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  isSystem: boolean;
  userCount: number;
};

export const company = {
  profile: (signal?: AbortSignal) =>
    request<ApiCompanyProfile>("/company/profile", {
      ...(signal ? { signal } : {}),
    }),

  updateProfile: (body: Record<string, unknown>) =>
    request<ApiCompanyProfile>("/company/profile", { method: "PATCH", body }),

  taxStates: (signal?: AbortSignal) =>
    request<string[]>("/company/tax-states", { ...(signal ? { signal } : {}) }),

  roles: (signal?: AbortSignal) =>
    request<{
      permissions: string[];
      roles: ApiRole[];
      warnings: { roleId: string; message: string }[];
    }>("/company/roles", { ...(signal ? { signal } : {}) }),

  updateRole: (id: string, permissions: string[]) =>
    request<{
      permissions: string[];
      roles: ApiRole[];
      warnings: { roleId: string; message: string }[];
    }>(`/company/roles/${id}`, { method: "PATCH", body: { permissions } }),

  notifications: (signal?: AbortSignal) =>
    request<
      {
        id: string;
        event: string;
        email: boolean;
        inApp: boolean;
        recipients: string | null;
      }[]
    >("/company/notifications", { ...(signal ? { signal } : {}) }),

  updateNotification: (
    id: string,
    body: { email?: boolean; inApp?: boolean },
  ) =>
    request<{
      id: string;
      event: string;
      email: boolean;
      inApp: boolean;
      warning: string | null;
    }>(`/company/notifications/${id}`, { method: "PATCH", body }),

  integrations: (signal?: AbortSignal) =>
    request<
      {
        provider: string;
        name: string;
        category: string;
        detail: string;
        status: "unavailable" | "requested";
        requestedAt: string | null;
      }[]
    >("/company/integrations", { ...(signal ? { signal } : {}) }),

  setIntegration: (provider: string, requested: boolean) =>
    request<unknown>("/company/integrations", {
      method: "POST",
      body: { provider, requested },
    }),
};

/* ------------------------------------------------------------------ mappers */

/**
 * `ApiEmployee` → the frontend's `Employee`.
 *
 * The one place kobo becomes naira. It exists so the store swap is a change of
 * data source rather than a rename across twenty-two files — and it is marked as
 * temporary on purpose: once the frontend's own payroll engine is deleted, the
 * domain type should move to kobo and this function should shrink to a
 * pass-through. Until then, this is the seam.
 */
export function toEmployee(api: ApiEmployee): Employee {
  return {
    id: api.id,
    /* Carried straight through. `access` is derived by the API from the
       account and its token, and re-deriving anything from it here would be a
       second answer to "can this person sign in". */
    ...(api.access ? { access: api.access } : {}),
    employeeNo: api.employeeNo,
    firstName: api.firstName,
    lastName: api.lastName,
    middleName: api.middleName,
    email: api.email,
    ...(api.personalEmail === undefined
      ? {}
      : { personalEmail: api.personalEmail }),
    phone: api.phone,
    dateOfBirth: api.dateOfBirth,
    ...(api.gender ? { gender: api.gender as Employee["gender"] } : {}),
    ...(api.maritalStatus
      ? { maritalStatus: api.maritalStatus as Employee["maritalStatus"] }
      : {}),
    jobTitle: api.jobTitle,
    department: api.department ?? "—",
    managerId: api.managerId,
    managerName: api.managerName,
    location: api.workLocation ?? api.taxState,
    employmentType: api.employmentType as Employee["employmentType"],
    startDate: api.startDate,
    endDate: api.endDate,
    status: api.status.toLowerCase() as Employee["status"],
    salaryGradeId: api.salaryGradeId,
    payeManualOverride: api.payeManualOverride,
    canLogin: api.canLogin,
    ...(api.notOnPayroll === undefined
      ? {}
      : { notOnPayroll: api.notOnPayroll }),
    ...(api.notOnPayrollReason === undefined
      ? {}
      : { notOnPayrollReason: api.notOnPayrollReason }),
    ...(api.notStaff === undefined ? {} : { notStaff: api.notStaff }),
    grossMonthly:
      api.grossMonthlyKobo === null ? null : toNaira(api.grossMonthlyKobo),
    ...(api.dailyRateKobo == null
      ? {}
      : { dailyRate: toNaira(api.dailyRateKobo) }),
    ...(api.hasBankAccount !== undefined
      ? { hasBankAccount: api.hasBankAccount }
      : {}),
    ...(api.hasPensionPin !== undefined
      ? { hasPensionPin: api.hasPensionPin }
      : {}),
    ...(api.hasTin !== undefined ? { hasTin: api.hasTin } : {}),
    ...(api.payrollGaps ? { payrollGaps: api.payrollGaps } : {}),
    bankName: api.bankName,
    bankAccount: api.bankAccount,
    pensionPin: api.pensionPin,
    pensionProvider: api.pensionProvider,
    ...(api.pensionExempt !== undefined
      ? { pensionExempt: api.pensionExempt }
      : {}),
    taxState: api.taxState,
    tin: api.tin,
    nhfNumber: api.nhfNumber,
    hmoNumber: api.hmoNumber ?? null,
    addressLine: api.addressLine,
    nin: api.nin,
    stateOfOrigin: api.stateOfOrigin,
    lgaOfOrigin: api.lgaOfOrigin,
    religion: api.religion,
    /* Already kobo on both sides. Nothing to convert, which is the direction
       the rest of this function is meant to move in. */
    annualRentKobo: api.annualRentKobo,
    rentDeclaredAt: api.rentDeclaredAt,
    nextOfKin: api.nextOfKin
      ? {
          name: api.nextOfKin.name,
          relationship: api.nextOfKin.relationship ?? "",
          phone: api.nextOfKin.phone ?? "",
        }
      : null,
    ...(api.avatarUrl ? { avatarUrl: api.avatarUrl } : {}),
  };
}

/**
 * Either kind of directory row → the part of it everybody may see.
 *
 * Names are the API's own `fullName`, never rebuilt from first and last name:
 * a lookup row has no first or last name, and splitting "Mary Ann Smith" is a
 * guess about somebody's name made on their behalf.
 */
export function toDirectoryPerson(
  row: ApiEmployee | ApiEmployeeLookup,
): DirectoryPerson {
  return {
    id: row.id,
    fullName: row.fullName,
    jobTitle: row.jobTitle,
    department: row.department,
    /* Passed through as sent, `undefined` included: an API that does not say
       is not an API that says "none". See `DirectoryPerson`. */
    ...(row.departmentId !== undefined
      ? { departmentId: row.departmentId }
      : {}),
    ...(row.managerId !== undefined ? { managerId: row.managerId } : {}),
  };
}

export type { Paged };
