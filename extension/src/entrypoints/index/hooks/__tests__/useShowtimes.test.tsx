import React, { act } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { useShowtimes } from "../useShowtimes";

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
  }: {
    theaterId: string;
    selectedDate: string;
  }) {
    hookResult = useShowtimes(theaterId, selectedDate, "", false);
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

    // Change date and simulate a transient failure (e.g., HTTP 503 / bot challenge)
    mockedFetchShowtimes.mockRejectedValueOnce(new Error("AMC returned HTTP 503"));

    await act(async () => {
      root.render(<TestHarness theaterId="amc-1" selectedDate="2026-11-29" />);
    });

    expect(hookResult!.isScraping).toBe(false);
    expect(hookResult!.movies).toEqual([]);
    expect(hookResult!.showtimesUrl).toBe("");
    expect(hookResult!.loadError).toBe("AMC returned HTTP 503");

    // Retrying succeeds and clears loadError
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

    // Switch date while first request is still in-flight (aborts first, starts second)
    await act(async () => {
      root.render(<TestHarness theaterId="amc-1" selectedDate="2026-11-29" />);
    });

    expect(hookResult!.isScraping).toBe(true);

    // Settle the aborted first request; isScraping and scrapeStatus must remain active for the second request
    await act(async () => {
      first.reject(new DOMException("Aborted", "AbortError"));
    });

    expect(hookResult!.isScraping).toBe(true);
    expect(hookResult!.scrapeStatus).toBe("Loading showtimes...");

    // Now resolve the second request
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

    // Simulate the aborted first request resolving late with Day One data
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

    // Every render after selectedDate changed (including the initial render before useEffect) must have isScraping=true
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

    // Retrying clears error and restarts metadata stream without reloading showtimes
    act(() => {
      hookResult!.retryMetadataStream();
    });

    expect(hookResult!.metadataError).toBeNull();
    expect(mockedSubscribeMetadata).toHaveBeenCalledTimes(2);
    expect(mockedFetchShowtimes).toHaveBeenCalledTimes(1);
  });
});
