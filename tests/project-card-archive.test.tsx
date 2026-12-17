import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { sampleData } from "./projects-fixture";
import type { Project } from "@/lib/projects/types";

const archiveProject = vi.fn();
vi.mock("@/lib/store/projects", () => ({
  useProjectActions: () => ({ archiveProject }),
}));

const { ProjectCard } = await import("@/components/projects/project-card");
const { ToastProvider } = await import("@/components/ui");

const base: Project = {
  ...sampleData().project,
  name: "Mobile app",
  canManage: true,
  archived: false,
};

function renderCard(project: Project) {
  return render(
    <ToastProvider>
      <ProjectCard project={project} leadName="Adaeze Okonkwo" />
    </ToastProvider>,
  );
}

beforeEach(() => {
  archiveProject.mockReset();
  archiveProject.mockResolvedValue({ ok: true, value: {} });
});

describe("project card archive", () => {
  it("offers Archive project from the card menu when the person can manage it", async () => {
    renderCard(base);
    await userEvent.click(
      screen.getByRole("button", { name: "More actions for Mobile app" }),
    );
    expect(
      screen.getByRole("menuitem", { name: /Archive project/ }),
    ).toBeInTheDocument();
  });

  it("archives only after the person confirms", async () => {
    renderCard(base);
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
    renderCard({ ...base, canManage: false });
    expect(
      screen.queryByRole("button", { name: /More actions for/ }),
    ).not.toBeInTheDocument();
  });

  it("has no menu for a project that is already archived", () => {
    renderCard({ ...base, archived: true });
    expect(
      screen.queryByRole("button", { name: /More actions for/ }),
    ).not.toBeInTheDocument();
  });

  it("keeps the whole card a link to the project", () => {
    renderCard(base);
    expect(screen.getByRole("link", { name: "Mobile app" })).toHaveAttribute(
      "href",
      `/projects/${base.id}`,
    );
  });
});
