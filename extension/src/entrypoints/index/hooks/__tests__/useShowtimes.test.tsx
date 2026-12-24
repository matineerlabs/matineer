import React, { act } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, Root } from "react-dom/client";
import {
  QUEUE_ESCALATION_MS,
  useShowtimes,
} from "../useShowtimes";
import { AmcQueueRequiredError } from "../../../../shared/utils/amcQueue";
import { MovieDayStatus, UserMovieStatus } from "../../../../shared/types/movie";
import type { AmcQueueStatusEvent } from "../../../../shared/types/ipc";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let queueStatusCb: ((evt: AmcQueueStatusEvent) => void) | null = null;

vi.mock("../../api/client", () => ({
  fetchCachedShowtimes: vi.fn().mockResolvedValue(null),
  fetchShowtimes: vi.fn(),
  parseAndIngestAmcHtml: vi.fn(),
  startAmcQueueTab: vi.fn().mockResolvedValue({ success: true, tab_id: 55, reused: false }),
  focusAmcQueueTab: vi.fn().mockResolvedValue({ success: true }),
  cancelAmcQueueTab: vi.fn().mockResolvedValue({ success: true }),
  subscribeAmcQueueStatus: vi.fn((cb: (evt: AmcQueueStatusEvent) => void) => {
    queueStatusCb = cb;
    return () => {
      if (queueStatusCb === cb) queueStatusCb = null;
    };
  }),
  subscribeMetadataStream: vi.fn(() => () => {}),
}));

import {
  cancelAmcQueueTab,
  fetchCachedShowtimes,
  fetchShowtimes,
  focusAmcQueueTab,
  parseAndIngestAmcHtml,
  startAmcQueueTab,
  subscribeMetadataStream,
} from "../../api/client";

const mockedFetchCached = vi.mocked(fetchCachedShowtimes);

const mockedFetchShowtimes = vi.mocked(fetchShowtimes);
const mockedParseAndIngest = vi.mocked(parseAndIngestAmcHtml);
const mockedStartQueueTab = vi.mocked(startAmcQueueTab);
const mockedFocusQueueTab = vi.mocked(focusAmcQueueTab);
const mockedCancelQueueTab = vi.mocked(cancelAmcQueueTab);
const mockedSubscribeMetadata = vi.mocked(subscribeMetadataStream);

const SAMPLE_URL =
  "https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes?date=2026-12-17";

describe("useShowtimes", () => {
  let container: HTMLDivElement;
  let root: Root;
  let hookResult: ReturnType<typeof useShowtimes> | null = null;

  function Harness({
    theaterId = "amc-1",
    theaterName = "AMC 1",
    selectedDate = "2026-12-17",
    showtimesUrl = SAMPLE_URL,
    mdblistApiKey = "test-key",
    showRatings = true,
    isKeyInvalid = false,
    onMetadataError,
  }: {
    theaterId?: string;
    theaterName?: string;
    selectedDate?: string;
    showtimesUrl?: string;
    mdblistApiKey?: string;
    showRatings?: boolean;
    isKeyInvalid?: boolean;
    onMetadataError?: (reason: "invalid_key" | "rate_limited") => void;
  }) {
    hookResult = useShowtimes(
      theaterId,
      theaterName,
      selectedDate,
      showtimesUrl,
      mdblistApiKey,
      showRatings,
      isKeyInvalid,
      onMetadataError
    );
    return null;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    queueStatusCb = null;
    hookResult = null;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
  });

  it("loads cached showtimes without flipping isScraping to true or calling fetchShowtimes", async () => {
    mockedFetchCached.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      movies: [
        {
          title: "Cached Movie",
          runtime_min: 110,
          runtime_str: "1h50m",
          showings_by_format: { Digital: [{ time: "6:00pm" }] },
        },
      ],
    });

    await act(async () => {
      root.render(<Harness />);
    });

    expect(hookResult!.isScraping).toBe(false);
    expect(hookResult!.isCheckingCache).toBe(false);
    expect(mockedFetchShowtimes).not.toHaveBeenCalled();
    expect(hookResult!.movies).toHaveLength(1);
    expect(hookResult!.movies[0]!.title).toBe("Cached Movie");
  });

  it("loads showtimes via fetchShowtimes, sanitizes movies, and starts metadata stream", async () => {
    mockedFetchShowtimes.mockResolvedValue({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      movies: [
        {
          title: "Dune",
          runtime_min: 155,
          runtime_str: "2h35m",
          showings_by_format: { "IMAX at AMC": [{ time: "7:00pm" }] },
        },
      ],
    });

    await act(async () => {
      root.render(<Harness />);
    });

    expect(hookResult!.movies).toHaveLength(1);
    expect(hookResult!.movies[0]!.all_formats).toEqual(["IMAX at AMC"]);
    expect(hookResult!.movies[0]!.allowed_formats).toEqual(["IMAX at AMC"]);
    expect(hookResult!.movies[0]!.status).toBe(MovieDayStatus.INCLUDE);
    expect(hookResult!.movies[0]!.user_status).toBe(UserMovieStatus.ACTIVE);
    expect(mockedSubscribeMetadata).toHaveBeenCalledWith(
      "amc-1",
      "2026-12-17",
      "test-key",
      expect.any(Function)
    );
  });

  it("handles queue detection by opening background tab, escalating after 10s, and ingesting HTML on clear", async () => {
    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));
    mockedParseAndIngest.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      movies: [
        {
          title: "Cleared Movie",
          runtime_min: 120,
          runtime_str: "2h0m",
          showings_by_format: { Digital: [{ time: "8:00pm" }] },
        },
      ],
    });

    await act(async () => {
      root.render(<Harness />);
    });

    expect(mockedStartQueueTab).toHaveBeenCalledWith(SAMPLE_URL, "amc-1", "2026-12-17", false);
    expect(hookResult!.queueState).toEqual({
      phase: "clearing",
      escalated: false,
      tabId: 55,
      showtimesUrl: SAMPLE_URL,
      reason: undefined,
    });

    act(() => {
      vi.advanceTimersByTime(QUEUE_ESCALATION_MS);
    });
    expect(hookResult!.queueState?.escalated).toBe(true);

    act(() => {
      hookResult!.handleFocusQueueTab();
    });
    expect(mockedFocusQueueTab).toHaveBeenCalledWith(55);

    await act(async () => {
      queueStatusCb?.({
        status: "cleared",
        theater_id: "amc-1",
        date_str: "2026-12-17",
        tab_id: 55,
        html: "<html>showtimes</html>",
        showtimes_url: SAMPLE_URL,
      });
    });

    expect(hookResult!.queueState).toBeNull();
    expect(hookResult!.movies).toHaveLength(1);
    expect(hookResult!.movies[0]!.title).toBe("Cleared Movie");
  });

  it("resets auto-open cooldown after a clean load, but falls back to manual_required without one", async () => {
    const nextUrl =
      "https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes?date=2026-12-18";

    // First queue opens background tab and clears cleanly
    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));
    mockedParseAndIngest.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      movies: [
        {
          title: "Cleared Movie",
          runtime_min: 120,
          runtime_str: "2h0m",
          showings_by_format: { Digital: [{ time: "8:00pm" }] },
        },
      ],
    });

    await act(async () => {
      root.render(<Harness selectedDate="2026-12-17" showtimesUrl={SAMPLE_URL} />);
    });
    expect(mockedStartQueueTab).toHaveBeenCalledTimes(1);

    await act(async () => {
      queueStatusCb?.({
        status: "cleared",
        theater_id: "amc-1",
        date_str: "2026-12-17",
        tab_id: 55,
        html: "<html>showtimes</html>",
        showtimes_url: SAMPLE_URL,
      });
    });

    // Immediately hitting a queue on another date should auto-open again
    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(nextUrl, "queue"));
    await act(async () => {
      root.render(<Harness selectedDate="2026-12-18" showtimesUrl={nextUrl} />);
    });
    expect(mockedStartQueueTab).toHaveBeenCalledTimes(2);
    expect(hookResult!.queueState?.phase).toBe("clearing");

    // Closing the tab without a clean load and retrying should fall back to manual_required
    act(() => {
      queueStatusCb?.({
        status: "closed",
        theater_id: "amc-1",
        date_str: "2026-12-18",
        tab_id: 55,
      });
    });

    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(nextUrl, "queue"));
    await act(async () => {
      await hookResult!.loadShowtimes(true);
    });
    expect(mockedStartQueueTab).toHaveBeenCalledTimes(2);
    expect(hookResult!.queueState?.phase).toBe("manual_required");
  });

  it("transitions to manual_required when queue tab closes early and supports cancel", async () => {
    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));

    await act(async () => {
      root.render(<Harness />);
    });

    act(() => {
      queueStatusCb?.({
        status: "closed",
        theater_id: "amc-1",
        date_str: "2026-12-17",
        tab_id: 55,
      });
    });

    expect(hookResult!.queueState).toEqual({
      phase: "manual_required",
      escalated: false,
      tabId: null,
      showtimesUrl: SAMPLE_URL,
      reason: "closed",
    });

    act(() => {
      hookResult!.handleCancelShowtimesLoading();
    });
    expect(mockedCancelQueueTab).toHaveBeenCalled();
    expect(hookResult!.queueState).toBeNull();
  });

  it("resets auto-open cooldown when cancelling a queue check so retry auto-opens again", async () => {
    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));
    await act(async () => {
      root.render(<Harness />);
    });
    expect(mockedStartQueueTab).toHaveBeenCalledTimes(1);

    act(() => {
      hookResult!.handleCancelShowtimesLoading();
    });

    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));
    await act(async () => {
      await hookResult!.loadShowtimes(true);
    });
    expect(mockedStartQueueTab).toHaveBeenCalledTimes(2);
    expect(hookResult!.queueState?.phase).toBe("clearing");
  });

  it("ignores AMC_QUEUE_STATUS events when not in clearing phase", async () => {
    mockedFetchShowtimes.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      movies: [
        {
          title: "Loaded Movie",
          runtime_min: 120,
          runtime_str: "2h0m",
          showings_by_format: { Digital: [{ time: "7:00pm" }] },
        },
      ],
    });

    await act(async () => {
      root.render(<Harness />);
    });
    expect(hookResult!.queueState).toBeNull();

    await act(async () => {
      queueStatusCb?.({
        status: "cleared",
        theater_id: "amc-1",
        date_str: "2026-12-17",
        tab_id: 55,
        html: "<html>stale</html>",
        showtimes_url: SAMPLE_URL,
      });
      queueStatusCb?.({
        status: "closed",
        theater_id: "amc-1",
        date_str: "2026-12-17",
        tab_id: 55,
      });
    });

    expect(mockedParseAndIngest).not.toHaveBeenCalled();
    expect(hookResult!.queueState).toBeNull();
  });

  it("closes orphaned tab when stale handleRetryQueueTab resolves after cancel", async () => {
    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));
    await act(async () => {
      root.render(<Harness />);
    });

    let resolveRetry!: (val: any) => void;
    mockedStartQueueTab.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRetry = resolve;
        })
    );

    act(() => {
      hookResult!.handleRetryQueueTab();
    });
    act(() => {
      hookResult!.handleCancelShowtimesLoading();
    });

    mockedCancelQueueTab.mockClear();
    await act(async () => {
      resolveRetry({ success: true, tab_id: 99, reused: false });
    });

    expect(mockedCancelQueueTab).toHaveBeenCalledWith(99, true, false);
    expect(hookResult!.queueState).toBeNull();
  });

  it("does not fall back to handleRetryQueueTab when stale focusAmcQueueTab fails after cancel", async () => {
    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));
    await act(async () => {
      root.render(<Harness />);
    });
    expect(mockedStartQueueTab).toHaveBeenCalledTimes(1);

    let resolveFocus!: (val: any) => void;
    mockedFocusQueueTab.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFocus = resolve;
        })
    );

    act(() => {
      hookResult!.handleFocusQueueTab();
    });
    act(() => {
      hookResult!.handleCancelShowtimesLoading();
    });

    await act(async () => {
      resolveFocus({ success: false });
    });

    expect(mockedStartQueueTab).toHaveBeenCalledTimes(1);
    expect(hookResult!.queueState).toBeNull();
  });

  it("restores previously loaded movies when cancelling a manual refresh that hit a queue", async () => {
    mockedFetchShowtimes.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      movies: [
        {
          title: "Loaded Movie",
          runtime_min: 120,
          runtime_str: "2h0m",
          showings_by_format: { Digital: [{ time: "7:00pm" }] },
        },
      ],
    });

    await act(async () => {
      root.render(<Harness />);
    });
    expect(hookResult!.movies).toHaveLength(1);
    expect(hookResult!.movies[0]!.title).toBe("Loaded Movie");

    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));
    await act(async () => {
      await hookResult!.loadShowtimes(true);
    });
    expect(hookResult!.queueState?.phase).toBe("clearing");
    expect(hookResult!.movies).toHaveLength(0);

    act(() => {
      hookResult!.handleCancelShowtimesLoading();
    });
    expect(hookResult!.queueState).toBeNull();
    expect(hookResult!.movies).toHaveLength(1);
    expect(hookResult!.movies[0]!.title).toBe("Loaded Movie");
  });

  it("falls back to opening a new tracked tab if focusAmcQueueTab returns success: false", async () => {
    mockedFetchShowtimes.mockRejectedValueOnce(new AmcQueueRequiredError(SAMPLE_URL, "queue"));
    mockedFocusQueueTab.mockResolvedValueOnce({ success: false });

    await act(async () => {
      root.render(<Harness />);
    });
    expect(mockedStartQueueTab).toHaveBeenCalledTimes(1);

    await act(async () => {
      hookResult!.handleFocusQueueTab();
    });
    expect(mockedFocusQueueTab).toHaveBeenCalledWith(55);
    expect(mockedStartQueueTab).toHaveBeenCalledTimes(2);
    expect(mockedStartQueueTab).toHaveBeenLastCalledWith(SAMPLE_URL, "amc-1", "2026-12-17", true);
  });

  it("restarts metadata stream when mdblistApiKey finishes loading after movies arrive", async () => {
    mockedFetchShowtimes.mockResolvedValue({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      movies: [
        {
          title: "Dune",
          runtime_min: 155,
          runtime_str: "2h35m",
          showings_by_format: { Digital: [{ time: "7:00pm" }] },
        },
      ],
    });

    await act(async () => {
      root.render(<Harness mdblistApiKey="" />);
    });

    expect(mockedSubscribeMetadata).toHaveBeenCalledTimes(1);
    expect(mockedSubscribeMetadata).toHaveBeenLastCalledWith(
      "amc-1",
      "2026-12-17",
      "",
      expect.any(Function)
    );

    await act(async () => {
      root.render(<Harness mdblistApiKey="loaded-key" />);
    });

    expect(mockedSubscribeMetadata).toHaveBeenCalledTimes(2);
    expect(mockedSubscribeMetadata).toHaveBeenLastCalledWith(
      "amc-1",
      "2026-12-17",
      "loaded-key",
      expect.any(Function)
    );
  });

  it("handles metadata invalid_key error and retries stream without re-scraping", async () => {
    let streamCallback: ((evt: any) => void) | undefined;
    mockedSubscribeMetadata.mockImplementation((_t, _d, _k, cb) => {
      streamCallback = cb;
      return () => {};
    });
    mockedFetchShowtimes.mockResolvedValue({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      movies: [
        {
          title: "Dune",
          runtime_min: 155,
          runtime_str: "2h35m",
          showings_by_format: { Digital: [{ time: "7:00pm" }] },
        },
      ],
    });
    const onErrorSpy = vi.fn();

    await act(async () => {
      root.render(<Harness mdblistApiKey="bad-key" onMetadataError={onErrorSpy} />);
    });

    act(() => {
      streamCallback?.({ type: "error", reason: "invalid_key", message: "Invalid API key" });
    });

    expect(hookResult!.metadataError).toEqual({
      reason: "invalid_key",
      message: "Invalid API key",
    });
    expect(onErrorSpy).toHaveBeenCalledWith("invalid_key");

    act(() => {
      hookResult!.retryMetadataStream();
    });

    expect(hookResult!.metadataError).toBeNull();
    expect(mockedSubscribeMetadata).toHaveBeenCalledTimes(2);
    expect(mockedFetchShowtimes).toHaveBeenCalledTimes(1);
  });

  it("tracks lastFetchedAt from fetched_at and resets it to null when clearing context", async () => {
    const fetchedMs = new Date(2026, 11, 24, 10, 30, 0).getTime();
    mockedFetchShowtimes.mockResolvedValue({
      theater_id: "amc-1",
      theater_name: "AMC 1",
      date: "2026-12-17",
      total_showings: 1,
      showtimes_url: SAMPLE_URL,
      fetched_at: fetchedMs,
      movies: [
        {
          title: "Dune",
          runtime_min: 155,
          runtime_str: "2h35m",
          showings_by_format: { Digital: [{ time: "7:00pm" }] },
        },
      ],
    });

    await act(async () => {
      root.render(<Harness theaterId="amc-1" selectedDate="2026-12-17" />);
    });
    expect(hookResult!.lastFetchedAt).toBe(fetchedMs);

    await act(async () => {
      root.render(<Harness theaterId="" selectedDate="2026-12-17" />);
    });
    expect(hookResult!.lastFetchedAt).toBeNull();
  });
});
