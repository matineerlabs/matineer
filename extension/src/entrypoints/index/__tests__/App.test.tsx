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

  it("keeps full Sidebar and renders [X] close button in overlay mode", async () => {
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

    const closeBtn = container?.querySelector(
      'button[title="Show AMC page underneath"]'
    ) as HTMLButtonElement | null;
    expect(closeBtn).toBeTruthy();

    act(() => {
      closeBtn!.click();
    });

    expect(postMessageSpy).toHaveBeenCalledWith(
      { type: "MATINEER_CLOSE_OVERLAY" },
      "https://www.amctheatres.com"
    );
  });
});
