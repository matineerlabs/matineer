import React, { act } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { useShowtimes, ExternalShowtimesSync } from "../useShowtimes";
import { MovieDayStatus, UserMovieStatus } from "../../../../shared/types/movie";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../../api/client", () => ({
  fetchShowtimes: vi.fn(),
  subscribeMetadataStream: vi.fn(() => () => {}),
}));

import { fetchShowtimes, subscribeMetadataStream } from "../../api/client";

const mockedFetchShowtimes = vi.mocked(fetchShowtimes);
const mockedSubscribeMetadata = vi.mocked(subscribeMetadataStream);

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useShowtimes", () => {
  let container: HTMLDivElement;
  let root: Root;
  let hookResult: ReturnType<typeof useShowtimes> | null = null;

  function TestHarness({
    theaterId,
    selectedDate,
    sync,
  }: {
    theaterId: string;
    selectedDate: string;
    sync?: ExternalShowtimesSync;
  }) {
    hookResult = useShowtimes(theaterId, selectedDate, "", false, false, undefined, sync);
    return null;
  }

  beforeEach(() => {
    vi.clearAllMocks();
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
  });

  it("clears previous day movies and exposes loadError when changing date fails", async () => {
    mockedFetchShowtimes.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC Test",
      date: "2026-11-28",
      movies: [
        {
          title: "Day One Movie",
          runtime_min: 120,
          runtime_str: "2h0m",
          all_formats: ["Digital"],
          showings_by_format: { Digital: [{ time: "1:00pm" }] },
        },
      ],
      total_showings: 1,
      showtimes_url: "https://www.amctheatres.com/test?date=2026-11-28",
    });

    await act(async () => {
      root.render(<TestHarness theaterId="amc-1" selectedDate="2026-11-28" />);
    });

    expect(hookResult!.movies.map((m) => m.title)).toEqual(["Day One Movie"]);
    expect(hookResult!.loadError).toBeNull();
    expect(hookResult!.isScraping).toBe(false);

    mockedFetchShowtimes.mockRejectedValueOnce(new Error("AMC returned HTTP 503"));

    await act(async () => {
      root.render(<TestHarness theaterId="amc-1" selectedDate="2026-11-29" />);
    });

    expect(hookResult!.isScraping).toBe(false);
    expect(hookResult!.movies).toEqual([]);
    expect(hookResult!.showtimesUrl).toBe("");
    expect(hookResult!.loadError).toBe("AMC returned HTTP 503");

    mockedFetchShowtimes.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC Test",
      date: "2026-11-29",
      movies: [
        {
          title: "Day Two Movie",
          runtime_min: 110,
          runtime_str: "1h50m",
          all_formats: ["Digital"],
          showings_by_format: { Digital: [{ time: "3:00pm" }] },
        },
      ],
      total_showings: 1,
      showtimes_url: "https://www.amctheatres.com/test?date=2026-11-29",
    });

    await act(async () => {
      await hookResult!.loadShowtimes(true);
    });

    expect(hookResult!.loadError).toBeNull();
    expect(hookResult!.movies.map((m) => m.title)).toEqual(["Day Two Movie"]);
  });

  it("keeps isScraping true when an aborted request settles after a newer request starts", async () => {
    const first = createDeferred<any>();
    const second = createDeferred<any>();

    mockedFetchShowtimes
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    await act(async () => {
      root.render(<TestHarness theaterId="amc-1" selectedDate="2026-11-28" />);
    });

    expect(hookResult!.isScraping).toBe(true);

    await act(async () => {
      root.render(<TestHarness theaterId="amc-1" selectedDate="2026-11-29" />);
    });

    expect(hookResult!.isScraping).toBe(true);

    await act(async () => {
      first.reject(new DOMException("Aborted", "AbortError"));
    });

    expect(hookResult!.isScraping).toBe(true);
    expect(hookResult!.scrapeStatus).toBe("Loading showtimes...");

    await act(async () => {
      second.resolve({
        theater_id: "amc-1",
        theater_name: "AMC Test",
        date: "2026-11-29",
        movies: [
          {
            title: "Day Two Movie",
            runtime_min: 100,
            runtime_str: "1h40m",
            all_formats: ["Digital"],
            showings_by_format: { Digital: [{ time: "4:00pm" }] },
          },
        ],
        total_showings: 1,
      });
    });

    expect(hookResult!.isScraping).toBe(false);
    expect(hookResult!.movies.map((m) => m.title)).toEqual(["Day Two Movie"]);
  });

  it("ignores an aborted earlier request even if it resolves after a newer request starts", async () => {
    const first = createDeferred<any>();
    const second = createDeferred<any>();

    mockedFetchShowtimes
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    await act(async () => {
      root.render(<TestHarness theaterId="amc-1" selectedDate="2026-11-28" />);
    });

    await act(async () => {
      root.render(<TestHarness theaterId="amc-1" selectedDate="2026-11-29" />);
    });

    await act(async () => {
      first.resolve({
        theater_id: "amc-1",
        theater_name: "AMC Test",
        date: "2026-11-28",
        movies: [
          {
            title: "Stale Day One Movie",
            runtime_min: 100,
            runtime_str: "1h40m",
            all_formats: ["Digital"],
            showings_by_format: { Digital: [{ time: "1:00pm" }] },
          },
        ],
        total_showings: 1,
      });
    });

    expect(hookResult!.isScraping).toBe(true);
    expect(hookResult!.movies).toEqual([]);

    await act(async () => {
      second.resolve({
        theater_id: "amc-1",
        theater_name: "AMC Test",
        date: "2026-11-29",
        movies: [
          {
            title: "Day Two Movie",
            runtime_min: 110,
            runtime_str: "1h50m",
            all_formats: ["Digital"],
            showings_by_format: { Digital: [{ time: "5:00pm" }] },
          },
        ],
        total_showings: 1,
      });
    });

    expect(hookResult!.isScraping).toBe(false);
    expect(hookResult!.movies.map((m) => m.title)).toEqual(["Day Two Movie"]);
  });

  it("reports isScraping=true immediately on the render when selectedDate changes (no empty-state flash)", async () => {
    const first = createDeferred<any>();
    const second = createDeferred<any>();
    mockedFetchShowtimes
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const scrapingSnapshots: boolean[] = [];
    function SpyHarness({ theaterId, selectedDate }: { theaterId: string; selectedDate: string }) {
      const res = useShowtimes(theaterId, selectedDate, "", false);
      scrapingSnapshots.push(res.isScraping);
      hookResult = res;
      return null;
    }

    await act(async () => {
      root.render(<SpyHarness theaterId="amc-1" selectedDate="2026-11-28" />);
    });
    await act(async () => {
      first.resolve({
        theater_id: "amc-1",
        theater_name: "AMC Test",
        date: "2026-11-28",
        movies: [
          {
            title: "Day One Movie",
            runtime_min: 100,
            runtime_str: "1h40m",
            all_formats: ["Digital"],
            showings_by_format: { Digital: [{ time: "1:00pm" }] },
          },
        ],
        total_showings: 1,
      });
    });

    scrapingSnapshots.length = 0;

    await act(async () => {
      root.render(<SpyHarness theaterId="amc-1" selectedDate="2026-11-29" />);
    });

    expect(scrapingSnapshots.length).toBeGreaterThan(0);
    expect(scrapingSnapshots.every((v) => v === true)).toBe(true);

    await act(async () => {
      second.resolve({
        theater_id: "amc-1",
        theater_name: "AMC Test",
        date: "2026-11-29",
        movies: [],
        total_showings: 0,
      });
    });

    expect(hookResult!.isScraping).toBe(false);
  });

  it("skips subscribeMetadataStream when mdblistKeyInvalid is true", async () => {
    mockedFetchShowtimes.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC Test",
      date: "2026-11-28",
      movies: [],
      total_showings: 0,
    });

    function InvalidKeyHarness() {
      hookResult = useShowtimes("amc-1", "2026-11-28", "bad-key", true, true);
      return null;
    }

    await act(async () => {
      root.render(<InvalidKeyHarness />);
    });

    expect(mockedSubscribeMetadata).not.toHaveBeenCalled();
  });

  it("handles METADATA_UPDATE error events and restarts on retryMetadataStream", async () => {
    mockedFetchShowtimes.mockResolvedValueOnce({
      theater_id: "amc-1",
      theater_name: "AMC Test",
      date: "2026-11-28",
      movies: [],
      total_showings: 0,
    });

    let streamCallback: ((evt: any) => void) | undefined;
    mockedSubscribeMetadata.mockImplementation((_t, _d, _k, cb) => {
      streamCallback = cb;
      return () => {};
    });

    const onErrorSpy = vi.fn();

    function ErrorHarness() {
      hookResult = useShowtimes("amc-1", "2026-11-28", "bad-key", true, false, onErrorSpy);
      return null;
    }

    await act(async () => {
      root.render(<ErrorHarness />);
    });

    expect(mockedSubscribeMetadata).toHaveBeenCalledTimes(1);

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

  it("syncs pushed ShowtimesResponse in overlay mode and ignores mismatched date/theater", () => {
    const onRequestResync = vi.fn();

    function OverlayHarness({
      theaterId,
      selectedDate,
      sync,
    }: {
      theaterId: string;
      selectedDate: string;
      sync: ExternalShowtimesSync;
    }) {
      hookResult = useShowtimes(theaterId, selectedDate, "test-key", true, false, undefined, sync);
      return null;
    }

    act(() => {
      root.render(
        <OverlayHarness
          theaterId="amc-1"
          selectedDate="2026-12-17"
          sync={{
            enabled: true,
            isLoading: false,
            showtimes: {
              theater_id: "amc-1",
              theater_name: "AMC 1",
              date: "2026-12-17",
              total_showings: 1,
              showtimes_url: "https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes",
              movies: [
                {
                  title: "Dune",
                  runtime_min: 155,
                  runtime_str: "2h35m",
                  showings_by_format: { "IMAX at AMC": [{ time: "7:00pm" }] },
                },
              ],
            },
            error: null,
            onRequestResync,
          }}
        />
      );
    });

    expect(mockedFetchShowtimes).not.toHaveBeenCalled();
    expect(hookResult!.movies).toHaveLength(1);
    expect(hookResult!.movies[0]!.all_formats).toEqual(["IMAX at AMC"]);
    expect(hookResult!.movies[0]!.allowed_formats).toEqual(["IMAX at AMC"]);
    expect(hookResult!.movies[0]!.status).toBe(MovieDayStatus.INCLUDE);
    expect(hookResult!.movies[0]!.user_status).toBe(UserMovieStatus.ACTIVE);
    expect(mockedSubscribeMetadata).toHaveBeenCalledWith("amc-1", "2026-12-17", "test-key", expect.any(Function));

    mockedSubscribeMetadata.mockClear();

    // Switch date while stale previous-day showtimes are still passed in sync
    act(() => {
      root.render(
        <OverlayHarness
          theaterId="amc-1"
          selectedDate="2026-12-18"
          sync={{
            enabled: true,
            isLoading: false,
            showtimes: {
              theater_id: "amc-1",
              theater_name: "AMC 1",
              date: "2026-12-17",
              total_showings: 1,
              showtimes_url: "https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes",
              movies: [
                {
                  title: "Stale Dune",
                  runtime_min: 155,
                  runtime_str: "2h35m",
                  showings_by_format: { "IMAX at AMC": [{ time: "7:00pm" }] },
                },
              ],
            },
            error: null,
            onRequestResync,
          }}
        />
      );
    });

    expect(hookResult!.movies.some((m) => m.title === "Stale Dune")).toBe(false);
    expect(mockedSubscribeMetadata).not.toHaveBeenCalled();

    act(() => {
      hookResult!.loadShowtimes(true);
    });

    expect(onRequestResync).toHaveBeenCalledTimes(1);
  });
});
