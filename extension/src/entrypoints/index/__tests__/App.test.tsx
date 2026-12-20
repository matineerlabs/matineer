import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { App } from "../App";
import * as client from "../api/client";
import * as storageUtils from "../../../shared/utils/storage";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("App overlay mode", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;
  const originalLocation = window.location;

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
    Object.defineProperty(window, "location", {
      value: originalLocation,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it("keeps full Sidebar and omits close button in overlay mode", async () => {
    Object.defineProperty(window, "location", {
      value: new URL("chrome-extension://test-id/index.html?mode=overlay"),
      writable: true,
    });

    const postMessageSpy = vi.fn();
    Object.defineProperty(window, "parent", {
      value: { postMessage: postMessageSpy },
      configurable: true,
    });

    await act(async () => {
      root!.render(<App />);
    });

    expect(container?.textContent).toContain("Select AMC Theater");
    expect(container?.textContent).toContain("Date Selection");
    expect(container?.querySelector('button[aria-label="Close overlay"]')).toBeNull();
    expect(postMessageSpy).toHaveBeenCalledWith(
      { type: "MATINEER_IFRAME_READY" },
      "https://www.amctheatres.com"
    );
  });

  it("ignores MATINEER_SYNC_STATE messages from untrusted origins", async () => {
    Object.defineProperty(window, "location", {
      value: new URL("chrome-extension://test-id/index.html?mode=overlay"),
      writable: true,
    });

    const mockParent = { postMessage: vi.fn() };
    Object.defineProperty(window, "parent", {
      value: mockParent,
      configurable: true,
    });

    await act(async () => {
      root!.render(<App />);
    });

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://evil.example.com",
          source: mockParent as any,
          data: {
            type: "MATINEER_SYNC_STATE",
            payload: {
              theaterId: "amc-westminster-promenade-24",
              theaterName: "Spoofed Theater",
              dateStr: "2026-12-20",
              showtimesUrl: "https://evil.example.com",
              amcFiltersActive: false,
              isLoading: false,
              error: null,
              showtimes: null,
            },
          },
        })
      );
    });

    expect(container?.textContent).not.toContain("Spoofed Theater");
  });

  it("clears cached view filter on midnight rollover so today's sync is accepted", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T12:00:00"));
    try {
      Object.defineProperty(window, "location", {
        value: new URL("chrome-extension://test-id/index.html?mode=overlay"),
        writable: true,
      });

      const postMessageSpy = vi.fn();
      const mockParent = { postMessage: postMessageSpy };
      Object.defineProperty(window, "parent", {
        value: mockParent,
        configurable: true,
      });

      vi.spyOn(client, "subscribeMetadataStream").mockReturnValue(() => {});
      vi.spyOn(client, "fetchCachedShowtimes").mockResolvedValue({
        theater_id: "amc-westminster-promenade-24",
        theater_name: "AMC Westminster Promenade 24",
        date: "2026-12-19",
        total_showings: 1,
        showtimes_url:
          "https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-19",
        movies: [
          {
            title: "Yesterday Cached Movie",
            runtime_min: 120,
            runtime_str: "2h0m",
            showings_by_format: { Digital: [{ time: "7:00pm" }] },
          },
        ],
      } as any);

      await act(async () => {
        root!.render(<App />);
      });

      // Host syncs initial theater on Dec 19
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://www.amctheatres.com",
            source: mockParent as any,
            data: {
              type: "MATINEER_SYNC_STATE",
              payload: {
                theaterId: "amc-westminster-promenade-24",
                theaterName: "AMC Westminster Promenade 24",
                dateStr: "2026-12-19",
                showtimesUrl:
                  "https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-19",
                amcFiltersActive: false,
                isLoading: false,
                error: null,
                showtimes: null,
              },
            },
          })
        );
      });

      // Click the "Today" pill to enter cached view for 2026-12-19
      const todayBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Today")
      );
      expect(todayBtn).toBeTruthy();
      await act(async () => {
        todayBtn!.click();
      });

      postMessageSpy.mockClear();

      // Advance clock past midnight to Dec 20 and trigger visibilitychange
      vi.setSystemTime(new Date("2026-12-20T00:05:00"));
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });

      expect(postMessageSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "MATINEER_NAVIGATE_AMC",
          payload: expect.objectContaining({
            theaterId: "amc-westminster-promenade-24",
            dateStr: "2026-12-20",
          }),
        }),
        "https://www.amctheatres.com"
      );

      // Subsequent host sync for Dec 20 must be accepted (not dropped by stale cachedViewTargetRef)
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://www.amctheatres.com",
            source: mockParent as any,
            data: {
              type: "MATINEER_SYNC_STATE",
              payload: {
                theaterId: "amc-westminster-promenade-24",
                theaterName: "AMC Westminster Promenade 24",
                dateStr: "2026-12-20",
                showtimesUrl:
                  "https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-20",
                amcFiltersActive: false,
                isLoading: false,
                error: null,
                showtimes: {
                  theater_id: "amc-westminster-promenade-24",
                  theater_name: "AMC Westminster Promenade 24",
                  date: "2026-12-20",
                  total_showings: 1,
                  movies: [
                    {
                      title: "Today Fresh Movie",
                      runtime_min: 110,
                      runtime_str: "1h50m",
                      showings_by_format: { Digital: [{ time: "4:00pm" }] },
                    },
                  ],
                },
              },
            },
          })
        );
      });

      expect(container?.textContent).toContain("Today Fresh Movie");
    } finally {
      vi.useRealTimers();
    }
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
});
