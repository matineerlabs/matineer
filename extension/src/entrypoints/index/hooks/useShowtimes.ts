import { MovieDayStatus, UserMovieStatus } from '../../../shared/types/movie';
import { AmcQueueRequiredError } from '../../../shared/utils/amcQueue';
import { useState, useRef, useEffect, useCallback } from "react";
import {
  cancelAmcQueueTab,
  fetchCachedShowtimes,
  fetchShowtimes,
  focusAmcQueueTab,
  parseAndIngestAmcHtml,
  startAmcQueueTab,
  subscribeAmcQueueStatus,
  subscribeMetadataStream,
} from "../api/client";
import {
  MetadataErrorState,
  MetadataProgressState,
  Movie,
  QueueWaitingState,
} from "../types/api";

export const QUEUE_ESCALATION_MS = 10_000;
export const QUEUE_AUTO_OPEN_COOLDOWN_MS = 60_000;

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

function mergePreservingRatings(prevMovies: Movie[], nextMovies: Movie[]): Movie[] {
  if (prevMovies.length === 0) return nextMovies;
  const prevByTitle = new Map(prevMovies.map((m) => [m.title, m]));
  return nextMovies.map((m) => {
    const prev = prevByTitle.get(m.title);
    if (!prev) return m;
    return {
      ...m,
      rt_score: m.rt_score ?? prev.rt_score,
      audience_score: m.audience_score ?? prev.audience_score,
      imdb_rating: m.imdb_rating ?? prev.imdb_rating,
      imdb_id: m.imdb_id ?? prev.imdb_id,
      rated: m.rated ?? prev.rated,
      genre: m.genre ?? prev.genre,
      year: m.year ?? prev.year,
      released: m.released ?? prev.released,
      backdrop_url: m.backdrop_url ?? prev.backdrop_url,
      plot: m.plot ?? prev.plot,
      live_ratings_populated: m.live_ratings_populated ?? prev.live_ratings_populated,
    };
  });
}

export function useShowtimes(
  theaterId: string,
  theaterName: string,
  selectedDate: string,
  targetShowtimesUrl: string,
  mdblistApiKey: string,
  showRatings: boolean = true,
  mdblistKeyInvalid: boolean = false,
  onMetadataError?: (reason: "invalid_key" | "rate_limited") => void
) {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [showtimesUrl, setShowtimesUrl] = useState<string>("");
  const [lastFetchedAt, setLastFetchedAt] = useState<number | null>(null);
  const [isScraping, setIsScraping] = useState<boolean>(false);
  const [isCheckingCache, setIsCheckingCache] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [queueState, setQueueState] = useState<QueueWaitingState | null>(null);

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
  const escalationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueStateRef = useRef<QueueWaitingState | null>(null);
  queueStateRef.current = queueState;
  const moviesRef = useRef<Movie[]>(movies);
  moviesRef.current = movies;
  const showtimesUrlRef = useRef<string>(showtimesUrl);
  showtimesUrlRef.current = showtimesUrl;
  const lastFetchedAtRef = useRef<number | null>(lastFetchedAt);
  lastFetchedAtRef.current = lastFetchedAt;
  const updateQueueState = useCallback(
    (
      updater:
        | QueueWaitingState
        | null
        | ((prev: QueueWaitingState | null) => QueueWaitingState | null)
    ) => {
      const next =
        typeof updater === "function" ? updater(queueStateRef.current) : updater;
      queueStateRef.current = next;
      setQueueState(next);
    },
    []
  );
  const lastAutoQueueAtRef = useRef<number>(0);
  const autoQueueKeyRef = useRef<string>("");
  const lastAppliedKeyRef = useRef<string>("");
  const lastLoadedSnapshotRef = useRef<{
    key: string;
    movies: Movie[];
    showtimesUrl: string;
    lastFetchedAt: number | null;
  } | null>(null);
  const loadSeqRef = useRef<number>(0);

  const theaterIdRef = useRef(theaterId);
  theaterIdRef.current = theaterId;
  const theaterNameRef = useRef(theaterName);
  theaterNameRef.current = theaterName;
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const targetShowtimesUrlRef = useRef(targetShowtimesUrl);
  targetShowtimesUrlRef.current = targetShowtimesUrl;
  const currentKeyRef = useRef(currentKey);
  currentKeyRef.current = currentKey;

  const prevShowRatingsRef = useRef<boolean>(showRatings);
  const prevMdblistApiKeyRef = useRef<string>(mdblistApiKey);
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

  const clearEscalationTimer = useCallback(() => {
    if (escalationTimerRef.current) {
      clearTimeout(escalationTimerRef.current);
      escalationTimerRef.current = null;
    }
  }, []);

  const stopMetadataStream = useCallback(() => {
    clearDismissTimer();
    if (metadataUnsubRef.current) {
      metadataUnsubRef.current();
      metadataUnsubRef.current = null;
    }
    setMetadataProgress({ isOpen: false, status: "idle", current: 0, total: 0 });
  }, [clearDismissTimer]);

  const startMetadataStream = useCallback(
    (overrideMdblistKey?: string, forceRetry: boolean = false) => {
      if (!theaterId || !selectedDate) return;
      if (!forceRetry && mdblistKeyInvalidRef.current && overrideMdblistKey === undefined) {
        return;
      }
      const keyToUse =
        overrideMdblistKey !== undefined ? overrideMdblistKey : mdblistApiKeyRef.current;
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

            setMovies((prevMovies) =>
              prevMovies.map((m) => {
                if (m.title !== evt.title) return m;
                const hadRatings = Boolean(m.rt_score || m.audience_score || m.imdb_rating);
                const hasNewRatings = Boolean(
                  evt.rt_score || evt.audience_score || evt.imdb_rating
                );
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

  const applyShowtimesResponse = useCallback(
    (
      data: { movies?: Movie[]; showtimes_url?: string; fetched_at?: number },
      key: string,
      keyOverride?: string
    ) => {
      const sanitized = sanitizeMovies(data.movies || []);
      const isSameKey = lastAppliedKeyRef.current === key;
      const nextShowtimesUrl = data.showtimes_url || targetShowtimesUrlRef.current || "";
      const nextFetchedAt = typeof data.fetched_at === "number" ? data.fetched_at : Date.now();
      lastAppliedKeyRef.current = key;
      lastAutoQueueAtRef.current = 0;
      autoQueueKeyRef.current = "";
      if (sanitized.length > 0) {
        lastLoadedSnapshotRef.current = {
          key,
          movies: sanitized,
          showtimesUrl: nextShowtimesUrl,
          lastFetchedAt: nextFetchedAt,
        };
      }
      setMovies((prev) => (isSameKey ? mergePreservingRatings(prev, sanitized) : sanitized));
      setShowtimesUrl(nextShowtimesUrl);
      setLastFetchedAt(nextFetchedAt);
      setLoadError(null);
      setIsCheckingCache(false);
      setIsScraping(false);
      setSettledKey(key);
      updateQueueState(null);
      clearEscalationTimer();

      if (showRatingsRef.current && theaterIdRef.current && selectedDateRef.current && sanitized.length > 0) {
        startMetadataStream(keyOverride);
      }
    },
    [clearEscalationTimer, startMetadataStream, updateQueueState]
  );

  const cancelActiveQueueTab = useCallback(() => {
    clearEscalationTimer();
    const activeTabId = queueStateRef.current?.tabId ?? undefined;
    if (queueStateRef.current) {
      cancelAmcQueueTab(activeTabId, true).catch(() => {});
    }
    updateQueueState(null);
  }, [clearEscalationTimer, updateQueueState]);

  const handleCancelShowtimesLoading = useCallback(() => {
    loadSeqRef.current += 1;
    lastAutoQueueAtRef.current = 0;
    autoQueueKeyRef.current = "";
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    cancelActiveQueueTab();
    stopMetadataStream();
    setIsCheckingCache(false);
    setIsScraping(false);
    setLoadError(null);
    setSettledKey(currentKey);
    const snapshot = lastLoadedSnapshotRef.current;
    if (snapshot && snapshot.key === currentKeyRef.current) {
      setMovies(snapshot.movies);
      setShowtimesUrl(snapshot.showtimesUrl);
      setLastFetchedAt(snapshot.lastFetchedAt);
    }
  }, [cancelActiveQueueTab, stopMetadataStream, currentKey]);

  const handleCancelMetadata = useCallback(() => {
    clearDismissTimer();
    if (metadataUnsubRef.current) {
      metadataUnsubRef.current();
      metadataUnsubRef.current = null;
    }
    setMetadataProgress((prev) => ({ ...prev, isOpen: false, status: "idle" }));
  }, [clearDismissTimer]);

  const handleRetryQueueTab = useCallback(() => {
    const url = queueStateRef.current?.showtimesUrl || targetShowtimesUrlRef.current;
    const tId = theaterIdRef.current;
    const dStr = selectedDateRef.current;
    if (!url || !tId || !dStr) return;

    const seq = ++loadSeqRef.current;
    clearEscalationTimer();
    setLoadError(null);
    setIsScraping(false);
    updateQueueState({
      phase: "clearing",
      escalated: true,
      tabId: null,
      showtimesUrl: url,
    });

    startAmcQueueTab(url, tId, dStr, true)
      .then((res) => {
        if (seq !== loadSeqRef.current) {
          if (res?.tab_id !== undefined) {
            cancelAmcQueueTab(res.tab_id, true, false).catch(() => {});
          }
          return;
        }
        if (!res?.success) {
          updateQueueState({
            phase: "manual_required",
            escalated: false,
            tabId: null,
            showtimesUrl: url,
            reason: "still_queued",
          });
          return;
        }
        updateQueueState((prev) =>
          prev && prev.phase === "clearing"
            ? { ...prev, tabId: res.tab_id ?? prev.tabId }
            : prev
        );
      })
      .catch(() => {
        if (seq !== loadSeqRef.current) return;
        updateQueueState({
          phase: "manual_required",
          escalated: false,
          tabId: null,
          showtimesUrl: url,
          reason: "still_queued",
        });
      });
  }, [clearEscalationTimer, updateQueueState]);

  const handleFocusQueueTab = useCallback(() => {
    const seq = loadSeqRef.current;
    const tabId = queueStateRef.current?.tabId ?? undefined;
    focusAmcQueueTab(tabId)
      .then((res) => {
        if (
          !res?.success &&
          seq === loadSeqRef.current &&
          queueStateRef.current?.phase === "clearing"
        ) {
          handleRetryQueueTab();
        }
      })
      .catch(() => {
        if (
          seq === loadSeqRef.current &&
          queueStateRef.current?.phase === "clearing"
        ) {
          handleRetryQueueTab();
        }
      });
  }, [handleRetryQueueTab]);

  const loadShowtimes = useCallback(
    async (force: boolean = false, keyOverride?: string) => {
      if (!theaterId || !selectedDate) {
        clearEscalationTimer();
        stopMetadataStream();
        updateQueueState(null);
        setIsCheckingCache(false);
        setIsScraping(false);
        setMovies([]);
        setShowtimesUrl("");
        setLastFetchedAt(null);
        setLoadError(null);
        setSettledKey(currentKey);
        return;
      }

      // Fast path when saving a new MDBList key on already-loaded movies
      if (keyOverride !== undefined && !force && movies.length > 0 && currentKey === lastAppliedKeyRef.current) {
        if (showRatingsRef.current) {
          startMetadataStream(keyOverride);
        }
        return;
      }

      if (!targetShowtimesUrl) {
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const abortController = new AbortController();
      abortControllerRef.current = abortController;
      const seq = ++loadSeqRef.current;

      clearEscalationTimer();
      stopMetadataStream();
      if (queueStateRef.current) {
        cancelAmcQueueTab(queueStateRef.current.tabId ?? undefined, true).catch(() => {});
      }
      updateQueueState(null);
      setLoadError(null);

      try {
        // Check 1-hour cache before showing the loading skeleton or clearing previous cards
        if (!force) {
          setIsCheckingCache(true);
          const cached = await fetchCachedShowtimes(theaterId, selectedDate).catch(() => null);
          if (abortController.signal.aborted || seq !== loadSeqRef.current) {
            return;
          }
          setIsCheckingCache(false);
          if (cached && Array.isArray(cached.movies) && cached.movies.length > 0) {
            applyShowtimesResponse(cached, currentKey, keyOverride);
            return;
          }
        } else {
          setIsCheckingCache(false);
        }

        setIsScraping(true);
        if (!force) {
          if (currentKey === lastAppliedKeyRef.current && moviesRef.current.length > 0) {
            lastLoadedSnapshotRef.current = {
              key: currentKey,
              movies: moviesRef.current,
              showtimesUrl: showtimesUrlRef.current || targetShowtimesUrl,
              lastFetchedAt: lastFetchedAtRef.current,
            };
          }
          setMovies([]);
          setLastFetchedAt(null);
        }

        const data = await fetchShowtimes(
          {
            theaterId,
            theaterName,
            dateStr: selectedDate,
            showtimesUrl: targetShowtimesUrl,
          },
          abortController.signal
        );

        if (abortController.signal.aborted || seq !== loadSeqRef.current) {
          return;
        }

        applyShowtimesResponse(data, currentKey, keyOverride);
      } catch (e: unknown) {
        if (abortController.signal.aborted || seq !== loadSeqRef.current) {
          return;
        }
        setIsCheckingCache(false);

        if (e instanceof AmcQueueRequiredError) {
          const now = Date.now();
          const canAutoOpen =
            autoQueueKeyRef.current !== currentKey &&
            now - lastAutoQueueAtRef.current > QUEUE_AUTO_OPEN_COOLDOWN_MS;

          if (currentKey === lastAppliedKeyRef.current && moviesRef.current.length > 0) {
            lastLoadedSnapshotRef.current = {
              key: currentKey,
              movies: moviesRef.current,
              showtimesUrl: showtimesUrlRef.current || targetShowtimesUrl,
              lastFetchedAt: lastFetchedAtRef.current,
            };
          }
          setMovies([]);
          setLastFetchedAt(null);
          setShowtimesUrl(e.showtimesUrl);
          setIsScraping(false);
          setSettledKey(currentKey);

          if (!canAutoOpen) {
            updateQueueState({
              phase: "manual_required",
              escalated: false,
              tabId: null,
              showtimesUrl: e.showtimesUrl,
              reason: e.reason === "bot_challenge" ? "bot_challenge" : "still_queued",
            });
            return;
          }

          lastAutoQueueAtRef.current = now;
          autoQueueKeyRef.current = currentKey;

          updateQueueState({
            phase: "clearing",
            escalated: false,
            tabId: null,
            showtimesUrl: e.showtimesUrl,
            reason: e.reason === "bot_challenge" ? "bot_challenge" : undefined,
          });

          escalationTimerRef.current = setTimeout(() => {
            escalationTimerRef.current = null;
            updateQueueState((prev) =>
              prev && prev.phase === "clearing" ? { ...prev, escalated: true } : prev
            );
          }, QUEUE_ESCALATION_MS);

          startAmcQueueTab(e.showtimesUrl, theaterId, selectedDate, false)
            .then((res) => {
              if (seq !== loadSeqRef.current) {
                if (res?.tab_id !== undefined) {
                  cancelAmcQueueTab(res.tab_id, true).catch(() => {});
                }
                return;
              }
              if (!res?.success) {
                clearEscalationTimer();
                updateQueueState({
                  phase: "manual_required",
                  escalated: false,
                  tabId: null,
                  showtimesUrl: e.showtimesUrl,
                  reason: e.reason === "bot_challenge" ? "bot_challenge" : "still_queued",
                });
                return;
              }
              updateQueueState((prev) =>
                prev && prev.phase === "clearing"
                  ? { ...prev, tabId: res.tab_id ?? prev.tabId }
                  : prev
              );
            })
            .catch(() => {
              if (seq !== loadSeqRef.current) return;
              clearEscalationTimer();
              updateQueueState({
                phase: "manual_required",
                escalated: false,
                tabId: null,
                showtimesUrl: e.showtimesUrl,
                reason: e.reason === "bot_challenge" ? "bot_challenge" : "still_queued",
              });
            });
          return;
        }

        const err = e as { name?: string; message?: string };
        if (err?.name === "AbortError") {
          setSettledKey(currentKey);
          return;
        }

        const errorMsg = err?.message || "Unknown error";
        setMovies([]);
        setLoadError(errorMsg);
        setSettledKey(currentKey);
      } finally {
        if (abortControllerRef.current === abortController) {
          abortControllerRef.current = null;
          setIsScraping(false);
        }
      }
    },
    [
      theaterId,
      theaterName,
      selectedDate,
      targetShowtimesUrl,
      currentKey,
      movies.length,
      applyShowtimesResponse,
      clearEscalationTimer,
      startMetadataStream,
      stopMetadataStream,
      updateQueueState,
    ]
  );

  // Subscribe to background queue tab lifecycle events
  useEffect(() => {
    const unsubscribe = subscribeAmcQueueStatus((evt) => {
      if (queueStateRef.current?.phase !== "clearing") {
        return;
      }

      if (
        evt.theater_id !== theaterIdRef.current ||
        evt.date_str !== selectedDateRef.current
      ) {
        return;
      }

      const activeTabId = queueStateRef.current?.tabId;
      if (activeTabId !== null && activeTabId !== undefined && evt.tab_id !== activeTabId) {
        return;
      }

      if (evt.status === "cleared") {
        clearEscalationTimer();
        updateQueueState(null);
        setIsScraping(true);

        if (evt.html) {
          const seq = ++loadSeqRef.current;
          const activeKey = currentKeyRef.current;
          parseAndIngestAmcHtml({
            theaterId: theaterIdRef.current,
            theaterName: theaterNameRef.current,
            dateStr: selectedDateRef.current,
            showtimesUrl: evt.showtimes_url || targetShowtimesUrlRef.current,
            html: evt.html,
          })
            .then((data) => {
              if (seq !== loadSeqRef.current) return;
              applyShowtimesResponse(data, activeKey);
            })
            .catch((err: any) => {
              if (seq !== loadSeqRef.current) return;
              setIsScraping(false);
              setLoadError(err?.message || "Failed to parse AMC showtimes.");
              setSettledKey(activeKey);
            });
        } else {
          void loadShowtimes(true);
        }
        return;
      }

      if (evt.status === "closed" || evt.status === "abandoned") {
        clearEscalationTimer();
        updateQueueState({
          phase: "manual_required",
          escalated: false,
          tabId: null,
          showtimesUrl: queueStateRef.current?.showtimesUrl || targetShowtimesUrlRef.current,
          reason: evt.status,
        });
      }
    });

    return unsubscribe;
  }, [applyShowtimesResponse, clearEscalationTimer, loadShowtimes, updateQueueState]);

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
      } else if (theaterId && selectedDate && movies.length > 0 && !metadataUnsubRef.current) {
        startMetadataStream();
      }
    }
  }, [showRatings, theaterId, selectedDate, movies.length, startMetadataStream]);

  // If mdblistApiKey finishes loading asynchronously after movies arrived, start the stream
  useEffect(() => {
    const prevTrimmed = prevMdblistApiKeyRef.current.trim();
    const nextTrimmed = mdblistApiKey.trim();
    prevMdblistApiKeyRef.current = mdblistApiKey;
    if (
      !prevTrimmed &&
      nextTrimmed &&
      showRatings &&
      theaterId &&
      selectedDate &&
      movies.length > 0 &&
      !mdblistKeyInvalid
    ) {
      startMetadataStream(nextTrimmed);
    }
  }, [
    mdblistApiKey,
    showRatings,
    theaterId,
    selectedDate,
    movies.length,
    mdblistKeyInvalid,
    startMetadataStream,
  ]);

  // Auto-fetch showtimes when theater/date/URL changes
  useEffect(() => {
    if (theaterId && selectedDate && targetShowtimesUrl) {
      void loadShowtimes(false);
    } else if (!theaterId || !selectedDate) {
      handleCancelShowtimesLoading();
      setMovies([]);
      setShowtimesUrl("");
      setLastFetchedAt(null);
      setLoadError(null);
    }

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      clearEscalationTimer();
    };
    // Intentionally omit loadShowtimes from deps so movie list changes don't re-trigger auto-fetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theaterId, selectedDate, targetShowtimesUrl]);

  // Clean up metadata stream, timers, and any open queue tab on unmount
  useEffect(() => {
    return () => {
      clearDismissTimer();
      clearEscalationTimer();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (metadataUnsubRef.current) {
        metadataUnsubRef.current();
      }
      if (queueStateRef.current?.tabId !== undefined && queueStateRef.current?.tabId !== null) {
        cancelAmcQueueTab(queueStateRef.current.tabId, true, true).catch(() => {});
      }
    };
  }, [clearDismissTimer, clearEscalationTimer]);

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

  const isAwaitingInitialCheck =
    Boolean(currentKey) &&
    Boolean(targetShowtimesUrl) &&
    settledKey !== currentKey &&
    !queueState &&
    !loadError &&
    movies.length === 0 &&
    !isScraping;

  return {
    movies,
    setMovies,
    showtimesUrl,
    lastFetchedAt,
    settledKey,
    isScraping,
    isCheckingCache: isCheckingCache || isAwaitingInitialCheck,
    loadError,
    queueState,
    metadataProgress,
    metadataError,
    dismissMetadataError,
    retryMetadataStream,
    loadShowtimes,
    handleCancelShowtimesLoading,
    handleFocusQueueTab,
    handleRetryQueueTab,
    handleCancelMetadata,
  };
}
