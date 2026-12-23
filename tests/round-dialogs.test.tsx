import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { describe, expect, it, vi, type Mock } from "vitest";
import {
  CloseRoundDialog,
  ForwardRoundDialog,
  SendRoundDialog,
} from "@/components/performance/rounds/round-dialogs";

/**
 * The three things HR says about a round: sending, forwarding, closing.
 *
 * What is proved: the note is required and held to the server's lengths in the server's own
 * sentences, with a counter and never a silent cut; both choices start off; the rating choice is
 * offered only where the review carries a rating to show; the button names the act and is shut until
 * it can work; a refusal is the server's sentence, shown under what was typed, with the dialog still
 * open and nothing lost; it cannot be closed while a request is out; and every dialog is a new form
 * each time it opens.
 */

const SERVER_REFUSAL =
  "This review has already been sent to Chidi 2 times, which is the most this company allows (2). The limit is set in Settings, under Appraisal scoring.";

function Host({
  onSend = async () => null,
  ratingLabel = "Below Expectations",
  again = false,
}: {
  onSend?: (body: {
    note: string;
    showRating: boolean;
    holdScore: boolean;
  }) => Promise<string | null>;
  ratingLabel?: string | null;
  again?: boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      <SendRoundDialog
        open={open}
        onClose={() => setOpen(false)}
        subjectName="Chidi Nwosu"
        ratingLabel={ratingLabel}
        again={again}
        onSend={onSend}
      />
    </>
  );
}

const note = () => screen.getByRole("textbox", { name: /Your note to Chidi/ });
const send = () => screen.getByRole("button", { name: "Send to Chidi" });

describe("sending a manager's appraisal to the person", () => {
  it("names the person in its title and its button, and says who is told", () => {
    render(<Host />);
    expect(
      screen.getByRole("heading", { name: "Send to Chidi" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Chidi is told when you send it. The manager is not told.",
      ),
    ).toBeInTheDocument();
  });

  it("says it is a second send when it is one", () => {
    render(<Host again />);
    expect(
      screen.getByRole("heading", { name: "Send to Chidi again" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Send to Chidi again" }),
    ).toBeInTheDocument();
  });

  it("says what is missing when it is pressed, and sends nothing without a note of at least ten characters", async () => {
    const onSend = vi.fn(async () => null);
    render(<Host onSend={onSend} />);
    await userEvent.click(send());
    expect(
      screen.getByText("Say what you are asking for."),
    ).toBeInTheDocument();
    await userEvent.type(note(), "Why?");
    await userEvent.click(send());
    expect(onSend).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Write at least 10 characters, so the person knows what you are asking.",
      ),
    ).toBeInTheDocument();
    await userEvent.type(note(), " Please explain.");
    await userEvent.click(send());
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("counts the note and says a note that is too long in the server's sentence, without cutting it", async () => {
    const onSend = vi.fn(async () => null);
    render(<Host onSend={onSend} />);
    await userEvent.click(note());
    await userEvent.paste("x".repeat(1001));
    expect(screen.getByText("Keep it to 1000 characters.")).toBeInTheDocument();
    expect(note()).toHaveValue("x".repeat(1001));
    await userEvent.click(send());
    expect(onSend).not.toHaveBeenCalled();
  });

  it("starts with both choices off, and sends exactly what was chosen", async () => {
    const onSend = vi.fn(async () => null);
    render(<Host onSend={onSend} />);
    const show = screen.getByRole("checkbox", {
      name: /Show Chidi the manager's rating/,
    });
    const hold = screen.getByRole("checkbox", {
      name: /Hold the score while it is with Chidi/,
    });
    expect(show).not.toBeChecked();
    expect(hold).not.toBeChecked();

    await userEvent.type(note(), "  Please explain how this was reached.  ");
    await userEvent.click(send());
    expect(onSend).toHaveBeenCalledWith({
      note: "Please explain how this was reached.",
      showRating: false,
      holdScore: false,
    });
  });

  it("sends the choices that were switched on", async () => {
    const onSend = vi.fn(async () => null);
    render(<Host onSend={onSend} />);
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Show Chidi the manager's rating/ }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: /Hold the score while it is with Chidi/,
      }),
    );
    await userEvent.type(note(), "Please explain how this was reached.");
    await userEvent.click(send());
    expect(onSend).toHaveBeenCalledWith({
      note: "Please explain how this was reached.",
      showRating: true,
      holdScore: true,
    });
  });

  it("says the rating it would show, and does not offer the choice where there is none", () => {
    const { unmount } = render(<Host />);
    expect(
      screen.getByText(/It reads "Below Expectations"/),
    ).toBeInTheDocument();
    unmount();
    render(<Host ratingLabel={null} />);
    expect(
      screen.queryByRole("checkbox", { name: /the manager's rating/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /Hold the score/ }),
    ).toBeInTheDocument();
  });

  it("closes when it worked", async () => {
    render(<Host />);
    await userEvent.type(note(), "Please explain how this was reached.");
    await userEvent.click(send());
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Send to Chidi" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("stays open on a refusal, shows the server's own sentence and keeps what was typed", async () => {
    const onSend = vi.fn(async () => SERVER_REFUSAL);
    render(<Host onSend={onSend} />);
    await userEvent.type(note(), "Please explain how this was reached.");
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Hold the score/ }),
    );
    await userEvent.click(send());
    expect(await screen.findByRole("alert")).toHaveTextContent(SERVER_REFUSAL);
    expect(note()).toHaveValue("Please explain how this was reached.");
    expect(
      screen.getByRole("checkbox", { name: /Hold the score/ }),
    ).toBeChecked();
    expect(send()).toBeEnabled();
  });

  it("cannot be closed while the request is out", async () => {
    let finish: (value: string | null) => void = () => undefined;
    const onSend = vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          finish = resolve;
        }),
    );
    render(<Host onSend={onSend} />);
    await userEvent.type(note(), "Please explain how this was reached.");
    await userEvent.click(send());
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(
      screen.getByRole("heading", { name: "Send to Chidi" }),
    ).toBeInTheDocument();
    finish(null);
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Send to Chidi" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("is a new form every time it opens: nothing typed and cancelled is still there", async () => {
    render(<Host />);
    await userEvent.type(note(), "Something typed and then cancelled.");
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Hold the score/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Send to Chidi" }),
      ).not.toBeInTheDocument(),
    );
    await userEvent.click(screen.getByRole("button", { name: "Open it" }));
    expect(note()).toHaveValue("");
    expect(
      screen.getByRole("checkbox", { name: /Hold the score/ }),
    ).not.toBeChecked();
  });
});

describe("forwarding what came back to the manager", () => {
  const forward = (
    onForward: Mock<() => Promise<string | null>> = vi.fn(async () => null),
  ) => {
    render(
      <ForwardRoundDialog
        open
        onClose={() => undefined}
        subjectName="Chidi Nwosu"
        onForward={onForward}
      />,
    );
    return onForward;
  };

  it("says what pressing does, and starts with the manager not shown the response", async () => {
    const onForward = forward();
    expect(
      screen.getByText(
        /The manager's appraisal of Chidi opens again, and they are told it is waiting\./,
      ),
    ).toBeInTheDocument();
    const shows = screen.getByRole("checkbox", {
      name: /Show the manager Chidi's response and files/,
    });
    expect(shows).not.toBeChecked();
    await userEvent.click(
      screen.getByRole("button", { name: "Forward to the manager" }),
    );
    expect(onForward).toHaveBeenCalledWith({ managerSeesResponse: false });
  });

  it("sends the choice and a note when there is one, and never an empty note", async () => {
    const onForward = forward();
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: /Show the manager Chidi's response/,
      }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: /A note to the manager/ }),
      "  Look again.  ",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Forward to the manager" }),
    );
    expect(onForward).toHaveBeenCalledWith({
      managerSeesResponse: true,
      note: "Look again.",
    });
  });

  it("shows the server's sentence when it refuses, and stays", async () => {
    forward(vi.fn(async () => "That request is not waiting on HR."));
    await userEvent.click(
      screen.getByRole("button", { name: "Forward to the manager" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That request is not waiting on HR.",
    );
  });
});

describe("closing it", () => {
  const close = (
    answered: boolean,
    onCloseRound: Mock<() => Promise<string | null>> = vi.fn(async () => null),
  ) => {
    render(
      <CloseRoundDialog
        open
        onClose={() => undefined}
        subjectName="Chidi Nwosu"
        answered={answered}
        onCloseRound={onCloseRound}
      />,
    );
    return onCloseRound;
  };

  it("says the appraisal stays as it was, and that an answer stays on the record", () => {
    close(true);
    expect(
      screen.getByText(
        /The manager's appraisal stays exactly as it was written\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Chidi's response stays on the record\./),
    ).toBeInTheDocument();
  });

  it("says the person is told nothing more is needed when they had not answered", () => {
    close(false);
    expect(
      screen.getByText(/Chidi is told nothing more is needed\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/stays on the record/)).not.toBeInTheDocument();
  });

  it("closes with no reason, or with the one that was typed, trimmed", async () => {
    const onCloseRound = close(true);
    await userEvent.click(screen.getByRole("button", { name: "Close it" }));
    expect(onCloseRound).toHaveBeenLastCalledWith(undefined);
    await userEvent.type(
      screen.getByRole("textbox", { name: /Why\?/ }),
      "  Not needed.  ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Close it" }));
    expect(onCloseRound).toHaveBeenLastCalledWith("Not needed.");
  });

  it("shows the server's sentence when it refuses", async () => {
    close(
      true,
      vi.fn(async () => "That request has already been decided."),
    );
    await userEvent.click(screen.getByRole("button", { name: "Close it" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That request has already been decided.",
    );
  });
});

/**
 * What the forward and close dialogs do around a request, with a real open state behind them: the
 * tests above hand them a fixed `open` and an `onClose` that does nothing, which cannot tell a dialog
 * that stays from one that closes on a refusal, or a form that is new each time from one that is not.
 */
function HostFor({
  render: build,
}: {
  render: (open: boolean, onClose: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      {build(open, () => setOpen(false))}
    </>
  );
}

const forwardOnce = (onForward: () => Promise<string | null>) =>
  render(
    <HostFor
      render={(open, onClose) => (
        <ForwardRoundDialog
          open={open}
          onClose={onClose}
          subjectName="Chidi Nwosu"
          onForward={onForward}
        />
      )}
    />,
  );

const closeOnce = (onCloseRound: () => Promise<string | null>) =>
  render(
    <HostFor
      render={(open, onClose) => (
        <CloseRoundDialog
          open={open}
          onClose={onClose}
          subjectName="Chidi Nwosu"
          answered
          onCloseRound={onCloseRound}
        />
      )}
    />,
  );

describe("forwarding, around the request", () => {
  const heading = () =>
    screen.queryByRole("heading", { name: "Forward to the manager" });

  it("stays open on a refusal, with what was typed and chosen still there", async () => {
    forwardOnce(async () => "That request is not waiting on HR.");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: /Show the manager Chidi's response/,
      }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: /A note to the manager/ }),
      "Look again.",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Forward to the manager" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That request is not waiting on HR.",
    );
    expect(heading()).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /A note to the manager/ }),
    ).toHaveValue("Look again.");
    expect(
      screen.getByRole("checkbox", {
        name: /Show the manager Chidi's response/,
      }),
    ).toBeChecked();
  });

  it("closes when it worked", async () => {
    forwardOnce(async () => null);
    await userEvent.click(
      screen.getByRole("button", { name: "Forward to the manager" }),
    );
    await waitFor(() => expect(heading()).not.toBeInTheDocument());
  });

  it("cannot be closed while the request is out", async () => {
    let finish: (value: string | null) => void = () => undefined;
    forwardOnce(
      () =>
        new Promise<string | null>((resolve) => {
          finish = resolve;
        }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Forward to the manager" }),
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(heading()).toBeInTheDocument();
    finish(null);
    await waitFor(() => expect(heading()).not.toBeInTheDocument());
  });

  it("is a new form every time it opens", async () => {
    forwardOnce(async () => null);
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: /Show the manager Chidi's response/,
      }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: /A note to the manager/ }),
      "Something typed and then cancelled.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(heading()).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Open it" }));
    expect(
      screen.getByRole("textbox", { name: /A note to the manager/ }),
    ).toHaveValue("");
    expect(
      screen.getByRole("checkbox", {
        name: /Show the manager Chidi's response/,
      }),
    ).not.toBeChecked();
  });
});

describe("closing, around the request", () => {
  const heading = () =>
    screen.queryByRole("heading", { name: "Close this request?" });

  it("stays open on a refusal, with the reason still there", async () => {
    closeOnce(async () => "That request has already been decided.");
    await userEvent.type(
      screen.getByRole("textbox", { name: /Why\?/ }),
      "Not needed.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Close it" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That request has already been decided.",
    );
    expect(heading()).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Why\?/ })).toHaveValue(
      "Not needed.",
    );
  });

  it("closes when it worked", async () => {
    closeOnce(async () => null);
    await userEvent.click(screen.getByRole("button", { name: "Close it" }));
    await waitFor(() => expect(heading()).not.toBeInTheDocument());
  });

  it("cannot be closed while the request is out", async () => {
    let finish: (value: string | null) => void = () => undefined;
    closeOnce(
      () =>
        new Promise<string | null>((resolve) => {
          finish = resolve;
        }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Close it" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(heading()).toBeInTheDocument();
    finish(null);
    await waitFor(() => expect(heading()).not.toBeInTheDocument());
  });

  it("is a new form every time it opens", async () => {
    closeOnce(async () => null);
    await userEvent.type(
      screen.getByRole("textbox", { name: /Why\?/ }),
      "Typed, then cancelled.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(heading()).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Open it" }));
    expect(screen.getByRole("textbox", { name: /Why\?/ })).toHaveValue("");
  });
});
