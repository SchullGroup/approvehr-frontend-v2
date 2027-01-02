import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiSentDocument,
  ApiSentDocumentDetail,
  ApiSignature,
} from "@/lib/api/signatures";
import { renderInToasts } from "./pipeline-workspace-helpers";

/**
 * A document sent to the whole company is one row that says how many have signed, and
 * opens on who has not.
 */

const person = (
  n: number,
  name: string,
  over: Partial<ApiSentDocumentDetail["people"][number]> = {},
) => ({
  requestId: `req-${String(n)}`,
  employeeId: `emp-${String(n)}`,
  name,
  employeeNo: `E-${String(n)}`,
  jobTitle: "Analyst",
  status: "PENDING" as const,
  signedAt: null,
  declineReason: null,
  canSignIn: true,
  ...over,
});

const code: ApiSentDocument = {
  id: "doc-code",
  title: "Code of Conduct",
  dueDate: null,
  createdAt: "2027-01-02T09:00:00.000Z",
  progress: { total: 4, signed: 1, waiting: 2, declined: 1, cancelled: 0 },
  only: null,
};
const contract = {
  id: "req-contract",
  title: "Employment contract",
  message: null,
  contentType: "application/pdf",
  sizeBytes: 10,
  documentSha256: "a".repeat(64),
  signerId: "emp-9",
  signerName: "Grace Effiong",
  requestedById: "u",
  dueDate: null,
  status: "SIGNED",
  signedAt: "2027-01-02T10:00:00.000Z",
  signedName: "Grace Effiong",
  agreedWording: "I agree.",
  declinedAt: null,
  declineReason: null,
  cancelledAt: null,
  createdAt: "2027-01-01T09:00:00.000Z",
  mine: false,
} as ApiSignature;

const detail: ApiSentDocumentDetail = {
  ...code,
  message: null,
  remindedAt: null,
  people: [
    person(1, "Ada Bello", {
      status: "SIGNED",
      signedAt: "2027-01-02T10:00:00.000Z",
    }),
    person(2, "Bola Ade"),
    person(3, "Chidi Obi", { status: "DECLINED", declineReason: "Clause 4." }),
    person(4, "Dayo Musa", { canSignIn: false }),
  ],
};

const remind = vi.hoisted(() => vi.fn());
const takeBack = vi.hoisted(() => vi.fn());
const read = <T,>(data: T) => ({
  data,
  loading: false,
  error: null,
  available: true,
  refusal: "",
  reload: vi.fn(),
});

vi.mock("@/lib/store/signatures", () => ({
  useSignatureMutations: () => ({ remind, takeBack }),
  useMySignatures: () => read([]),
  useSignatures: () => read([]),
  useSentDocuments: () =>
    read([
      code,
      {
        ...code,
        id: "doc-contract",
        title: contract.title,
        progress: {
          total: 1,
          signed: 1,
          waiting: 0,
          declined: 0,
          cancelled: 0,
        },
        only: contract,
      },
    ]),
  useSentDocument: () => read(detail),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/people/signatures",
}));
vi.mock("@/lib/permissions", () => ({ useCan: () => true }));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
}));
vi.mock("@/app/(app)/people/signatures/send-dialog", () => ({
  SendDialog: () => null,
}));

const { SignaturesScreen } =
  await import("@/app/(app)/people/signatures/signatures-screen");

const open = async (title: string) => {
  const user = userEvent.setup();
  renderInToasts(<SignaturesScreen />);
  await user.click(screen.getByRole("tab", { name: "Everything sent" }));
  await user.click(screen.getByRole("button", { name: title }));
  return { user, dialog: await screen.findByRole("dialog") };
};

beforeEach(() => {
  remind.mockReset().mockResolvedValue({ reminded: 1, noSignIn: 1 });
  takeBack.mockReset().mockResolvedValue({ cancelled: 2 });
});

describe("a document sent to several people", () => {
  it("is one row, with how many have signed", async () => {
    const user = userEvent.setup();
    renderInToasts(<SignaturesScreen />);
    await user.click(screen.getByRole("tab", { name: "Everything sent" }));
    const row = screen
      .getByRole("button", { name: "Code of Conduct" })
      .closest("tr")!;
    expect(within(row).getByText("4 people")).toBeInTheDocument();
    expect(within(row).getAllByText("1 of 4 signed").length).toBeGreaterThan(0);
  });

  it("opens on who has not signed, and says who cannot yet", async () => {
    const { dialog } = await open("Code of Conduct");
    expect(within(dialog).getByText("Bola Ade")).toBeInTheDocument();
    expect(
      within(dialog).getByText("No sign-in, so they cannot sign yet"),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText("Ada Bello")).toBeNull();
  });

  it("gives a signed copy for each person who has signed, and the reason of one who declined", async () => {
    const { user, dialog } = await open("Code of Conduct");
    await user.click(within(dialog).getByRole("radio", { name: "Signed (1)" }));
    expect(within(dialog).getByText("Ada Bello")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Signed copy" }),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("radio", { name: "Declined (1)" }),
    );
    expect(within(dialog).getByText("Clause 4.")).toBeInTheDocument();
  });

  it("reminds them in one press", async () => {
    const { user, dialog } = await open("Code of Conduct");
    await user.click(
      within(dialog).getByRole("button", { name: "Remind them" }),
    );
    expect(remind).toHaveBeenCalledWith("doc-code");
    expect(await screen.findByText("1 person reminded")).toBeInTheDocument();
  });

  it("asks before taking it back from everybody left", async () => {
    const { user, dialog } = await open("Code of Conduct");
    await user.click(
      within(dialog).getByRole("button", { name: "More for this document" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Take it back" }),
    );
    expect(takeBack).not.toHaveBeenCalled();
    expect(
      await screen.findByText("Take it back from 2 people?"),
    ).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "Take it back" });
    await user.click(buttons[buttons.length - 1]!);
    await waitFor(() => expect(takeBack).toHaveBeenCalledWith("doc-code"));
  });
});

describe("a document sent to one person", () => {
  it("still opens as itself, with the signed copy", async () => {
    const { dialog } = await open("Employment contract");
    expect(
      within(dialog).getByRole("button", { name: "Download the signed copy" }),
    ).toBeInTheDocument();
    expect(within(dialog).getAllByText("Grace Effiong").length).toBeGreaterThan(
      0,
    );
  });
});
