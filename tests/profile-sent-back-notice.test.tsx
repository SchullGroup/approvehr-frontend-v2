import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiToday, ProfileToday } from "@/lib/api/me";

/**
 * HR's note on My profile, when they have sent the profile back.
 *
 * This is where the person reads the note: plain words, there only while the profile
 * is sent back; it goes the moment they save, and a read that
 * fails says nothing rather than putting an error on a page that is for editing.
 */

const api = vi.hoisted(() => ({ today: vi.fn() }));
const session = vi.hoisted(() => ({ connected: true }));

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: session.connected, isLoading: false }),
}));
vi.mock("@/lib/api/me", async (original) => ({
  ...(await original<typeof import("@/lib/api/me")>()),
  meApi: { today: api.today, appOpen: vi.fn() },
}));

const { ProfileSentBack } =
  await import("@/app/(app)/profile/profile-sent-back");
const { profileSaved } = await import("@/lib/store/my-profile-task");

const answer = (task: ProfileToday["task"]): ApiToday => ({
  asOf: "2026-12-03T09:00:00.000Z",
  sections: { profile: { status: "ok", data: { task } } },
});

const sentBack = (note: string | null): ProfileToday["task"] => ({
  id: "t1",
  label: "Complete your profile",
  dueDate: "2026-12-06",
  missing: [],
  sentBack: { at: "2026-12-03T08:00:00.000Z", note },
});

beforeEach(() => {
  vi.clearAllMocks();
  session.connected = true;
});

describe("HR sent the profile back", () => {
  it("says so with HR's own note, asking for one section only", async () => {
    api.today.mockResolvedValue(
      answer(sentBack("Is that phone number right?")),
    );
    render(<ProfileSentBack />);
    expect(
      await screen.findByText(/Is that phone number right\?/),
    ).toBeInTheDocument();
    expect(screen.getByText("HR sent your profile back")).toBeInTheDocument();
    expect(api.today).toHaveBeenCalledWith(["profile"], expect.anything());
  });

  it("still says what to do when there is no note", async () => {
    api.today.mockResolvedValue(answer(sentBack(null)));
    render(<ProfileSentBack />);
    expect(
      await screen.findByText(/change what needs it and save/),
    ).toBeInTheDocument();
  });

  it("goes the moment they save, because a save is what answers it", async () => {
    api.today.mockResolvedValueOnce(answer(sentBack("Check it.")));
    render(<ProfileSentBack />);
    expect(await screen.findByText(/Check it\./)).toBeInTheDocument();

    api.today.mockResolvedValueOnce(answer(null));
    act(() => profileSaved());
    await waitFor(() =>
      expect(screen.queryByText(/HR sent your profile back/)).toBeNull(),
    );
  });
});

describe("when there is nothing to say", () => {
  it("draws nothing for a profile that is open but not sent back", async () => {
    api.today.mockResolvedValue(
      answer({
        id: "t1",
        label: "Complete your profile",
        dueDate: "2026-12-06",
        missing: [{ field: "phone", label: "Phone number" }],
        sentBack: null,
      }),
    );
    const { container } = render(<ProfileSentBack />);
    await waitFor(() => expect(api.today).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing when the read fails, or nobody is connected", async () => {
    api.today.mockRejectedValue(new Error("down"));
    const failed = render(<ProfileSentBack />);
    await waitFor(() => expect(api.today).toHaveBeenCalled());
    expect(failed.container).toBeEmptyDOMElement();
    failed.unmount();

    session.connected = false;
    api.today.mockClear();
    const offline = render(<ProfileSentBack />);
    expect(offline.container).toBeEmptyDOMElement();
    expect(api.today).not.toHaveBeenCalled();
  });
});
