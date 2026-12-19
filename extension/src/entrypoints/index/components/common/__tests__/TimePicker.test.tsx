import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { TimePicker } from "../TimePicker";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("TimePicker", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("renders +1 indicator for next-day times and respects rangeEndMinutes ceiling", () => {
    act(() => {
      root.render(
        <TimePicker
          label="Latest End"
          value="3:00am"
          onChange={vi.fn()}
          rangeEndMinutes={1650}
        />
      );
    });

    expect(container.textContent).toContain("3:00am");
    expect(container.textContent).toContain("+1");

    const trigger = container.querySelector("button") as HTMLButtonElement;
    act(() => {
      trigger.click();
    });

    expect(document.body.textContent).toContain("3:30am");
    expect(document.body.textContent).not.toContain("4:00am");
  });
});
