// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AnswerText, piecesOf, settled } from "@/components/ai/answer-text";

afterEach(cleanup);

describe("an answer's links", () => {
  it("makes a page of ours a link and leaves the words around it alone", () => {
    render(
      <p>
        <AnswerText>
          {"Open [Leave](/people/leave?tab=mine), then ask."}
        </AnswerText>
      </p>,
    );
    const link = screen.getByRole("link", { name: "Leave" });
    expect(link.getAttribute("href")).toBe("/people/leave?tab=mine");
    expect(link.parentElement?.textContent).toBe("Open Leave, then ask.");
  });

  it.each([
    "https://elsewhere.example/x",
    "//elsewhere.example",
    "javascript:void0",
    "/\\elsewhere.example",
  ])("keeps the name and drops the address of %s", (href) => {
    expect(piecesOf(`See [this](${href}) now`).some((one) => one.href)).toBe(
      false,
    );
    expect(
      piecesOf(`See [this](${href}) now`)
        .map((one) => one.text)
        .join(""),
    ).toBe("See this now");
  });

  it("is still a link when the model leaves a space inside the brackets", () => {
    expect(piecesOf("Open [Leave]( /people/leave ) now")).toEqual([
      { text: "Open " },
      { text: "Leave", href: "/people/leave" },
      { text: " now" },
    ]);
    expect(settled("Open [Leave]( /peo")).toBe("Open ");
  });

  it("shows no stars where the model wrote bold", () => {
    expect(piecesOf("You have **8 days** left")).toEqual([
      { text: "You have 8 days left" },
    ]);
  });

  it.each([
    ["Open [Lea", "Open "],
    ["Open [Leave]", "Open "],
    ["Open [Leave](/peo", "Open "],
    ["Open [Leave](/people/leave)", "Open [Leave](/people/leave)"],
    ["Nothing here", "Nothing here"],
  ])("holds back a link still being written: %s", (streaming, shown) => {
    expect(settled(streaming)).toBe(shown);
  });
});
