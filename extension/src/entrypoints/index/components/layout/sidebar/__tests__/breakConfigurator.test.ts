import { describe, it, expect } from "vitest";
import { BREAK_INFO } from "../BreakConfigurator";

describe("BREAK_INFO", () => {
  it("defines expected break intents and configurations", () => {
    expect(BREAK_INFO.Lunch.title).toBe("Lunch Break");
    expect(BREAK_INFO.Dinner.title).toBe("Dinner Break");
    expect(BREAK_INFO.Intermission.title).toBe("Break");

    expect(BREAK_INFO.Lunch.sizes).toContain("1h");
    expect(BREAK_INFO.Lunch.sizes).toContain("1.5h");
    expect(BREAK_INFO.Dinner.sizes).toContain("1h");
    expect(BREAK_INFO.Dinner.sizes).toContain("1.5h");
    expect(BREAK_INFO.Intermission.sizes).toContain("1h");
    expect(BREAK_INFO.Intermission.sizes).toContain("15m");
    expect(BREAK_INFO.Intermission.sizes).toContain("30m");
    expect(BREAK_INFO.Intermission.sizes).not.toContain("45m");
    expect(BREAK_INFO.Intermission.sizes).toContain("3h");

    expect(BREAK_INFO.Lunch.icon).toBeDefined();
    expect(BREAK_INFO.Lunch.color).toBeDefined();
    expect(BREAK_INFO.Dinner.icon).toBeDefined();
    expect(BREAK_INFO.Intermission.icon).toBeDefined();
  });
});
