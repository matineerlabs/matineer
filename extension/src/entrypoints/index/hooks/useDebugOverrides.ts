import { useEffect, useMemo, useState } from "react";
import type { RemoteStatusResponse } from "../../../shared/types/schemas";
import { MovieDayStatus, UserMovieStatus } from "../../../shared/types/movie";
import {
  DebugStatesConfig,
  DEFAULT_DEBUG_STATES,
} from "../components/common/DebugStatesPane";
import type {
  MetadataErrorState,
  MetadataProgressState,
  Movie,
  PinnedShowing,
  QueueWaitingState,
  Schedule,
} from "../types/api";

export const ENABLE_DEBUG_PANE =
  import.meta.env.DEV || import.meta.env.VITE_DEBUG_STATES === "true";

interface UseDebugOverridesParams {
  remoteStatus: RemoteStatusResponse | null;
  mdblistKeyInvalid: boolean;
  mdblistApiKey: string;
  showQuickStart: boolean;
  theaterId: string;
  selectedDate: string;
  isScraping: boolean;
  loadError: string | null;
  queueState: QueueWaitingState | null;
  targetShowtimesUrl: string;
  movies: Movie[];
  metadataError: MetadataErrorState | null;
  metadataProgress: MetadataProgressState;
  schedules: Schedule[];
  isSolving: boolean;
  selectedMoviesCount: number;
  mustSeeTitles: string[];
  pinnedShowing: PinnedShowing | null;
}

export function useDebugOverrides(params: UseDebugOverridesParams) {
  const [debugStates, setDebugStates] = useState<DebugStatesConfig | null>(() =>
    ENABLE_DEBUG_PANE ? DEFAULT_DEBUG_STATES : null
  );
  const [isDebugPaneVisible, setIsDebugPaneVisible] = useState<boolean>(() => {
    if (!ENABLE_DEBUG_PANE) return false;
    try {
      return window.localStorage.getItem("matineer:debug-pane-visible") !== "false";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!ENABLE_DEBUG_PANE) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        setIsDebugPaneVisible((prev) => {
          const next = !prev;
          try {
            window.localStorage.setItem("matineer:debug-pane-visible", String(next));
          } catch {
            // ignore storage errors
          }
          return next;
        });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const effectiveRemoteStatus: RemoteStatusResponse | null = useMemo(() => {
    if (!ENABLE_DEBUG_PANE || !debugStates) return params.remoteStatus;
    if (debugStates.banner === "update_required") {
      return {
        min_version: "2.0.0",
        is_outdated: true,
        update_available: true,
      } as RemoteStatusResponse;
    }
    if (debugStates.banner === "maintenance") {
      return {
        min_version: "2.0.0",
        is_outdated: true,
        update_available: false,
      } as RemoteStatusResponse;
    }
    return params.remoteStatus;
  }, [debugStates, params.remoteStatus]);

  const showSettingsKeyDot =
    (ENABLE_DEBUG_PANE && Boolean(debugStates?.settingsKeyInvalidBadge)) ||
    (params.mdblistKeyInvalid && Boolean(params.mdblistApiKey.trim()));

  const effectiveMoviesShowQuickStart =
    ENABLE_DEBUG_PANE && debugStates?.movies === "quick_start"
      ? true
      : params.showQuickStart;

  const effectiveMoviesTheaterId =
    ENABLE_DEBUG_PANE &&
    (debugStates?.movies === "quick_start" || debugStates?.movies === "no_theater")
      ? ""
      : params.theaterId;

  const effectiveMoviesSelectedDate =
    ENABLE_DEBUG_PANE &&
    (debugStates?.movies === "quick_start" || debugStates?.movies === "no_date")
      ? ""
      : params.selectedDate;

  const effectiveMoviesIsLoading =
    ENABLE_DEBUG_PANE && debugStates?.movies === "loading" ? true : params.isScraping;

  const effectiveQueueState: QueueWaitingState | null = useMemo(() => {
    if (!ENABLE_DEBUG_PANE || !debugStates) return params.queueState;
    const url = params.targetShowtimesUrl || "https://www.amctheatres.com/";
    if (debugStates.movies === "queue_clearing") {
      return { phase: "clearing", escalated: false, tabId: null, showtimesUrl: url };
    }
    if (debugStates.movies === "queue_escalated") {
      return { phase: "clearing", escalated: true, tabId: null, showtimesUrl: url };
    }
    if (debugStates.movies === "queue_manual") {
      return {
        phase: "manual_required",
        escalated: false,
        tabId: null,
        showtimesUrl: url,
        reason: "still_queued",
      };
    }
    return params.queueState;
  }, [debugStates, params.queueState, params.targetShowtimesUrl]);

  const effectiveMoviesLoadError = !ENABLE_DEBUG_PANE
    ? params.loadError
    : debugStates?.movies === "network_error"
    ? "Failed to fetch showtimes"
    : debugStates?.movies === "generic_error"
    ? "Unexpected response from AMC (HTTP 500)"
    : params.loadError;

  const effectiveMovies = useMemo(() => {
    if (!ENABLE_DEBUG_PANE || !debugStates) return params.movies;
    if (debugStates.movies === "empty_showtimes") return [];
    if (debugStates.movies === "all_hidden") {
      if (params.movies.length > 0) {
        return params.movies.map((m) => ({ ...m, user_status: UserMovieStatus.SEEN }));
      }
      return [
        {
          title: "Sample Hidden Movie",
          runtime_min: 120,
          all_formats: ["Standard"],
          allowed_formats: ["Standard"],
          showings_by_format: {},
          status: MovieDayStatus.INCLUDE,
          user_status: UserMovieStatus.SEEN,
        },
      ] as Movie[];
    }
    return params.movies;
  }, [debugStates, params.movies]);

  const effectiveMetadataError = useMemo(() => {
    if (!ENABLE_DEBUG_PANE || !debugStates) return params.metadataError;
    if (debugStates.metadataError === "invalid_key") {
      return {
        reason: "invalid_key" as const,
        message: "Invalid MDBList API key.",
      };
    }
    if (debugStates.metadataError === "rate_limited") {
      return {
        reason: "rate_limited" as const,
        message: "Daily request limit reached.",
      };
    }
    return params.metadataError;
  }, [debugStates, params.metadataError]);

  const effectiveMetadataProgress = useMemo(() => {
    if (!ENABLE_DEBUG_PANE || !debugStates) return params.metadataProgress;
    if (debugStates.metadataProgress === "running") {
      return {
        isOpen: true,
        status: "running" as const,
        current: 3,
        total: 10,
        currentTitle: "Dune: Part Two",
      };
    }
    if (debugStates.metadataProgress === "complete") {
      return {
        isOpen: true,
        status: "complete" as const,
        current: 10,
        total: 10,
      };
    }
    return params.metadataProgress;
  }, [debugStates, params.metadataProgress]);

  const effectiveSchedules =
    !ENABLE_DEBUG_PANE || debugStates?.schedules === "normal" ? params.schedules : [];

  const effectiveIsSolving =
    ENABLE_DEBUG_PANE && debugStates?.schedules === "solving" ? true : params.isSolving;

  const effectiveSelectedMoviesCount =
    ENABLE_DEBUG_PANE && debugStates?.schedules === "too_few_movies"
      ? 1
      : params.selectedMoviesCount;

  const effectiveMustSeeTitles = useMemo(() => {
    if (!ENABLE_DEBUG_PANE || !debugStates) return params.mustSeeTitles;
    if (debugStates.schedules === "too_many_must_see") {
      return ["Dune: Part Two", "Oppenheimer", "Interstellar", "Arrival", "Blade Runner 2049"];
    }
    if (debugStates.schedules === "must_see_conflict") {
      return ["Dune: Part Two"];
    }
    return params.mustSeeTitles;
  }, [debugStates, params.mustSeeTitles]);

  const effectivePinnedShowing = useMemo(() => {
    if (!ENABLE_DEBUG_PANE || !debugStates) return params.pinnedShowing;
    if (debugStates.schedules === "pinned_conflict") {
      return {
        title: "Dune: Part Two",
        time: "7:00 PM",
        format_name: "IMAX",
      } as PinnedShowing;
    }
    return params.pinnedShowing;
  }, [debugStates, params.pinnedShowing]);

  return {
    debugStates,
    setDebugStates,
    isDebugPaneVisible,
    effectiveRemoteStatus,
    showSettingsKeyDot,
    effectiveMoviesShowQuickStart,
    effectiveMoviesTheaterId,
    effectiveMoviesSelectedDate,
    effectiveMoviesIsLoading,
    effectiveMoviesLoadError,
    effectiveQueueState,
    effectiveMovies,
    effectiveMetadataError,
    effectiveMetadataProgress,
    effectiveSchedules,
    effectiveIsSolving,
    effectiveSelectedMoviesCount,
    effectiveMustSeeTitles,
    effectivePinnedShowing,
  };
}
