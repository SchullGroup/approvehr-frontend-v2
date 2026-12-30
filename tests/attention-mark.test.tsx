import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  AttentionMark,
  Callout,
  CardHeader,
  TBody,
  TDPrimary,
  TR,
  TableWrap,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { InDialog } from "@/components/ui/in-dialog";

/**
 * The replacement for the big banner.
 *
 * A fact about one person or one section used to be a tinted box over the page.
 * It is a small grey icon beside the name or the title now, and the reason is
 * one hover away. What is checked here is what the icon has to keep doing for
 * somebody who cannot hover: it is a real button, its name is the message, and
 * the panel opens from a press and from a keyboard.
 */

const REASON = "Their probation has already ended.";

const panel = () =>
  document.querySelector<HTMLElement>(
    '[role="presentation"][aria-hidden="true"]',
  );

describe("AttentionMark", () => {
  it("is a button named by the message, so it is not hover-only", () => {
    render(<AttentionMark text={REASON} />);
    expect(screen.getByRole("button", { name: REASON })).toBeInTheDocument();
  });

  it("reads a list as one sentence after another, and shows it a line each", async () => {
    const user = userEvent.setup();
    render(<AttentionMark text={[REASON, "The record says otherwise."]} />);
    const icon = screen.getByRole("button", {
      name: `${REASON} The record says otherwise.`,
    });
    await user.click(icon);
    expect(panel()?.textContent).toBe(`${REASON}\nThe record says otherwise.`);
  });

  it("renders nothing when there is nothing to say", () => {
    const { container, rerender } = render(<AttentionMark text={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AttentionMark text={[null, false, "  ", undefined]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AttentionMark text="" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens on a press and closes on the second, which is how a phone uses it", async () => {
    const user = userEvent.setup();
    render(<AttentionMark text={REASON} />);
    expect(panel()).toBeNull();
    await user.click(screen.getByRole("button", { name: REASON }));
    expect(panel()).toHaveTextContent(REASON);
    await user.click(screen.getByRole("button", { name: REASON }));
    expect(panel()).toBeNull();
  });

  it("opens when the keyboard reaches it, and Escape closes it", async () => {
    const user = userEvent.setup();
    render(<AttentionMark text={REASON} />);
    await user.tab();
    expect(screen.getByRole("button", { name: REASON })).toHaveFocus();
    expect(panel()).toHaveTextContent(REASON);
    await user.keyboard("{Escape}");
    expect(panel()).toBeNull();
  });

  it("does not read the sentence twice: there is no hidden copy beside the icon", () => {
    render(<AttentionMark text={REASON} />);
    expect(screen.queryAllByText(REASON)).toHaveLength(0);
  });

  it("is always the quiet grey icon: never ochre, red or filled, however urgent the reason", () => {
    render(
      <>
        <AttentionMark text="Blocked: no bank account." />
        <InfoTooltip text="What this field means." />
      </>,
    );
    for (const name of ["Blocked: no bank account.", "More about this field"]) {
      const icon = screen.getByRole("button", { name });
      expect(icon.className).toMatch(/text-faint/);
      expect(icon.className).not.toMatch(/warning|danger|error|accent/);
      const glyph = icon.querySelector("svg");
      expect(glyph?.getAttribute("class") ?? "").not.toMatch(/\bfill-/);
    }
  });

  it("goes beside a name in a table row, and after a section's title", () => {
    render(
      <>
        <CardHeader title="Probations ending" mark="3 have ended." />
        <TableWrap caption="People">
          <TBody>
            <TR>
              <TDPrimary title="Ifeanyi Obi" mark={REASON} />
            </TR>
          </TBody>
        </TableWrap>
      </>,
    );
    expect(screen.getByRole("button", { name: "3 have ended." })).toBeVisible();
    const row = screen.getByRole("rowheader", { name: /Ifeanyi Obi/ });
    expect(row).toContainElement(screen.getByRole("button", { name: REASON }));
  });
});

describe("Callout is a sentence, never a box", () => {
  const TONES = [
    "info",
    "success",
    "warning",
    "danger",
    "accent",
    "neutral",
  ] as const;
  const BOX = /(^|\s)(border|bg-|rounded-lg|p-4)/;

  it.each(TONES)("draws no fill, border or padding for %s", (tone) => {
    const { container } = render(
      <Callout tone={tone} title="Heading">
        <strong>Somebody</strong> has to look at this.
      </Callout>,
    );
    for (const el of container.querySelectorAll("*")) {
      expect(el.getAttribute("class") ?? "").not.toMatch(BOX);
    }
  });

  it.each(TONES)("keeps every word of a %s one on the page", (tone) => {
    render(
      <Callout tone={tone} title="Heading">
        <span>
          Body with <a href="https://example.com/somewhere">a link</a>.
        </span>
      </Callout>,
    );
    expect(screen.getByText("Heading", { exact: false })).toBeInTheDocument();
    /* A link has to be usable, so it is on the page and not behind an icon. */
    expect(screen.getByRole("link", { name: "a link" })).toBeInTheDocument();
  });

  it("reads formatting as words: on a page the second sentence goes behind the icon", () => {
    render(
      <Callout tone="info" title="Heading">
        <span>
          Body with <strong>bold</strong> and
        </span>
        <ul>
          <li>one reason</li>
          <li>another reason</li>
        </ul>
      </Callout>,
    );
    expect(screen.getByText("Heading")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Read more" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Body with bold and\s*one reason\s*another reason/),
    ).toBeInTheDocument();
  });

  it("keeps those words on the page inside a dialog, beside the button they are about", () => {
    render(
      <InDialog.Provider value>
        <Callout tone="warning" title="This ends nothing on its own">
          <span>
            It moves the date, <strong>nothing</strong> else.
          </span>
        </Callout>
      </InDialog.Provider>,
    );
    expect(screen.getByText("This ends nothing on its own")).toBeVisible();
    expect(screen.getByText("nothing")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Read more" })).toBeNull();
  });

  it("says a failure in plain words, neither red nor with an icon", () => {
    const { container } = render(
      <Callout tone="danger" title="That was refused">
        The name is already in use.
      </Callout>,
    );
    const line = screen.getByText("That was refused").parentElement!;
    expect(line.outerHTML).not.toMatch(/danger/);
    expect(line).toHaveTextContent("The name is already in use.");
    expect(container.querySelector("svg")).toBeNull();
  });

  it("draws nothing for an empty body, and still says the title", () => {
    render(
      <Callout tone="danger" title="Not going ahead">
        {null}
      </Callout>,
    );
    expect(screen.getByText("Not going ahead")).toBeInTheDocument();
  });

  it("puts a warning's second sentence behind the quiet grey icon, in text a test can read", () => {
    render(
      <Callout tone="warning">
        Two people have no appraiser. They will finish with no mark.
      </Callout>,
    );
    expect(screen.getByText("Two people have no appraiser.")).toBeVisible();
    const icon = screen.getByRole("button", { name: "Read more" });
    expect(icon.className).toMatch(/text-faint/);
    expect(icon.className).not.toMatch(/warning/);
    expect(
      screen.getByText("They will finish with no mark."),
    ).toBeInTheDocument();
  });
});
