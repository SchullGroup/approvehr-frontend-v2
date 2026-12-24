import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";

const api = vi.hoisted(() => ({
  directory: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}));
const session = vi.hoisted(() => ({ isConnected: true }));
vi.mock("@/lib/api/photos", async (original) => ({
  ...(await original<typeof import("@/lib/api/photos")>()),
  photosApi: api,
}));
vi.mock("@/lib/store/session", () => ({ useSession: () => session }));
vi.mock("@/lib/photo-crop", async (original) => ({
  ...(await original<typeof import("@/lib/photo-crop")>()),
  openPhoto: vi.fn(async () => ({ width: 800, height: 600 })),
  cutPhoto: vi.fn(async () => "PICTURE"),
}));

import { Avatar } from "@/components/ui";
import { EditPhoto } from "@/components/people/edit-photo";
import { StaffPhotosProvider } from "@/lib/store/staff-photos";

const book = (photos: Record<string, string>) => ({
  organizationId: "org",
  key: "123.sig",
  photos,
});
const show = (ui: React.ReactNode) =>
  render(<StaffPhotosProvider>{ui}</StaffPhotosProvider>);
const pictures = (root: HTMLElement) =>
  [...root.querySelectorAll("img")].map((img) => img.getAttribute("src"));

beforeEach(() => {
  session.isConnected = true;
  api.directory.mockReset().mockResolvedValue(book({ ada: "v1" }));
  api.save.mockReset().mockResolvedValue({ employeeId: "musa", version: "v9" });
  api.remove
    .mockReset()
    .mockResolvedValue({ employeeId: "ada", removed: true });
});

describe("a person's picture", () => {
  it("shows their photo where they have one, and initials where they have not", async () => {
    const { container } = show(
      <>
        <Avatar name="Ada Obi" employeeId="ada" />
        <Avatar name="Musa Bello" employeeId="musa" />
        <Avatar name="Zed Kay" />
      </>,
    );
    await waitFor(() => expect(pictures(container)).toHaveLength(1));
    expect(pictures(container)[0]).toMatch(
      /\/photos\/org\/ada\?v=v1&k=123\.sig$/,
    );
    expect(container.textContent).toBe("MBZK");
  });

  it("goes back to initials when the picture will not load", async () => {
    const { container } = show(<Avatar name="Ada Obi" employeeId="ada" />);
    await waitFor(() => expect(pictures(container)).toHaveLength(1));
    fireEvent.error(container.querySelector("img")!);
    expect(container.textContent).toBe("AO");
  });

  it("is initials for everybody, with no error, when the read fails", async () => {
    api.directory.mockRejectedValue(new Error("down"));
    const { container } = show(<Avatar name="Ada Obi" employeeId="ada" />);
    await waitFor(() => expect(api.directory).toHaveBeenCalled());
    expect(container.textContent).toBe("AO");
  });
});

describe("adding and removing a photo", () => {
  const picture = new File(["x"], "me.jpg", { type: "image/jpeg" });

  it("places the picture, saves it, and shows it everywhere at once", async () => {
    const { container } = show(
      <>
        <EditPhoto employeeId="musa" name="Musa Bello" own />
        <Avatar name="Musa Bello" employeeId="musa" />
      </>,
    );
    await screen.findByRole("button", { name: "Add your photo" });
    await userEvent.upload(screen.getByLabelText("Choose a photo"), picture);
    await userEvent.click(
      await screen.findByRole("button", { name: "Save photo" }),
    );
    expect(api.save).toHaveBeenCalledWith("musa", "PICTURE");
    await waitFor(() => expect(pictures(container)).toHaveLength(2));
    expect(
      screen.getByRole("button", { name: "Change your photo" }),
    ).toBeTruthy();
  });

  it("says why beside the buttons when it is refused, and keeps the picture placed", async () => {
    api.save.mockRejectedValue(
      new ApiError(422, "unprocessable", "That picture is too large."),
    );
    show(<EditPhoto employeeId="musa" name="Musa Bello" own />);
    await screen.findByRole("button", { name: "Add your photo" });
    await userEvent.upload(screen.getByLabelText("Choose a photo"), picture);
    await userEvent.click(
      await screen.findByRole("button", { name: "Save photo" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "That picture is too large.",
    );
    expect(screen.getByRole("button", { name: "Save photo" })).toBeTruthy();
  });

  it("lets HR take somebody's down, and they are initials again", async () => {
    const { container } = show(<EditPhoto employeeId="ada" name="Ada Obi" />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Change Ada Obi's photo" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    expect(api.remove).toHaveBeenCalledWith("ada");
    await waitFor(() => expect(pictures(container)).toHaveLength(0));
  });

  it("offers nothing to press where there is no server to keep it", () => {
    session.isConnected = false;
    show(<EditPhoto employeeId="ada" name="Ada Obi" own />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
