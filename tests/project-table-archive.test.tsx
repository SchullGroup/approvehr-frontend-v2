import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { sampleData } from "./projects-fixture";
import type { Project } from "@/lib/projects/types";

const archiveProject = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/store/projects", () => ({
  useProjectActions: () => ({ archiveProject }),
}));

const { ProjectTable } = await import("@/components/projects/project-table");
const { ToastProvider } = await import("@/components/ui");

const base: Project = {
  ...sampleData().project,
  name: "Mobile app",
  canManage: true,
  archived: false,
};

const people = { byId: new Map(), nameOf: () => "Adaeze Okonkwo" };
function renderRow(project: Project) {
  return render(
    <ToastProvider>
      <ProjectTable projects={[project]} people={people as never} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  archiveProject.mockReset();
  archiveProject.mockResolvedValue({ ok: true, value: {} });
});

describe("a project's row", () => {
  it("offers Archive project from the row menu when the person can manage it", async () => {
    renderRow(base);
    await userEvent.click(
      screen.getByRole("button", { name: "More actions for Mobile app" }),
    );
    expect(
      screen.getByRole("menuitem", { name: /Archive project/ }),
    ).toBeInTheDocument();
  });

  it("archives only after the person confirms", async () => {
    renderRow(base);
    await userEvent.click(
      screen.getByRole("button", { name: "More actions for Mobile app" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: /Archive project/ }),
    );
    expect(archiveProject).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Mobile app?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Archive project" }),
    );
    expect(archiveProject).toHaveBeenCalledWith(true);
  });

  it("has no menu for someone who cannot manage the project", () => {
    renderRow({ ...base, canManage: false });
    expect(
      screen.queryByRole("button", { name: /More actions for/ }),
    ).not.toBeInTheDocument();
  });

  it("has no menu for a project that is already archived", () => {
    renderRow({ ...base, archived: true });
    expect(
      screen.queryByRole("button", { name: /More actions for/ }),
    ).not.toBeInTheDocument();
  });

  it("opens the project from its name and from anywhere on the row", async () => {
    renderRow(base);
    expect(screen.getByRole("link", { name: "Mobile app" })).toHaveAttribute(
      "href",
      `/projects/${base.id}`,
    );
    await userEvent.click(screen.getByRole("cell", { name: "Adaeze Okonkwo" }));
    expect(push).toHaveBeenCalledWith(`/projects/${base.id}`);
  });
});
