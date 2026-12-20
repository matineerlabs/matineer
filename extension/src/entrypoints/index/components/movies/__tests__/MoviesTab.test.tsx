import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { MoviesTab } from "../MoviesTab";
import { SettingsProvider } from "../../../context/SettingsContext";
import { DEFAULT_APP_SETTINGS } from "../../../../../shared/types/settings";
import { MovieDayStatus, UserMovieStatus } from "../../../../../shared/types/movie";
import * as storageUtils from "../../../../../shared/utils/storage";
import { AMC_QUEUE_ERROR_MESSAGE } from "../../../../../shared/utils/amcQueue";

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

  it("renders AMC waiting room prompt and auto-refreshes when returning to the tab after opening AMC", async () => {
    const onRefreshShowtimes = vi.fn();

    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={DEFAULT_APP_SETTINGS}>
          <MoviesTab
            movies={[]}
            selectedTheaterId="amc-westminster-promenade-24"
            selectedDate="2026-12-17"
            loadError={AMC_QUEUE_ERROR_MESSAGE}
            showtimesUrl="https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-17"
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

    expect(container?.textContent).toContain("AMC waiting room active");
    const openLink = container?.querySelector(
      'a[href="https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-17"]'
    ) as HTMLAnchorElement;
    expect(openLink).toBeTruthy();
    expect(openLink.textContent).toContain("Open AMC Page");

    // Clicking "Open AMC Page" arms the auto-refresh listener
    act(() => {
      openLink.click();
    });

    expect(container?.textContent).toContain("Complete the queue on AMC");
    expect(onRefreshShowtimes).not.toHaveBeenCalled();

    // Returning to the tab triggers a single automatic refresh
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(onRefreshShowtimes).toHaveBeenCalledTimes(1);
  });

  it("suppresses standalone empty theater/date prompts in overlay mode and shows loading skeleton", async () => {
    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[]}
            isOverlayMode={true}
            selectedTheaterId=""
            selectedDate=""
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).not.toContain("Select your theater");
    expect(container?.textContent).not.toContain("Choose a date");
    expect(container?.textContent).toContain("Loading showtimes & formats...");
  });

  it("shows loadError in overlay mode even when theater/date are empty", async () => {
    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[]}
            isOverlayMode={true}
            selectedTheaterId=""
            selectedDate=""
            loadError={AMC_QUEUE_ERROR_MESSAGE}
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("AMC waiting room active");
    expect(container?.textContent).toContain("Open AMC Theatres in a new tab");
    expect(container?.textContent).not.toContain("Loading showtimes & formats...");
  });

  it("shows non-queue loadError in overlay mode without dangling 'for' when date is empty", async () => {
    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[]}
            isOverlayMode={true}
            selectedTheaterId=""
            selectedDate=""
            loadError="Failed to fetch"
            onMovieStatusChange={vi.fn()}
            onFormatToggle={vi.fn()}
            onUserStatusChange={vi.fn()}
            onIncludeAll={vi.fn()}
            onExcludeAll={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("We couldn't reach AMCTheatres.com.");
    expect(container?.textContent).not.toContain(" for .");
    expect(container?.textContent).not.toContain("showtimes for ");
  });

  it("shows AMC page filters notice when isOverlayMode and amcFiltersActive are true", async () => {
    await act(async () => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "key" }}>
          <MoviesTab
            movies={[sampleMovie as any]}
            isOverlayMode={true}
            amcFiltersActive={true}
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

    expect(container?.textContent).toContain("AMC page filters active");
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
});
