import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { App } from "../App";
import * as client from "../api/client";
import * as storageUtils from "../../../shared/utils/storage";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("App standalone mode", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    vi.spyOn(storageUtils, "getStorageItem").mockImplementation(async (_k, def) => def);
    vi.spyOn(storageUtils, "setStorageItem").mockResolvedValue(undefined);
    vi.spyOn(client, "fetchTheaters").mockResolvedValue([
      {
        id: "amc-westminster-promenade-24",
        name: "AMC Westminster Promenade 24",
        city_slug: "denver",
        showtimes_url:
          "https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes",
      } as any,
    ]);
    vi.spyOn(client, "fetchRemoteStatus").mockResolvedValue({
      min_version: "1.0.0",
      is_outdated: false,
      update_available: false,
    } as any);
    vi.spyOn(client, "fetchSavedSchedules").mockResolvedValue([]);
    vi.spyOn(client, "subscribeAmcQueueStatus").mockReturnValue(() => {});
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    container = null;
    root = null;
    vi.restoreAllMocks();
  });

  it("renders standalone Sidebar and QuickStart guide on first launch", async () => {
    await act(async () => {
      root!.render(<App />);
    });

    expect(container?.textContent).toContain("Select AMC Theater");
    expect(container?.textContent).toContain("Date Selection");
    expect(container?.textContent).toContain("Welcome to Matineer!");
  });

  it("shows What's New v2 modal once for returning users and marks it seen on close", async () => {
    const setStorageSpy = vi.spyOn(storageUtils, "setStorageItem").mockResolvedValue(undefined);
    vi.spyOn(storageUtils, "getStorageItem").mockImplementation(async (key, def) => {
      if (key === storageUtils.STORAGE_KEYS.QUICK_START_SEEN) return true as any;
      if (key === storageUtils.STORAGE_KEYS.WHATS_NEW_V2_SEEN) return false as any;
      return def;
    });

    await act(async () => {
      root!.render(<App />);
    });

    expect(container?.textContent).toContain("What's New in Matineer 2.0");
    expect(container?.textContent).toContain("temporary background tab");

    const gotItBtn = Array.from(container!.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Got it"
    );
    expect(gotItBtn).toBeDefined();

    await act(async () => {
      gotItBtn!.click();
    });

    expect(container?.textContent).not.toContain("What's New in Matineer 2.0");
    expect(setStorageSpy).toHaveBeenCalledWith(storageUtils.STORAGE_KEYS.WHATS_NEW_V2_SEEN, true);
  });

  it("skips What's New v2 modal on fresh installs and silently marks it seen", async () => {
    const setStorageSpy = vi.spyOn(storageUtils, "setStorageItem").mockResolvedValue(undefined);
    vi.spyOn(storageUtils, "getStorageItem").mockImplementation(async (key, def) => {
      if (key === storageUtils.STORAGE_KEYS.QUICK_START_SEEN) return false as any;
      if (key === storageUtils.STORAGE_KEYS.THEATER_ID) return "" as any;
      if (key === storageUtils.STORAGE_KEYS.WHATS_NEW_V2_SEEN) return false as any;
      return def;
    });

    await act(async () => {
      root!.render(<App />);
    });

    expect(container?.textContent).not.toContain("What's New in Matineer 2.0");
    expect(setStorageSpy).toHaveBeenCalledWith(storageUtils.STORAGE_KEYS.WHATS_NEW_V2_SEEN, true);
  });

  it("clears selectedDate to 'Choose a date' when cancelling an initial load with nothing loaded yet", async () => {
    vi.spyOn(storageUtils, "getStorageItem").mockImplementation(async (key, def) => {
      if (key === storageUtils.STORAGE_KEYS.THEATER_ID) return "amc-westminster-promenade-24" as any;
      if (key === storageUtils.STORAGE_KEYS.QUICK_START_SEEN) return true as any;
      if (key === storageUtils.STORAGE_KEYS.WHATS_NEW_V2_SEEN) return true as any;
      return def;
    });
    vi.spyOn(client, "fetchCachedShowtimes").mockResolvedValue(null);
    vi.spyOn(client, "fetchShowtimes").mockImplementation(
      () => new Promise(() => {})
    );
    vi.spyOn(client, "cancelAmcQueueTab").mockResolvedValue({ success: true });

    await act(async () => {
      root!.render(<App />);
    });

    const todayBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Today")
    );
    expect(todayBtn).toBeTruthy();

    await act(async () => {
      todayBtn!.click();
    });

    const cancelBtn = Array.from(container!.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Cancel"
    );
    expect(cancelBtn).toBeTruthy();

    await act(async () => {
      cancelBtn!.click();
    });

    expect(container?.textContent).toContain("Choose a date");
  });

  it("restores the previous date's showtimes when cancelling a load after switching dates", async () => {
    vi.spyOn(storageUtils, "getStorageItem").mockImplementation(async (key, def) => {
      if (key === storageUtils.STORAGE_KEYS.THEATER_ID) return "amc-westminster-promenade-24" as any;
      if (key === storageUtils.STORAGE_KEYS.QUICK_START_SEEN) return true as any;
      if (key === storageUtils.STORAGE_KEYS.WHATS_NEW_V2_SEEN) return true as any;
      return def;
    });
    vi.spyOn(client, "subscribeMetadataStream").mockReturnValue(() => {});
    vi.spyOn(client, "cancelAmcQueueTab").mockResolvedValue({ success: true });

    const todayStr = (() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    })();

    vi.spyOn(client, "fetchCachedShowtimes").mockImplementation(async (_t, dateStr) => {
      if (dateStr === todayStr) {
        return {
          theater_id: "amc-westminster-promenade-24",
          theater_name: "AMC Westminster Promenade 24",
          date: todayStr,
          total_showings: 1,
          showtimes_url:
            "https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes",
          movies: [
            {
              title: "Original Day Movie",
              runtime_min: 115,
              runtime_str: "1h55m",
              showings_by_format: { Digital: [{ time: "7:00pm" }] },
            },
          ],
        } as any;
      }
      return null;
    });
    vi.spyOn(client, "fetchShowtimes").mockImplementation(
      () => new Promise(() => {})
    );

    await act(async () => {
      root!.render(<App />);
    });

    const todayBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Today")
    );
    await act(async () => {
      todayBtn!.click();
    });
    expect(container?.textContent).toContain("Original Day Movie");

    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowLabel = tomorrowDate.toLocaleDateString("en-US", {
      weekday: "short",
    });
    const tomorrowBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(tomorrowLabel) && b !== todayBtn
    );
    expect(tomorrowBtn).toBeTruthy();
    await act(async () => {
      tomorrowBtn!.click();
    });

    const cancelBtn = Array.from(container!.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Cancel"
    );
    expect(cancelBtn).toBeTruthy();
    await act(async () => {
      cancelBtn!.click();
    });

    expect(container?.textContent).toContain("Original Day Movie");
  });
});
