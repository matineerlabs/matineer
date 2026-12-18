import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { useShowtimes, ExternalShowtimesSync } from "../useShowtimes";
import * as client from "../../api/client";
import { MovieDayStatus, UserMovieStatus } from "../../../../shared/types/movie";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("useShowtimes externalSync (overlay mode)", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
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

  it("syncs pushed ShowtimesResponse without calling fetchShowtimes and forwards loadShowtimes to onRequestResync", () => {
    const fetchSpy = vi.spyOn(client, "fetchShowtimes");
    const metadataSpy = vi.spyOn(client, "subscribeMetadataStream").mockReturnValue(() => {});
    const onRequestResync = vi.fn();

    let latestHook: ReturnType<typeof useShowtimes> | null = null;

    const TestHarness: React.FC<{ sync: ExternalShowtimesSync }> = ({ sync }) => {
      latestHook = useShowtimes("amc-1", "2026-12-17", "test-key", true, false, undefined, sync);
      return null;
    };

    act(() => {
      root!.render(
        <TestHarness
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

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(latestHook).not.toBeNull();
    expect(latestHook!.movies).toHaveLength(1);
    expect(latestHook!.movies[0]!.all_formats).toEqual(["IMAX at AMC"]);
    expect(latestHook!.movies[0]!.allowed_formats).toEqual(["IMAX at AMC"]);
    expect(latestHook!.movies[0]!.status).toBe(MovieDayStatus.INCLUDE);
    expect(latestHook!.movies[0]!.user_status).toBe(UserMovieStatus.ACTIVE);
    expect(latestHook!.isScraping).toBe(false);
    expect(metadataSpy).toHaveBeenCalledWith("amc-1", "2026-12-17", "test-key", expect.any(Function));

    act(() => {
      latestHook!.loadShowtimes(true);
    });

    expect(onRequestResync).toHaveBeenCalledTimes(1);
  });
});
