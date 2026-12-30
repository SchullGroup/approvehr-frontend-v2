import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Archive's Projects and Programs: Restore is on a row only where the API
 * says the reader manages that one, it restores that one and nothing else, and
 * pressing it does not also open the row.
 */

let search = new URLSearchParams("view=projects");
const push = vi.fn();
const reload = vi.fn();
const archiveProject = vi.fn();
const archiveProgram = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => search,
  usePathname: () => "/projects/archive",
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/lib/store/project-session", () => ({
  useProjectsGate: () => ({ enabled: true, loading: false }),
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => false }));
vi.mock("@/components/projects/work-list", () => ({ WorkTasks: () => null }));

const thing = (id: string, name: string, canManage: boolean | null) => ({
  id,
  name,
  canManage,
  key: id.toUpperCase(),
  color: "#274185",
  archived: true,
  archivedAt: "2026-12-20T09:00:00.000Z",
  programName: null,
  departmentName: null,
});
vi.mock("@/lib/store/projects", () => ({
  useArchivedProjects: () => ({
    status: "ready",
    error: null,
    projects: [
      thing("mine", "Office move", true),
      thing("theirs", "Price list", false),
      thing("unsaid", "Old site", null),
    ],
    reload,
  }),
  useProjectActions: (id: string) => ({
    archiveProject: (archived: boolean) => archiveProject(id, archived),
  }),
}));
vi.mock("@/lib/store/programs", () => ({
  useProgramList: () => ({
    status: "ready",
    error: null,
    reload: vi.fn(),
    data: {
      programs: [
        thing("pg-mine", "Branches", true),
        thing("pg-theirs", "Technology", false),
      ],
    },
  }),
  useProgramActions: () => ({ archiveProgram }),
}));

const { ArchiveScreen } =
  await import("@/app/(app)/projects/archive/archive-screen");

beforeEach(() => {
  vi.clearAllMocks();
  archiveProject.mockResolvedValue({ ok: true, value: {} });
  archiveProgram.mockResolvedValue({ ok: true, value: undefined });
});

const restores = () =>
  screen
    .queryAllByRole("button", { name: /^Restore / })
    .map((el) => el.getAttribute("aria-label"));

describe("restoring from the Archive", () => {
  it("offers a project's Restore only to whoever manages it", async () => {
    search = new URLSearchParams("view=projects");
    render(<ArchiveScreen />);
    expect(restores()).toEqual(["Restore Office move"]);
    await userEvent.click(screen.getByRole("button", { name: /^Restore/ }));
    expect(archiveProject).toHaveBeenCalledWith("mine", false);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(push).not.toHaveBeenCalled();
  });

  it("asks for the list again only when it was restored", async () => {
    archiveProject.mockResolvedValue({ ok: false, message: "No", error: null });
    search = new URLSearchParams("view=projects");
    render(<ArchiveScreen />);
    await userEvent.click(screen.getByRole("button", { name: /^Restore/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Restore/ })).toBeEnabled(),
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it("does the same for a program", async () => {
    search = new URLSearchParams("view=programs");
    render(<ArchiveScreen />);
    expect(restores()).toEqual(["Restore Branches"]);
    await userEvent.click(screen.getByRole("button", { name: /^Restore/ }));
    expect(archiveProgram).toHaveBeenCalledWith(
      expect.objectContaining({ id: "pg-mine" }),
      false,
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("opens the row for everybody", async () => {
    search = new URLSearchParams("view=projects");
    render(<ArchiveScreen />);
    const row = screen.getByRole("link", { name: "Price list" }).closest("tr")!;
    await userEvent.click(within(row).getAllByRole("cell").at(-1)!);
    expect(push).toHaveBeenCalledWith("/projects/theirs");
  });
});
