import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  CountsField,
  QuestionChoices,
} from "@/components/performance/question-scoring-fields";
import type { ChoiceDraft, ChoiceProblem } from "@/lib/performance/answer-kind";
import type { CountsOffer } from "@/lib/performance/question-scoring";

/**
 * The two controls a question gets for scoring: the box that makes its answer count and the choices of
 * a pick question with what each is worth. What each one draws, shuts and says.
 */

const rows = (): ChoiceDraft[] => [
  { key: "a", id: "a", label: "Rarely", score: "100" },
  { key: "b", id: "b", label: "Often", score: "33.33" },
  { key: "c", label: "Never", score: "" },
];

/** Holds the rows the way a form would, so typing works. */
function Harness(props: {
  scored: boolean;
  scoresLocked?: boolean;
  problems?: readonly ChoiceProblem[];
  suggestions?: readonly string[];
  disabled?: boolean;
  initial?: ChoiceDraft[];
  onRows?: (rows: ChoiceDraft[]) => void;
}) {
  const [value, setValue] = useState<ChoiceDraft[]>(props.initial ?? rows());
  return (
    <QuestionChoices
      rows={value}
      onChange={(next) => {
        setValue(next);
        props.onRows?.(next);
      }}
      scored={props.scored}
      {...(props.scoresLocked !== undefined
        ? { scoresLocked: props.scoresLocked }
        : {})}
      {...(props.problems ? { problems: props.problems } : {})}
      {...(props.suggestions ? { suggestions: props.suggestions } : {})}
      {...(props.disabled ? { disabled: props.disabled } : {})}
    />
  );
}

describe("CountsField", () => {
  const draw = (offer: CountsOffer, checked = false, onChange = vi.fn()) => {
    render(<CountsField offer={offer} checked={checked} onChange={onChange} />);
    return onChange;
  };

  it("draws nothing for a general question", () => {
    const { container } = render(
      <CountsField
        offer={{ state: "hidden" }}
        checked={false}
        onChange={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("is a switch when it is offered, and says what it decides", async () => {
    const user = userEvent.setup();
    const onChange = draw({ state: "offered" });
    const box = screen.getByRole("switch", {
      name: "Counts towards the score",
    });
    expect(box).toBeEnabled();
    await user.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("is shut when it is locked, shows what is saved and says why beside it", () => {
    draw({ state: "locked", reason: "Because." }, true);
    const box = screen.getByRole("switch", {
      name: /Counts towards the score/,
    });
    expect(box).toBeDisabled();
    expect(box).toBeChecked();
    expect(screen.getByText("Because.")).toBeInTheDocument();
    expect(box).toHaveAccessibleDescription("Because.");
  });

  it("does not take a press while a save is under way", () => {
    render(
      <CountsField
        offer={{ state: "offered" }}
        checked={false}
        onChange={vi.fn()}
        disabled
      />,
    );
    expect(screen.getByRole("switch")).toBeDisabled();
  });

  it("is not a checkbox any more", () => {
    draw({ state: "offered" });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("QuestionChoices", () => {
  it("has a label for each choice and no score field while it does not count", () => {
    render(<Harness scored={false} />);
    expect(screen.getAllByLabelText(/^Choice \d$/)).toHaveLength(3);
    expect(screen.queryByLabelText(/Score for choice/)).toBeNull();
    expect(screen.queryByText(/never the scores/)).toBeNull();
  });

  it("has a score beside each choice once it counts, and tells the writer people never see them", () => {
    render(<Harness scored />);
    expect(
      screen.getAllByLabelText(/Score for choice \d, as a percentage/),
    ).toHaveLength(3);
    expect(
      screen.getByText(/People answering see the choices and never the scores/),
    ).toBeInTheDocument();
  });

  it("shows a score as saved and a score nobody set as blank, not 0", () => {
    render(<Harness scored />);
    const score = (n: number) =>
      (
        screen.getByLabelText(
          `Score for choice ${String(n)}, as a percentage`,
        ) as HTMLInputElement
      ).value;
    expect([score(1), score(2), score(3)]).toEqual(["100", "33.33", ""]);
  });

  it("holds what is typed", async () => {
    const user = userEvent.setup();
    const onRows = vi.fn();
    render(<Harness scored onRows={onRows} />);
    const third = screen.getByLabelText("Score for choice 3, as a percentage");
    await user.type(third, "55");
    expect(onRows.mock.calls.at(-1)![0][2].score).toBe("55");
  });

  it("locks the scores and the list, and leaves a label free to correct", () => {
    render(<Harness scored scoresLocked />);
    for (const n of [1, 2, 3])
      expect(
        screen.getByLabelText(`Score for choice ${String(n)}, as a percentage`),
      ).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add a choice" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Remove choice/ })).toBeNull();
    expect(screen.getByLabelText("Choice 1")).toBeEnabled();
  });

  it("does not hold a list still when no scores are being held still", () => {
    render(<Harness scored={false} scoresLocked />);
    expect(screen.getByRole("button", { name: "Add a choice" })).toBeEnabled();
    expect(
      screen.getAllByRole("button", { name: /Remove choice/ }),
    ).toHaveLength(3);
  });

  it("cannot take a choice away below two", () => {
    render(
      <Harness
        scored
        initial={[
          { key: "a", label: "A", score: "1" },
          { key: "b", label: "B", score: "2" },
        ]}
      />,
    );
    expect(screen.queryByRole("button", { name: /Remove choice/ })).toBeNull();
  });

  it("adds a blank row and stops at ten", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        scored
        initial={Array.from({ length: 9 }, (_, i) => ({
          key: `k${String(i)}`,
          label: `C${String(i)}`,
          score: "1",
        }))}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Add a choice" }));
    expect(screen.getByLabelText("Choice 10")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Add a choice" })).toBeDisabled();
    expect(
      screen.getByText("Ten is the most a question can have."),
    ).toBeInTheDocument();
  });

  it("takes a choice away", async () => {
    const user = userEvent.setup();
    render(<Harness scored />);
    await user.click(screen.getByRole("button", { name: "Remove choice 2" }));
    expect(screen.queryByLabelText("Choice 3")).toBeNull();
    expect((screen.getByLabelText("Choice 2") as HTMLInputElement).value).toBe(
      "Never",
    );
  });

  it("says what is wrong, beside the row it is about and above the buttons for the list", () => {
    render(
      <Harness
        scored
        problems={[
          { field: "count", message: "Count problem." },
          { field: "label", key: "a", message: "Label problem." },
          { field: "score", key: "b", message: "Score problem." },
        ]}
      />,
    );
    expect(screen.getByText("Count problem.")).toBeInTheDocument();
    expect(screen.getByText("Label problem.")).toBeInTheDocument();
    expect(screen.getByText("Score problem.")).toBeInTheDocument();
    expect(screen.getByLabelText("Choice 1")).toBeInvalid();
    expect(
      screen.getByLabelText("Score for choice 2, as a percentage"),
    ).toBeInvalid();
    expect(screen.getByLabelText("Choice 2")).toBeValid();
  });

  it("offers suggested phrasing as one-click adds, without a blank row left behind", async () => {
    const user = userEvent.setup();
    const onRows = vi.fn();
    render(
      <Harness
        scored={false}
        suggestions={["Quite often"]}
        onRows={onRows}
        initial={[
          { key: "a", label: "A", score: "" },
          { key: "b", label: "", score: "" },
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Quite often" }));
    expect(
      onRows.mock.calls.at(-1)![0].map((r: ChoiceDraft) => r.label),
    ).toEqual(["A", "Quite often"]);
  });

  it("shuts everything while a save is under way", () => {
    render(<Harness scored disabled />);
    expect(screen.getByLabelText("Choice 1")).toBeDisabled();
    expect(
      screen.getByLabelText("Score for choice 1, as a percentage"),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add a choice" })).toBeDisabled();
  });

  it("never lets a choice's own button submit a form around it", () => {
    render(
      <form onSubmit={(event) => event.preventDefault()}>
        <Harness scored />
      </form>,
    );
    for (const button of screen.getAllByRole("button"))
      expect(button).toHaveAttribute("type", "button");
  });
});
