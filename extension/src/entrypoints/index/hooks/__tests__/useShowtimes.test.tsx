import React, { act } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { useShowtimes, ExternalShowtimesSync } from "../useShowtimes";
import { MovieDayStatus, UserMovieStatus } from "../../../../shared/types/movie";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../../api/client", () => ({
  subscribeMetadataStream: vi.fn(() => () => {}),
}));

import { subscribeMetadataStream } from "../../api/client";

const mockedSubscribeMetadata = vi.mocked(subscribeMetadataStream);

describe("useShowtimes", () => {
  let container: HTMLDivElement;
  let root: Root;
  let hookResult: ReturnType<typeof useShowtimes> | null = null;

  function OverlayHarness({
    theaterId,
    selectedDate,
    mdblistApiKey = "test-key",
    showRatings = true,
    isKeyInvalid = false,
    onMetadataError,
    sync,
  }: {
    theaterId: string;
    selectedDate: string;
    mdblistApiKey?: string;
    showRatings?: boolean;
    isKeyInvalid?: boolean;
    onMetadataError?: (reason: "invalid_key" | "rate_limited") => void;
    sync: ExternalShowtimesSync;
  }) {
    hookResult = useShowtimes(
      theaterId,
      selectedDate,
      mdblistApiKey,
      showRatings,
      isKeyInvalid,
      onMetadataError,
      sync
    );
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

  it("syncs pushed ShowtimesResponse in overlay mode and ignores mismatched date/theater", () => {
    const onRequestResync = vi.fn();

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

    expect(hookResult!.movies).toEqual([]);
    expect(mockedSubscribeMetadata).not.toHaveBeenCalled();

    act(() => {
      hookResult!.loadShowtimes(true);
    });

    expect(onRequestResync).toHaveBeenCalledTimes(1);
  });

  it("handles metadata invalid_key error and retries stream without re-scraping", () => {
    let streamCallback: ((evt: any) => void) | undefined;
    mockedSubscribeMetadata.mockImplementation((_t, _d, _k, cb) => {
      streamCallback = cb;
      return () => {};
    });
    const onErrorSpy = vi.fn();

    act(() => {
      root.render(
        <OverlayHarness
          theaterId="amc-1"
          selectedDate="2026-12-17"
          mdblistApiKey="bad-key"
          onMetadataError={onErrorSpy}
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
                  showings_by_format: { Digital: [{ time: "7:00pm" }] },
                },
              ],
            },
            error: null,
          }}
        />
      );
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
  });

  it("skips metadata stream when key is marked invalid", () => {
    act(() => {
      root.render(
        <OverlayHarness
          theaterId="amc-1"
          selectedDate="2026-12-17"
          mdblistApiKey="bad-key"
          isKeyInvalid={true}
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
                  showings_by_format: { Digital: [{ time: "7:00pm" }] },
                },
              ],
            },
            error: null,
          }}
        />
      );
    });

    expect(mockedSubscribeMetadata).not.toHaveBeenCalled();
  });

  it("restarts metadata stream when mdblistApiKey finishes loading after showtimes arrive", () => {
    const sync: ExternalShowtimesSync = {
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
            showings_by_format: { Digital: [{ time: "7:00pm" }] },
          },
        ],
      },
      error: null,
    };

    act(() => {
      root.render(
        <OverlayHarness
          theaterId="amc-1"
          selectedDate="2026-12-17"
          mdblistApiKey=""
          sync={sync}
        />
      );
    });

    expect(mockedSubscribeMetadata).toHaveBeenCalledTimes(1);
    expect(mockedSubscribeMetadata).toHaveBeenLastCalledWith(
      "amc-1",
      "2026-12-17",
      "",
      expect.any(Function)
    );

    act(() => {
      root.render(
        <OverlayHarness
          theaterId="amc-1"
          selectedDate="2026-12-17"
          mdblistApiKey="loaded-key"
          sync={sync}
        />
      );
    });

    expect(mockedSubscribeMetadata).toHaveBeenCalledTimes(2);
    expect(mockedSubscribeMetadata).toHaveBeenLastCalledWith(
      "amc-1",
      "2026-12-17",
      "loaded-key",
      expect.any(Function)
    );
  });

  it("preserves live-streamed ratings when a subsequent overlay snapshot for the same day omits them", () => {
    let streamCallback: ((evt: any) => void) | undefined;
    mockedSubscribeMetadata.mockImplementation((_t, _d, _k, cb) => {
      streamCallback = cb;
      return () => {};
    });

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
                  showings_by_format: { Digital: [{ time: "7:00pm" }] },
                },
              ],
            },
            error: null,
          }}
        />
      );
    });

    act(() => {
      streamCallback?.({
        type: "movie_updated",
        title: "Dune",
        current: 1,
        total: 1,
        rt_score: "92%",
        audience_score: "95%",
        imdb_rating: "8.5",
        plot: "Paul Atreides unites with the Fremen.",
      });
    });

    expect(hookResult!.movies[0]!.rt_score).toBe("92%");
    expect(hookResult!.movies[0]!.imdb_rating).toBe("8.5");

    // Push a new snapshot for the same theater/date with a changed showtime URL and no ratings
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
                  showings_by_format: {
                    Digital: [{ time: "7:00pm", url: "https://amc.example/show/1" }],
                  },
                },
              ],
            },
            error: null,
          }}
        />
      );
    });

    expect(hookResult!.movies[0]!.rt_score).toBe("92%");
    expect(hookResult!.movies[0]!.audience_score).toBe("95%");
    expect(hookResult!.movies[0]!.imdb_rating).toBe("8.5");
    expect(hookResult!.movies[0]!.plot).toBe("Paul Atreides unites with the Fremen.");
  });
});
