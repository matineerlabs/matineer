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
});
