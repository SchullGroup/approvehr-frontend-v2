import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PersonalTask } from "@/lib/api/projects";
import {
  Refused,
  createStagesFor,
  moveFailureDetail,
  saveCategoryMove,
} from "@/lib/projects/my-task-move";
import type { ProjectStatus } from "@/lib/projects/types";

const { get, updateIssue } = vi.hoisted(() => ({
  get: vi.fn(),
  updateIssue: vi.fn(),
}));

vi.mock("@/lib/api/projects", async (original) => ({
  ...(await original<typeof import("@/lib/api/projects")>()),
  projectsApi: { get, updateIssue },
}));

const stage = (
  id: string,
  category: ProjectStatus["category"],
  position: number,
): ProjectStatus => ({
  id,
  name: id,
  category,
  wipLimit: null,
  position,
});

const STAGES = [
  stage("todo-1", "TODO", 0),
  stage("doing-1", "IN_PROGRESS", 1),
  stage("doing-2", "IN_PROGRESS", 2),
  stage("done-1", "DONE", 3),
];

function task(overrides: Partial<PersonalTask> = {}): PersonalTask {
  return {
    id: "t1",
    key: "APR-1",
    title: "Show the wait time",
    statusCategory: "TODO",
    statusId: "todo-1",
    statusName: "todo-1",
    lostAccess: false,
    project: { id: "p1", name: "Approvals speedup", personal: false },
    ...overrides,
  } as unknown as PersonalTask;
}

beforeEach(() => {
  get.mockReset();
  updateIssue.mockReset();
  get.mockResolvedValue({ statuses: STAGES, canWrite: true, access: "WRITE" });
  updateIssue.mockImplementation((_id: string, body: { statusId: string }) =>
    Promise.resolve({ statusId: body.statusId }),
  );
});

describe("saveCategoryMove", () => {
  it("saves the first stage in the category and returns it", async () => {
    const landed = await saveCategoryMove(
      task(),
      "IN_PROGRESS",
      createStagesFor(),
    );
    expect(updateIssue).toHaveBeenCalledWith("t1", { statusId: "doing-1" });
    expect(landed.id).toBe("doing-1");
  });

  it("reports the stage before saving it", async () => {
    const onStage = vi.fn();
    await saveCategoryMove(task(), "DONE", createStagesFor(), onStage);
    expect(onStage).toHaveBeenCalledWith(
      expect.objectContaining({ id: "done-1" }),
    );
    expect(onStage.mock.invocationCallOrder[0]).toBeLessThan(
      updateIssue.mock.invocationCallOrder[0]!,
    );
  });

  it("refuses a project that is read only, and sends nothing", async () => {
    get.mockResolvedValue({
      statuses: STAGES,
      canWrite: false,
      access: "READ",
    });
    await expect(
      saveCategoryMove(task(), "DONE", createStagesFor()),
    ).rejects.toBeInstanceOf(Refused);
    expect(updateIssue).not.toHaveBeenCalled();
  });

  it("refuses when the project has no stage in that category", async () => {
    get.mockResolvedValue({
      statuses: [stage("todo-1", "TODO", 0)],
      canWrite: true,
      access: "WRITE",
    });
    await expect(
      saveCategoryMove(task(), "DONE", createStagesFor()),
    ).rejects.toThrow("This project has no Done stage.");
    expect(updateIssue).not.toHaveBeenCalled();
  });

  it("asks for the project's stages once, not once per move", async () => {
    const stagesFor = createStagesFor();
    await saveCategoryMove(task(), "DONE", stagesFor);
    await saveCategoryMove(task({ id: "t2" }), "IN_PROGRESS", stagesFor);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe("moveFailureDetail", () => {
  it("shows a refusal's own words", () => {
    expect(moveFailureDetail(new Refused("No stage here."))).toBe(
      "No stage here.",
    );
  });

  it("falls back to a connection hint for anything else", () => {
    expect(moveFailureDetail(new Error("boom"))).toBe(
      "Check your connection and try again.",
    );
  });
});
