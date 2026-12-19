import { MovieDayStatus, UserMovieStatus } from '../../../shared/types/movie';
import type { ShowtimesResponse } from '../../../shared/types/schemas';
import { useState, useRef, useEffect, useCallback } from "react";
import { fetchShowtimes, subscribeMetadataStream } from "../api/client";
import { MetadataErrorState, MetadataProgressState, Movie } from "../types/api";

export interface ExternalShowtimesSync {
  enabled: boolean;
  isLoading: boolean;
  showtimes: ShowtimesResponse | null;
  error?: string | null;
  onRequestResync?: () => void;
}

function sanitizeMovies(rawMovies: Movie[]): Movie[] {
  return rawMovies.map((m) => {
    const formats =
      m.all_formats && m.all_formats.length > 0
        ? m.all_formats
        : Object.keys(m.showings_by_format || {});
    return {
      ...m,
      all_formats: formats,
      allowed_formats:
        !m.allowed_formats || m.allowed_formats.length === 0
          ? [...formats]
          : m.allowed_formats,
      user_status: m.user_status || UserMovieStatus.ACTIVE,
      status: m.status || MovieDayStatus.INCLUDE,
    };
  });
}

export function useShowtimes(
  theaterId: string,
  selectedDate: string,
  mdblistApiKey: string,
  showRatings: boolean = true,
  mdblistKeyInvalid: boolean = false,
  onMetadataError?: (reason: "invalid_key" | "rate_limited") => void,
  externalSync?: ExternalShowtimesSync
) {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [showtimesUrl, setShowtimesUrl] = useState<string>("");
  const [isScraping, setIsScraping] = useState<boolean>(false);
  const [scrapeStatus, setScrapeStatus] = useState<string>("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const currentKey = theaterId && selectedDate ? `${theaterId}|${selectedDate}` : "";
  const [settledKey, setSettledKey] = useState<string>("");

  const [metadataProgress, setMetadataProgress] = useState<MetadataProgressState>({
    isOpen: false,
    status: "idle",
    current: 0,
    total: 0,
  });
  const [metadataError, setMetadataError] = useState<MetadataErrorState | null>(null);

  const metadataUnsubRef = useRef<(() => void) | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevShowRatingsRef = useRef<boolean>(showRatings);
  const mdblistApiKeyRef = useRef<string>(mdblistApiKey);
  mdblistApiKeyRef.current = mdblistApiKey;
  const showRatingsRef = useRef<boolean>(showRatings);
  showRatingsRef.current = showRatings;
  const mdblistKeyInvalidRef = useRef<boolean>(mdblistKeyInvalid);
  mdblistKeyInvalidRef.current = mdblistKeyInvalid;
  const onMetadataErrorRef = useRef(onMetadataError);
  onMetadataErrorRef.current = onMetadataError;

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  // Cancel in-flight showtimes loading
  const handleCancelShowtimesLoading = useCallback(() => {
    clearDismissTimer();
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (metadataUnsubRef.current) {
      metadataUnsubRef.current();
      metadataUnsubRef.current = null;
    }
    setSettledKey(currentKey);
    setIsScraping(false);
    setScrapeStatus("");
    setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
  }, [clearDismissTimer, currentKey]);

  // Cancel in-flight ratings metadata stream
  const handleCancelMetadata = useCallback(() => {
    clearDismissTimer();
    if (metadataUnsubRef.current) {
      metadataUnsubRef.current();
      metadataUnsubRef.current = null;
    }
    setMetadataProgress((prev) => ({ ...prev, isOpen: false, status: "idle" }));
  }, [clearDismissTimer]);

  const startMetadataStream = useCallback(
    (overrideMdblistKey?: string, forceRetry: boolean = false) => {
      if (!theaterId || !selectedDate) return;
      if (!forceRetry && mdblistKeyInvalidRef.current && overrideMdblistKey === undefined) {
        return;
      }
      const keyToUse = overrideMdblistKey !== undefined ? overrideMdblistKey : mdblistApiKeyRef.current;
      if (metadataUnsubRef.current) {
        metadataUnsubRef.current();
        metadataUnsubRef.current = null;
      }
      const unsub = subscribeMetadataStream(
        theaterId,
        selectedDate,
        keyToUse,
        (evt) => {
          if (evt.type === "start") {
            setMetadataError(null);
            setMetadataProgress({
              isOpen: true,
              status: "running",
              title: "Updating Movie Ratings",
              current: 0,
              total: evt.total,
            });
          } else if (evt.type === "error") {
            clearDismissTimer();
            setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
            setMetadataError({
              reason: evt.reason === "rate_limited" ? "rate_limited" : "invalid_key",
              message: evt.message || "Unable to fetch ratings from MDBList.",
            });
            onMetadataErrorRef.current?.(
              evt.reason === "rate_limited" ? "rate_limited" : "invalid_key"
            );
          } else if (evt.type === "movie_updated") {
            setMetadataProgress((prev) => ({
              ...prev,
              isOpen: true,
              status: "running",
              title: "Updating Movie Ratings",
              current: evt.current,
              total: evt.total,
              currentTitle: evt.title,
            }));

            // Live update the specific movie card without page refresh
            setMovies((prevMovies) =>
              prevMovies.map((m) => {
                if (m.title !== evt.title) return m;
                const hadRatings = Boolean(m.rt_score || m.audience_score || m.imdb_rating);
                const hasNewRatings = Boolean(evt.rt_score || evt.audience_score || evt.imdb_rating);
                return {
                  ...m,
                  rt_score: evt.rt_score ?? m.rt_score,
                  audience_score: evt.audience_score ?? m.audience_score,
                  imdb_rating: evt.imdb_rating ?? m.imdb_rating,
                  imdb_id: evt.imdb_id ?? m.imdb_id,
                  rated: evt.rated ?? m.rated,
                  genre: evt.genre ?? m.genre,
                  year: evt.year ?? m.year,
                  released: evt.released ?? m.released,
                  backdrop_url: evt.backdrop_url ?? m.backdrop_url,
                  plot: evt.plot ?? m.plot,
                  live_ratings_populated: !hadRatings && hasNewRatings,
                };
              })
            );
          } else if (evt.type === "complete") {
            if (evt.total === 0) {
              // All movies on this date/theater already had their ratings cached globally
              setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
              return;
            }
            setMetadataProgress({
              isOpen: true,
              status: "complete",
              title: "Showtimes & Ratings Ready",
              subtitle: `Updated ratings for ${evt.total} movies`,
              current: evt.total,
              total: evt.total,
            });
            // Dismiss after 2.5 seconds with tracked timer cleanup
            clearDismissTimer();
            dismissTimerRef.current = setTimeout(() => {
              setMetadataProgress((prev) => ({ ...prev, isOpen: false, status: "idle" }));
              dismissTimerRef.current = null;
            }, 1800);
          }
        }
      );
      metadataUnsubRef.current = unsub;
    },
    [theaterId, selectedDate, clearDismissTimer]
  );

  const externalEnabled = Boolean(externalSync?.enabled);
  const onRequestResyncRef = useRef(externalSync?.onRequestResync);
  onRequestResyncRef.current = externalSync?.onRequestResync;

  // Load showtimes when theater or date changes
  const loadShowtimes = useCallback(
    async (force: boolean = false, keyOverride?: string) => {
      if (externalEnabled) {
        if (keyOverride !== undefined && showRatingsRef.current && theaterId && selectedDate) {
          startMetadataStream(keyOverride);
          return;
        }
        onRequestResyncRef.current?.();
        return;
      }

      clearDismissTimer();
      if (!selectedDate) {
        setMovies([]);
        setShowtimesUrl("");
        setLoadError(null);
        return;
      }

      // Abort previous showtimes fetch if in-flight
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      setLoadError(null);
      setMovies([]);
      setShowtimesUrl("");
      setIsScraping(true);
      setScrapeStatus(force ? "Scraping live showtimes..." : "Loading showtimes...");

      // Clean up any ongoing metadata stream
      if (metadataUnsubRef.current) {
        metadataUnsubRef.current();
        metadataUnsubRef.current = null;
      }

      setMetadataProgress({
        isOpen: false,
        status: "idle",
        current: 0,
        total: 0,
      });

      try {
        const data = await fetchShowtimes(
          theaterId,
          selectedDate,
          force,
          abortController.signal
        );

        if (abortController.signal.aborted) {
          return;
        }

        const sanitizedMovies = sanitizeMovies(data.movies || []);
        setMovies(sanitizedMovies);
        setShowtimesUrl(data.showtimes_url || "");
        setScrapeStatus("");
        setLoadError(null);
        setSettledKey(currentKey);

        // If ratings are enabled, start listening to live metadata stream for missing ratings
        if (showRatingsRef.current) {
          startMetadataStream(keyOverride);
        }
      } catch (e: unknown) {
        const err = e as { name?: string; message?: string };
        if (err.name === "AbortError" || abortController.signal.aborted) {
          if (abortControllerRef.current === abortController) {
            setSettledKey(currentKey);
            setScrapeStatus("");
            setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
          }
          return;
        }
        const errorMsg = err.message || "Unknown error";
        setMovies([]);
        setLoadError(errorMsg);
        setScrapeStatus(`Error: ${errorMsg}`);
        setSettledKey(currentKey);
        setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
      } finally {
        if (abortControllerRef.current === abortController) {
          abortControllerRef.current = null;
          setIsScraping(false);
        }
      }
    },
    [theaterId, selectedDate, currentKey, startMetadataStream, clearDismissTimer, externalEnabled]
  );

  // If showRatings setting toggles dynamically, stop or restart the metadata stream
  useEffect(() => {
    if (prevShowRatingsRef.current !== showRatings) {
      prevShowRatingsRef.current = showRatings;
      if (!showRatings) {
        if (metadataUnsubRef.current) {
          metadataUnsubRef.current();
          metadataUnsubRef.current = null;
        }
        setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
      } else {
        // Re-enabled: if we have movies loaded and active theater/date, start stream!
        if (theaterId && selectedDate && movies.length > 0 && !metadataUnsubRef.current) {
          startMetadataStream();
        }
      }
    }
  }, [showRatings, theaterId, selectedDate, movies.length, mdblistApiKey, startMetadataStream]);

  // Auto-fetch showtimes on theater or date change (standalone mode only)
  useEffect(() => {
    if (externalEnabled) return;
    if (theaterId && selectedDate) {
      loadShowtimes(false);
    } else {
      handleCancelShowtimesLoading();
      setMovies([]);
    }
  }, [externalEnabled, theaterId, selectedDate, loadShowtimes, handleCancelShowtimesLoading]);

  // Sync externally pushed showtimes (overlay mode)
  useEffect(() => {
    if (!externalEnabled || !externalSync) return;

    if (externalSync.isLoading) {
      clearDismissTimer();
      if (metadataUnsubRef.current) {
        metadataUnsubRef.current();
        metadataUnsubRef.current = null;
      }
      setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
      setMovies([]);
      setIsScraping(true);
      setScrapeStatus("Syncing AMC page showtimes...");
      setLoadError(null);
      return;
    }

    if (externalSync.error) {
      clearDismissTimer();
      if (metadataUnsubRef.current) {
        metadataUnsubRef.current();
        metadataUnsubRef.current = null;
      }
      setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
      setMovies([]);
      setLoadError(externalSync.error);
      setScrapeStatus(`Error: ${externalSync.error}`);
      setIsScraping(false);
      setSettledKey(currentKey);
      return;
    }

    if (externalSync.showtimes) {
      if (
        (selectedDate && externalSync.showtimes.date && externalSync.showtimes.date !== selectedDate) ||
        (theaterId && externalSync.showtimes.theater_id && String(externalSync.showtimes.theater_id) !== String(theaterId))
      ) {
        clearDismissTimer();
        if (metadataUnsubRef.current) {
          metadataUnsubRef.current();
          metadataUnsubRef.current = null;
        }
        setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
        setMovies([]);
        setShowtimesUrl("");
        return;
      }
      const sanitizedMovies = sanitizeMovies(externalSync.showtimes.movies || []);
      setMovies(sanitizedMovies);
      setShowtimesUrl(externalSync.showtimes.showtimes_url || "");
      setLoadError(null);
      setScrapeStatus("");
      setIsScraping(false);
      setSettledKey(currentKey);

      if (showRatingsRef.current && theaterId && selectedDate && sanitizedMovies.length > 0) {
        startMetadataStream();
      }
      return;
    }

    setIsScraping(false);
  }, [
    externalEnabled,
    externalSync?.isLoading,
    externalSync?.showtimes,
    externalSync?.error,
    currentKey,
    theaterId,
    selectedDate,
    startMetadataStream,
    clearDismissTimer,
  ]);

  // Clean up metadata stream and timers on unmount
  useEffect(() => {
    return () => {
      clearDismissTimer();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (metadataUnsubRef.current) {
        metadataUnsubRef.current();
      }
    };
  }, [clearDismissTimer]);

  const dismissMetadataError = useCallback(() => {
    setMetadataError(null);
  }, []);

  const retryMetadataStream = useCallback(
    (overrideKey?: string) => {
      setMetadataError(null);
      mdblistKeyInvalidRef.current = false;
      if (showRatings) {
        startMetadataStream(overrideKey, true);
      }
    },
    [showRatings, startMetadataStream]
  );

  const isPendingLoad = !externalEnabled && Boolean(currentKey) && settledKey !== currentKey;
  const isPendingOverlaySync =
    externalEnabled &&
    !externalSync?.isLoading &&
    !externalSync?.error &&
    Boolean(externalSync?.showtimes) &&
    movies.length === 0 &&
    Boolean(currentKey) &&
    settledKey !== currentKey;

  return {
    movies,
    setMovies,
    showtimesUrl,
    isScraping: externalEnabled
      ? Boolean(externalSync?.isLoading) || isScraping || isPendingOverlaySync
      : isScraping || isPendingLoad,
    scrapeStatus,
    setScrapeStatus,
    loadError,
    metadataProgress,
    metadataError,
    dismissMetadataError,
    retryMetadataStream,
    loadShowtimes,
    handleCancelShowtimesLoading,
    handleCancelMetadata,
  };
}
