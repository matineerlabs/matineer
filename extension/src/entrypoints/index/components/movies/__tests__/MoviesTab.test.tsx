import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MoviesTab } from "../MoviesTab";
import { SettingsProvider } from "../../../context/SettingsContext";
import { DEFAULT_APP_SETTINGS } from "../../../../../shared/types/settings";
import { MovieDayStatus, UserMovieStatus } from "../../../../../shared/types/movie";
import * as storageUtils from "../../../../../shared/utils/storage";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const sampleMovie = {
  title: "Test Movie",
  runtime: 120,
  is_a_list_eligible: true,
  has_premium_format: false,
  status: MovieDayStatus.INCLUDE,
  user_status: UserMovieStatus.ACTIVE,
  formats: {
    Standard: [{ time: "7:00pm", amc_url: "https://example.com", is_sold_out: false }],
  },
};

describe("MoviesTab MDBList prompt banner", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.spyOn(storageUtils, "getStorageItem").mockResolvedValue(false);
    vi.spyOn(storageUtils, "setStorageItem").mockResolvedValue(undefined);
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

  it("renders simplified ratings banner and triggers onOpenSettings", async () => {
    const onOpenSettings = vi.fn();

    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "" }}>
          <MoviesTab
            movies={[sampleMovie as any]}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-10"
            onOpenSettings={onOpenSettings}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("See Rotten Tomatoes & IMDb scores on every movie");

    const setupBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Set Up Ratings")
    );
    expect(setupBtn).toBeDefined();

    act(() => {
      setupBtn!.click();
    });

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("dismisses the banner when the dismiss button is clicked", async () => {
    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "" }}>
          <MoviesTab
            movies={[sampleMovie as any]}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-10"
            onOpenSettings={vi.fn()}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    const dismissBtn = container?.querySelector(
      'button[aria-label="Dismiss recommendation"]'
    ) as HTMLButtonElement;
    expect(dismissBtn).toBeTruthy();

    act(() => {
      dismissBtn.click();
    });

    expect(container?.textContent).not.toContain("Optional: Show Rotten Tomatoes & IMDb ratings");
  });

  it("renders invalid_key error banner with Fix in Settings, Retry, and Dismiss actions", async () => {
    const onOpenSettings = vi.fn();
    const onRetry = vi.fn();
    const onDismiss = vi.fn();

    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "bad-key" }}>
          <MoviesTab
            movies={[sampleMovie as any]}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-10"
            metadataError={{ reason: "invalid_key", message: "Invalid API key" }}
            onOpenSettings={onOpenSettings}
            onRetryMetadata={onRetry}
            onDismissMetadataError={onDismiss}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    const alert = container?.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("MDBList API key rejected");

    const fixBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Fix in Settings")
    );
    const retryBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Retry")
    );
    const dismissBtn = container?.querySelector(
      'button[aria-label="Dismiss ratings error"]'
    ) as HTMLButtonElement;

    act(() => {
      fixBtn?.click();
      retryBtn?.click();
      dismissBtn?.click();
    });

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("renders QuickStartCard guiding the user to Select AMC Theater on the left when no theater is selected", async () => {
    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={DEFAULT_APP_SETTINGS}>
          <MoviesTab
            movies={[]}
            selectedTheaterId=""
            selectedDate=""
            showQuickStart={true}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("Welcome to Matineer!");
    expect(container?.textContent).toContain("Select AMC Theater");
    expect(container?.textContent).toContain("Pick a theater on the left to get started");
  });

  it("renders background queue clearing banner with View AMC Tab and Cancel actions", async () => {
    const onFocusQueueTab = vi.fn();
    const onCancelLoading = vi.fn();

    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[]}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-17"
            queueState={{
              phase: "clearing",
              escalated: false,
              tabId: 55,
              showtimesUrl: "https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes",
            }}
            onFocusQueueTab={onFocusQueueTab}
            onCancelLoading={onCancelLoading}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("Waiting for AMC...");
    expect(container?.querySelector('[data-testid="queue-animation"]')).toBeTruthy();
    const viewBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("View AMC Tab")
    );
    const cancelBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Cancel")
    );
    act(() => {
      viewBtn?.click();
      cancelBtn?.click();
    });
    expect(onFocusQueueTab).toHaveBeenCalledTimes(1);
    expect(onCancelLoading).toHaveBeenCalledTimes(1);
  });

  it("renders escalated queue card with Switch to AMC Waiting Room button", async () => {
    const onFocusQueueTab = vi.fn();

    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[]}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-17"
            queueState={{
              phase: "clearing",
              escalated: true,
              tabId: 55,
              showtimesUrl: "https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes",
            }}
            onFocusQueueTab={onFocusQueueTab}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("AMC's waiting room needs a quick check");
    expect(container?.querySelector('[data-testid="queue-animation"]')).toBeTruthy();
    const switchBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Switch to AMC Waiting Room")
    );
    act(() => {
      switchBtn?.click();
    });
    expect(onFocusQueueTab).toHaveBeenCalledTimes(1);
  });

  it("renders manual_required queue card with Open AMC Waiting Room button", async () => {
    const onRetryQueueTab = vi.fn();
    const onRefreshShowtimes = vi.fn();

    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[]}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-17"
            queueState={{
              phase: "manual_required",
              escalated: false,
              tabId: null,
              showtimesUrl: "https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes",
              reason: "closed",
            }}
            onRetryQueueTab={onRetryQueueTab}
            onRefreshShowtimes={onRefreshShowtimes}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("AMC waiting room check required");
    expect(container?.textContent).toContain("closed before it finished loading");
    const openBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Open AMC Waiting Room")
    );
    const retryBtn = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Try Again")
    );
    act(() => {
      openBtn?.click();
      retryBtn?.click();
    });
    expect(onRetryQueueTab).toHaveBeenCalledTimes(1);
    expect(onRefreshShowtimes).toHaveBeenCalledTimes(1);
  });

  it("suppresses skeleton and empty-state flash while checking cache with no movies yet", async () => {
    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[]}
            isCheckingCache={true}
            isLoading={false}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-17"
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toBe("");
  });

  it("renders summary header overflow menu with Refresh Showtimes and Open on AMC link plus Include/Exclude actions", async () => {
    const onRefreshShowtimes = vi.fn();
    const onIncludeAll = vi.fn();
    const onExcludeAll = vi.fn();
    const amcUrl = "https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes?date=2026-12-17";

    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[sampleMovie as any]}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-17"
            showtimesUrl={amcUrl}
            onRefreshShowtimes={onRefreshShowtimes}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={onIncludeAll}
            onExcludeAll={onExcludeAll}
          />
        </SettingsProvider>
      );
    });

    const moreBtn = container?.querySelector('button[aria-label="More actions"]') as HTMLButtonElement;
    expect(moreBtn).toBeTruthy();

    act(() => {
      moreBtn.click();
    });

    const amcLink = container?.querySelector('a[role="menuitem"]') as HTMLAnchorElement;
    expect(amcLink).toBeTruthy();
    expect(amcLink.href).toBe(amcUrl);
    expect(amcLink.textContent).toContain("Open on AMCTheatres.com");

    const refreshBtn = container?.querySelector('button[role="menuitem"]') as HTMLButtonElement;
    expect(refreshBtn?.textContent).toContain("Refresh Showtimes");

    const includeBtn = container?.querySelector('button[aria-label="Include all active movies"]') as HTMLButtonElement;
    const excludeBtn = container?.querySelector('button[aria-label="Exclude all active movies"]') as HTMLButtonElement;

    act(() => {
      refreshBtn.click();
      includeBtn.click();
      excludeBtn.click();
    });

    expect(onRefreshShowtimes).toHaveBeenCalledTimes(1);
    expect(onIncludeAll).toHaveBeenCalledTimes(1);
    expect(onExcludeAll).toHaveBeenCalledTimes(1);
  });

  it("shows Last fetched timestamp underneath Refresh Showtimes when lastFetchedAt is provided", async () => {
    const fetchedAt = new Date(2026, 11, 17, 14, 5, 0).getTime();

    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[sampleMovie as any]}
            selectedTheaterId="amc-1"
            selectedDate="2026-12-17"
            lastFetchedAt={fetchedAt}
            onRefreshShowtimes={vi.fn()}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    const moreBtn = container?.querySelector('button[aria-label="More actions"]') as HTMLButtonElement;
    act(() => {
      moreBtn.click();
    });

    const refreshBtn = container?.querySelector('button[role="menuitem"]') as HTMLButtonElement;
    expect(refreshBtn?.textContent).toContain("Refresh Showtimes");
    expect(refreshBtn?.textContent).toContain("Last fetched 2:05pm");
  });
});
