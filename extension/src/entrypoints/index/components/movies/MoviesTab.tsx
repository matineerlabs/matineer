import { MovieDayStatus, UserMovieStatus } from '../../../../shared/types/movie';
import { useClickOutside } from "../../hooks/useClickOutside";
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import { AlertTriangle, Ban, Calendar, Check, CheckCircle2, ChevronDown, ChevronRight, Clock, ExternalLink, Eye, EyeOff, Film, Info, Loader2, MapPin, RotateCw, Sparkles, X } from "lucide-react";
import { MetadataErrorState, MetadataProgressState, Movie, PinnedShowing, ShowingItem } from "../../types/api";
import { formatFriendlyDate } from "../../../../shared/utils/time";
import { MovieCard } from "./MovieCard";
import { QuickStartCard } from "../common/QuickStartGuide";
import { useOptionalSettings } from "../../context/SettingsContext";
import { getStorageItem, setStorageItem, STORAGE_KEYS } from "../../../../shared/utils/storage";
import { isAmcQueueError } from "../../../../shared/utils/amcQueue";
import { safeHttpUrl } from "../../../../shared/utils/url";

interface MoviesTabProps {
  movies: Movie[];
  isLoading?: boolean;
  loadError?: string | null;
  selectedDate?: string;
  selectedTheaterId?: string;
  theaterName?: string;
  showtimesUrl?: string;
  metadataProgress?: MetadataProgressState;
  metadataError?: MetadataErrorState | null;
  onDismissMetadataError?: () => void;
  onRetryMetadata?: () => void;
  onCancelLoading?: () => void;
  onCancelMetadata?: () => void;
  pinnedShowing?: PinnedShowing | null;
  onOpenTheaterModal?: () => void;
  onOpenSettings?: () => void;
  onMovieStatusChange: (title: string, status: MovieDayStatus) => void;
  onFormatToggle: (title: string, fmt: string) => void;
  onUserStatusChange: (title: string, st: UserMovieStatus) => void;
  onPinShowing?: (movie: Movie, formatName: string, showing: ShowingItem) => void;
  onUnpinShowing?: (title: string) => void;
  onSelectAnchor?: (movie: Movie, formatName: string, showing: ShowingItem) => void;
  onIncludeAll: () => void;
  onExcludeAll: () => void;
  onRefreshShowtimes?: () => void;
  showQuickStart?: boolean;
  isInitializing?: boolean;
  isOverlayMode?: boolean;
  amcFiltersActive?: boolean;
}

const MovieCardSkeleton: React.FC<{ delayMs?: number }> = ({ delayMs = 0 }) => (
  <div
    className="bg-ts-card border border-ts-border rounded-md p-3.5 space-y-2.5 animate-pulse"
    style={{ animationDelay: `${delayMs}ms` }}
  >
    <div className="flex items-start justify-between gap-3 min-h-[50px]">
      {/* Left: Poster + Details */}
      <div className="flex items-start space-x-3 min-w-0 flex-1">
        <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex-shrink-0" />
        <div className="space-y-2 min-w-0 flex-1 pt-0.5">
          {/* Row 1: Title, Runtime, Badges */}
          <div className="flex items-center space-x-2">
            <div className="h-4 bg-ts-high rounded w-36 sm:w-48" />
            <div className="h-3.5 bg-ts-high rounded w-14" />
            <div className="h-4 bg-ts-high rounded w-16" />
          </div>
          {/* Row 2: Trailer + Formats */}
          <div className="flex items-center space-x-2 pt-0.5">
            <div className="h-5 bg-ts-high rounded w-16" />
            <div className="h-5 bg-ts-high rounded w-20" />
            <div className="h-5 bg-ts-high rounded w-24" />
          </div>
        </div>
      </div>

      {/* Right: Status and action skeletons */}
      <div className="flex items-center space-x-2 flex-shrink-0 pt-1">
        <div className="h-7 bg-ts-high rounded w-28 hidden sm:block" />
        <div className="h-7 w-7 bg-ts-high rounded" />
      </div>
    </div>
  </div>
);

const MoviesTabSkeleton: React.FC<{
  selectedDate?: string;
  theaterName?: string;
  onCancel?: () => void;
}> = ({ selectedDate, theaterName, onCancel }) => {
  const friendlyDate = selectedDate ? formatFriendlyDate(selectedDate) : "";
  const subtitle =
    theaterName && friendlyDate
      ? `Fetching schedules for ${theaterName} on ${friendlyDate}`
      : theaterName
      ? `Fetching schedules for ${theaterName}`
      : friendlyDate
      ? `Fetching schedules for ${friendlyDate}`
      : "Checking available movies & showtimes";

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Contextual Header with Spinner, Theater, Friendly Date and Cancel */}
      <div className="flex items-center justify-between bg-ts-low border border-ts-border rounded-md p-3 px-4">
        <div className="flex items-center space-x-2.5 min-w-0 flex-1">
          <Loader2 className="w-4 h-4 text-ts-gold animate-spin flex-shrink-0" />
          <div className="leading-tight min-w-0">
            <span className="text-xs sm:text-sm font-semibold text-ts-text block truncate">
              Loading showtimes &amp; formats...
            </span>
            <span className="text-[11px] text-ts-muted block mt-0.5 truncate" title={subtitle}>
              {subtitle}
            </span>
          </div>
        </div>
        {onCancel && (
          <button
            onClick={onCancel}
            className="ml-3 px-2.5 py-1 rounded bg-ts-card hover:bg-ts-high border border-ts-border text-xs text-ts-muted hover:text-ts-text font-medium flex items-center space-x-1.5 transition-colors flex-shrink-0"
            title="Cancel loading showtimes"
          >
            <X className="w-3.5 h-3.5 text-ts-error" />
            <span>Cancel</span>
          </button>
        )}
      </div>

      {/* Skeleton Cards */}
      <div className="space-y-2.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <MovieCardSkeleton key={i} delayMs={i * 140} />
        ))}
      </div>
    </div>
  );
};

export const MoviesTab: React.FC<MoviesTabProps> = React.memo(({
  movies,
  isLoading = false,
  loadError = null,
  selectedDate = "",
  selectedTheaterId = "",
  theaterName = "",
  showtimesUrl = "",
  metadataProgress,
  metadataError = null,
  onDismissMetadataError,
  onRetryMetadata,
  onCancelLoading,
  onCancelMetadata,
  pinnedShowing = null,
  onOpenTheaterModal,
  onOpenSettings,
  onMovieStatusChange,
  onFormatToggle,
  onUserStatusChange,
  onPinShowing,
  onUnpinShowing,
  onSelectAnchor,
  onIncludeAll,
  onExcludeAll,
  onRefreshShowtimes,
  showQuickStart = false,
  isInitializing = false,
  isOverlayMode = false,
  amcFiltersActive = false,
}) => {
  const settingsContext = useOptionalSettings();
  const rankNonAListLast = settingsContext?.settings?.rankNonAListLast ?? false;
  const mdblistApiKey = settingsContext?.settings?.mdblistApiKey ?? "";
  const showRatings = settingsContext?.settings?.showRatings ?? true;

  // Start hidden until async storage check resolves to avoid flicker if dismissed
  const [isMdblistPromptDismissed, setIsMdblistPromptDismissed] = useState(true);

  useEffect(() => {
    let active = true;
    getStorageItem<boolean>(STORAGE_KEYS.MDBLIST_PROMPT_DISMISSED, false).then((dismissed) => {
      if (active) setIsMdblistPromptDismissed(dismissed);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleDismissMdblistPrompt = () => {
    setIsMdblistPromptDismissed(true);
    setStorageItem(STORAGE_KEYS.MDBLIST_PROMPT_DISMISSED, true);
  };

  const showMdblistPrompt =
    Boolean(settingsContext) &&
    showRatings &&
    !mdblistApiKey.trim() &&
    !isMdblistPromptDismissed;

  const [inactiveExpanded, setInactiveExpanded] = useState(false);
  const [isInactiveRendered, setIsInactiveRendered] = useState(false);
  const [isInactiveAnimating, setIsInactiveAnimating] = useState(false);
  const [isInactiveFullyOpen, setIsInactiveFullyOpen] = useState(false);
  const [isInactiveSectionRendered, setIsInactiveSectionRendered] = useState(false);
  const [isInactiveSectionOpen, setIsInactiveSectionOpen] = useState(false);
  const [isInactiveSectionSettled, setIsInactiveSectionSettled] = useState(false);
  const lastInactiveCountsRef = useRef({ total: 0, seen: 0, wontWatch: 0 });
  const [departingCards, setDepartingCards] = useState<
    Record<
      string,
      {
        movie: Movie;
        from: "active" | "seen" | "wont_watch";
        index: number;
        collapsing: boolean;
      }
    >
  >({});
  const [restoredTitle, setRestoredTitle] = useState<string | null>(null);
  const [inactiveBarPulse, setInactiveBarPulse] = useState(false);
  const inactiveBarRef = useRef<HTMLDivElement>(null);
  const transitionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactiveScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [renderedProgress, setRenderedProgress] = useState(metadataProgress);

  useEffect(() => {
    let animTimer: ReturnType<typeof setTimeout> | null = null;
    let fullOpenTimer: ReturnType<typeof setTimeout> | null = null;

    if (inactiveExpanded) {
      setIsInactiveRendered(true);
      const frame = requestAnimationFrame(() => {
        setIsInactiveAnimating(true);
      });
      fullOpenTimer = setTimeout(() => {
        setIsInactiveFullyOpen(true);
      }, 160);

      return () => {
        cancelAnimationFrame(frame);
        if (fullOpenTimer) clearTimeout(fullOpenTimer);
      };
    } else if (isInactiveRendered) {
      setIsInactiveFullyOpen(false);
      setIsInactiveAnimating(false);
      animTimer = setTimeout(() => {
        setIsInactiveRendered(false);
      }, 150);

      return () => {
        if (animTimer) clearTimeout(animTimer);
      };
    }
  }, [inactiveExpanded, isInactiveRendered]);

  useEffect(() => {
    const timers = transitionTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
      if (inactiveScrollTimerRef.current) clearTimeout(inactiveScrollTimerRef.current);
    };
  }, []);

  const triggerInactiveBarPulse = () => {
    setInactiveBarPulse(false);
    requestAnimationFrame(() => {
      setInactiveBarPulse(true);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = setTimeout(() => {
        setInactiveBarPulse(false);
        pulseTimerRef.current = null;
      }, 850);
    });
  };

  const scrollToInactive = () => {
    inactiveBarRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    triggerInactiveBarPulse();
  };

  const clearDepartingCard = (title: string) => {
    const timer = transitionTimersRef.current.get(title);
    if (timer) {
      clearTimeout(timer);
      transitionTimersRef.current.delete(title);
    }
    setDepartingCards((prev) => {
      if (!prev[title]) return prev;
      const next = { ...prev };
      delete next[title];
      return next;
    });
  };

  const handleCollapseTransitionEnd = (
    title: string,
    e: React.TransitionEvent<HTMLDivElement>
  ) => {
    if (e.target !== e.currentTarget || e.propertyName !== "grid-template-rows") return;
    clearDepartingCard(title);
  };

  const handleUserStatusChange = (
    title: string,
    currentStatus: UserMovieStatus | undefined,
    targetStatus: UserMovieStatus
  ) => {
    const isCurrentlyActive = !currentStatus || currentStatus === UserMovieStatus.ACTIVE;
    const isTargetActive = targetStatus === UserMovieStatus.ACTIVE;

    // Switching between Watched and Won't Watch inside the hidden section applies immediately
    if (isCurrentlyActive === isTargetActive) {
      onUserStatusChange(title, targetStatus);
      return;
    }

    const from: "active" | "seen" | "wont_watch" = isCurrentlyActive
      ? "active"
      : currentStatus === UserMovieStatus.SEEN
      ? "seen"
      : "wont_watch";
    const sourceList =
      from === "active" ? sortedActive : from === "seen" ? sortedSeen : sortedWontWatch;
    const sourceIndex = sourceList.findIndex((item) => item.title === title);
    const sourceMovie = sourceIndex >= 0 ? sourceList[sourceIndex] : undefined;

    setActiveMenuTitle(null);

    // Move the movie immediately so its replacement card & section state update simultaneously
    onUserStatusChange(title, targetStatus);

    if (!isTargetActive) {
      triggerInactiveBarPulse();
    }
    setRestoredTitle(title);
    if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
    restoredTimerRef.current = setTimeout(() => {
      setRestoredTitle(null);
      restoredTimerRef.current = null;
    }, 1100);

    // Keep a collapsing ghost in the old list while the new card animates in.
    // Skip when restoring the very last hidden movie so the whole hidden section squishes smoothly.
    const shouldAnimateDeparture =
      Boolean(sourceMovie) && !(isTargetActive && inactiveMovies.length === 1);

    if (sourceMovie && shouldAnimateDeparture) {
      setDepartingCards((prev) => ({
        ...prev,
        [title]: {
          movie: sourceMovie,
          from,
          index: sourceIndex,
          collapsing: false,
        },
      }));

      // Start the collapse on the next frame so CSS transitions from 1fr -> 0fr
      requestAnimationFrame(() => {
        setDepartingCards((prev) =>
          prev[title] ? { ...prev, [title]: { ...prev[title], collapsing: true } } : prev
        );
      });

      const prevTimer = transitionTimersRef.current.get(title);
      if (prevTimer) clearTimeout(prevTimer);
      const timer = setTimeout(() => {
        clearDepartingCard(title);
      }, 280);
      transitionTimersRef.current.set(title, timer);
    }
  };
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [activeMenuTitle, setActiveMenuTitle] = useState<string | null>(null);
  const [activeScreeningDropdown, setActiveScreeningDropdown] = useState<{
    title: string;
    key: string;
  } | null>(null);
  const [awaitingQueueReturn, setAwaitingQueueReturn] = useState(false);
  const queueOpenedAtRef = useRef<number>(0);
  const onRefreshShowtimesRef = useRef(onRefreshShowtimes);
  onRefreshShowtimesRef.current = onRefreshShowtimes;
  const isQueueError = isAmcQueueError(loadError);

  useEffect(() => {
    setAwaitingQueueReturn(false);
  }, [loadError, selectedDate, selectedTheaterId]);

  useEffect(() => {
    if (!isQueueError || !awaitingQueueReturn) {
      return;
    }

    let triggered = false;
    const triggerRefresh = () => {
      if (triggered || !onRefreshShowtimesRef.current) return;
      triggered = true;
      setAwaitingQueueReturn(false);
      onRefreshShowtimesRef.current();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerRefresh();
      }
    };

    const handleFocus = () => {
      if (Date.now() - queueOpenedAtRef.current > 300) {
        triggerRefresh();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [isQueueError, awaitingQueueReturn]);

  // Close context menu on outside click or Escape
  useClickOutside({
    onClose: () => setActiveMenuTitle(null),
    enabled: Boolean(activeMenuTitle),
    ignoreSelector: "[data-movie-menu]",
  });

  // Close screening dropdown on outside click or Escape
  useClickOutside({
    onClose: () => setActiveScreeningDropdown(null),
    enabled: Boolean(activeScreeningDropdown),
    ignoreSelector: activeScreeningDropdown
      ? `[data-screening-menu="${activeScreeningDropdown.key.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`
      : undefined,
  });

  // Swap-out / fade-in animation control matching SchedulesTab
  const contextKey = `${selectedTheaterId ?? ""}:${selectedDate ?? ""}`;
  const moviesListRef = useRef<HTMLDivElement>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeAnimRef = useRef<Animation | null>(null);
  const pendingEnterRef = useRef(false);
  const prevLoadingRef = useRef(isLoading);
  const latestMoviesRef = useRef({ movies, key: contextKey });
  latestMoviesRef.current = { movies, key: contextKey };

  const [displayedMoviesState, setDisplayedMoviesState] = useState(() => ({
    movies,
    key: contextKey,
  }));

  useEffect(() => {
    return () => {
      if (swapTimerRef.current) {
        clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
      }
      activeAnimRef.current?.cancel();
      activeAnimRef.current = null;
    };
  }, []);

  useEffect(() => {
    transitionTimersRef.current.forEach((timer) => clearTimeout(timer));
    transitionTimersRef.current.clear();
    setDepartingCards({});
  }, [contextKey]);

  useLayoutEffect(() => {
    const justFinishedLoading = prevLoadingRef.current && !isLoading;
    prevLoadingRef.current = isLoading;

    const listEl = moviesListRef.current;
    const isVisible = !!listEl && listEl.offsetParent !== null;

    if (contextKey === displayedMoviesState.key) {
      if (swapTimerRef.current) {
        clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
        activeAnimRef.current?.cancel();
        activeAnimRef.current = null;
        pendingEnterRef.current = false;
      }
      if (movies !== displayedMoviesState.movies) {
        setDisplayedMoviesState({ movies, key: contextKey });
      }
      if (justFinishedLoading && isVisible && movies.length > 0 && typeof listEl?.animate === "function") {
        (activeAnimRef.current as Animation | null)?.cancel();
        const anim = listEl.animate(
          [
            { opacity: 0, transform: "translateY(5px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 160, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
        );
        anim?.finished?.catch(() => {});
        activeAnimRef.current = anim;
      }
      return;
    }

    const canAnimate =
      isVisible &&
      !isLoading &&
      typeof listEl?.animate === "function" &&
      displayedMoviesState.movies.length > 0 &&
      movies.length > 0;

    if (!canAnimate) {
      if (swapTimerRef.current) {
        clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
      }
      activeAnimRef.current?.cancel();
      activeAnimRef.current = null;
      pendingEnterRef.current = !isLoading && movies.length > 0 && isVisible;
      setDisplayedMoviesState({ movies, key: contextKey });
      return;
    }

    if (swapTimerRef.current) return;

    activeAnimRef.current?.cancel();
    const exitAnim = listEl!.animate(
      [
        { opacity: 1, transform: "translateY(0)" },
        { opacity: 0, transform: "translateY(-4px)" },
      ],
      { duration: 90, easing: "ease-in", fill: "forwards" }
    );
    exitAnim?.finished?.catch(() => {});
    activeAnimRef.current = exitAnim;

    swapTimerRef.current = setTimeout(() => {
      swapTimerRef.current = null;
      pendingEnterRef.current = true;
      setDisplayedMoviesState({
        movies: latestMoviesRef.current.movies,
        key: latestMoviesRef.current.key,
      });
    }, 90);
  }, [contextKey, isLoading, movies, displayedMoviesState.key, displayedMoviesState.movies]);

  useLayoutEffect(() => {
    if (!pendingEnterRef.current) return;
    pendingEnterRef.current = false;

    const listEl = moviesListRef.current;
    activeAnimRef.current?.cancel();
    activeAnimRef.current = null;

    if (!listEl || typeof listEl.animate !== "function") return;
    const enterAnim = listEl.animate(
      [
        { opacity: 0, transform: "translateY(5px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 160, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
    enterAnim?.finished?.catch(() => {});
    activeAnimRef.current = enterAnim;
  }, [displayedMoviesState.key]);

  const effectiveMoviesList =
    displayedMoviesState.key === contextKey ? movies : displayedMoviesState.movies;

  useEffect(() => {
    if (metadataProgress?.isOpen && metadataProgress.status !== "idle") {
      setRenderedProgress(metadataProgress);
      setIsFadingOut(false);
    } else if (renderedProgress?.isOpen && renderedProgress.status !== "idle") {
      setIsFadingOut(true);
      const timer = setTimeout(() => {
        setRenderedProgress(metadataProgress);
        setIsFadingOut(false);
      }, 320);
      return () => clearTimeout(timer);
    } else {
      setRenderedProgress(metadataProgress);
      setIsFadingOut(false);
    }
  }, [
    metadataProgress?.isOpen,
    metadataProgress?.status,
    metadataProgress?.current,
    metadataProgress?.total,
    metadataProgress?.currentTitle,
    metadataProgress?.title,
    metadataProgress?.subtitle,
  ]);

  const {
    activeMovies,
    seenMovies,
    wontWatchMovies,
    inactiveMovies,
    mustSeeCount,
    includedCount,
    excludedCount,
    sortedActive,
    sortedSeen,
    sortedWontWatch,
  } = useMemo(() => {
    const active = effectiveMoviesList.filter(
      (m) => !m.user_status || m.user_status === UserMovieStatus.ACTIVE
    );
    const seen = effectiveMoviesList.filter((m) => m.user_status === UserMovieStatus.SEEN);
    const wontWatch = effectiveMoviesList.filter(
      (m) => m.user_status === UserMovieStatus.WONT_WATCH
    );
    const inactive = [...seen, ...wontWatch];

    const mustSee = active.filter((m) => m.status === MovieDayStatus.MUST_SEE).length;
    const included = active.filter((m) => m.status === MovieDayStatus.INCLUDE).length;
    const excluded = active.filter((m) => m.status === MovieDayStatus.EXCLUDE).length;

    const sortedAct = [...active].sort((a, b) => {
      const getTier = (m: Movie) => {
        if (rankNonAListLast && !m.is_a_list_eligible) return 2;
        if (m.has_premium_format) return 0;
        return 1;
      };
      const diff = getTier(a) - getTier(b);
      if (diff !== 0) return diff;
      return a.title.localeCompare(b.title);
    });

    const sSeen = [...seen].sort((a, b) => a.title.localeCompare(b.title));
    const sWontWatch = [...wontWatch].sort((a, b) => a.title.localeCompare(b.title));

    return {
      activeMovies: active,
      seenMovies: seen,
      wontWatchMovies: wontWatch,
      inactiveMovies: inactive,
      mustSeeCount: mustSee,
      includedCount: included,
      excludedCount: excluded,
      sortedActive: sortedAct,
      sortedSeen: sSeen,
      sortedWontWatch: sWontWatch,
    };
  }, [effectiveMoviesList, rankNonAListLast]);

  // Keep last non-zero counts while the hidden section animates out
  const hasInactive = inactiveMovies.length > 0;
  if (hasInactive) {
    lastInactiveCountsRef.current = {
      total: inactiveMovies.length,
      seen: sortedSeen.length,
      wontWatch: sortedWontWatch.length,
    };
  }
  const displayInactiveCounts = hasInactive
    ? {
        total: inactiveMovies.length,
        seen: sortedSeen.length,
        wontWatch: sortedWontWatch.length,
      }
    : lastInactiveCountsRef.current;

  useEffect(() => {
    let animTimer: ReturnType<typeof setTimeout> | null = null;
    let settledTimer: ReturnType<typeof setTimeout> | null = null;

    if (hasInactive) {
      setIsInactiveSectionRendered(true);
      const frame = requestAnimationFrame(() => {
        setIsInactiveSectionOpen(true);
      });
      settledTimer = setTimeout(() => {
        setIsInactiveSectionSettled(true);
      }, 220);

      return () => {
        cancelAnimationFrame(frame);
        if (settledTimer) clearTimeout(settledTimer);
      };
    } else if (isInactiveSectionRendered) {
      setIsInactiveSectionSettled(false);
      setIsInactiveSectionOpen(false);
      setInactiveExpanded(false);
      animTimer = setTimeout(() => {
        setIsInactiveSectionRendered(false);
      }, 210);

      return () => {
        if (animTimer) clearTimeout(animTimer);
      };
    }
  }, [hasInactive, isInactiveSectionRendered]);

  const mergeWithDeparting = (list: Movie[], from: "active" | "seen" | "wont_watch") => {
    const items: Array<{ movie: Movie; departing: boolean; collapsing: boolean }> = list.map(
      (movie) => ({ movie, departing: false, collapsing: false })
    );
    const departing = Object.values(departingCards)
      .filter((d) => d.from === from && !list.some((m) => m.title === d.movie.title))
      .sort((a, b) => a.index - b.index);
    for (const d of departing) {
      const insertAt = Math.min(d.index, items.length);
      items.splice(insertAt, 0, {
        movie: d.movie,
        departing: true,
        collapsing: d.collapsing,
      });
    }
    return items;
  };

  if (!isOverlayMode && isInitializing && !selectedTheaterId) {
    return null;
  }

  if (!isOverlayMode && showQuickStart && (!selectedTheaterId || !selectedDate)) {
    return (
      <QuickStartCard
        selectedTheaterId={selectedTheaterId}
      />
    );
  }

  if (!isOverlayMode && !selectedTheaterId) {
    return (
      <div className="flex items-center justify-center py-20 px-6">
        <div className="max-w-md w-full flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
            <MapPin className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">Select your theater</h3>
            <p className="text-xs text-ts-muted leading-relaxed text-pretty">
              Choose your local AMC theater to browse available dates and showtimes.
            </p>
          </div>
          {onOpenTheaterModal && (
            <button
              onClick={onOpenTheaterModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold mt-1"
            >
              Select AMC Theater
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!isOverlayMode && !selectedDate) {
    return (
      <div className="flex items-center justify-center py-20 px-6">
        <div className="max-w-md w-full flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">Choose a date</h3>
            <p className="text-xs text-ts-muted leading-relaxed text-pretty">
              Select a day in the sidebar to load showtimes for your marathon.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!loadError && (isLoading || (isOverlayMode && (!selectedTheaterId || !selectedDate)))) {
    return (
      <MoviesTabSkeleton
        selectedDate={selectedDate}
        theaterName={theaterName}
        onCancel={onCancelLoading}
      />
    );
  }

  if (loadError) {
    if (isQueueError) {
      return (
        <div className="flex items-center justify-center py-20 px-6">
          <div
            role="alert"
            aria-live="assertive"
            className="max-w-md w-full flex flex-col items-center text-center gap-3"
          >
            <div className="w-12 h-12 rounded-full bg-ts-card border border-ts-warning/40 flex items-center justify-center text-ts-warning">
              <Clock className="w-5 h-5" />
            </div>
            <div className="flex flex-col gap-1">
              <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
                AMC waiting room active
              </h3>
              <p className="text-xs text-ts-muted leading-relaxed text-pretty">
                {awaitingQueueReturn
                  ? "Complete the queue on AMC, then switch back to this tab. Your showtimes will refresh automatically."
                  : showtimesUrl
                  ? "Open the AMC page in a new tab to clear the queue. Once you return, Matineer will refresh your showtimes automatically."
                  : "Open AMC Theatres in a new tab to clear the queue, then click refresh once you're through."}
              </p>
              <p className="text-[11px] text-ts-outline pt-0.5 text-pretty">
                AMC turns on a brief waiting room when ticket demand is high or after a session reset.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {safeHttpUrl(showtimesUrl) && (
                <a
                  href={safeHttpUrl(showtimesUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    queueOpenedAtRef.current = Date.now();
                    setAwaitingQueueReturn(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                >
                  <span>Open AMC Page</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {onRefreshShowtimes && (
                <button
                  onClick={() => {
                    setAwaitingQueueReturn(false);
                    onRefreshShowtimes();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded border border-ts-border bg-ts-card hover:bg-ts-high hover:border-ts-outline text-[#ADC6FF] font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Try Again</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    const dateLabel = formatFriendlyDate(selectedDate);
    const forDate = dateLabel ? ` for ${dateLabel}` : "";
    const isNetworkError = /failed to fetch|networkerror/i.test(loadError);
    const friendlyMessage = isNetworkError
      ? `We couldn't reach AMCTheatres.com${forDate}. Check your internet connection and try again.`
      : "Showtimes couldn't be retrieved from AMC right now. Try again in a moment, or open the theater page directly on AMC.";

    return (
      <div className="flex items-center justify-center py-20 px-6">
        <div
          role="alert"
          aria-live="assertive"
          className="max-w-md w-full flex flex-col items-center text-center gap-3"
        >
          <div className="w-12 h-12 rounded-full bg-ts-errorContainer border border-ts-error/40 flex items-center justify-center text-ts-onErrorContainer">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
              {isNetworkError
                ? "Couldn't connect to AMC"
                : `Couldn't load showtimes${forDate}`}
            </h3>
            <p className="text-xs text-ts-muted leading-relaxed text-pretty">
              {friendlyMessage}
            </p>
            <p className="text-[11px] text-ts-outline font-mono pt-0.5">
              Details: {loadError}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onRefreshShowtimes && (
              <button
                onClick={onRefreshShowtimes}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>
            )}
            {safeHttpUrl(showtimesUrl) && (
              <a
                href={safeHttpUrl(showtimesUrl)!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded border border-ts-border bg-ts-card hover:bg-ts-high hover:border-ts-outline text-[#ADC6FF] font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
              >
                <span>View on AMCTheatres.com</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {isOverlayMode && amcFiltersActive && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md px-4 py-2 text-xs border border-ts-warning/40 bg-ts-card text-ts-text"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Info className="w-4 h-4 text-ts-warning shrink-0" />
            <p className="leading-snug">
              <strong className="font-semibold text-ts-text">AMC page filters active</strong>
              <span className="text-ts-muted">
                {" — "}Movie or Format filters set on the AMC page may limit the showtimes shown here.
              </span>
            </p>
          </div>
        </div>
      )}
      {metadataError && (
        <div
          role="alert"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-4 py-2 text-xs border ${
            metadataError.reason === "invalid_key"
              ? "border-ts-error/40 bg-ts-errorContainer/35 text-ts-text"
              : "border-ts-warning/40 bg-ts-card text-ts-text"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                metadataError.reason === "invalid_key"
                  ? "text-ts-error"
                  : "text-ts-warning"
              }`}
            />
            <p className="leading-snug">
              <strong
                className={`font-semibold ${
                  metadataError.reason === "invalid_key"
                    ? "text-ts-onErrorContainer"
                    : "text-ts-text"
                }`}
              >
                {metadataError.reason === "invalid_key"
                  ? "MDBList API key rejected"
                  : "MDBList daily request limit reached"}
              </strong>
              <span className="text-ts-muted">
                {" — "}
                {metadataError.reason === "invalid_key"
                  ? "Movie ratings are paused until your key is updated."
                  : "Remaining movie ratings are paused for now."}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {metadataError.reason === "invalid_key" && onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-sm bg-ts-error hover:bg-ts-errorContainer text-ts-onError hover:text-ts-onErrorContainer font-semibold text-xs transition-colors"
              >
                Fix in Settings
              </button>
            )}
            {onRetryMetadata && (
              <button
                type="button"
                onClick={onRetryMetadata}
                className="px-2.5 py-1 rounded-sm bg-ts-card hover:bg-ts-high border border-ts-border text-ts-text font-medium text-xs transition-colors"
              >
                Retry
              </button>
            )}
            {onDismissMetadataError && (
              <button
                type="button"
                onClick={onDismissMetadataError}
                className="p-1 rounded-sm text-ts-muted hover:text-ts-text hover:bg-ts-high transition-colors"
                title="Dismiss notice"
                aria-label="Dismiss ratings error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {showMdblistPrompt && (
        <div
          role="region"
          aria-label="Connect MDBList"
          className="flex flex-wrap items-center justify-between gap-2 bg-ts-low border border-ts-border text-ts-text rounded-md px-4 py-2 text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Sparkles className="w-4 h-4 text-ts-warning shrink-0" />
            <p className="text-ts-text leading-snug">
              <strong className="font-semibold">See Rotten Tomatoes &amp; IMDb scores on every movie</strong>
              <span className="text-ts-muted">
                {" — "}Connect a free MDBList key in under a minute so you can pick the best lineup without leaving this page.
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3 py-1 rounded-sm bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold font-semibold text-xs transition-colors"
              >
                Set Up Ratings
              </button>
            )}
            <button
              type="button"
              onClick={handleDismissMdblistPrompt}
              className="p-1 rounded-sm hover:bg-ts-high text-ts-muted hover:text-ts-text transition-colors"
              title="Dismiss recommendation"
              aria-label="Dismiss recommendation"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Summary Header */}
      {(activeMovies.length > 0 || inactiveMovies.length > 0) && (
      <div className="flex items-center justify-between flex-wrap gap-2.5 bg-ts-low border border-ts-border rounded-md p-3 px-4">
        <div className="flex items-center space-x-2 text-xs sm:text-sm text-ts-text font-semibold flex-wrap gap-y-1">
          <div className="flex items-center space-x-1.5 flex-shrink-0">
            <Film className="w-4 h-4 text-ts-gold" />
            <span>{activeMovies.length} Movies</span>
          </div>
          <span className="text-ts-muted text-xs font-normal tabular-nums">
            ({mustSeeCount} Must See · {includedCount} Included · {excludedCount} Excluded)
          </span>
          {inactiveMovies.length > 0 && (
            <button
              type="button"
              onClick={scrollToInactive}
              title="Jump to hidden movies"
              className={`text-xs text-ts-outline hover:text-ts-gold font-normal tabular-nums transition-colors cursor-pointer ${
                inactiveBarPulse ? "animate-hidden-count-flash" : ""
              }`}
            >
              · <span className="hover:underline underline-offset-2">{inactiveMovies.length} hidden</span>
            </button>
          )}
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-y-1.5 flex-shrink-0">
          {/* Integrated Header Pill */}
          {renderedProgress && renderedProgress.isOpen && renderedProgress.status === "running" && (
            <div
              className={`flex items-center space-x-1.5 px-2.5 py-1.5 mr-1 sm:mr-1.5 rounded-sm bg-ts-low border border-ts-border text-ts-text text-xs flex-shrink-0 ${
                isFadingOut ? "animate-badge-out pointer-events-none" : "animate-badge-in"
              }`}
              title={
                renderedProgress.currentTitle
                  ? `Loading ratings (${renderedProgress.current}/${renderedProgress.total}): ${renderedProgress.currentTitle}`
                  : `Loading ratings (${renderedProgress.current}/${renderedProgress.total})`
              }
            >
              <Loader2 className="w-3.5 h-3.5 text-ts-gold animate-spin flex-shrink-0" />
              <span className="font-medium whitespace-nowrap">
                Loading ratings
              </span>
              {onCancelMetadata && (
                <button
                  onClick={onCancelMetadata}
                  className="p-0.5 hover:bg-ts-high rounded-sm text-ts-muted hover:text-ts-text transition-colors"
                  title="Stop fetching ratings"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {renderedProgress && renderedProgress.isOpen && renderedProgress.status === "complete" && renderedProgress.total > 0 && (
            <div
              className={`flex items-center space-x-1.5 px-2.5 py-1.5 mr-1 sm:mr-1.5 rounded-sm bg-ts-low border border-ts-success/40 text-ts-text text-xs flex-shrink-0 ${
                isFadingOut ? "animate-badge-out pointer-events-none" : "animate-badge-in"
              }`}
            >
              <Check className="w-3.5 h-3.5 text-ts-success flex-shrink-0 stroke-[2.25]" />
              <span className="font-medium whitespace-nowrap">Ratings up to date</span>
            </div>
          )}

          {onRefreshShowtimes && (
            <button
              onClick={onRefreshShowtimes}
              className="bg-ts-card hover:bg-ts-high border border-ts-border text-ts-text text-xs font-semibold px-3 py-1.5 rounded flex items-center space-x-1.5 transition-colors flex-shrink-0"
              title="Force reload showtimes from AMC"
            >
              <RotateCw className="w-3.5 h-3.5 text-[#ADC6FF]" />
              <span>Refresh Showtimes</span>
            </button>
          )}

          {activeMovies.length > 0 && (
              <>
                <button
                    onClick={onIncludeAll}
                    className="bg-ts-card hover:bg-ts-high border border-ts-border text-ts-text text-xs font-semibold px-3 py-1.5 rounded flex items-center space-x-1.5 transition-colors flex-shrink-0"
                    title="Include all active movies for this date"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#ADC6FF]"/>
                  <span>Include All</span>
                </button>
                <button
                    onClick={onExcludeAll}
                    className="bg-ts-card hover:bg-ts-high border border-ts-border hover:border-ts-error/60 text-ts-muted hover:text-ts-text text-xs font-semibold px-3 py-1.5 rounded flex items-center space-x-1.5 transition-colors flex-shrink-0"
                    title="Exclude all active movies for this date"
                >
                  <Ban className="w-3.5 h-3.5 text-ts-error"/>
                  <span>Exclude All</span>
                </button>
              </>
          )}
        </div>
      </div>
      )}

      {/* Active Movies List (swaps out cleanly on date/theater change) */}
      <div ref={moviesListRef} className="space-y-4">
      <div
        key={displayedMoviesState.key}
      >
        {activeMovies.length === 0 && inactiveMovies.length === 0 ? (
          <div className="flex items-center justify-center py-20 px-6">
            <div
              role="status"
              aria-live="polite"
              className="max-w-md w-full flex flex-col items-center text-center gap-3"
            >
              <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
                  No showtimes available yet
                </h3>
                <p className="text-xs text-ts-muted leading-relaxed text-pretty">
                  Theaters usually post the week&apos;s schedule on Tuesday or Wednesday afternoon. Try another date, or check AMC directly.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {onRefreshShowtimes && (
                  <button
                    onClick={onRefreshShowtimes}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Refresh Showtimes</span>
                  </button>
                )}
                {safeHttpUrl(showtimesUrl) && (
                  <a
                    href={safeHttpUrl(showtimesUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded border border-ts-border bg-ts-card hover:bg-ts-high hover:border-ts-outline text-[#ADC6FF] font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                  >
                    <span>View on AMCTheatres.com</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        ) : activeMovies.length === 0 && !Object.values(departingCards).some((d) => d.from === "active") ? (
          <div className="flex items-center justify-center py-12 px-6">
            <div className="max-w-md w-full flex flex-col items-center text-center gap-2.5">
              <div className="w-10 h-10 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
                <EyeOff className="w-4 h-4" />
              </div>
              <p className="text-xs text-ts-muted leading-relaxed text-pretty">
                Every movie on this date is marked as Watched or Won&apos;t Watch. Expand the hidden list below to restore any movie.
              </p>
            </div>
          </div>
        ) : (
          mergeWithDeparting(sortedActive || [], "active").map(({ movie: m, departing, collapsing }) => {
            const isCollapsing = departing && collapsing;
            const isRestored = !departing && restoredTitle === m.title;
            return (
              <div
                key={m.title}
                onTransitionEnd={(e) => departing && handleCollapseTransitionEnd(m.title, e)}
                className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                  isCollapsing
                    ? "grid-rows-[0fr] opacity-0 pointer-events-none"
                    : "grid-rows-[1fr] opacity-100"
                } ${
                  activeMenuTitle === m.title || activeScreeningDropdown?.title === m.title
                    ? "relative z-40"
                    : "relative"
                }`}
              >
                <div className={departing ? "overflow-hidden" : "min-h-0"}>
                  <div className={`pb-2.5 ${isRestored ? "rounded-md" : ""}`}>
                    <div className={isRestored ? "animate-card-restored" : ""}>
                      <MovieCard
                        movie={m}
                        pinnedShowing={pinnedShowing}
                        onStatusChange={(st) => onMovieStatusChange(m.title, st)}
                        onFormatToggle={(fmt) => onFormatToggle(m.title, fmt)}
                        onUserStatusChange={(st) =>
                          handleUserStatusChange(m.title, m.user_status, st)
                        }
                        onPinShowing={onPinShowing}
                        onUnpinShowing={onUnpinShowing}
                        onSelectAnchor={onSelectAnchor}
                        isMenuOpen={activeMenuTitle === m.title}
                        onToggleMenu={() =>
                          setActiveMenuTitle(activeMenuTitle === m.title ? null : m.title)
                        }
                        onCloseMenu={() => setActiveMenuTitle(null)}
                        openScreeningDropdownKey={
                          activeScreeningDropdown?.title === m.title
                            ? activeScreeningDropdown.key
                            : null
                        }
                        onToggleScreeningDropdown={(key) =>
                          setActiveScreeningDropdown((prev) =>
                            prev?.title === m.title && prev?.key === key
                              ? null
                              : { title: m.title, key }
                          )
                        }
                        onCloseScreeningDropdown={() =>
                          setActiveScreeningDropdown((prev) =>
                            prev?.title === m.title ? null : prev
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Prominent, Left-Grouped Bottom Inactive Section */}
      {isInactiveSectionRendered && (
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            isInactiveSectionOpen
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className={isInactiveSectionSettled ? "min-h-0" : "min-h-0 overflow-hidden"}>
            <div className="pt-2">
          <div
            ref={inactiveBarRef}
            className={`bg-ts-low border border-ts-border rounded-md transition-colors scroll-mt-4 ${
              inactiveBarPulse ? "animate-hidden-bar-pulse" : ""
            }`}
          >
            <button
              type="button"
              onClick={() => {
                const willExpand = !inactiveExpanded;
                setInactiveExpanded(willExpand);
                if (inactiveScrollTimerRef.current) {
                  clearTimeout(inactiveScrollTimerRef.current);
                  inactiveScrollTimerRef.current = null;
                }
                if (willExpand) {
                  inactiveScrollTimerRef.current = setTimeout(() => {
                    inactiveScrollTimerRef.current = null;
                    inactiveBarRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }, 160);
                }
              }}
              aria-expanded={inactiveExpanded}
              className="flex items-center space-x-2 text-xs sm:text-sm text-ts-text font-semibold w-full text-left flex-wrap gap-y-1 p-3 px-4 group cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold focus-visible:ring-inset"
            >
              <div className="flex items-center space-x-1.5 flex-shrink-0">
                <ChevronRight
                  className={`w-4 h-4 text-ts-gold flex-shrink-0 transition-transform duration-150 ease-out ${
                    inactiveExpanded ? "rotate-90" : ""
                  }`}
                />
                <EyeOff className="w-4 h-4 text-ts-muted flex-shrink-0" />
                <span className="group-hover:text-ts-gold transition-colors">
                  {displayInactiveCounts.total} Hidden {displayInactiveCounts.total === 1 ? "Movie" : "Movies"}
                </span>
              </div>
              <span className="text-ts-muted text-xs font-normal tabular-nums">
                ({[
                  displayInactiveCounts.seen > 0 ? `${displayInactiveCounts.seen} Watched` : null,
                  displayInactiveCounts.wontWatch > 0 ? `${displayInactiveCounts.wontWatch} Won't Watch` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")})
              </span>
            </button>

            {isInactiveRendered && (
              <div
                className={`grid transition-[grid-template-rows,opacity,transform] duration-150 ease-out ${
                  isInactiveAnimating && inactiveExpanded
                    ? "grid-rows-[1fr] opacity-100 translate-y-0"
                    : "grid-rows-[0fr] opacity-0 -translate-y-1 pointer-events-none"
                }`}
              >
                <div className={`min-h-0 ${isInactiveFullyOpen ? "overflow-visible" : "overflow-hidden"}`}>
                  <div className="px-4 pb-3">
                    <div className="space-y-4 pt-3 border-t border-ts-border">
                {/* Watched Movies Subheader & Cards */}
                {sortedSeen.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center space-x-2 text-xs font-semibold text-ts-text pb-1.5 border-b border-ts-border">
                      <Eye className="w-3.5 h-3.5 text-ts-gold flex-shrink-0" />
                      <span>Watched Movies</span>
                      <span className="text-ts-muted text-[11px] font-normal tabular-nums">({sortedSeen.length})</span>
                    </div>
                    <div>
                      {mergeWithDeparting(sortedSeen || [], "seen").map(({ movie: m, departing, collapsing }) => {
                        const isCollapsing = departing && collapsing;
                        const isEntering = !departing && restoredTitle === m.title;
                        return (
                          <div
                            key={m.title}
                            onTransitionEnd={(e) => departing && handleCollapseTransitionEnd(m.title, e)}
                            className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                              isCollapsing
                                ? "grid-rows-[0fr] opacity-0 pointer-events-none"
                                : "grid-rows-[1fr] opacity-100"
                            } ${
                              activeMenuTitle === m.title || activeScreeningDropdown?.title === m.title
                                ? "relative z-40"
                                : "relative"
                            }`}
                          >
                            <div className={departing ? "overflow-hidden" : "min-h-0"}>
                              <div className="pb-2.5">
                                <div className={isEntering ? "animate-card-restored" : ""}>
                                  <MovieCard
                                  movie={m}
                                  hideStatusBadge
                                  pinnedShowing={pinnedShowing}
                                  onStatusChange={(st) => onMovieStatusChange(m.title, st)}
                                  onFormatToggle={(fmt) => onFormatToggle(m.title, fmt)}
                                  onUserStatusChange={(st) =>
                                    handleUserStatusChange(m.title, m.user_status, st)
                                  }
                                  onPinShowing={onPinShowing}
                                  onUnpinShowing={onUnpinShowing}
                                  onSelectAnchor={onSelectAnchor}
                                  isMenuOpen={activeMenuTitle === m.title}
                                  onToggleMenu={() =>
                                    setActiveMenuTitle(activeMenuTitle === m.title ? null : m.title)
                                  }
                                  onCloseMenu={() => setActiveMenuTitle(null)}
                                  openScreeningDropdownKey={
                                    activeScreeningDropdown?.title === m.title
                                      ? activeScreeningDropdown.key
                                      : null
                                  }
                                  onToggleScreeningDropdown={(key) =>
                                    setActiveScreeningDropdown((prev) =>
                                      prev?.title === m.title && prev?.key === key
                                        ? null
                                        : { title: m.title, key }
                                    )
                                  }
                                    onCloseScreeningDropdown={() =>
                          setActiveScreeningDropdown((prev) =>
                            prev?.title === m.title ? null : prev
                          )
                        }
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Won't Watch Subheader & Cards */}
                {sortedWontWatch.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center space-x-2 text-xs font-semibold text-ts-text pb-1.5 border-b border-ts-border">
                      <span className="w-3.5 h-3.5 flex items-center justify-center flex-shrink-0">
                        <Ban className="w-3 h-3 text-ts-gold" />
                      </span>
                      <span>Won't Watch</span>
                      <span className="text-ts-muted text-[11px] font-normal tabular-nums">({sortedWontWatch.length})</span>
                    </div>
                    <div>
                      {mergeWithDeparting(sortedWontWatch || [], "wont_watch").map(({ movie: m, departing, collapsing }) => {
                        const isCollapsing = departing && collapsing;
                        const isEntering = !departing && restoredTitle === m.title;
                        return (
                          <div
                            key={m.title}
                            onTransitionEnd={(e) => departing && handleCollapseTransitionEnd(m.title, e)}
                            className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                              isCollapsing
                                ? "grid-rows-[0fr] opacity-0 pointer-events-none"
                                : "grid-rows-[1fr] opacity-100"
                            } ${
                              activeMenuTitle === m.title || activeScreeningDropdown?.title === m.title
                                ? "relative z-40"
                                : "relative"
                            }`}
                          >
                            <div className={departing ? "overflow-hidden" : "min-h-0"}>
                              <div className="pb-2.5">
                                <div className={isEntering ? "animate-card-restored" : ""}>
                                  <MovieCard
                                  movie={m}
                                  hideStatusBadge
                                  pinnedShowing={pinnedShowing}
                                  onStatusChange={(st) => onMovieStatusChange(m.title, st)}
                                  onFormatToggle={(fmt) => onFormatToggle(m.title, fmt)}
                                  onUserStatusChange={(st) =>
                                    handleUserStatusChange(m.title, m.user_status, st)
                                  }
                                  onPinShowing={onPinShowing}
                                  onUnpinShowing={onUnpinShowing}
                                  onSelectAnchor={onSelectAnchor}
                                  isMenuOpen={activeMenuTitle === m.title}
                                  onToggleMenu={() =>
                                    setActiveMenuTitle(activeMenuTitle === m.title ? null : m.title)
                                  }
                                  onCloseMenu={() => setActiveMenuTitle(null)}
                                  openScreeningDropdownKey={
                                    activeScreeningDropdown?.title === m.title
                                      ? activeScreeningDropdown.key
                                      : null
                                  }
                                  onToggleScreeningDropdown={(key) =>
                                    setActiveScreeningDropdown((prev) =>
                                      prev?.title === m.title && prev?.key === key
                                        ? null
                                        : { title: m.title, key }
                                    )
                                  }
                                    onCloseScreeningDropdown={() =>
                          setActiveScreeningDropdown((prev) =>
                            prev?.title === m.title ? null : prev
                          )
                        }
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
});
