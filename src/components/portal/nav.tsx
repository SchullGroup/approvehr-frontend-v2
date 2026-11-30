import {
  Banknote,
  BookOpen,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CalendarSearch,
  ChartNoAxesColumn,
  ClipboardCheck,
  ListChecks,
  Clock,
  CreditCard,
  DoorOpen,
  FileCheck,
  FileSignature,
  FileText,
  FileUp,
  Archive,
  FolderKanban,
  FolderOpen,
  GraduationCap,
  HandCoins,
  HeartPulse,
  History,
  Inbox,
  Landmark,
  Laptop,
  MessageSquareText,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  MessagesSquare,
  Network,
  FileChartColumn,
  Receipt,
  ReceiptText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  Timer,
  TrendingUp,
  UserCheck,
  UserRoundPlus,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { PermissionKey } from "@/lib/permissions";
import type { FeatureKey } from "@/lib/api/setup";
import { MODULES, type ModuleId } from "@/lib/marketing/modules";
import { moduleLocked, type BillingModule } from "@/lib/billing";
import type { ApiBilling } from "@/lib/api/endpoints";
import { PAGE_ICONS } from "./nav-icons";

const WhoAppraisesIcon = PAGE_ICONS["/performance/appraisers"]!;
const FairnessIcon = PAGE_ICONS["/performance/fairness"]!;

/**
 * Badges that are computed from a live store rather than typed in here.
 *
 * The approvals badge said "4" for a long time while the inbox actually held
 * nine items, because the number was a literal in this file and the queue is
 * derived. Anything that can move at runtime has to be a key, not a number.
 */
export type BadgeSource =
  "approvals" | "pendingLeave" | "notClockedIn" | "unreadNotifications";

/**
 * A question about the rows rather than about the reader.
 *
 * A string union rather than a boolean per item, so that a second module
 * wanting the same treatment — Signatures is the obvious candidate, gated
 * `always` today for the identical reason — adds a member here and is then
 * *forced* to answer it: `NavFacts.rows` is a total `Record`, so an
 * unanswered fact does not compile. The alternative, a predicate function on
 * the item, would let one be added that nobody ever calls.
 */
export type NavRowFact =
  | "one-on-ones"
  | "signatures"
  | "interviews"
  | "team-tasks"
  /** Holds the Master grant (`SEE_ALL_WORK`): the Overview row of Projects. */
  | "master-view"
  /**
   * Decides something somebody else asked for: leads people, or holds one of
   * `DECIDING_PERMISSIONS`. My approvals is absent for everybody else, whose
   * inbox could only ever say "Approving requests is not part of your role".
   */
  | "approvals"
  /**
   * Leads people or holds `EDIT_RECORDS`: who agrees objectives. No row uses
   * it since Objectives to agree became the To agree tab of Objectives (24 Nov
   * 2026); it is kept because the facts are one shape for every menu.
   */
  | "agrees-objectives"
  /**
   * Leads people, or holds `EDIT_RECORDS` or `START_EXIT_DEPARTMENT`: Exit
   * management. An employee hands in their notice from "Leaving" on their own
   * profile, which is one place for it rather than two.
   */
  | "exits"
  /** Has somebody reporting to them: My team (U22). */
  | "my-team";

/**
 * The permissions that put somebody else's request in front of you.
 *
 * Wider than the inbox's own `APPROVE_PERMISSIONS` on purpose: this decides
 * whether the door is shown at all, and a door that appears for somebody with
 * a hiring or promotion approval is better than one that is missing for them.
 * `EDIT_RECORDS` is here because HR decides record changes and probation
 * confirmations from the same inbox.
 */
export const DECIDING_PERMISSIONS: readonly PermissionKey[] = [
  "APPROVE_LEAVE",
  "APPROVE_LEAVE_ALL",
  "APPROVE_LEAVE_DEPARTMENT",
  "APPROVE_PAYROLL",
  "APPROVE_LOANS",
  "REVIEW_LOAN_APPLICATIONS",
  "APPROVE_EXPENSES",
  "APPROVE_HIRING",
  "APPROVE_EMPLOYMENT_CHANGE",
  "EDIT_RECORDS",
];

/**
 * What the sidebar knows that is neither a permission nor a feature flag.
 *
 * Both members default to **false**, and that direction is deliberate in both
 * cases: the answers arrive a moment after the sidebar does, and an item that
 * appears late is better than one that appears and then vanishes under
 * somebody's pointer. `useAssistantAvailable` and `useIsManager` each record
 * the same call for the same reason.
 */
export type NavFacts = {
  /**
   * Whether an assistant is answering — a fact about the server, read from a
   * cache the shell already holds (`lib/store/ai.ts`).
   */
  assistantWired: boolean;
  /**
   * Whether ApproveHR lets this company offer early pay at all — `earlyPay` on
   * `GET /setup/features`, which follows a switch only we can move, from the
   * admin dashboard. Not a `FeatureKey`: the company cannot set it, and as a
   * flag it would turn up as a toggle on `/settings/features` that always fails.
   */
  earlyPay: boolean;
  /**
   * True when the company has not switched on pay early. For everybody: a row
   * for something that is off leads to a screen that can only say no. Optional
   * so every caller from before this question keeps compiling; absent reads
   * as "show it".
   */
  earlyPayHidden?: boolean;
  /**
   * Whether ApproveHR lets this company offer lender loans, and whether the
   * company has switched them on. Both absent reads as off: a row for a thing
   * that is not there leads to a screen that can only say no.
   */
  lending?: boolean;
  lendingOn?: boolean;
  /** One answer per row-level question. Total, so none can be forgotten. */
  rows: Record<NavRowFact, boolean>;
  /**
   * Somebody invited to help hire, with no employee record and no permissions: they
   * are shown My interviews and nothing else. See `useIsCollaborator`. Defaults to
   * false (and may be left out), so nobody is narrowed until it is known.
   */
  collaborator?: boolean;
};

/**
 * The state the sidebar renders in before anything has answered.
 *
 * Named rather than inlined so that adding a `NavRowFact` stops *this* line
 * compiling, which is the moment somebody decides what the honest default for
 * the new question is.
 */
export const NOTHING_ANSWERED_YET: NavFacts = {
  assistantWired: false,
  earlyPay: false,
  rows: {
    "one-on-ones": false,
    signatures: false,
    interviews: false,
    "team-tasks": false,
    "master-view": false,
    approvals: false,
    "agrees-objectives": false,
    exits: false,
    "my-team": false,
  },
  collaborator: false,
};

export type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
  /**
   * The path this item owns, when `href` is only the door into a bigger area.
   *
   * "Hiring settings" opens on `/hiring/settings/pipelines`, but Tags, Scorecards
   * and the other tabs live beside it, not under it — so a plain `href` prefix
   * test never lit the row on them, and the module's Overview (`/hiring`, a
   * prefix of everything) took the highlight instead. `resolveActiveHref`
   * matches on this when set, still longest-match-wins.
   */
  activePrefix?: string;
  /**
   * Paths under this item's prefix that it must not claim.
   *
   * Overview (`/hiring`) is a prefix of everything in the module, so it lit on
   * a requisition's own page (`/hiring/requisitions/:id`), which has no row of
   * its own. Naming the path here leaves that page with nothing lit rather than
   * the wrong row, and "New role" (`/hiring/requisitions/new`) still matches
   * itself, being a longer match that is not excluded.
   */
  activeExcept?: string[];
  /**
   * The small heading this row is filed under inside its level, for rows that
   * are made at run time (one per program) and so cannot be named in
   * `SECTION_OF`. Rows with none inherit the heading before them.
   */
  section?: string;
  /**
   * Reached by Find and by nothing in the level: a program past the ones the level
   * lists. The level stays short; typing the name still lands on the page.
   */
  findOnly?: true;
  /** A fixed count, for modules with no store behind them yet. */
  badge?: number;
  /** Computed in the shell from a store. Takes precedence over `badge`. */
  badgeSource?: BadgeSource;
  /** Marks a route that exists in the nav but is not built yet. */
  soon?: boolean;

  /**
   * Hidden unless the signed-in person holds this.
   *
   * Not security. The API is the only thing that decides what a request may
   * do; this decides what is worth showing. A staff member who guesses the
   * URL of the payroll screen gets a screen that cannot load anything, which
   * is the right outcome — but they should not have had to guess, and they
   * should not have been shown a door they cannot open.
   */
  permission?: PermissionKey;

  /**
   * Where the same label goes for somebody who does **not** hold `permission`.
   *
   * The gap this closes: Documents and Equipment were gated on `EDIT_RECORDS`,
   * so an employee — the person the whole flow is *for* — had no entry at all.
   * Their own screens existed and were live; the only route to them was the
   * account menu, `/profile`, or the notification, and somebody who went
   * looking in the sidebar concluded the feature was missing. Which is what
   * happened.
   *
   * The naive fixes are both worse. Ungating the register shows an employee a
   * screen that loads nothing. Adding a second "My documents" entry gives HR
   * two rows for one noun and grows a sidebar this product deliberately keeps
   * short — the same argument that moved these three into the account menu in
   * the first place.
   *
   * So: one row, one label, and the destination is the version that belongs to
   * the reader. `visibleNav` swaps the href; nothing downstream changes.
   *
   * An item with this is never hidden by `permission`, because both audiences
   * have somewhere to go. `feature` still hides it — a company with the module
   * switched off has no screen for either of them.
   */
  personalHref?: string;

  /**
   * Hidden unless the signed-in person holds at least one of these.
   *
   * For the rare item two different permissions each independently justify
   * seeing — approving hiring is not managing it, but both need to reach the
   * same screens to have anything to approve. `permission` stays the field
   * for the ordinary case of exactly one gate; add this one rather than
   * making `permission` accept an array; a call site that means "any of
   * these" should read differently from one that means "this one."
   */
  anyPermission?: PermissionKey[];

  /**
   * Hidden unless the company has this capability switched on.
   *
   * This is Rule 2 from PARITY.md, and it is the whole usability argument
   * against the incumbent: their product shows ~120 routes to a five-person
   * business. Turning a flag off never deletes anything — see the OrgFeatures
   * doc comment in the schema.
   */
  feature?: FeatureKey;

  /**
   * Hidden unless an assistant is actually answering.
   *
   * A third question, and separate from the two above because it is about
   * neither the person nor the company: it is whether a credential is set on the
   * server. `OrgFeatures` has no flag for it and adding one would be a migration
   * plus a setup-wizard decision, so this reads `useAssistantAvailable()` in the
   * shell instead.
   *
   * It exists for one item, and it exists because of the rule the rest of this
   * feature follows — **absent, not disabled**. A permanent "Assistant" row
   * leading to a page that says "not switched on" is a control that is present
   * and always refuses, which is what teaches people the product is broken.
   * `/settings/ai` is where somebody finds out the capability exists; that is a
   * different job and a different screen.
   */
  assistant?: true;

  /**
   * Hidden unless ApproveHR allows this company early pay. See
   * `NavFacts.earlyPay`. Like `assistant`, not a question about the reader, so
   * `always` does not override it.
   */
  earlyPay?: true;

  /**
   * Hidden while `NavFacts.earlyPayHidden`. A row for something the company has
   * not switched on leads to a screen that can only say no.
   */
  hideWhenEarlyPayOff?: true;

  /**
   * Lender loans. `"on"` is for staff and needs the company to have switched
   * them on; `"allowed"` is for the company's own people (HR, payroll, the pilot
   * reviewer) and needs only that we allow it, so they can set it up before it
   * is on. Like `earlyPay`, neither is a question about the reader.
   */
  lending?: "on" | "allowed";

  /**
   * Hidden unless the **rows** say this is the reader's.
   *
   * A fourth question, and separate from the three above for the same reason
   * `assistant` is separate from `permission` and `feature`: it is about
   * neither the person's grants, the company's flags, nor the server. It is
   * about whether there is anything behind the door *for them*.
   *
   * It exists because `always: true` was the wrong answer to a right
   * observation. One-to-ones are readable by their two participants, which no
   * `useCan` can express — and the conclusion drawn from that was to show the
   * row to everybody and let the API refuse. The feedback was exact: *"I
   * shouldn't have one-to-ones if I am not a departmental manager and above,
   * as this creates always errors for the employee role."*
   *
   * Row-level is not the same as unanswerable. The rows can be asked, and the
   * shell asks them — see `NavFacts` and `NOTHING_ANSWERED_YET`.
   */
  rows?: NavRowFact;

  /**
   * Always visible, whatever the flags say.
   *
   * For the handful of items a company cannot function without. Kept explicit
   * so that "why is this still here" has an answer in the file rather than in
   * somebody's memory.
   *
   * Opts out of the **permission** check only. A `feature` still hides an item,
   * and so do `assistant` and `earlyPay` — none of them is a question about
   * the reader.
   */
  always?: boolean;

  /**
   * Set by `visibleNav`, never written here: the item's group costs money the
   * company's plan does not include.
   *
   * Set alongside a rewritten `href` of `/billing/pay` — the one screen that
   * always renders, locked or not — rather than left pointing at a screen
   * whose API calls would just come back 402. The render side mutes the row
   * and swaps its badge slot for a lock icon instead of hiding it: the point
   * of a paywall is to be seen and explained, not to look like a feature that
   * was never built.
   */
  locked?: boolean;

  /**
   * Greyed out and not a link until the company has run its first appraisal
   * period: the page is about a period, and with none it would open on nothing.
   * It stays in the list so it can be found, and says when it opens.
   */
  needsPeriod?: boolean;
};

export type NavGroup = {
  heading?: string;
  items: NavItem[];

  /**
   * Which paid module this group belongs to, for `visibleNav` to check
   * against the company's plan. Unset for `PERSONAL` and the company-wide
   * groups (Reports, Settings) — neither is sold separately, so neither can
   * ever be outside the plan. The sidebar reads "set" as "this is a module".
   */
  billingModule?: BillingModule;

  /**
   * Which block of the top level the group sits in, when it is not the one its
   * other fields say. `"modules"` is the block of the company's modules: Projects
   * and Wellness sit there beside Core HR and Payroll although neither is sold as
   * a module, so neither has a `billingModule` to say so.
   */
  zone?: "modules";

  /**
   * A stable key for the group, which the sidebar uses to say which drill-down
   * level it is on. Optional so every fixture that builds a `NavGroup` by hand
   * still compiles; the sidebar falls back to a slug of `heading`.
   */
  id?: string;

  /**
   * The icon the group's own row wears at the top level of the sidebar, where
   * the group is one row and its items are a click away. Unset falls back to
   * a generic one. Never read by `visibleNav`.
   */
  icon?: React.ReactNode;
};

/* -------------------------------------------------------------------------- */

/**
 * Yours: the day, the queue, and your own record.
 *
 * Ungrouped and unheaded because none of it belongs to a module — a staff
 * member with no permissions at all still needs every one of these, and
 * filing "My profile" under Core HR would make the person the subject of a
 * module rather than the owner of a record.
 */
const PERSONAL: NavItem[] = [
  {
    href: "/dashboard",
    label: "Home",
    icon: <LayoutDashboard aria-hidden="true" />,
    always: true,
  },
  {
    href: "/approvals",
    label: "My approvals",
    icon: <ClipboardCheck aria-hidden="true" />,
    badgeSource: "approvals",
    rows: "approvals",
    always: true,
  },
  {
    /* Here rather than under a module, and rather than beside Settings, for the
       reason this block exists: it belongs to no module and it is not
       configuration. Every lookup it makes runs as the person asking, with their
       permissions, so a staff member asking how much leave they have left and an
       administrator asking who has no bank account are the same screen — which
       is why it carries no `permission` either.
       `assistant: true` is what keeps it out of the sidebar of a company with no
       key set; see the field on `NavItem`. */
    href: "/assistant",
    label: "Assistant",
    icon: <Sparkles aria-hidden="true" />,
    assistant: true,
    always: true,
  },
  /*
   * Notifications, My profile and My documents used to sit here, above the
   * modules, and they were the three most prominent things in the sidebar
   * while being the three a person opens least.
   *
   * They live in the account menu now. Nothing is lost: the notification
   * count still shows on the bell in the header, `/documents` is still where
   * the "send us your work permit" notification lands, and every one of the
   * three routes still exists and is still reachable — see `shell.tsx`.
   *
   * PARITY.md Rule 2. The sidebar is for the work, not for the account.
   */
];

/**
 * Projects, as a level of its own.
 *
 * It was three flat links at the top (Projects, My tasks, Team tasks) and is one
 * row that opens, because the module now has a hierarchy: the Master view, then
 * programs, then projects. The static rows are here; the **Programs** section (one
 * row per program the person can see, All programs, Unassigned) is added at run
 * time by `withPrograms` in `programs-nav.tsx`, because which programs there are
 * is a question for the API, not for this file.
 *
 * No permission on any row: who sees which project is the API's rule, and a
 * person on none sees an empty list with a way to start one if they lead people.
 * The feature flag is what keeps it out of a company that has not switched it on.
 * Overview needs a fact because the Master grant is a permission the rows answer
 * sooner than the permission set does (see `programsNav.seesAll`).
 */
export const PROJECT_ITEMS: NavItem[] = [
  {
    /* Everything the person is allowed to see, across programs. Absent, not
       disabled, for everybody without the grant. */
    href: "/projects/master",
    label: "Overview",
    icon: <LayoutDashboard aria-hidden="true" />,
    feature: "projects",
    rows: "master-view",
    always: true,
  },
  {
    /* Everybody with a staff record has a list of their own; a sign-in with none
       is told so by the page (the API refuses it) rather than the row vanishing
       and reappearing. */
    href: "/projects/mine",
    label: "My tasks",
    icon: <ListChecks aria-hidden="true" />,
    feature: "projects",
    always: true,
  },
  {
    /* For somebody who leads people (the rows decide, because no permission
       says who has anybody reporting to them or a department to head) and for
       HR, who read everybody's finished work here. Absent for everyone else,
       rather than an empty page that explains itself. */
    href: "/projects/team",
    label: "Team tasks",
    icon: <Users aria-hidden="true" />,
    feature: "projects",
    rows: "team-tasks",
    always: true,
  },
  {
    /* The list the module has always had: the projects you are on. It does not
       claim the Master view or the program pages, which are their own rows, so
       it never lights beside them. */
    href: "/projects",
    /* "My projects": it lists the projects you are on, and "All projects"
       read as the company's beside an Overview that counted more (UAT 23 Nov,
       U104 / PERF-32). */
    label: "My projects",
    icon: <FolderKanban aria-hidden="true" />,
    activeExcept: [
      "/projects/master",
      "/projects/programs",
      "/projects/archive",
    ],
    feature: "projects",
    always: true,
  },
  {
    /* Archived programs and projects, their tasks, and tasks that finished more
       than 14 days ago. Everybody: it lists only what the person may open. */
    href: "/projects/archive",
    label: "Archive",
    icon: <Archive aria-hidden="true" />,
    feature: "projects",
    always: true,
  },
];

/**
 * Wellness: one door, in the modules block with a row of its own.
 *
 * A group of one item is drawn as a plain link, so it needs no level to open: the
 * page has its own tab strip (Overview, Challenges, Reminders and the rest), and a
 * row for each of those would only repeat it. Not under a module because the site
 * sells none of that name. No permission, because every employee keeps their own
 * log and gives kudos; the screens narrow what a role sees (the organisation's
 * challenge and floor settings need `MANAGE_SETTINGS`) and the API decides
 * everything else. The flag is what keeps it out of a company that has not
 * switched it on, absent rather than disabled.
 */
const WELLNESS_ITEMS: NavItem[] = [
  {
    href: "/wellness",
    label: "Wellness",
    icon: <HeartPulse aria-hidden="true" />,
    feature: "wellness",
    always: true,
  },
];

/**
 * One entry per module the marketing site sells, keyed by its id.
 *
 * **The headings are not written here.** They come from `MODULES` in
 * `lib/marketing/modules.ts` — the same array the website's product dropdown,
 * the module grid and `/product/[module]` render from — so the sidebar can only
 * ever say "Time & Leave" if that is what the customer was sold. It used to say
 * Hiring / People / Pay / Grow, four headings against the site's six names, and
 * somebody who bought "Time & Leave" signed in to find no such thing.
 *
 * `Record<ModuleId, …>` is the guard that keeps them in step: add a seventh
 * module to the marketing site and this file stops compiling until somebody
 * decides which screens live in it. A missing group would otherwise be
 * invisible — `visibleNav` drops empty groups by design, so an unfiled module
 * would look exactly like one the company has switched off.
 *
 * Order comes from `MODULES` too, so the sidebar reads down in the same order
 * the dropdown reads down.
 *
 * Two rules for anything added here:
 *
 * - **Every href appears once.** `resolveActiveHref` in `shell.tsx` picks the
 *   longest match and the row compares `item.href === activeHref`, so listing
 *   one route in two groups highlights both — the multi-active bug HANDOVER
 *   records, re-introduced by duplication rather than by prefixes.
 * - **A `permission` or `feature` moves with its item.** Dropping one turns a
 *   hidden door into a visible one.
 */
const MODULE_ITEMS: Record<ModuleId, NavItem[]> = {
  /* "Every employee record, contract and document in one system" — plus the
     org structure and the leaving process, which are the same record's first
     and last day. */
  "core-hr": [
    {
      href: "/people",
      label: "Employees",
      icon: <Users aria-hidden="true" />,
      permission: "EDIT_RECORDS",
    },
    {
      /* The screen is titled "Departments and teams" and is being reworked;
         the route is not moving. */
      href: "/people/departments",
      label: "Departments",
      icon: <Building2 aria-hidden="true" />,
      permission: "EDIT_RECORDS",
      feature: "departments",
    },
    {
      /* No permission and no feature flag: who reports to whom is not
         privileged — the directory already publishes it — and a company that
         has never opened Settings still has a reporting line. Gating it would
         reproduce the defect it was built to close, which was a chart nobody
         could find rather than a chart nobody could read. */
      href: "/people/org-chart",
      label: "Org chart",
      icon: <Network aria-hidden="true" />,
    },
    {
      /* A line manager's own people, without pay (U22). A full record carries
         pay, so a manager could not open one, and had no page for their team. */
      href: "/people/team",
      label: "My team",
      icon: <Users aria-hidden="true" />,
      rows: "my-team",
      always: true,
    },
    {
      /* Restored alongside the status field on the create form (see
         `people/new/form.tsx`) so a new hire can actually be put into
         ONBOARDING and this tab has something to show. */
      href: "/people/onboarding",
      label: "Onboarding",
      icon: <UserRoundPlus aria-hidden="true" />,
      permission: "EDIT_RECORDS",
    },
    {
      /* Between Onboarding and Exit management because that is where it sits in
         somebody's employment: joined, confirmed, left.

         **No `feature` key, on purpose.** `probationTracking` exists and this
         item is deliberately not behind it — see `WORKFLOW_FEATURE_KEYS` in
         `lib/api/setup.ts`. The flag decides whether new hires are *given* an
         end date; the screen's second table is everybody already on a probation
         nobody dated, which a company accumulates precisely while the flag is
         off. Gating it would hide the list from the only people it is for, and
         hide the switch that fixes it along with them. */
      href: "/people/probation",
      label: "Probation",
      icon: <CalendarCheck aria-hidden="true" />,
      permission: "EDIT_RECORDS",
    },
    /* Surveys has no row until a survey can be made here (UAT 23 Nov, U45,
       HR-11): the screen lists and answers surveys, and there is no way to
       start or publish one. Somebody asked to answer one is sent a
       notification that opens /surveys, which still works. */
    {
      /* After Probation and before Exit management: joined, confirmed,
         promoted, left. `EDIT_RECORDS` because proposing a change is editing a
         record; approving one needs `APPROVE_EMPLOYMENT_CHANGE`, and the
         screen's own Decide button is gated on that separately — an approver
         who cannot edit reaches this from the approvals queue instead. */
      href: "/people/changes",
      label: "Promotions",
      icon: <TrendingUp aria-hidden="true" />,
      permission: "EDIT_RECORDS",
    },
    {
      /* **No permission, and it used to have one.** This row was gated on
         `EDIT_RECORDS` to match the Directory beside it, which is right for HR
         and left everybody else with no way in: an employee looking for where to
         hand in their notice, and a manager looking for their team's exits,
         found nothing in the sidebar and concluded the feature was missing. The
         `personalHref` note above records the same failure for Documents and
         Equipment; this was the third of the three that note names and the only
         one that was never fixed.

         One route for every reader rather than a `personalHref` to somewhere
         else, because the screen already narrows by who is asking — the API
         answers an employee with their own exit and a manager with their
         reports', and `OffboardingScreen` puts the employee's own door at the
         top for anybody who does not hold `EDIT_RECORDS`. */
      href: "/people/offboarding",
      label: "Exit management",
      icon: <DoorOpen aria-hidden="true" />,
      /* UAT 23 Nov (SELF-12, NC-37): an employee met a resignation form here and
         again as "Leaving" on their profile. The profile is now the one place to
         hand in notice; this row is for the people who work exits. */
      rows: "exits",
    },
    {
      /* **One row for everybody, behind the company's `queries` switch** (off for every company
         until it is turned on in Settings), and **no permission**. It used to be only for the
         people who write or decide queries, on the argument that a row labelled "Queries" in
         front of somebody who has been queried would say what the letter is before they opened
         it. The cost of that was the opposite failure: the person a letter was issued to, and
         every manager, had no row at all, and the only way in was the notification and a card on
         the profile that nobody knew to look for (UAT 26 Nov: "I can't even see where query is
         for the employee's view"). A row that is there for everybody says nothing about anybody.

         One route, narrowed by who is asking, as Exit management is: the people who write or
         decide queries get the register, a line manager given `DRAFT_QUERIES` gets their own
         drafts, and everybody else gets the letters addressed to them. Which of the three is the
         page's decision (`QueriesScreen`), made from the permissions and never from this list,
         and the server still answers every request on its own authority: a manager who types a
         report's letter into the address gets the answer a record that does not exist gets. */
      href: "/people/queries",
      label: "Queries",
      icon: <MessageSquareText aria-hidden="true" />,
      feature: "queries",
    },
    {
      /* No permission, because none of them is the question: a one-to-one is
         readable by its two participants, which is a property of the rows.
         That much was always right. What followed from it was not — the item
         was `always: true`, so every employee carried a sidebar row whose only
         control offered the whole directory and had each choice refused.

         `rows` asks the rows instead: showing to somebody who manages people,
         or who is already in one as the report. Everybody else has nothing
         behind this door yet, and the honest sidebar says so by not having
         it. It comes back the moment their manager starts one. */
      href: "/people/one-on-ones",
      label: "One-to-ones",
      icon: <MessagesSquare aria-hidden="true" />,
      rows: "one-on-ones",
    },
    {
      /* The HR register — what is on file and what is outstanding. The
         personal view is "My documents" in the block above. */
      href: "/people/documents",
      label: "Documents",
      icon: <FolderOpen aria-hidden="true" />,
      permission: "EDIT_RECORDS",
      /* Everybody else lands on their own file — what the company holds, and
         what it is asking them for, with somewhere to send it. */
      personalHref: "/documents",
    },
    {
      /* Beside Documents, because that is what it is: the register says what
         is on file, and this says what is waiting to be signed.

         No permission, and the reason is worth keeping: whether somebody has a
         document to *sign* is a property of the rows, and the API is the only
         thing that can answer it — an administrator holding every permission
         is refused the button.

         What did not follow was `always: true`. An employee with nothing to
         sign, and no permission to send, carried a permanent door to an empty
         screen — half of "it is just showing at the side bar for both HR and
         Employee". `rows` shows it to somebody who can send (`EDIT_RECORDS`,
         which the shell folds in) or who has a signature of their own, in any
         state: signing your contract in March should not remove the row in
         September, because September is when somebody looks for it. */
      href: "/people/signatures",
      label: "Signatures",
      icon: <FileSignature aria-hidden="true" />,
      rows: "signatures",
    },

    {
      /* Laptops, phones and SIM cards. Gated to the register's audience
         because a staff member's own kit already renders on `/profile`, and
         the point of this nav is that a five-person company is not shown
         thirty rows. */
      href: "/people/assets",
      label: "Equipment",
      icon: <Laptop aria-hidden="true" />,
      permission: "EDIT_RECORDS",
      /* Their own kit, and a way to report a fault on it. This one used to
         render only as a card inside `/profile`, with no route of its own —
         thinner than documents, which at least had a notification pointing at
         it. */
      personalHref: "/equipment",
    },
    {
      href: "/people/import",
      label: "Import",
      icon: <FileUp aria-hidden="true" />,
      permission: "IMPORT_DATA",
    },
  ],

  payroll: [
    {
      /* The screen itself gates on `VIEW_SALARIES` (`payroll-screen.tsx`),
         not `RUN_PAYROLL` — a viewer without RUN_PAYROLL is a deliberate
         role (see the router's own docstring), and needs to find this. */
      href: "/payroll",
      label: "Monthly payroll",
      icon: <Banknote aria-hidden="true" />,
      permission: "VIEW_SALARIES",
    },
    {
      /* `pay-setup-screen.tsx` gates on `VIEW_SALARIES` too, not
         `MANAGE_PAY_STRUCTURE` — the screen has its own read/write split
         inside it; the nav only needs to decide who can open the door. */
      href: "/payroll/pay-setup",
      label: "Pay setup",
      icon: <SlidersHorizontal aria-hidden="true" />,
      permission: "VIEW_SALARIES",
    },
    /* Benefits deliberately has no entry here.
       --------------------------------------------------------------------
       It briefly had one, filed under Performance, and this commit first
       moved it to Payroll — a benefit plan is part of what a company pays
       somebody, so Payroll was the right heading of the three. The better
       answer turned out to be no heading at all: it is a tab on Pay setup
       now (`pay-setup/benefits-panel.tsx`), beside Allowances, Deductions
       and Grades, because a benefit plan is the same kind of thing as an
       allowance, and Pay setup is already the screen that answers "what is
       pay made of, other than salary".

       This note exists so the entry does not get helpfully added back by
       somebody reading the nav and noticing a gap. */
    {
      href: "/payroll/payslips",
      label: "Payslips",
      icon: <Receipt aria-hidden="true" />,
      always: true,
    },
    {
      href: "/payroll/loans",
      label: "Loans",
      icon: <CreditCard aria-hidden="true" />,
      feature: "loans",
    },
    {
      /* No permission and `always`: drawing your own earned pay is a
         self-service act, and gating it behind a role would hide it from
         exactly the people it exists for. Whether they *can* is decided by the
         company's policy and by what they have earned — the screen asks the
         API and renders its refusal.

         `earlyPay` is the one thing that removes it: ApproveHR switching the
         company off from the admin dashboard. Then there is nothing to ask. */
      href: "/payroll/advances",
      label: "Pay early",
      icon: <Banknote aria-hidden="true" />,
      always: true,
      earlyPay: true,
      hideWhenEarlyPayOff: true,
    },
    {
      /* Borrowing from a licensed lender, repaid from the payslip. Like Pay
         early it is the staff member's own and has no permission, and for the
         same reason: a role would lock out the people it exists for. It is not
         there at all until the company has switched it on (`lending: "on"`),
         because a row for a thing that is off leads to a screen that can only
         say no. */
      href: "/payroll/borrow",
      label: "Borrow",
      icon: <HandCoins aria-hidden="true" />,
      always: true,
      lending: "on",
    },
    {
      /* The company's side of the same thing: accepting a lender's terms,
         choosing who may borrow, and what each payday owes each lender. For the
         people who run it, and there from the moment ApproveHR allows it, so
         it can be set up before it is on. It never shows anybody's loan. */
      href: "/payroll/lending",
      label: "Lender loans",
      icon: <Landmark aria-hidden="true" />,
      anyPermission: [
        "MANAGE_LENDING",
        "REVIEW_LOAN_APPLICATIONS",
        "RUN_PAYROLL",
        "APPROVE_PAYROLL",
      ],
      lending: "allowed",
    },
    {
      href: "/payroll/expenses",
      label: "Expenses",
      icon: <ReceiptText aria-hidden="true" />,
      feature: "expenses",
    },
    {
      /* "Wallet", not "Payments", and the rename is the feature.
         ------------------------------------------------------------------
         This used to be a batch console — build a payment, check it, approve
         it, download a file — and it was four acts of bookkeeping standing
         between an approved payroll and the people it pays. Approving a run
         builds its payment now and the run offers both ways out, so what is
         left here is the thing that genuinely has no other home: what the
         company holds, where money goes in, and what has moved. */
      href: "/payroll/payments",
      label: "Wallet",
      icon: <Wallet aria-hidden="true" />,
      permission: "RUN_PAYROLL",
    },
    {
      /* Money, not paperwork — "Payslips" above is the other half and the two
         answer different questions. Sits under the wallet because it reads that
         module's own rows; `resolveActiveHref` picks the longest match, so a
         payment page still lights up Wallet and this only lights itself. */
      href: "/payroll/payments/history",
      label: "Payment history",
      icon: <History aria-hidden="true" />,
      permission: "RUN_PAYROLL",
    },
    {
      /* `statutory-screen.tsx` gates on `VIEW_SALARIES`, same reasoning as
         "Monthly payroll" above. */
      href: "/payroll/statutory",
      label: "Statutory filings",
      icon: <FileText aria-hidden="true" />,
      permission: "VIEW_SALARIES",
    },
  ],

  /* The site calls this "Recruitment"; the routes are `/hiring/*` and the
     module id is `hiring`. The heading follows the site, the URLs do not
     move — a live job advert's link is not worth a rename.
     One item, not four: pipeline, job adverts, interviews and offers used
     to be separate links, and every one of them opened onto the same
     `ComingSoon` wall (`app/(app)/hiring/layout.tsx`) — four doors into one
     room. `/hiring` now opens the room itself: a walkthrough of what each
     of those four will do, built from the same copy the marketing site
     already makes about this module. */
  hiring: [
    {
      href: "/hiring",
      label: "Overview",
      activeExcept: ["/hiring/requisitions"],
      icon: <BriefcaseBusiness aria-hidden="true" />,
      anyPermission: ["MANAGE_HIRING", "APPROVE_HIRING"],
      feature: "hiring",
    },
    {
      href: "/hiring/requisitions/new",
      label: "New role",
      icon: <UserRoundPlus aria-hidden="true" />,
      permission: "MANAGE_HIRING",
      feature: "hiring",
    },
    {
      href: "/hiring/postings",
      label: "Job adverts",
      icon: <Megaphone aria-hidden="true" />,
      permission: "MANAGE_HIRING",
      feature: "hiring",
    },
    {
      href: "/hiring/postings/applications",
      label: "Applications",
      icon: <Inbox aria-hidden="true" />,
      permission: "MANAGE_HIRING",
      feature: "hiring",
    },
    {
      href: "/hiring/talent-pool",
      label: "Talent pool",
      icon: <Star aria-hidden="true" />,
      permission: "MANAGE_HIRING",
      feature: "hiring",
    },
    {
      href: "/hiring/interviews",
      label: "Interviews",
      icon: <CalendarClock aria-hidden="true" />,
      anyPermission: ["MANAGE_HIRING", "APPROVE_HIRING"],
      feature: "hiring",
    },
    {
      /* The narrow door: an employee on an interview panel, or hiring for a role,
         sees the interviews that are theirs and nothing else about hiring. No
         permission can say who that is, so the rows are asked (`rows`). */
      href: "/hiring/my-interviews",
      label: "My interviews",
      icon: <CalendarCheck aria-hidden="true" />,
      rows: "interviews",
      feature: "hiring",
    },
    {
      href: "/hiring/offers",
      label: "Offers",
      icon: <FileCheck aria-hidden="true" />,
      anyPermission: ["MANAGE_HIRING", "APPROVE_HIRING"],
      feature: "hiring",
    },
    {
      /* Where an accepted offer lands. An employee is made from here, on request,
         and only where the company has Core HR. */
      href: "/hiring/hired",
      label: "Hired",
      icon: <UserCheck aria-hidden="true" />,
      permission: "MANAGE_HIRING",
      feature: "hiring",
    },
    {
      href: "/hiring/settings/pipelines",
      label: "Hiring settings",
      activePrefix: "/hiring/settings",
      icon: <SlidersHorizontal aria-hidden="true" />,
      permission: "MANAGE_HIRING",
      feature: "hiring",
    },
  ],

  /* Attendance, shifts, leave and overtime were split across "People" and
     nowhere. The site sells them as one module and the product computes them
     from one clock, so they are one group. */
  time: [
    {
      href: "/people/attendance",
      label: "Attendance",
      icon: <Clock aria-hidden="true" />,
      badgeSource: "notClockedIn",
      always: true,
    },
    {
      /* A month at a glance and any past day's roster. Its own route rather
         than a third tab on Attendance: that screen opens with a clock-in
         button, which is the wrong control to sit above a day in March, and a
         day somebody wants to send a colleague has to be linkable.
         `/payroll/payments/history` is the same split for the same reason.

         Unlike Attendance above it, there is no personal reading of this
         screen — it is a company-wide who-came-in calendar, never "my own
         attendance", so it needs a gate `always` would skip. `EDIT_RECORDS`
         is the nearest static permission to the page's own
         `useIsManager() || useCan("EDIT_RECORDS")` check (see
         `history-screen.tsx`); a manager with no `EDIT_RECORDS` still reaches
         the screen by URL, because a nav item is a visibility hint only and
         the page enforces the real rule. */
      href: "/people/attendance/history",
      label: "Attendance history",
      icon: <CalendarSearch aria-hidden="true" />,
      permission: "EDIT_RECORDS",
    },
    {
      /* Was reachable only from a link on the attendance screen. `shifts` is
         the flag the screen itself reads, so the nav asks the same question
         rather than a second one. */
      href: "/people/shifts",
      label: "Shifts",
      icon: <CalendarRange aria-hidden="true" />,
      feature: "shifts",
      /* The rota planner. Somebody on shifts reads their own rota, and answers
         cover requests, on their profile (`MyRota`). `EDIT_RECORDS` because the
         API gives its holders the rota permissions too. */
      anyPermission: [
        "MANAGE_ROTA",
        "MANAGE_SHIFTS",
        "APPROVE_SHIFT_SWAP",
        "EDIT_RECORDS",
      ],
    },
    {
      href: "/people/leave",
      label: "Leave",
      icon: <CalendarDays aria-hidden="true" />,
      badgeSource: "pendingLeave",
      always: true,
    },
    {
      href: "/people/overtime",
      label: "Overtime",
      icon: <Timer aria-hidden="true" />,
      /* No feature flag: overtime has its own on/off in its policy, and
         OrgFeatures has no key for it. Gating on the permission alone means
         a company that has not switched it on still sees an empty screen
         explaining how to, rather than nothing at all. */
      permission: "VIEW_SALARIES",
    },
  ],

  /* Seven real routes, not one page with a tab strip inside it — the same
     move made for hiring above, and for the same reason: a tab strip is
     invisible to anybody who has not already opened the page, and "where do
     I manage a section, a competency, a cycle" was a discoverability
     complaint about exactly that invisibility. Each item below used to be a
     `?tab=` value on `/performance`; the ids are unchanged; only the door is
     new. */
  performance: [
    {
      href: "/performance",
      label: "Overview",
      icon: <Target aria-hidden="true" />,
      always: true,
    },
    {
      href: "/performance/kpis",
      label: "Objectives",
      icon: <TrendingUp aria-hidden="true" />,
      always: true,
    },
    {
      /* `SkillsTab` itself decides mine/team/company; the nav only asks
         whether the company scores competencies at all. */
      href: "/performance/skills",
      label: "Competency ratings",
      icon: <GraduationCap aria-hidden="true" />,
      feature: "appraisals",
    },
    {
      /* `multiAppraiser` cannot be on while `appraisals` is off — the setup
         module refuses that combination — so one feature flag is enough to
         carry both. */
      href: "/performance/appraisers",
      label: "Who appraises whom",
      icon: <WhoAppraisesIcon aria-hidden="true" />,
      feature: "multiAppraiser",
      permission: "EDIT_RECORDS",
      needsPeriod: true,
    },
    {
      /* Was reachable only from inside one appraisal period. A module of its
         own in Performance, for whoever may see it. */
      href: "/performance/fairness",
      label: "Fairness check",
      icon: <FairnessIcon aria-hidden="true" />,
      feature: "appraisals",
      permission: "VIEW_FAIRNESS",
      needsPeriod: true,
    },
  ],

  /* The help desk *is* Employee Support: a queue of HR requests with owners
     and response targets, and the knowledge base the answers become. Both
     used to sit in the bottom block next to Settings, which read as "help
     with the software" and hid a module the site sells by name. */
  desk: [
    {
      href: "/help",
      label: "Help desk",
      icon: <LifeBuoy aria-hidden="true" />,
      always: true,
    },
    {
      href: "/help/kb",
      label: "Help articles",
      icon: <BookOpen aria-hidden="true" />,
    },
  ],
};

/**
 * Company-wide, and genuinely no module's.
 *
 * Reports reads across all six; Settings and Roles configure all six. Nothing
 * here would be true of one heading and false of the others, which is the test
 * for belonging in this block rather than in a module.
 *
 * Two lists rather than one so the sidebar can file each under its own row —
 * Reports and Settings — instead of four loose rows at the top level. Every
 * item that was in the single list is in exactly one of these two.
 */
const REPORT_ITEMS: NavItem[] = [
  {
    href: "/reports",
    label: "Reports",
    icon: <ChartNoAxesColumn aria-hidden="true" />,
    permission: "EXPORT_DATA",
  },
  /* `EDIT_RECORDS`, like the register, the nine-box and the cycle report it is
     built from: a comparison across people is only honest when the reader can
     see everybody, so the item is absent for everybody else rather than shown
     and refused. It replaced Explore, which had no gate on the route and gated
     each lens inside the screen; see the spec. `/reports/explore` redirects. */
  {
    href: "/reports/company",
    label: "Company reports",
    icon: <FileChartColumn aria-hidden="true" />,
    permission: "EDIT_RECORDS",
  },
];

const SETTINGS_ITEMS: NavItem[] = [
  {
    href: "/settings",
    label: "Settings",
    icon: <Settings aria-hidden="true" />,
    permission: "MANAGE_SETTINGS",
  },
  /* "Access", not "Roles": "role" also means a job and a vacancy (U58). */
  {
    href: "/settings/roles",
    label: "Access",
    icon: <ShieldCheck aria-hidden="true" />,
    permission: "MANAGE_ROLES",
  },
];

/**
 * Yours, then the modules (the six the site sells, with Projects and Wellness
 * after the ones that work), then the company's.
 *
 * Assembled rather than written out so the headings and their order come from
 * one place — see `MODULE_ITEMS` above.
 *
 * ## A module nobody can use yet sorts to the bottom
 *
 * `MODULES` is the site's own running order and is the right order for a page
 * arguing the product's shape. It is the wrong order for a sidebar somebody
 * works in all day: Recruitment sits third there and is the one group that
 * opens onto a "Coming soon" wall, so the nav put a door that goes nowhere
 * above four that go somewhere.
 *
 * A group sinks when **every** item in it is `soon`. That is a rule rather
 * than a hardcoded "hiring last", and the difference matters in both
 * directions: the day the module ships, deleting `soon: true` puts it back in
 * the site's order with no change here, and a different module that starts as
 * a preview sinks without anybody remembering to add it.
 *
 * A group with a mix — one unbuilt screen among four real ones — does not
 * sink. Sorting on "some" would drop a group people use for the sake of one
 * item in it, which is the opposite of the point.
 *
 * `moduleBlock` below splits the groups in two without reordering either side,
 * so the groups that stay keep the site's order exactly.
 */
const comingSoon = (group: { items: readonly NavItem[] }): boolean =>
  group.items.length > 0 && group.items.every((item) => item.soon === true);

/** Which paid module pays for each nav group. Personal and company-wide groups never lock. */
const BILLING_MODULE_OF: Record<ModuleId, BillingModule> = {
  "core-hr": "CORE_HR",
  payroll: "PAYROLL",
  time: "TIME_AND_LEAVE",
  hiring: "RECRUITMENT",
  performance: "PERFORMANCE",
  desk: "HELPDESK",
};

/**
 * The icon each module's own row wears in the sidebar's top level.
 *
 * `Record<ModuleId, …>`, like `MODULE_ITEMS` above, so a seventh module stops
 * this file compiling until somebody picks one.
 */
const MODULE_ICON: Record<ModuleId, React.ReactNode> = {
  "core-hr": <UsersRound aria-hidden="true" />,
  payroll: <Banknote aria-hidden="true" />,
  hiring: <BriefcaseBusiness aria-hidden="true" />,
  time: <CalendarDays aria-hidden="true" />,
  performance: <Target aria-hidden="true" />,
  desk: <LifeBuoy aria-hidden="true" />,
};

/**
 * The modules block: the modules that work in the site's order, then `extras`
 * (Projects and Wellness: in the block, not sold), then any module that is still
 * "Coming soon" — see `comingSoon` above.
 *
 * The extras go before the unbuilt module rather than after it for the reason the
 * sinking rule exists: a door that goes nowhere is never allowed above one that
 * goes somewhere. Exported so that rule is a function a test can call with a
 * module that is not built, which no real module is today.
 */
export function moduleBlock(
  modules: readonly NavGroup[],
  extras: readonly NavGroup[],
): NavGroup[] {
  return [
    ...modules.filter((group) => !comingSoon(group)),
    ...extras,
    ...modules.filter(comingSoon),
  ];
}

export const NAV: NavGroup[] = [
  { id: "home", items: PERSONAL },
  ...moduleBlock(
    MODULES.map((module) => ({
      id: module.id,
      heading: module.label,
      icon: MODULE_ICON[module.id],
      billingModule: BILLING_MODULE_OF[module.id],
      items: MODULE_ITEMS[module.id],
    })),
    [
      {
        id: "projects",
        heading: "Projects",
        zone: "modules",
        icon: <FolderKanban aria-hidden="true" />,
        items: PROJECT_ITEMS,
      },
      {
        id: "wellness",
        heading: "Wellness",
        zone: "modules",
        icon: <HeartPulse aria-hidden="true" />,
        items: WELLNESS_ITEMS,
      },
    ],
  ),
  {
    id: "reports",
    heading: "Reports",
    icon: <ChartNoAxesColumn aria-hidden="true" />,
    items: REPORT_ITEMS,
  },
  {
    id: "settings",
    heading: "Settings",
    icon: <Settings aria-hidden="true" />,
    items: SETTINGS_ITEMS,
  },
];

/* -------------------------------------------------------------------------- */

/**
 * Drops what this person cannot use, and what this company has not turned on.
 *
 * Two separate questions, deliberately kept separate:
 *
 * - **Permission** is about the person. A staff member does not see the payroll
 *   screens because they are not theirs to open.
 * - **Feature** is about the company. Nobody sees Loans until somebody answers
 *   "yes" to the loans question, because a business that does not lend to staff
 *   should not carry the concept around.
 *
 * - **Assistant** is about the server. Nobody sees the assistant until a
 *   credential is set on the API, because until then there is nothing behind the
 *   door. `facts.assistantWired` is `useAssistantAvailable().available`, read
 *   from a cache the shell already holds — see `lib/store/ai.ts`.
 * - **Rows** is about neither. Some things are the reader's because of what is
 *   in the table, not because of a grant: a one-to-one belongs to its two
 *   participants. `facts.rows` carries those answers — see `NavRowFact`.
 *
 * An item needs to pass all four. `always: true` opts out of the **permission**
 * check only — a feature flag still hides an item, because a capability the
 * company has switched off has no screen to show, and none of the other three
 * questions is about the reader's grants.
 *
 * A group whose every item is filtered out disappears with its heading. A
 * heading over nothing is worse than no heading, and with the groups now named
 * after the modules it is also the mechanism that keeps the promise: a company
 * with hiring switched off has no "Recruitment" heading rather than an empty
 * one, and a five-person business sees four or five headings, not six.
 *
 * While permissions are still loading, `permissions` is the token's claim set,
 * which is the same answer in all but the rarest case (a role edited in another
 * tab mid-session). Rendering the fuller nav and settling is better than
 * flashing an empty sidebar at everybody on every load.
 *
 * ## A fifth question, asked last: is the module paid for
 *
 * `billing` is checked after everything above, not instead of it — a lock
 * narrows what visibility already produced, it never widens it. An employee
 * who cannot see Payroll by permission still cannot see it when the company's
 * plan includes Payroll; there is nothing to lock because there was nothing to
 * show. `moduleLocked` (see `lib/billing.ts`) is itself the source of the
 * `enforced`/`billing: null` defaults — `undefined` here reads the same as
 * `null` to it, which is why the parameter can be optional without a second
 * copy of that reasoning.
 */
export function visibleNav(
  groups: readonly NavGroup[],
  permissions: ReadonlySet<PermissionKey>,
  features: Partial<Record<FeatureKey, boolean>>,
  /**
   * The answers that are about neither the person nor the company — see
   * `NavFacts`. Defaults to `NOTHING_ANSWERED_YET`, which hides everything
   * that depends on one; the reasoning for that direction is on the type.
   */
  facts: NavFacts = NOTHING_ANSWERED_YET,
  /**
   * The company's billing snapshot. Optional so every caller and test from
   * before this question existed keeps compiling unchanged — see the doc
   * above.
   */
  billing?: ApiBilling | null,
): NavGroup[] {
  return groups
    .map((group) => {
      const items = group.items.flatMap((item) => {
        if (item.feature !== undefined && features[item.feature] === false) {
          return [];
        }
        /* A collaborator is shown the one room that is theirs and no door to any other:
           not hiring, not employees, not payroll, not even Home. The first question
           asked, so no later rule can let a row through for them. */
        if (facts.collaborator) {
          return item.rows === "interviews" ? [item] : [];
        }
        if (item.assistant && !facts.assistantWired) return [];
        if (item.earlyPay && !facts.earlyPay) return [];
        if (item.hideWhenEarlyPayOff && facts.earlyPayHidden) return [];
        /* Both: switched on at the company means nothing if we have not
           allowed it. The API sends them that way already; this does not
           lean on it. */
        if (item.lending === "on" && !(facts.lending && facts.lendingOn))
          return [];
        if (item.lending === "allowed" && !facts.lending) return [];
        /* Before the permission checks, and before `always`, because it is a
           different question from all of them: `always` opts out of asking
           about the *reader*, and this is not about the reader. */
        if (item.rows !== undefined && !facts.rows[item.rows]) return [];

        /* Two destinations, one label. Resolved here rather than in the shell
           so every consumer of `visibleNav` — the sidebar, the mobile sheet,
           the command palette — gets the same answer without asking about
           permissions again. See `personalHref`. */
        if (item.personalHref !== undefined) {
          const permitted =
            item.permission === undefined || permissions.has(item.permission);
          return [permitted ? item : { ...item, href: item.personalHref }];
        }

        if (item.always) return [item];
        if (item.anyPermission) {
          return item.anyPermission.some((p) => permissions.has(p))
            ? [item]
            : [];
        }
        if (item.permission === undefined) return [item];
        return permissions.has(item.permission) ? [item] : [];
      });

      const locked =
        group.billingModule !== undefined &&
        moduleLocked(billing ?? null, group.billingModule);

      return {
        ...group,
        items: locked
          ? items.map((item) => ({
              ...item,
              locked: true,
              href: "/billing/pay",
            }))
          : items,
      };
    })
    .filter((group) => group.items.length > 0);
}

/* -------------------------------------------------------------------------- */

const HOME = { href: "/dashboard", label: "Home" } as const;

/** Every href the sidebar could ever show anybody, before any gate. */
const NAV_HREFS: ReadonlySet<string> = new Set(
  NAV.flatMap((group) => group.items.map((item) => item.href)),
);

/**
 * Whether a link to `href` leads somewhere this reader may go.
 *
 * Only a sidebar route can be judged here: a record, a period or a payslip is
 * not a door in the nav, and the page behind it answers for itself. `visible`
 * is `visibleNav`'s answer for the reader, or `null` when nothing has said
 * (a page rendered outside the shell), which leaves every link as it was.
 */
export function navRouteReachable(
  href: string,
  visible: readonly NavGroup[] | null,
): boolean {
  if (visible === null || !NAV_HREFS.has(href)) return true;
  return visible.some((group) =>
    group.items.some((item) => item.href === href && item.locked !== true),
  );
}

/**
 * Where a page's "Back to …" link goes for this reader.
 *
 * UAT 23 Nov (SELF-12, U57): an employee's payslip said "Back to Monthly
 * payroll" and a one-to-one said "Back to People", and both opened onto pages
 * that turn them away. A parent the reader cannot open is replaced by Home.
 */
export function backTarget(
  crumb: { href: string; label: string },
  visible: readonly NavGroup[] | null,
): { href: string; label: string } {
  return navRouteReachable(crumb.href, visible) ? crumb : HOME;
}
