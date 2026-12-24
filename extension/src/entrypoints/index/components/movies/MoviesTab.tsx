import { MovieDayStatus, UserMovieStatus } from '../../../../shared/types/movie';
import { useClickOutside } from "../../hooks/useClickOutside";
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import { AlertTriangle, Ban, Calendar, Check, CheckCircle2, ChevronDown, ChevronRight, Clock, ExternalLink, Eye, EyeOff, Film, Info, Loader2, MapPin, RotateCw, Sparkles, X } from "lucide-react";
import { MetadataErrorState, MetadataProgressState, Movie, PinnedShowing, QueueWaitingState, ShowingItem } from "../../types/api";
import { formatFriendlyDate, formatTimestampTime } from "../../../../shared/utils/time";
import { MovieCard } from "./MovieCard";
import { QueueAnimation } from "./QueueAnimation";
import { useInactiveMoviesTransition } from "./useInactiveMoviesTransition";
import { QuickStartCard } from "../common/QuickStartGuide";
import { useOptionalSettings } from "../../context/SettingsContext";
import { getStorageItem, setStorageItem, STORAGE_KEYS } from "../../../../shared/utils/storage";
import { safeHttpUrl } from "../../../../shared/utils/url";

interface MoviesTabProps {
  movies: Movie[];
  isLoading?: boolean;
  isCheckingCache?: boolean;
  loadError?: string | null;
  queueState?: QueueWaitingState | null;
  selectedDate?: string;
  selectedTheaterId?: string;
  theaterName?: string;
  showtimesUrl?: string;
  lastFetchedAt?: number | null;
  metadataProgress?: MetadataProgressState;
  metadataError?: MetadataErrorState | null;
  onDismissMetadataError?: () => void;
  onRetryMetadata?: () => void;
  onCancelLoading?: () => void;
  onFocusQueueTab?: () => void;
  onRetryQueueTab?: () => void;
  onCancelMetadata?: () => void;
  pinnedShowing?: PinnedShowing | null;
  onOpenTheaterModal?: () => void;
  onOpenSettings?: () => void;
  onMovieStatusChange: (title: string, status: MovieDayStatus) => void;
  onFormatToggle: (title: string, fmt: string) => void;
  onUserStatusChange: (title: string, st: UserMovieStatus) => void;
  onPinShowing?: (movie: Movie, formatName: string, showing: ShowingItem) => void;
  onUnpinShowing?: (title: string) => void;
  onIncludeAll: () => void;
  onExcludeAll: () => void;
  onRefreshShowtimes?: () => void;
  showQuickStart?: boolean;
  isInitializing?: boolean;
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
  isCheckingCache = false,
  loadError = null,
  queueState = null,
  selectedDate = "",
  selectedTheaterId = "",
  theaterName = "",
  showtimesUrl = "",
  lastFetchedAt = null,
  metadataProgress,
  metadataError = null,
  onDismissMetadataError,
  onRetryMetadata,
  onCancelLoading,
  onFocusQueueTab,
  onRetryQueueTab,
  onCancelMetadata,
  pinnedShowing = null,
  onOpenTheaterModal,
  onOpenSettings,
  onMovieStatusChange,
  onFormatToggle,
  onUserStatusChange,
  onPinShowing,
  onUnpinShowing,
  onIncludeAll,
  onExcludeAll,
  onRefreshShowtimes,
  showQuickStart = false,
  isInitializing = false,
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

  const [renderedProgress, setRenderedProgress] = useState(metadataProgress);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [activeMenuTitle, setActiveMenuTitle] = useState<string | null>(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [activeScreeningDropdown, setActiveScreeningDropdown] = useState<{
    title: string;
    key: string;
  } | null>(null);
  const safeShowtimesUrl = useMemo(() => safeHttpUrl(showtimesUrl), [showtimesUrl]);
  const lastFetchedLabel = useMemo(
    () => (typeof lastFetchedAt === "number" ? formatTimestampTime(lastFetchedAt) : ""),
    [lastFetchedAt]
  );

  // Close header overflow menu on outside click or Escape
  useClickOutside({
    onClose: () => setHeaderMenuOpen(false),
    enabled: headerMenuOpen,
    ignoreSelector: "[data-movies-header-menu]",
  });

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
      ? `[data-screening-menu="${
          typeof CSS !== "undefined" && typeof CSS.escape === "function"
            ? CSS.escape(activeScreeningDropdown.key)
            : activeScreeningDropdown.key.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
        }"]`
      : undefined,
  });

  // Swap-out / fade-in animation control matching SchedulesTab
  const contextKey = `${selectedTheaterId ?? ""}:${selectedDate ?? ""}`;

  useEffect(() => {
    setHeaderMenuOpen(false);
  }, [contextKey, isLoading, loadError]);
  const moviesListRef = useRef<HTMLDivElement>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cascadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeAnimRef = useRef<Animation | null>(null);
  const pendingEnterRef = useRef(false);
  const hasInitialAnimatedRef = useRef(false);
  const prevLoadingRef = useRef(isLoading);
  const latestMoviesRef = useRef({ movies, key: contextKey });
  latestMoviesRef.current = { movies, key: contextKey };

  const [shouldCascade, setShouldCascade] = useState(false);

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
      if (cascadeTimerRef.current) {
        clearTimeout(cascadeTimerRef.current);
        cascadeTimerRef.current = null;
      }
      activeAnimRef.current?.cancel();
      activeAnimRef.current = null;
    };
  }, []);

  const triggerWaterfall = () => {
    if (cascadeTimerRef.current) {
      clearTimeout(cascadeTimerRef.current);
    }
    setShouldCascade(true);
    cascadeTimerRef.current = setTimeout(() => {
      cascadeTimerRef.current = null;
      setShouldCascade(false);
    }, 560);
  };

  useLayoutEffect(() => {
    const justFinishedLoading = prevLoadingRef.current && !isLoading;
    const initialLoad = !hasInitialAnimatedRef.current && !isLoading && movies.length > 0;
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
      if ((justFinishedLoading || initialLoad) && isVisible && movies.length > 0) {
        hasInitialAnimatedRef.current = true;
        activeAnimRef.current?.cancel();
        activeAnimRef.current = null;
        triggerWaterfall();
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

    activeAnimRef.current?.cancel();
    activeAnimRef.current = null;

    if (displayedMoviesState.movies.length > 0) {
      hasInitialAnimatedRef.current = true;
      triggerWaterfall();
    }
  }, [displayedMoviesState.key, displayedMoviesState.movies.length]);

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

  const {
    inactiveExpanded,
    setInactiveExpanded,
    isInactiveRendered,
    isInactiveAnimating,
    isInactiveFullyOpen,
    isInactiveSectionRendered,
    isInactiveSectionOpen,
    isInactiveSectionSettled,
    hasInactive,
    hasDepartingActive,
    displayInactiveCounts,
    restoredTitle,
    inactiveBarPulse,
    inactiveBarRef,
    inactiveScrollTimerRef,
    scrollToInactive,
    handleCollapseTransitionEnd,
    handleUserStatusChange,
    mergeWithDeparting,
  } = useInactiveMoviesTransition({
    contextKey,
    sortedActive,
    sortedSeen,
    sortedWontWatch,
    inactiveCount: inactiveMovies.length,
    onUserStatusChange,
    onClearActiveMenu: () => setActiveMenuTitle(null),
  });

  if (isInitializing && !selectedTheaterId) {
    return null;
  }

  if (showQuickStart && (!selectedTheaterId || !selectedDate)) {
    return (
      <QuickStartCard
        selectedTheaterId={selectedTheaterId}
      />
    );
  }

  if (!selectedTheaterId) {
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

  if (!selectedDate) {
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

  if (queueState) {
    if (queueState.phase === "clearing" && !queueState.escalated) {
      return (
        <div className="space-y-4 animate-fade-in">
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 bg-ts-low border border-ts-border rounded-md p-3 px-4"
          >
            <div className="flex items-center space-x-3 min-w-0 flex-1">
              <QueueAnimation size="sm" />
              <div className="leading-tight min-w-0">
                <span className="text-xs sm:text-sm font-semibold text-ts-text block truncate">
                  Waiting for AMC...
                </span>
                <span className="text-[11px] text-ts-muted block mt-0.5 truncate">
                  You&apos;re in AMC&apos;s queue — opened a background tab and showtimes will load automatically in a moment.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {onFocusQueueTab && (
                <button
                  type="button"
                  onClick={onFocusQueueTab}
                  className="px-2.5 py-1 rounded bg-ts-card hover:bg-ts-high border border-ts-border text-xs text-ts-text font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>View AMC Tab</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
              {onCancelLoading && (
                <button
                  type="button"
                  onClick={onCancelLoading}
                  className="px-2.5 py-1 rounded bg-ts-card hover:bg-ts-high border border-ts-border text-xs text-ts-muted hover:text-ts-text font-medium inline-flex items-center gap-1.5 transition-colors"
                  title="Cancel waiting room check"
                >
                  <X className="w-3.5 h-3.5 text-ts-error" />
                  <span>Cancel</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <MovieCardSkeleton key={i} delayMs={i * 140} />
            ))}
          </div>
        </div>
      );
    }

    if (queueState.phase === "clearing" && queueState.escalated) {
      return (
        <div className="flex items-center justify-center py-20 px-6">
          <div
            role="status"
            aria-live="polite"
            className="max-w-md w-full flex flex-col items-center text-center gap-3"
          >
            <div className="px-2 py-1.5 rounded-md bg-ts-warning/15 border border-ts-warning/40 flex items-center justify-center">
              <QueueAnimation size="md" />
            </div>
            <div className="flex flex-col gap-1">
              <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
                AMC&apos;s waiting room needs a quick check
              </h3>
              <p className="text-xs text-ts-muted leading-relaxed text-pretty">
                The waiting room is taking longer than usual or showing a quick verification check. Switch to the tab to complete it and Matineer will automatically close it and load your showtimes.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {onFocusQueueTab && (
                <button
                  type="button"
                  onClick={onFocusQueueTab}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                >
                  <span>Switch to AMC Waiting Room</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
              {onCancelLoading && (
                <button
                  type="button"
                  onClick={onCancelLoading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded border border-ts-border bg-ts-card hover:bg-ts-high text-ts-muted hover:text-ts-text font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                >
                  <span>Cancel</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    const manualDescription =
      queueState.reason === "closed"
        ? "The AMC waiting-room tab was closed before it finished loading. Reopen it to complete the check and Matineer will close it automatically once you're through."
        : queueState.reason === "abandoned"
        ? "Matineer stopped watching the AMC tab after it navigated away. Open the waiting room again to finish loading showtimes."
        : queueState.reason === "bot_challenge"
        ? "AMC asked for a quick browser verification check before returning showtimes. Open AMC to complete it and Matineer will automatically close the tab and resume."
        : "AMC's waiting room is still active. Open the waiting room tab to complete the check and Matineer will automatically close it and load your showtimes.";

    return (
      <div className="flex items-center justify-center py-20 px-6">
        <div
          role="alert"
          aria-live="polite"
          className="max-w-md w-full flex flex-col items-center text-center gap-3"
        >
          <div className="w-12 h-12 rounded-full bg-ts-warning/15 border border-ts-warning/40 flex items-center justify-center text-ts-warning">
            <Clock className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
              AMC waiting room check required
            </h3>
            <p className="text-xs text-ts-muted leading-relaxed text-pretty">
              {manualDescription}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onRetryQueueTab && (
              <button
                type="button"
                onClick={onRetryQueueTab}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
              >
                <span>Open AMC Waiting Room</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
            {onRefreshShowtimes && (
              <button
                type="button"
                onClick={onRefreshShowtimes}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded border border-ts-border bg-ts-card hover:bg-ts-high text-ts-text font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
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

  if (!loadError && !queueState && !isLoading && isCheckingCache && movies.length === 0) {
    return null;
  }

  if (!loadError && isLoading) {
    return (
      <MoviesTabSkeleton
        selectedDate={selectedDate}
        theaterName={theaterName}
        onCancel={onCancelLoading}
      />
    );
  }

  if (loadError) {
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
            {safeShowtimesUrl && (
              <a
                href={safeShowtimesUrl}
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

  const renderMovieItem = (
    { movie: m, departing, collapsing }: { movie: Movie; departing: boolean; collapsing: boolean },
    hideStatusBadge = false,
    cascadeIndex?: number
  ) => {
    const isCollapsing = departing && collapsing;
    const isHighlighted = !departing && restoredTitle === m.title;
    const applyCascade = shouldCascade && !departing && !hideStatusBadge && cascadeIndex !== undefined;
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
          <div className={`pb-2.5 ${!hideStatusBadge && isHighlighted ? "rounded-md" : ""}`}>
            <div
              className={
                isHighlighted
                  ? "animate-card-restored"
                  : applyCascade
                  ? "animate-card-cascade"
                  : ""
              }
              style={
                !isHighlighted && applyCascade
                  ? {
                      animationDelay: `${Math.min(cascadeIndex * 35, 245)}ms`,
                    }
                  : undefined
              }
            >
              <MovieCard
                movie={m}
                hideStatusBadge={hideStatusBadge}
                pinnedShowing={pinnedShowing}
                onStatusChange={(st) => onMovieStatusChange(m.title, st)}
                onFormatToggle={(fmt) => onFormatToggle(m.title, fmt)}
                onUserStatusChange={(st) =>
                  handleUserStatusChange(m.title, m.user_status, st)
                }
                onPinShowing={onPinShowing}
                onUnpinShowing={onUnpinShowing}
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
  };

  return (
    <div className="space-y-4">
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

          {activeMovies.length > 0 && (
            <div className="inline-flex items-center rounded border border-ts-border bg-ts-card overflow-hidden flex-shrink-0">
              <button
                onClick={onIncludeAll}
                className="hover:bg-ts-high text-ts-text text-xs font-semibold px-2.5 py-1.5 flex items-center space-x-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ts-gold"
                title="Include all active movies for this date"
                aria-label="Include all active movies"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#ADC6FF]" />
                <span>Include All</span>
              </button>
              <button
                onClick={onExcludeAll}
                className="border-l border-ts-border hover:bg-ts-high text-ts-text text-xs font-semibold px-2.5 py-1.5 flex items-center space-x-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ts-gold"
                title="Exclude all active movies for this date"
                aria-label="Exclude all active movies"
              >
                <Ban className="w-3.5 h-3.5 text-ts-error" />
                <span>Exclude All</span>
              </button>
            </div>
          )}

          {(onRefreshShowtimes || safeShowtimesUrl) && (
            <div className="relative flex-shrink-0" data-movies-header-menu>
              <button
                type="button"
                onClick={() => setHeaderMenuOpen((open) => !open)}
                className="bg-ts-card hover:bg-ts-high border border-ts-border text-ts-text text-xs font-semibold px-2.5 py-1.5 rounded flex items-center space-x-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                title="More actions"
                aria-label="More actions"
                aria-haspopup="menu"
                aria-expanded={headerMenuOpen}
              >
                <span>More</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-ts-muted transition-transform ${
                    headerMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {headerMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1.5 w-52 bg-ts-high border border-ts-border rounded-md shadow-xl z-50 py-1"
                >
                  {onRefreshShowtimes && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onRefreshShowtimes();
                      }}
                      className="w-full px-3 py-2 text-left text-xs text-ts-text hover:bg-ts-card flex items-start space-x-2.5 transition-colors"
                    >
                      <RotateCw className="w-3.5 h-3.5 text-[#ADC6FF] flex-shrink-0 mt-0.5" />
                      <div className="flex flex-col min-w-0">
                        <span>Refresh Showtimes</span>
                        {lastFetchedLabel && (
                          <span className="text-[11px] font-normal text-ts-muted leading-tight mt-0.5 tabular-nums">
                            Last fetched {lastFetchedLabel}
                          </span>
                        )}
                      </div>
                    </button>
                  )}
                  {safeShowtimesUrl && (
                    <a
                      href={safeShowtimesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      onClick={() => setHeaderMenuOpen(false)}
                      className="w-full px-3 py-2 text-left text-xs text-ts-text hover:bg-ts-card flex items-center space-x-2.5 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#ADC6FF] flex-shrink-0" />
                      <span>Open on AMCTheatres.com</span>
                    </a>
                  )}
                </div>
              )}
            </div>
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
                {safeShowtimesUrl && (
                  <a
                    href={safeShowtimesUrl}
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
        ) : activeMovies.length === 0 && !hasDepartingActive ? (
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
          mergeWithDeparting(sortedActive || [], "active").map((entry, idx) =>
            renderMovieItem(entry, false, idx)
          )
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
                      <p className="text-[11px] text-ts-muted/70">
                        Hidden movies are excluded from schedules. Use a movie&apos;s{" "}
                        <span className="font-semibold text-ts-muted">⋮</span> menu to restore it to
                        the main list.
                      </p>
                {/* Watched Movies Subheader & Cards */}
                {sortedSeen.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center space-x-2 text-xs font-semibold text-ts-text pb-1.5 border-b border-ts-border">
                      <Eye className="w-3.5 h-3.5 text-ts-gold flex-shrink-0" />
                      <span>Watched Movies</span>
                      <span className="text-ts-muted text-[11px] font-normal tabular-nums">({sortedSeen.length})</span>
                    </div>
                    <div>
                      {mergeWithDeparting(sortedSeen || [], "seen").map((entry) =>
                        renderMovieItem(entry, true)
                      )}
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
                      {mergeWithDeparting(sortedWontWatch || [], "wont_watch").map((entry) =>
                        renderMovieItem(entry, true)
                      )}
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
