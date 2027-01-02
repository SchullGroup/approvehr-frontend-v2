"use client";

import {
  isValidElement,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useCloseOnEscape } from "@/hooks/use-close-on-escape";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { useCanGoBack } from "@/lib/nav-history";
import { Logo } from "@/components/brand/logo";
import {
  Avatar,
  Badge,
  HeaderSlot,
  HeaderSlotProvider,
  RowActions,
} from "@/components/ui";
import { CommandPalette } from "./command-palette";
import { isCardPage } from "./card-pages";
import { GuidedTour, openTour } from "./tour/guided-tour";
import {
  DECIDING_PERMISSIONS,
  NAV,
  backTarget,
  navRouteReachable,
  visibleNav,
  type NavGroup,
  type BadgeSource,
  type NavFacts,
} from "./nav";
import { SidebarNav } from "./sidebar";
import { SessionRoleBadge } from "./role-badge";
import {
  hasAnyPermission,
  hasPermission,
  useCan,
  useIsManager,
  usePermissions,
} from "@/lib/permissions";
import { useEntersOvertime } from "@/lib/store/overtime";
import { useFeatures, useShowsSubsections } from "@/lib/store/features";
import { useAssistantAvailable } from "@/lib/store/ai";
import { useUnreadCount } from "@/lib/store/notifications";
import { useApprovalQueue } from "@/lib/store/approvals-api";
import { useLeaveRequests } from "@/lib/store/leave-api";
import { useAttendanceRoster, type RosterState } from "@/lib/store/attendance";
import { useIsCollaborator } from "@/lib/hiring/access/collaborator";
import { CollaboratorGate } from "./collaborator-gate";
import { useHaveInterviews } from "@/lib/hiring/pipeline/use-mine";
import { useLeadsTeam } from "@/lib/store/team-tasks";
import { useProgramsNav } from "@/lib/store/programs";
import { useNavHint } from "@/lib/store/nav-hint";
import { programIdOfPath, withPrograms } from "./programs-nav";
import { useAmIInAOneOnOne } from "@/lib/store/one-on-ones";
import { useHaveIAnySignatures } from "@/lib/store/signatures";
import { APPROVE_PERMISSIONS } from "@/app/(app)/approvals/approve-permissions";
import { useSession } from "@/lib/store/session";
import { useCompanyLogo } from "@/lib/store/company";
import { HolidayBanner } from "./holiday-banner";
import { InstallPrompt } from "./install-prompt";
import { VerificationBanner } from "./verification-banner";
import { BillingBanner } from "./billing-banner";
import { BillingGate } from "./billing-gate";
import { useBilling } from "@/lib/billing";
import { useDismiss } from "@/hooks/use-dismiss";

/**
 * The app shell. The sidebar is a light surface rather than a saturated slab:
 * navigation is chrome, and chrome should not compete with the data it frames.
 * The active route is marked with a soft accent tint plus aria-current, so the
 * position is available to assistive technology and not only to the eye.
 */
/**
 * The sidebar's answer for the signed-in reader, for the page headers under it:
 * a "Back to …" link must not point at a page the sidebar hides from them.
 * `null` outside the shell, which leaves every link as written.
 */
const VisibleNavContext = createContext<readonly NavGroup[] | null>(null);

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  /* Desktop only: hide the sidebar for a full-width page. Remembered per browser. */
  const [collapsed, setCollapsed] = useState(false);
  /* Off until the saved choice has been read, so a page that opens collapsed
     is collapsed at once rather than seen closing. */
  const [eased, setEased] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read after mount to match the server render
      setCollapsed(localStorage.getItem("sidebar-collapsed") === "1");
    } catch {
      /* storage unavailable: stay open */
    }
    const frame = requestAnimationFrame(() => setEased(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((was) => {
      try {
        localStorage.setItem("sidebar-collapsed", was ? "0" : "1");
      } catch {
        /* not remembered */
      }
      return !was;
    });
  const [searchOpen, setSearchOpen] = useState(false);
  /* What the header search opens with. Empty from the button and from `/`; the
     sidebar's Find hands over what was typed when it has no page to offer. */
  const [searchSeed, setSearchSeed] = useState("");
  const pathname = usePathname();
  /* Invited to help hire, with no record in the company and nothing to open but one
     room. The chrome around that room is theirs too: no people search (the staff
     directory is not theirs to browse), no tour of a sidebar they do not have. */
  const collaborator = useIsCollaborator();
  /* One roster read for the whole chrome, handed to both readers.
     `useNavBadges` used to make this call itself; the clock menu needs the
     same answer, and a second call would be a second `GET /attendance/roster`
     on every page load whose answer could differ from the badge's — leaving
     the sidebar count and the clock menu disagreeing about whether you are on
     the clock. */

  /* The `/` shortcut the search button's own `kbd` promises. Ignored while
     already typing somewhere — a `/` in a note or an amount must reach the
     field it was typed into, not hijack the page out from under it. */
  useEffect(() => {
    if (collaborator) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (typing) return;
      event.preventDefault();
      setSearchSeed("");
      setSearchOpen(true);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [collaborator]);

  /* The sidebar is filtered by who is looking, what the company turned on,
     whether an assistant is answering, and what the rows say. Every hook here
     answers from a cache after first load, so this is not a request per
     render — see their headers. `useAssistantAvailable` was a per-component
     `useState` until the nav started reading it; it is a session-wide
     singleton now for exactly this line. */
  const { permissions } = usePermissions();
  const features = useFeatures();
  const { available: assistantWired } = useAssistantAvailable("assistant");
  /* Asked again here rather than lifted out of `useNavBadges`: the answer is a
     shared, session-cached fact about one person (see `useIsManager`), so a
     second reader is a map lookup, and threading it between two hooks in this
     file would couple the sidebar's filter to the badge counts. */
  const isManager = useIsManager();
  /* On its own line rather than `||`-ed into `rosterIsRead` below: a
     short-circuit would skip a hook on whichever render an earlier term
     answers true, and hooks must run in the same order every render. */
  const { employeeId: myEmployeeId } = useSession();

  /* The chrome's one roster read, handed to both things that need it --
     `useNavBadges` used to make it itself, and a second call would be a second
     `GET /attendance/roster` per page load whose answer could differ from the
     badge's, leaving the sidebar count and the clock menu disagreeing about
     whether you are on the clock.

     Both readers are conditional, and for one kind of account neither ever
     fires: an account with no employee record has nothing to clock, and one
     without `EDIT_RECORDS` or a direct report is not shown the `notClockedIn`
     count. That account is refused this read -- correctly, see
     `attendance/router.ts#attendanceScope` -- so asking was a guaranteed 403
     on every page it opened. Both facts are known here, so it no longer asks.
     Nothing rendered changes either way: the badge reads 0 and the clock menu
     is absent. */
  const rosterIsRead =
    Boolean(myEmployeeId) ||
    isManager ||
    hasPermission(permissions, "EDIT_RECORDS");
  const roster = useAttendanceRoster(undefined, rosterIsRead);
  const badges = useNavBadges(roster);

  /* One-to-ones: showing to somebody who manages people, or who is in one as
     the report.
     ---------------------------------------------------------------------
     `isManager` is already in this component for the approvals badge, so the
     first half costs nothing. The second half is a request, and it is skipped
     for a manager — `enabled` is false there, so the hook passes a null key
     and fetches nothing. The item is already showing on the first ground; a
     second reason to show it is not worth a round trip.

     Which puts the one request on exactly the people this is for: an employee
     with no reports, once per session, and the answer is usually an empty
     list. */
  const inAOneOnOne = useAmIInAOneOnOne(!isManager);

  /* Signatures: showing to somebody who can send, or who has one of their own.
     ---------------------------------------------------------------------
     Same shape as above and the same skip: `EDIT_RECORDS` is the permission
     the API requires to send, so anybody holding it gets the row on that
     ground and the request is not made for them. Everybody else pays one
     request per session to find out whether the module is theirs. */
  const canSendForSignature = hasPermission(permissions, "EDIT_RECORDS");
  const haveSignatures = useHaveIAnySignatures(!canSendForSignature);

  /* Interviews: showing to somebody on a panel, invited to one, or hiring for a
     role. A panelist holds none of the hiring permissions, which is the point of
     the page, so no permission can answer it: one request per session. */
  const haveInterviews = useHaveInterviews(true);

  /* Team tasks: showing to somebody who leads people, which only the rows can
     say (one request per session, never waited on), and to HR, who read
     everybody's finished work there whether or not anybody reports to them. */
  const leadsTeam = useLeadsTeam(features.projects === true);
  const readsEveryonesWork =
    features.projects === true && hasPermission(permissions, "EDIT_RECORDS");

  /* Programs: the rows under Projects, and whether the Master view is theirs.
     One request for the list, made once Projects is known to be on, and nothing
     while it is off. */
  const programsNav = useProgramsNav(features.projects === true);
  const navHint = useNavHint();

  /* Overtime: showing to whoever sees pay, and to a head of department where the
     head enters it. Only somebody who leads people is asked about. */
  const seesOvertime = hasPermission(permissions, "VIEW_SALARIES");
  const entersOvertime = useEntersOvertime(
    !seesOvertime &&
      (isManager || hasPermission(permissions, "APPROVE_LEAVE_DEPARTMENT")),
  );

  const ratesCompetencies = useShowsSubsections();

  const facts: NavFacts = useMemo(
    () => ({
      assistantWired,
      earlyPay: features.earlyPay,
      /* Whoever answers the requests keeps the page: there may be earlier ones on
         it. For everybody else it opened on "not available here yet". */
      earlyPayHidden:
        features.earnedWage === false ||
        (features.earnedWageOffered === false &&
          !hasPermission(permissions, "APPROVE_LOANS")),
      lending: features.lending,
      lendingOn: features.lendingOn,
      /* Hidden until the settings have been read too: a row that appears late
         beats one that vanishes under a pointer. */
      competenciesOff: features.loading || !ratesCompetencies,
      rows: {
        "one-on-ones": isManager || inAOneOnOne,
        signatures: canSendForSignature || haveSignatures,
        interviews: haveInterviews || collaborator,
        "team-tasks": leadsTeam || readsEveryonesWork,
        /* Both must agree. The programs answer is the API's, read from the
           sign-in token, and a token outlives a revoked grant by minutes; the
           permission set is confirmed from the database once it arrives, which
           is what the Overview page itself checks. Asking only the first drew a
           row that opened a page saying "not part of your access". */
        "master-view":
          programsNav.seesAll && hasPermission(permissions, "SEE_ALL_WORK"),
        approvals:
          isManager || hasAnyPermission(permissions, DECIDING_PERMISSIONS),
        "agrees-objectives":
          isManager || hasPermission(permissions, "EDIT_RECORDS"),
        exits:
          isManager ||
          hasPermission(permissions, "EDIT_RECORDS") ||
          hasPermission(permissions, "START_EXIT_DEPARTMENT"),
        "my-team": isManager,
        overtime: seesOvertime || entersOvertime,
      },
      collaborator,
    }),
    [
      assistantWired,
      features.earlyPay,
      features.earnedWage,
      features.earnedWageOffered,
      features.lending,
      features.lendingOn,
      features.loading,
      ratesCompetencies,
      isManager,
      seesOvertime,
      entersOvertime,
      inAOneOnOne,
      canSendForSignature,
      haveSignatures,
      haveInterviews,
      leadsTeam,
      readsEveryonesWork,
      programsNav.seesAll,
      permissions,
      collaborator,
    ],
  );
  const billing = useBilling();
  /* The static rows plus the program rows, then the one gating function. A
     project's page lights its program's row only while it is the open page. */
  const runtimeNav = useMemo(
    () =>
      withPrograms(NAV, programsNav, {
        programId: programIdOfPath(pathname),
        hint:
          navHint &&
          (pathname === navHint.path || pathname.startsWith(`${navHint.path}/`))
            ? navHint
            : null,
      }),
    [programsNav, pathname, navHint],
  );
  const groups = useMemo(
    () => visibleNav(runtimeNav, permissions, features, facts, billing),
    [runtimeNav, permissions, features, facts, billing],
  );

  /* Find's last resort, when no page matches what was typed: the header's
     people search, opened with the same words so nobody types them twice. */
  const searchPeople = (typed: string) => {
    setOpen(false);
    setSearchSeed(typed);
    setSearchOpen(true);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      {/* Top bar */}
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface">
        <div className="flex h-14 items-center gap-3 px-4 sm:px-5">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="portal-nav"
            aria-label={open ? "Close navigation" : "Open navigation"}
            data-tour="nav-toggle"
            className="rounded-md p-2 text-ink hover:bg-canvas lg:hidden"
          >
            {open ? (
              <X aria-hidden="true" className="size-5" />
            ) : (
              <Menu aria-hidden="true" className="size-5" />
            )}
          </button>

          {/* The wordmark costs 149px and a phone has 375. With it, the whole
              right-hand cluster sat past the right edge: the user menu's own
              right edge measured 405 on a 375 viewport *before* the clock icon
              was added here, so the avatar was already clipped and adding a
              sixth control made it 443. The mark alone is 28px and everything
              fits. `showWordmark` already existed on `Logo` for exactly this.
              `shrink-0` on the link so the mark is never squashed instead. */}
          <Link
            href="/dashboard"
            aria-label="ApproveHR home"
            className="shrink-0 text-ink hover:opacity-80"
          >
            {/* The wordmark waits for `lg`.
                ------------------------------
                It is 149px against the mark's 28, and at 768 it and the
                search field arrive at the same breakpoint — together they put
                the row 28px past the viewport and clipped the control on the
                end. One of the two had to move, and between a logotype and
                the control people use to find a colleague, the logotype is
                the one that can wait: the mark is still there, still links
                home, and the company name sits next to it in the switcher. */}
            <Logo size={24} className="hidden lg:block" />
            <Logo size={24} showWordmark={false} className="lg:hidden" />
          </Link>

          <CompanySwitcher />

          {!collaborator && (
            <button
              type="button"
              onClick={() => {
                setSearchSeed("");
                setSearchOpen(true);
              }}
              data-tour="search"
              className={cn(
                /* The same field as the sidebar's Find: one height, one border,
                   one fill and one icon size, so the two read as the same
                   control. */
                "ml-auto hidden h-10 items-center gap-2 rounded-md border border-field-line bg-surface",
                "px-3 text-body-sm text-muted transition-colors",
                /* Three widths rather than one fixed 16rem, and no shrinking.
                 ----------------------------------------------------------
                 It was `md:w-64` and could not give way, so at 768 — the
                 width it first appears at — the row ran 21px past the
                 viewport and the user control on the end was clipped.
                 Letting it *shrink* fixed the overflow and produced something
                 worse: at 768 the field compressed until its label read "S",
                 which is a search box that looks broken rather than one that
                 is narrow. A control that cannot show what it is should get
                 smaller in steps somebody chose, and never below its own
                 name. */
                "hover:border-ink-soft hover:text-body md:flex",
                "md:w-40 lg:w-64",
              )}
            >
              <Search aria-hidden="true" className="size-4 shrink-0" />
              {/* Short at `md`, where the field is 10rem and the full sentence
                would be clipped mid-word. */}
              <span className="flex-1 truncate text-left lg:hidden">
                Search…
              </span>
              <span className="hidden flex-1 truncate text-left lg:block">
                Search people, roles…
              </span>
              <kbd className="text-meta text-faint">/</kbd>
            </button>
          )}

          <div
            className={cn(
              "ml-auto flex items-center gap-1.5",
              !collaborator && "md:ml-0",
            )}
          >
            {/* Hides every money figure on every screen, in one click. Here
                rather than on each table because the value of the control is
                that nothing is left showing: a per-table icon would mean a
                directory of two hundred salaries needed two hundred clicks, and
                the row somebody forgot is the one that matters. It hides; what
                decides who may *know* a salary is `VIEW_SALARIES` on the
                server, which does not send the number at all. */}
            {/* Light or dark. The preference and both halves that apply it
                already existed; the only way to reach it was Settings →
                Appearance, which is a page load away from wherever somebody
                notices the room has got dark. The Appearance screen keeps the
                explanation — including that this is per-browser and not synced
                — and this is the same one setting, in the chrome. */}

            {/* Clocking in and out without leaving the page you are on.
                Absent for an account with no employee record, and for a
                company that has never clocked anybody in — see the header of
                `clock-menu.tsx` for both, and for the day-one consequence of
                the second. */}

            {/* Was a button that did nothing, labelled "3 unread" whatever the
                truth was. Now a link to the inbox with the real count — the
                dot is absent when there is nothing to see, because a
                permanent alert is not an alert. */}
            <Link
              href="/notifications"
              aria-label={
                badges.unreadNotifications > 0
                  ? `Notifications, ${badges.unreadNotifications} unread`
                  : "Notifications"
              }
              className="relative rounded-md p-2 text-muted transition-colors hover:bg-canvas hover:text-ink"
            >
              <Bell aria-hidden="true" className="size-4" />
              {badges.unreadNotifications > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-accent ring-2 ring-surface"
                />
              )}
            </Link>

            <UserMenu />
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Sidebar. Find stays pinned at the top; the list under it is the part
            that scrolls, and at the top level it rarely has to. Two instances
            of one list: this column is always mounted and hidden below `lg`
            by CSS, the drawer below exists only while it is open. Each keeps
            its own Find text and drill state, both derived from the route. */}
        <aside
          data-tour="nav"
          id="portal-nav-desktop"
          inert={collapsed}
          className={cn(
            /* Width and the hairline ease together, and the column inside keeps
               its own width so the labels slide out of view instead of
               reflowing as the box narrows.

               `overflow-clip`, not `overflow-hidden`: hidden makes this box a
               scroll container, and a sticky child then sticks to *it*, which
               never scrolls, so the menu rode away with the page and only the
               Collapse button was left in view. Clip cuts the overflow without
               becoming a scroller. */
            "no-print sidebar-surface hidden shrink-0 overflow-clip border-r lg:block",
            eased &&
              "transition-[width,border-color,opacity] duration-300 ease-[var(--ease-in-out-soft)] motion-reduce:transition-none",
            collapsed
              ? "border-transparent opacity-0 lg:w-0"
              : "border-line opacity-100 lg:w-60",
          )}
        >
          <div className="sticky top-14 flex h-[calc(100dvh-3.5625rem)] w-60 flex-col">
            <SidebarNav
              groups={groups}
              pathname={pathname}
              badges={badges}
              onNavigate={() => setOpen(false)}
              onSearchPeople={collaborator ? undefined : searchPeople}
              variant="desktop"
            />
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded
              aria-controls="portal-nav-desktop"
              className="mx-3 mb-3 mt-1 flex items-center gap-2 rounded-md px-3 py-2 text-body-sm text-muted hover:bg-canvas hover:text-ink"
            >
              <PanelLeftClose aria-hidden="true" className="size-4" />
              Collapse
            </button>
          </div>
        </aside>

        {/* Mobile drawer */}
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="absolute inset-0 bg-scrim/40"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div
              id="portal-nav"
              className="sidebar-surface absolute inset-y-0 left-0 flex w-72 max-w-full flex-col shadow-xl"
            >
              <SidebarNav
                groups={groups}
                pathname={pathname}
                badges={badges}
                onNavigate={() => setOpen(false)}
                onSearchPeople={collaborator ? undefined : searchPeople}
                onClose={() => setOpen(false)}
                variant="drawer"
              />
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={false}
          aria-controls="portal-nav-desktop"
          aria-label="Show sidebar"
          tabIndex={collapsed ? 0 : -1}
          className={cn(
            "no-print fixed left-2 top-[4.25rem] z-20 hidden rounded-md border border-line bg-surface p-2 text-muted shadow-sm hover:text-ink lg:block",
            eased &&
              "transition-[opacity,transform] duration-300 ease-[var(--ease-out-soft)] motion-reduce:transition-none",
            collapsed
              ? "translate-x-0 opacity-100"
              : "pointer-events-none -translate-x-2 opacity-0",
          )}
        >
          <PanelLeftOpen aria-hidden="true" className="size-4" />
        </button>

        <main id="main" className="min-w-0 flex-1">
          {/* One sticky wrapper for all four, not one each. Each banner used
              to carry its own `sticky top-14 z-20` — harmless with at most
              one of them ever showing at once, but two independently-sticky
              siblings at the same offset paint over each other after a short
              scroll rather than stacking, the moment a second one is ever
              active. The wrapper is what stays pinned to the header's
              height; a banner that renders null costs the column nothing, so
              the ones still showing collapse up to fill its place exactly as
              they did before. */}
          <div className="sticky top-14 z-20 flex flex-col">
            {/* First, because losing access to the company's data outranks
                an unverified email or an uninstalled app. */}
            <BillingBanner />
            <VerificationBanner />
            {/* Below the verification strip, because verifying an email is
                something you have to do and installing the app is a
                suggestion. Renders nothing on a desktop, nothing if it is
                already installed, and nothing in a browser that cannot
                install — see the component. */}
            <InstallPrompt />
            {/* Last of the four, and the only one that is ever gone within
                days on its own: the others persist for as long as their
                condition holds (a locked plan, an unverified email, an
                installable browser); this one is on screen only while a
                confirmed holiday sits inside its own two-day window. Same
                dismiss shape as InstallPrompt — see the component. */}
            <HolidayBanner />
          </div>
          <CollaboratorGate>
            <VisibleNavContext.Provider value={groups}>
              <BillingGate>
                <HeaderSlotProvider>
                  {isCardPage(pathname) ? (
                    children
                  ) : (
                    <LedgerPage>{children}</LedgerPage>
                  )}
                </HeaderSlotProvider>
              </BillingGate>
            </VisibleNavContext.Provider>
          </CollaboratorGate>
        </main>
      </div>

      {searchOpen && !collaborator && (
        <CommandPalette
          nav={groups}
          initialQuery={searchSeed}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {/* Mounted here rather than on a page: it points at this shell's own
          chrome, which is the only thing present on every route. It renders
          nothing at all unless the signed-in account has never dismissed it,
          or somebody opens it from the account menu. */}
      {!collaborator && <GuidedTour />}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Counts the sidebar shows. Read from the same connected-aware hooks the
 * screens themselves read, so the badge and the page can never disagree —
 * which they did while the numbers were literals in nav.tsx.
 *
 * That guarantee covered the data and missed the audience, twice over, and
 * then missed the connection on top of both:
 *
 * - `buildApprovalQueue` over the raw stores was the company's whole pending
 *   queue, unscoped, and the badge showed its length to everybody — a plain
 *   employee's own "My approvals" read 6 while the page itself, correctly,
 *   told them approving is not part of their role. Same `canApprove` question
 *   `approvals/inbox.tsx` already answers before it renders anything, asked
 *   here before the count is even computed.
 * - `pendingLeave` and `notClockedIn` had the identical unscoped-audience
 *   defect: the whole company's pending leave, and a full roster's
 *   absentees, shown to every employee under a badge sitting on their own
 *   personal "Time off" and "Attendance" links.
 * - All three were also reading `useApprovalStore` / `useLeaveStore` /
 *   `useAttendanceStore` / `useEmployeeStore` directly — the demo-only,
 *   localStorage-backed stores, never the dual-mode hooks the real pages
 *   call. Connected, those stores hold whatever the seed last wrote and
 *   nothing this company has ever done, so a connected company with an
 *   empty approvals queue still showed the demo seed's leftover "9". Fixed
 *   by reading the same `useApprovalQueue` / `useLeaveRequests` /
 *   `useAttendanceRoster` hooks the approvals inbox, the leave screen and
 *   the attendance screen already call.
 */
function useNavBadges(roster: RosterState): Record<BadgeSource, number> {
  const unread = useUnreadCount();
  const isManager = useIsManager();
  const { permissions } = usePermissions();
  const { employeeId } = useSession();
  const canApprove =
    isManager || hasAnyPermission(permissions, APPROVE_PERMISSIONS);
  /* The nearest static permission to the "Attendance history" nav item's own
     `useIsManager() || useCan("EDIT_RECORDS")` gate — a plain employee has no
     business seeing how many of their colleagues have not clocked in today. */
  const canSeeRoster = isManager || hasPermission(permissions, "EDIT_RECORDS");

  const approvalQueue = useApprovalQueue();
  /* An empty string matches nobody's id rather than nobody's filter — the same
     idiom `session.actingId` uses elsewhere for the same reason: the honest
     "mine" answer for an account with no linked employee record is zero, not
     the whole company's pending requests. */
  const myLeave = useLeaveRequests({
    employeeId: employeeId ?? "",
    status: "pending",
  });

  return {
    unreadNotifications: unread,
    approvals: canApprove ? approvalQueue.counts.pending : 0,
    pendingLeave: myLeave.total,
    /* `roster.tracked` is false for a company that has never clocked anyone
       in — every row still reads "absent" in that state (see `RosterState`'s
       own header), and counting them would claim a wall of no-shows on a day
       nobody was ever asked to clock in for. */
    notClockedIn:
      canSeeRoster && roster.tracked
        ? roster.rows.filter((r) => r.status === "ABSENT").length
        : 0,
  };
}

/* `resolveActiveHref` and `isNavItemActive` moved to `sidebar-model.ts` with the
   rest of the sidebar's logic, so the level the sidebar opens on and the row it
   lights are decided by one rule. Re-exported because the tests, and anything
   that wanted "is this row the current page", import it from here. */
export { isNavItemActive } from "./sidebar-model";

/* -------------------------------------------------------------------------- */

/**
 * Who you are signed in as, and the way back out.
 *
 * Shows the *session* user rather than the seed `CURRENT_USER`, so switching
 * accounts on the sign-in screen actually changes the product. Sign-out is a
 * real affordance rather than a decorative menu — without it the gate would be
 * a one-way door and switching roles would mean clearing site data.
 *
 * ## Why the role is here and not only on `/profile`
 *
 * This is the one place a name is on screen on every route, which makes it the
 * one place the *kind* of user can be stated on every route. The product shows a
 * different app per role by design — the sidebar is filtered by permission and
 * by feature — and until this badge existed nothing told you which of those apps
 * you were looking at. See `lib/roles.ts`.
 *
 * The badge sits beside the name from `sm` up and inside the open menu always.
 * On a 320px top bar there is room for the avatar and the chevron and not much
 * else, and a role name that pushed the sign-out affordance off screen would be
 * a worse trade than one extra tap.
 */
function UserMenu() {
  const { displayName, employee, employeeId, user, mode, signOut } =
    useSession();
  const [open, setOpen] = useState(false);
  const { mounted, closing } = useDismiss(open, 170);
  const trigger = useRef<HTMLButtonElement>(null);
  useCloseOnEscape(open, () => setOpen(false), trigger);
  /* Invited to help hire: no personnel file, so no profile and no documents of their
     own to open, and no sidebar to take a tour of. */
  const collaborator = useIsCollaborator();
  /* The company's Settings hub is the administrator's. Everybody else is sent to
     the two pages under it that are theirs (UAT 23 Nov, SELF-12: "Settings" in
     the account menu opened onto "You cannot open Settings"). */
  const managesSettings = useCan("MANAGE_SETTINGS");
  const ownSettingsOnly = collaborator || !managesSettings;

  /* No seed fallback. `UserMenu` only renders behind `AuthGate`, so a missing
     name means the session is mid-load rather than absent — and borrowing a
     mock employee's name is how a menu ends up telling somebody they are
     signed in as a person they have never met. */
  const name = displayName ?? "Your account";
  /* An API user has no job title — that lives on the employee record — so the
     subtitle falls back through employee, then to the mode itself, which is
     more useful than a blank line. */
  const subtitle =
    employee?.jobTitle ??
    (DEMO_ENABLED && mode === "offline" ? "Demo session" : "Signed in");
  const email = user?.email ?? employee?.email ?? null;

  return (
    <div className="relative">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 text-left hover:bg-canvas"
      >
        <Avatar name={name} employeeId={employeeId} size="xl" tone="accent" />
        {/* Name, subtitle and role badge from `lg`, not `sm`.
            ----------------------------------------------------
            The note further up this file records the same class of bug being
            fixed for the phone by dropping the wordmark below `sm`. It came
            back in the middle of the range, where nothing had been measured:
            between 640 and 1023 this button renders the wordmark's return,
            the company switcher, the full identity block *and* the role
            badge, and from 768 the 256px search field joins them. Measured at
            640 on a dashboard, the button's own right edge was 884 against a
            640 viewport — the name and the badge were simply cut off, on
            every screen in the product, because they sit in the shell.

            `xl`, not `lg`: at 1024 this block and the search field together
            still left nothing to spare, and the search is the one people
            reach for. Below it the control is the avatar and the chevron,
            which is the same thing the phone has always shown, and the name
            is the first line of the menu it opens. */}
        <span className="hidden min-w-0 xl:block">
          <span className="block truncate text-body-sm font-medium leading-tight text-ink">
            {name}
          </span>
          {employee?.jobTitle && (
            <span className="block truncate text-meta leading-tight text-muted">
              {subtitle}
            </span>
          )}
        </span>
        <SessionRoleBadge className="hidden shrink-0 xl:inline-flex" />
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 shrink-0 text-faint"
        />
      </button>

      {mounted && (
        <>
          <div
            className={
              closing
                ? "pointer-events-none fixed inset-0 z-40"
                : "fixed inset-0 z-40"
            }
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            className={`${closing ? "motion-menu-out" : "motion-menu-in"} origin-top-right absolute right-0 z-50 mt-1.5 w-64 rounded-lg border border-line bg-surface p-1.5 shadow-lg`}
          >
            <div className="border-b border-line px-2.5 py-2">
              <p className="truncate text-body-sm font-medium text-ink">
                {name}
              </p>
              <p className="truncate text-meta text-muted">
                {email ?? "No email on record"}
              </p>
              {/* Unconditional here, which is what makes the small-screen trade
                  above acceptable: the answer is always one tap away. */}
              <SessionRoleBadge className="mt-1.5" />
              {/* A demo that looks connected is the one thing worse than a
                  demo, so this stays for that case. The connected case says
                  nothing a real customer needs told — "yes, the product
                  works" is not information — and in a production build
                  `mode` is always "api", so this line is absent from every
                  live company's account, not merely quiet on it. */}
              {DEMO_ENABLED && mode !== "api" && (
                <p className="mt-1.5 text-meta text-faint">
                  Demo session: data is local to this browser
                </p>
              )}
            </div>
            {/*
             * The two that came out of the sidebar.
             *
             * They were the most prominent items in the nav and among the least
             * opened, so they moved here — but moving them out without putting
             * them anywhere would have orphaned both routes, which is the
             * failure this codebase keeps rediscovering (Leavers, departments,
             * the importer, all built and all unreachable). The bell in the
             * header already covers /notifications; these two had nothing.
             */}
            {!collaborator && (
              <>
                <Link
                  href="/profile"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-2.5 py-2 text-body-sm text-body hover:bg-canvas hover:text-ink"
                >
                  My profile
                </Link>
                <Link
                  href="/documents"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-2.5 py-2 text-body-sm text-body hover:bg-canvas hover:text-ink"
                >
                  My documents
                </Link>
              </>
            )}
            <Link
              href={ownSettingsOnly ? "/settings/security" : "/settings"}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block rounded-md px-2.5 py-2 text-body-sm text-body hover:bg-canvas hover:text-ink"
            >
              {ownSettingsOnly ? "Sign-in security" : "Settings"}
            </Link>
            {ownSettingsOnly && !collaborator && (
              <Link
                href="/settings/appearance"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="block rounded-md px-2.5 py-2 text-body-sm text-body hover:bg-canvas hover:text-ink"
              >
                Appearance
              </Link>
            )}
            {/* Dismissing the tour is not a decision anybody should be stuck
                with, and this is the only way back to it. */}
            {!collaborator && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  openTour();
                }}
                className="block w-full rounded-md px-2.5 py-2 text-left text-body-sm text-body hover:bg-canvas hover:text-ink"
              >
                Take the tour
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => void signOut()}
              className="block w-full rounded-md px-2.5 py-2 text-left text-body-sm text-body hover:bg-canvas hover:text-ink"
            >
              Sign out
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Which company you are looking at.
 *
 * ## It used to be a hardcoded lie
 *
 * This rendered the literal string "Schull Technologies" and the letter "S" for
 * every account in every organisation, reading no data at all. Two companies
 * open side by side therefore both said "Schull Technologies", which is exactly
 * how somebody ends up creating appraisal forms in one company and wondering
 * why an employee in another cannot see them. The label is the *only* thing on
 * screen that distinguishes two tenants, so a wrong one is worse than none.
 *
 * ## And it is not a switcher
 *
 * `User.organizationId` is a single column — an account belongs to exactly one
 * organisation and there is no membership join table, so there is nothing to
 * switch *to*. The chevron promised a menu that could never exist and the
 * button did nothing when pressed: a dead control, which this codebase's own
 * rule says should be absent rather than inert. It is a label now.
 *
 * Renders nothing when the name is not known — after a fresh sign-in, before
 * the first `/auth/me`. Absent, not a guess.
 */
function CompanySwitcher() {
  const { user } = useSession();
  const logo = useCompanyLogo();
  const organization = user?.organization;
  if (!organization) return null;

  /* The trading name is what people call the company; the legal name is what
     the certificate says. Prefer the first and fall back to the second, the
     same order `payslip-document.tsx` uses for the employer block. */
  const name = organization.tradingName ?? organization.legalName;
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <span
      className={cn(
        "hidden items-center gap-2 rounded-md border border-line px-2.5 py-1.5",
        "text-body-sm font-medium text-ink sm:flex",
      )}
      title={
        organization.tradingName &&
        organization.tradingName !== organization.legalName
          ? organization.legalName
          : undefined
      }
    >
      {logo.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo.logoUrl}
          alt=""
          aria-hidden="true"
          className="size-5 shrink-0 rounded-xs object-contain"
        />
      ) : (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-xs bg-accent text-meta font-bold text-white">
          {initial}
        </span>
      )}
      <span className="max-w-[14rem] truncate">{name}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * How wide a page's content column is allowed to get.
 *
 * The app is drawn for a 1,440px window, which is a 1,200px column beside the
 * sidebar. Nothing stopped that column growing with the screen, so on a 2,560px
 * monitor a directory row was 2,300px from name to status and the eye had to
 * cross a metre of white to find who it belonged to. `page` caps the column at
 * 90rem (1,440px) and centres it, which leaves a 1,440px window and a laptop
 * untouched and gives a large one margins instead of stretch.
 *
 * The cap is on the content, not on the header band: the hairline under the
 * title still runs edge to edge, and the title row and the body are capped to
 * the **same** width so their left edges line up. A page that is genuinely a
 * canvas (the org chart, a board, a rota) passes `width="full"` to **both**
 * `PageHeader` and `PageBody`.
 */
export type PageWidth = "page" | "full";

const PAGE_WIDTH: Record<PageWidth, string> = {
  page: "mx-auto w-full max-w-[90rem]",
  full: "",
};

/** Inside a `LedgerPage`, whose header has no rule under it. */
const SheetContext = createContext(false);

export function PageHeader({
  title,
  portrait,
  breadcrumb,
  action,
  meta,
  description,
  subline,
  figure,
  tabs,
  width = "page",
}: {
  /** See `PageWidth`. Must match the page's `PageBody`. */
  width?: PageWidth;
  title: string;
  /** The person this page is about, to the left of their name. */
  portrait?: React.ReactNode;
  breadcrumb?: { href: string; label: string }[];
  action?: React.ReactNode;
  /** Small status chips shown beside the title. */
  meta?: React.ReactNode;
  /**
   * One sentence saying what this screen is, under the title.
   *
   * Distinct from `meta`, which is chips *beside* the title — a status, a
   * count, a padlock. This is for a screen whose name does not explain it, and
   * it exists because "One-to-ones" with a padlock reading "private to the two
   * people in them" told somebody what the permissions were and nothing about
   * what the thing was or why it was theirs.
   *
   * Use it sparingly. Most screens in this product are named after the noun
   * they list and a sentence under them is furniture; the ones that need it are
   * the ones somebody clicks once and leaves.
   */
  description?: string;
  /**
   * Small facts about what the page is, in a quiet line *below* the title: dates,
   * a due date. Where `meta` sits beside the title and competes with it, this
   * reads as the title's own detail.
   */
  subline?: React.ReactNode;
  /**
   * The one amount the page is about, for a page that is one record of money.
   *
   * With it the title goes small above the figure and `subline` sits under it.
   */
  figure?: React.ReactNode;
  tabs?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const canGoBack = useCanGoBack(pathname);
  const onSheet = useContext(SheetContext);

  /*
   * The parent to go "back" to, which is not always the last crumb.
   *
   * Two shapes exist in this codebase, both legitimate breadcrumb conventions:
   * a trail that ends at the parent (`[Directory, Departments]` on a page
   * `/people/departments/[id]` render error), and a trail that ends at the
   * page itself (`[Directory, "Ada Okonkwo"]` on `/people/[id]`, so the crumb
   * can show the record's name). The first render of this control used the
   * last crumb unconditionally and produced "Back to Ada Okonkwo" while
   * already on Ada Okonkwo's page — a link to where you are.
   *
   * Comparing the last crumb's href against the current path is what tells
   * the two apart without asking every call site to say which shape it used.
   */
  const visible = useContext(VisibleNavContext);
  const parentCrumb =
    breadcrumb && breadcrumb.length > 0
      ? breadcrumb[breadcrumb.length - 1]!.href === pathname &&
        breadcrumb.length > 1
        ? breadcrumb[breadcrumb.length - 2]!
        : breadcrumb[breadcrumb.length - 1]!
      : null;
  const backCrumb = parentCrumb ? backTarget(parentCrumb, visible) : null;

  /*
   * One way back and one trail, never two saying the same thing.
   *
   * "Back to Monthly payroll" beside "Monthly payroll / Run payroll" was the same
   * sentence twice on every detail screen (the wizard, a period, a review, a
   * payslip, a candidate, a record). The explicit back control is worth having —
   * the crumbs read as a location, not as something to press — and the trail is
   * worth having when it says *where you are* rather than only *where you came
   * from*. So the trail is drawn when it adds something:
   *
   * - **There is real history to go back through.** The control then reads just
   *   "Back", names no destination, and the trail is what says where this page
   *   sits.
   * - **It is deeper than a parent and the page.** Two crumbs are the parent and
   *   this page, and "Back to <parent>" plus the page's own title already says
   *   both. Three or more name a place between them that nothing else does.
   */
  const showTrail = Boolean(breadcrumb && (canGoBack || breadcrumb.length > 2));
  const menuOnly = isValidElement(action) && action.type === RowActions;

  return (
    <div
      className={cn("grid-fade relative", !onSheet && "border-b border-line")}
    >
      <div className="px-5 pt-6 sm:px-7">
        <div className={PAGE_WIDTH[width]}>
          {breadcrumb && breadcrumb.length > 0 && (
            <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
              {/*
               * An explicit way back — real navigation history when this visit
               * actually has any, the deterministic **parent** link otherwise.
               *
               * The crumbs were already links, and that was not enough on its
               * own: they read as a location rather than as a control, so people
               * used the browser's back button instead — which is not always the
               * same journey. Arriving here from a notification, from search, or
               * from a bookmark means `router.back()` goes somewhere unrelated to
               * the page you are on, or after a redirect, nowhere at all. That
               * case still gets the fixed parent link, labelled with its name.
               *
               * But arriving here by clicking *into* this page from somewhere
               * else in the product is the common case, not the exotic one, and
               * a fixed parent cannot serve it — a payroll exception's "Add
               * account number" link lands on an employee record, and that
               * record's own breadcrumb has no way to know it should say "Back
               * to Run payroll" instead of "Back to Employees". Only real
               * history knows that, which is what `useCanGoBack` reports: has
               * this tab actually navigated to a different page since it opened.
               * When it has, this becomes a real "back" rather than a link to a
               * fixed destination, and the label drops "to X" rather than name a
               * destination it cannot promise.
               */}
              {canGoBack ? (
                <button
                  type="button"
                  onClick={() => router.back()}
                  className="-my-2.5 inline-flex min-h-10 items-center gap-1 rounded-md pr-2 text-meta font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <ChevronLeft aria-hidden="true" className="size-3.5" />
                  Back
                </button>
              ) : (
                backCrumb && (
                  <Link
                    href={backCrumb.href}
                    className="-my-2.5 inline-flex min-h-10 items-center gap-1 rounded-md pr-2 text-meta font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <ChevronLeft aria-hidden="true" className="size-3.5" />
                    Back to {backCrumb.label}
                  </Link>
                )
              )}

              {showTrail && (
                <>
                  <span aria-hidden="true" className="text-line-strong">
                    |
                  </span>

                  <nav aria-label="Breadcrumb">
                    <ol className="flex flex-wrap items-center gap-1.5 text-meta text-muted">
                      {breadcrumb.map((crumb, i) => (
                        <li
                          key={crumb.href}
                          className="flex items-center gap-1.5"
                        >
                          {i > 0 && (
                            <span
                              aria-hidden="true"
                              className="text-line-strong"
                            >
                              /
                            </span>
                          )}
                          {navRouteReachable(crumb.href, visible) ? (
                            <Link href={crumb.href} className="hover:text-ink">
                              {crumb.label}
                            </Link>
                          ) : (
                            <span>{crumb.label}</span>
                          )}
                        </li>
                      ))}
                    </ol>
                  </nav>
                </>
              )}
            </div>
          )}

          <div
            className={cn(
              "flex justify-between gap-4",
              /* One small menu button is never worth a line of its own. */
              menuOnly ? "flex-nowrap" : "flex-wrap",
              figure
                ? cn("pt-1 pb-1", menuOnly ? "sm:items-end" : "items-end")
                : "items-start pb-5",
            )}
          >
            <div
              className={cn("min-w-0", portrait && "flex items-center gap-4")}
            >
              {portrait}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1
                    className={cn(
                      figure
                        ? "text-body-sm font-medium text-muted"
                        : "text-h3 text-ink",
                    )}
                  >
                    {title}
                  </h1>
                  {meta}
                </div>
                {figure && <div className="mt-1">{figure}</div>}
                {subline && figure ? (
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-muted">
                    {subline}
                  </div>
                ) : subline ? (
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-meta text-muted">
                    {subline}
                  </p>
                ) : null}
                {description && (
                  /* `max-w-2xl` so a sentence does not run the full width of a
                 desktop — a line somebody has to track across 1600px is a line
                 they skip, which defeats the point of having written it. */
                  <p className="mt-1.5 max-w-2xl text-body-sm leading-relaxed text-body">
                    {description}
                  </p>
                )}
              </div>
            </div>
            {action && (
              /* Wraps, and is allowed to shrink.
               ---------------------------------------------------------------
               `shrink-0` with no wrap made this an unbreakable block as wide as
               the sum of its buttons. On `/people` that is three buttons at
               501px, on a 375px phone, and it gave every such screen a sideways
               scroll — the page header being shared meant one class did it to
               all of them.

               Dropping `shrink-0` does not squash the buttons on a desktop: the
               parent is `flex-wrap`, so a row that will not fit moves to its own
               line before anything inside it is compressed. Only when the action
               row *alone* exceeds the width — the phone case — does it wrap
               internally, which is what we want. Measured on `/people` at 375px:
               501px -> 335px. */
              <div className="flex flex-wrap items-center gap-2">
                {/* A filter icon that would otherwise sit alone on a row under
                    this header moves in here, just left of the action
                    (`FilterBar`, `header-slot.tsx`). */}
                <HeaderSlot />
                {action}
              </div>
            )}
          </div>

          {tabs && (
            /* The title row above carries its own `pb-5`, which is the header's
             breathing room before the `border-b` on the outer wrapper — fine
             when tabs are absent, since that row is then the last thing in the
             header. When tabs are present they render as a sibling after it
             with no padding of their own, so they sat flush against the
             divider. Same `pb-5` here gives whichever section actually ends
             the header the same gap before the line. */
            <div className="pb-5">{tabs}</div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PageBody({
  className,
  children,
  width = "page",
}: {
  className?: string;
  children: React.ReactNode;
  /** See `PageWidth`. Must match the page's `PageHeader`. */
  width?: PageWidth;
}) {
  /* Two boxes: the outer keeps the gutters and the inner is the capped column,
     which is where a page's own `className` (the flex column and its gap, the
     centring of a spinner) belongs. */
  return (
    <div className="px-5 py-6 sm:px-7">
      <div className={cn(PAGE_WIDTH[width], className)}>{children}</div>
    </div>
  );
}

/**
 * One white sheet from the header down, for a page about one record of money.
 * See `components/ui/ledger.tsx`.
 */
export function LedgerPage({ children }: { children: React.ReactNode }) {
  return (
    <SheetContext.Provider value>
      <div data-sheet="" className="min-h-[calc(100dvh-3.5rem)] bg-surface">
        {children}
      </div>
    </SheetContext.Provider>
  );
}

/** Sticky helper for empty "not built yet" routes so the nav stays honest. */
export function ComingSoon({ label }: { label: string }) {
  return (
    <PageBody>
      <div className="brand-wash flex flex-col items-center rounded-xl border border-line px-6 py-20 text-center">
        <Badge tone="warning" dot>
          Not built yet
        </Badge>
        <h2 className="mt-4 text-h4 text-ink">{label}</h2>
        <p className="mt-2 max-w-sm text-body-sm text-body">
          This module is on the roadmap and isn&apos;t switched on yet.
        </p>
      </div>
    </PageBody>
  );
}
