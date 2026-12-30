import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePressToDrag } from "@/components/projects/use-press-to-drag";

type Ev = {
  button: number;
  pointerType: string;
  pointerId: number;
  clientX: number;
  clientY: number;
  target: Element;
};

function ev(over: Partial<Ev> = {}): Ev {
  return {
    button: 0,
    pointerType: "mouse",
    pointerId: 1,
    clientX: 100,
    clientY: 100,
    target: document.createElement("span"),
    ...over,
  };
}

/* The hook reads only these fields, so the event is typed loosely here. */
const asEvent = (e: Ev) => e as unknown as React.PointerEvent<HTMLElement>;

describe("usePressToDrag", () => {
  it("does not start a drag for a press that stays still, so a click opens the card", () => {
    const start = vi.fn();
    const { result } = renderHook(() => usePressToDrag(start));
    result.current.onPointerDown(asEvent(ev()));
    result.current.onPointerMove(asEvent(ev({ clientX: 103, clientY: 102 })));
    result.current.onPointerUp();
    expect(start).not.toHaveBeenCalled();
  });

  it("starts the drag once the pointer has moved past the slop", () => {
    const start = vi.fn();
    const { result } = renderHook(() => usePressToDrag(start));
    result.current.onPointerDown(asEvent(ev()));
    const moved = ev({ clientX: 110, clientY: 100 });
    result.current.onPointerMove(asEvent(moved));
    result.current.onPointerMove(asEvent(ev({ clientX: 130, clientY: 100 })));
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(asEvent(moved));
  });

  it("ignores touch, so a finger on the board still scrolls", () => {
    const start = vi.fn();
    const { result } = renderHook(() => usePressToDrag(start));
    result.current.onPointerDown(asEvent(ev({ pointerType: "touch" })));
    result.current.onPointerMove(
      asEvent(ev({ pointerType: "touch", clientX: 150 })),
    );
    expect(start).not.toHaveBeenCalled();
  });

  it("ignores a press on a form control inside the item", () => {
    const start = vi.fn();
    const box = document.createElement("input");
    const wrap = document.createElement("td");
    wrap.append(box);
    const { result } = renderHook(() => usePressToDrag(start));
    result.current.onPointerDown(asEvent(ev({ target: box })));
    result.current.onPointerMove(asEvent(ev({ clientX: 150 })));
    expect(start).not.toHaveBeenCalled();
  });

  it("ignores a non-primary button and a pointer that was not pressed", () => {
    const start = vi.fn();
    const { result } = renderHook(() => usePressToDrag(start));
    result.current.onPointerDown(asEvent(ev({ button: 2 })));
    result.current.onPointerMove(asEvent(ev({ clientX: 150 })));
    result.current.onPointerMove(asEvent(ev({ pointerId: 9, clientX: 150 })));
    expect(start).not.toHaveBeenCalled();
  });

  it("swallows the click a drop makes, and only that one", () => {
    const { result } = renderHook(() => usePressToDrag(vi.fn()));
    const click = () => {
      const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
      result.current.onClickCapture(
        event as unknown as React.MouseEvent<HTMLElement>,
      );
      return event.stopPropagation.mock.calls.length;
    };
    result.current.onPointerDown(asEvent(ev()));
    expect(click()).toBe(0);
    result.current.onPointerDown(asEvent(ev()));
    result.current.onPointerMove(asEvent(ev({ button: -1, clientX: 150 })));
    expect(click()).toBe(1);
    expect(click()).toBe(0);
  });
});
