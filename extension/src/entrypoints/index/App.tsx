import React, { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { AlertTriangle, Bookmark, Download, Film, HelpCircle, ListOrdered, Loader2, Settings, Info, X } from "lucide-react";
import { fetchTheaters, fetchRemoteStatus, triggerExtensionUpdate } from "./api/client";
import type { RemoteStatusResponse } from "../../shared/types/schemas";
import { HeaderBanner } from "./components/layout/HeaderBanner";
import { Sidebar } from "./components/layout/Sidebar";
import { SettingsModal, SettingsTab } from "./components/common/SettingsModal";
import { AboutModal } from "./components/common/AboutModal";
import { QuickStartModal } from "./components/common/QuickStartGuide";
import { WhatsNewModal } from "./components/common/WhatsNewModal";
import { SavedSchedulesModal } from "./components/common/SavedSchedulesModal";
import { DebugStatesPane } from "./components/common/DebugStatesPane";
import { MoviesTab } from "./components/movies/MoviesTab";
import { SchedulesTab } from "./components/schedules/SchedulesTab";
import { Schedule, Theater } from "./types/api";
import { useShowtimes, useMoviePreferences, useScheduleSolver, useCurrentDate, useSavedSchedules } from "./hooks";
import { ENABLE_DEBUG_PANE, useDebugOverrides } from "./hooks/useDebugOverrides";
import { MarathonConfigProvider } from "./context/MarathonConfigContext";
import { SettingsProvider, useSettings } from "./context/SettingsContext";
import { UserMovieStatus, MovieDayStatus } from "../../shared/types/movie";
import {
  getStorageItem,
  setStorageItem,
  STORAGE_KEYS,
} from "../../shared/utils/storage";
import { resolveTheaterId } from "../../shared/utils/theaterAliases";

const AMC_HOST_ORIGIN = "https://www.amctheatres.com";

interface ScheduleCountPillProps {
  count: number;
  isActive: boolean;
  holdWhenZero?: boolean;
}

const ScheduleCountPill: React.FC<ScheduleCountPillProps> = ({
  count,
  isActive,
  holdWhenZero = false,
}) => {
  const prevCountRef = useRef(count);
  const rollSeqRef = useRef(0);
  const [displayCount, setDisplayCount] = useState(count);
  const [roll, setRoll] = useState<{
    dir: "inc" | "dec";
    from: number;
    seq: number;
  } | null>(null);

  useEffect(() => {
    const prev = prevCountRef.current;
    if (count === 0 && holdWhenZero) {
      // Keep the last non-zero count visible while switching/solving dates.
      return;
    }
    prevCountRef.current = count;
    if (count === prev) return;

    if (count === 0) {
      // Keep last non-zero count visible while the pill collapses left.
      setRoll(null);
      return;
    }

    if (prev === 0) {
      setDisplayCount(count);
      setRoll(null);
      return;
    }

    rollSeqRef.current += 1;
    setDisplayCount(count);
    setRoll({
      dir: count > prev ? "inc" : "dec",
      from: prev,
      seq: rollSeqRef.current,
    });
  }, [count, holdWhenZero]);

  const isVisible = count > 0 || (holdWhenZero && displayCount > 0);

  return (
    <span
      aria-hidden={!isVisible}
      className={`inline-flex items-center justify-center h-4 rounded-sm font-mono text-[11px] leading-none tabular-nums overflow-hidden whitespace-nowrap transition-[max-width,min-width,padding,margin,opacity] duration-200 ease-out ${
        isActive
          ? "bg-ts-onGold/15 text-ts-onGold"
          : "bg-ts-highest text-ts-text"
      } ${
        isVisible
          ? "!ml-1.5 min-w-[1.5rem] max-w-[3.5rem] px-1.5 opacity-100"
          : "!ml-0 min-w-0 max-w-0 px-0 opacity-0 pointer-events-none"
      }`}
    >
      <span className="relative inline-flex items-center justify-center h-full w-full">
        {roll && (
          <span
            key={`out-${roll.seq}`}
            aria-hidden="true"
            onAnimationEnd={() =>
              setRoll((curr) => (curr && curr.seq === roll.seq ? null : curr))
            }
            className={`absolute inset-0 inline-flex items-center justify-center ${
              roll.dir === "inc"
                ? "animate-dial-out-left"
                : "animate-dial-out-right"
            }`}
          >
            {roll.from}
          </span>
        )}
        <span
          key={roll ? `in-${roll.seq}` : `static-${displayCount}`}
          className={`inline-flex items-center justify-center ${
            roll
              ? roll.dir === "inc"
                ? "animate-dial-in-right"
                : "animate-dial-in-left"
              : ""
          }`}
        >
          {displayCount}
        </span>
      </span>
    </span>
  );
};

const AppContent: React.FC = () => {
  const { settings } = useSettings();
  // Navigation
  const [activeTab, setActiveTab] = useState<"movies" | "schedules">("movies");
  const hasSwitchedTabRef = useRef(false);
  const prevTabRef = useRef(activeTab);
  if (prevTabRef.current !== activeTab) {
    hasSwitchedTabRef.current = true;
    prevTabRef.current = activeTab;
  }

  // Theaters & Dates
  const [theaters, setTheaters] = useState<Theater[]>([]);
  const [theaterId, setTheaterId] = useState<string>("");
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [isTheaterModalOpen, setIsTheaterModalOpen] = useState<boolean>(false);
  const [favoriteTheaterIds, setFavoriteTheaterIds] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const todayStr = useCurrentDate();

  // Settings modal & MDBList API Key
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>("scheduling");
  const [mdblistKeyInvalid, setMdblistKeyInvalid] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    getStorageItem<boolean>(STORAGE_KEYS.MDBLIST_KEY_INVALID, false).then((invalid) => {
      if (active) setMdblistKeyInvalid(invalid);
    });
    return () => {
      active = false;
    };
  }, []);

  const setKeyInvalidState = (invalid: boolean) => {
    setMdblistKeyInvalid(invalid);
    setStorageItem(STORAGE_KEYS.MDBLIST_KEY_INVALID, invalid).catch(() => {});
  };

  const openSettingsModal = useCallback((tab: SettingsTab = "scheduling") => {
    setSettingsInitialTab(tab);
    setIsSettingsModalOpen(true);
  }, []);

  const handleOpenTheaterModal = useCallback(() => {
    setIsTheaterModalOpen(true);
  }, []);

  const handleOpenIntegrationsSettings = useCallback(() => {
    openSettingsModal("integrations");
  }, [openSettingsModal]);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState<boolean>(false);
  const [isQuickStartModalOpen, setIsQuickStartModalOpen] = useState<boolean>(false);
  const [isSavedModalOpen, setIsSavedModalOpen] = useState<boolean>(false);
  const [isWhatsNewModalOpen, setIsWhatsNewModalOpen] = useState<boolean>(false);
  const [showQuickStart, setShowQuickStart] = useState<boolean>(false);

  // Saved Schedules
  const {
    savedSchedules,
    isScheduleSaved,
    handleToggleSaveSchedule,
    handleRemoveSavedSchedule,
  } = useSavedSchedules();

  // Remote status & version gate
  const [remoteStatus, setRemoteStatus] = useState<RemoteStatusResponse | null>(null);
  const [isStatusDismissed, setIsStatusDismissed] = useState<boolean>(false);
  const [isUpdatingExtension, setIsUpdatingExtension] = useState<boolean>(false);
  const [updateFeedback, setUpdateFeedback] = useState<string>("");

  const currentTheater = useMemo(() => {
    return theaters.find((t) => t.id === theaterId);
  }, [theaters, theaterId]);

  const buildAmcShowtimesUrl = useCallback(
    (targetTheaterId: string, targetDateStr?: string): string => {
      const resolvedId = resolveTheaterId(targetTheaterId);
      const targetTheater = theaters.find((t) => t.id === resolvedId);
      const baseUrl =
        targetTheater?.showtimes_url ||
        (targetTheater?.city_slug
          ? `${AMC_HOST_ORIGIN}/movie-theatres/${targetTheater.city_slug}/${targetTheater.id}/showtimes`
          : "");
      if (!baseUrl) return "";
      const cleanBase = baseUrl.split("?")[0] ?? baseUrl;
      return targetDateStr ? `${cleanBase}?date=${targetDateStr}` : cleanBase;
    },
    [theaters]
  );

  const targetShowtimesUrl = useMemo(() => {
    if (!theaterId || !selectedDate) return "";
    return buildAmcShowtimesUrl(theaterId, selectedDate);
  }, [theaterId, selectedDate, buildAmcShowtimesUrl]);

  // 1. Hook: Showtime fetching, caching, queue tab handling, and RT/IMDb live streaming
  const {
    movies,
    setMovies,
    showtimesUrl,
    lastFetchedAt,
    settledKey,
    isScraping,
    isCheckingCache,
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
  } = useShowtimes(
    theaterId,
    currentTheater?.name || "",
    selectedDate,
    targetShowtimesUrl,
    settings.mdblistApiKey,
    settings.showRatings,
    mdblistKeyInvalid,
    (reason) => {
      if (reason === "invalid_key") {
        setKeyInvalidState(true);
      }
    }
  );

  // 2. Hook: Movie preferences, format toggling, seen / won't watch, optimistic sync & pinning
  const {
    pinnedShowing,
    handlePinShowing,
    handleUnpinShowing,
    selectedMoviesCount,
    mustSeeTitles,
    handleMovieStatusChange,
    handleFormatToggle,
    handleUserStatusChange,
    handleExcludeAll,
    handleIncludeAll,
  } = useMoviePreferences(selectedDate, movies, setMovies);

  // 3. Hook: Schedule solver parameters, breaks, and solver execution
  const {
    marathonConfig,
    schedules,
    setSchedules,
    isSolving,
    isPendingSolve,
  } = useScheduleSolver({
    theaterId,
    selectedDate,
    movies,
    pinnedShowing,
  });

  // Enforce dark Theater Slate theme
  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.classList.remove("light");
  }, []);

  // Initial load: fetch theaters and load preferences asynchronously from chrome.storage
  useEffect(() => {
    Promise.all([
      getStorageItem<string>(STORAGE_KEYS.THEATER_ID, ""),
      getStorageItem<string[]>(STORAGE_KEYS.FAVORITE_THEATERS, []),
      getStorageItem<boolean>(STORAGE_KEYS.QUICK_START_SEEN, false),
      getStorageItem<boolean>(STORAGE_KEYS.WHATS_NEW_V2_SEEN, false),
      fetchTheaters(),
    ]).then(([savedTheaterId, savedFavorites, quickStartSeen, whatsNewV2Seen, th]) => {
      const catalogIds = new Set(th.map((t) => t.id));
      const candidateTheaterId = resolveTheaterId(savedTheaterId);
      const effectiveTheaterId =
        candidateTheaterId && catalogIds.has(candidateTheaterId)
          ? candidateTheaterId
          : savedTheaterId;

      if (!whatsNewV2Seen) {
        const isReturningUser =
          quickStartSeen || Boolean(effectiveTheaterId && catalogIds.has(effectiveTheaterId));
        if (isReturningUser) {
          setIsWhatsNewModalOpen(true);
        } else {
          setStorageItem(STORAGE_KEYS.WHATS_NEW_V2_SEEN, true).catch(() => {});
        }
      }

      if (effectiveTheaterId && effectiveTheaterId !== savedTheaterId) {
        setStorageItem(STORAGE_KEYS.THEATER_ID, effectiveTheaterId).catch(() => {});
      }

      const resolvedFavorites = Array.from(
        new Set(
          savedFavorites
            .map((id) => {
              const resolved = resolveTheaterId(id);
              return catalogIds.has(resolved) ? resolved : id;
            })
            .filter(Boolean)
        )
      );
      if (
        resolvedFavorites.length !== savedFavorites.length ||
        resolvedFavorites.some((id, idx) => id !== savedFavorites[idx])
      ) {
        setStorageItem(STORAGE_KEYS.FAVORITE_THEATERS, resolvedFavorites);
      }

      setTheaters(th);
      setFavoriteTheaterIds(resolvedFavorites);

      if (effectiveTheaterId && catalogIds.has(effectiveTheaterId)) {
        setTheaterId(effectiveTheaterId);
        setIsTheaterModalOpen(false);
        setShowQuickStart(false);
      } else {
        setIsTheaterModalOpen(false);
        setShowQuickStart(!quickStartSeen);
      }
    }).catch((err) => {
      console.error("Failed to load initial startup data:", err);
    }).finally(() => {
      setIsInitializing(false);
    });
  }, []);

  // Check remote status on startup, when theater/date changes, and when the tab regains focus
  useEffect(() => {
    const checkStatus = () => {
      fetchRemoteStatus(false)
        .then((st) => {
          if (st && st.is_outdated) {
            setRemoteStatus((prev) => {
              // If an update newly became available on the store, un-dismiss any prior maintenance notice
              if (st.update_available && !prev?.update_available) {
                setIsStatusDismissed(false);
              }
              return st;
            });
          } else {
            setRemoteStatus(null);
          }
        })
        .catch(() => {});
    };

    checkStatus();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkStatus();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [theaterId, selectedDate]);

  // Remember the last successfully loaded theater + date so Cancel restores it
  // (or returns to "Choose a date" when nothing was loaded yet).
  const lastLoadedContextRef = useRef<{ theaterId: string; dateStr: string } | null>(null);
  const currentContextKey = theaterId && selectedDate ? `${theaterId}|${selectedDate}` : "";
  const canViewSchedules = Boolean(currentContextKey);

  useEffect(() => {
    if (!canViewSchedules && activeTab === "schedules") {
      setActiveTab("movies");
    }
  }, [canViewSchedules, activeTab]);
  useEffect(() => {
    if (
      theaterId &&
      selectedDate &&
      settledKey === currentContextKey &&
      movies.length > 0 &&
      !isScraping &&
      !isCheckingCache &&
      !queueState &&
      !loadError
    ) {
      lastLoadedContextRef.current = { theaterId, dateStr: selectedDate };
    }
  }, [
    theaterId,
    selectedDate,
    currentContextKey,
    settledKey,
    movies.length,
    isScraping,
    isCheckingCache,
    queueState,
    loadError,
  ]);

  const handleCancelLoadOrQueue = useCallback(() => {
    handleCancelShowtimesLoading();
    const prev = lastLoadedContextRef.current;
    if (!prev || prev.dateStr < todayStr) {
      setSelectedDate("");
      return;
    }
    if (prev.theaterId !== theaterId) {
      setStorageItem(STORAGE_KEYS.THEATER_ID, prev.theaterId).catch(() => {});
      setTheaterId(prev.theaterId);
    }
    if (prev.dateStr !== selectedDate) {
      setSelectedDate(prev.dateStr);
    }
  }, [handleCancelShowtimesLoading, theaterId, selectedDate, todayStr]);

  // If the calendar day rolls over past the currently selected date, advance to today
  useEffect(() => {
    if (selectedDate && selectedDate < todayStr) {
      if (lastLoadedContextRef.current && lastLoadedContextRef.current.dateStr < todayStr) {
        lastLoadedContextRef.current = null;
      }
      handleUnpinShowing();
      setSchedules([]);
      setSelectedDate(todayStr);
      setMovies([]);
    }
  }, [todayStr, selectedDate, handleUnpinShowing, setMovies, setSchedules]);

  const handleTriggerUpdate = async () => {
    setIsUpdatingExtension(true);
    setUpdateFeedback("");
    try {
      const res = await triggerExtensionUpdate();
      if (res.remote_status) {
        setRemoteStatus(res.remote_status);
      }
      if (!res.reloading) {
        setUpdateFeedback(
          "No automatic store update detected yet. You can also click 'Update' in chrome://extensions (Developer Mode)."
        );
      }
    } catch {
      setUpdateFeedback("Unable to check for updates right now.");
    } finally {
      setIsUpdatingExtension(false);
    }
  };

  const handleToggleFavoriteTheater = (id: string) => {
    setFavoriteTheaterIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((tId) => tId !== id) : [...prev, id];
      setStorageItem(STORAGE_KEYS.FAVORITE_THEATERS, next).catch(() => {});
      return next;
    });
  };

  const effectiveShowtimesUrl = useMemo(() => {
    if (showtimesUrl) return showtimesUrl;
    return targetShowtimesUrl;
  }, [showtimesUrl, targetShowtimesUrl]);

  const isBusyLoading = isScraping || queueState?.phase === "clearing";

  useEffect(() => {
    if (isBusyLoading && isTheaterModalOpen) {
      setIsTheaterModalOpen(false);
    }
  }, [isBusyLoading, isTheaterModalOpen]);

  const handleSelectTheater = (newTheaterId: string) => {
    if (isBusyLoading) return;
    const resolvedId = resolveTheaterId(newTheaterId);
    const effectiveId = theaters.some((t) => t.id === resolvedId) ? resolvedId : newTheaterId;
    setActiveTab("movies");
    handleUnpinShowing();
    if (effectiveId === theaterId) {
      setIsTheaterModalOpen(false);
      return;
    }
    setStorageItem(STORAGE_KEYS.THEATER_ID, effectiveId).catch(() => {});
    setIsTheaterModalOpen(false);
    setTheaterId(effectiveId);
  };

  const handleOpenSavedInPlanner = (targetTheaterId: string, targetDateStr: string) => {
    if (isBusyLoading) return;
    const resolvedTargetId = targetTheaterId ? resolveTheaterId(targetTheaterId) : theaterId;
    if (targetDateStr && targetDateStr >= todayStr && targetDateStr !== selectedDate) {
      handleSelectDate(targetDateStr);
    }
    if (resolvedTargetId && resolvedTargetId !== resolveTheaterId(theaterId)) {
      handleSelectTheater(resolvedTargetId);
    }
    setIsSavedModalOpen(false);
  };

  const handleSaveMdblistApiKey = (newKey: string) => {
    const trimmedNew = newKey.trim();
    if (trimmedNew === settings.mdblistApiKey.trim()) {
      return;
    }
    setKeyInvalidState(false);
    dismissMetadataError();
    if (theaterId && selectedDate) {
      loadShowtimes(false, trimmedNew);
    }
  };

  const handleRetryMetadata = () => {
    setKeyInvalidState(false);
    retryMetadataStream();
  };

  const handleHistoryReset = (status: UserMovieStatus) => {
    setMovies((prev) =>
      prev.map((m) => {
        if (m.user_status === status) {
          return {
            ...m,
            user_status: UserMovieStatus.ACTIVE,
            status: MovieDayStatus.INCLUDE,
            allowed_formats: m.all_formats ?? m.allowed_formats,
          };
        }
        return m;
      })
    );
  };

  const dismissQuickStart = () => {
    setShowQuickStart(false);
    setStorageItem(STORAGE_KEYS.QUICK_START_SEEN, true).catch(() => {});
  };

  const handleSelectDate = (dateStr: string) => {
    if (isBusyLoading) return;
    handleUnpinShowing();
    setSelectedDate(dateStr);
    if (!dateStr) {
      setMovies([]);
    }
    if (dateStr) {
      setActiveTab("movies");
      if (showQuickStart) {
        dismissQuickStart();
      }
    }
  };

  const handleCacheCleared = (target: "showtimes" | "metadata" | "all") => {
    if (isBusyLoading) return;
    if (target === "showtimes" || target === "all") {
      if (theaterId && selectedDate) {
        loadShowtimes(true);
      }
    } else if (target === "metadata") {
      if (theaterId && selectedDate) {
        loadShowtimes(false);
      }
    }
  };

  const handleRefreshShowtimes = useCallback(() => {
    loadShowtimes(true);
  }, [loadShowtimes]);

  const handleIsScheduleSaved = useCallback(
    (sched: Schedule) => isScheduleSaved(theaterId, selectedDate, sched),
    [isScheduleSaved, theaterId, selectedDate]
  );

  const handleToggleSaveCurrentSchedule = useCallback(
    (sched: Schedule) => {
      handleToggleSaveSchedule(
        theaterId,
        currentTheater?.name || theaterId,
        selectedDate,
        sched
      );
    },
    [handleToggleSaveSchedule, theaterId, currentTheater?.name, selectedDate]
  );

  const {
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
  } = useDebugOverrides({
    remoteStatus,
    mdblistKeyInvalid,
    mdblistApiKey: settings.mdblistApiKey,
    showQuickStart,
    theaterId,
    selectedDate,
    isScraping,
    loadError,
    queueState,
    targetShowtimesUrl,
    movies,
    metadataError,
    metadataProgress,
    schedules,
    isSolving,
    selectedMoviesCount,
    mustSeeTitles,
    pinnedShowing,
  });

  return (
    <MarathonConfigProvider value={marathonConfig}>
      <div className="flex h-screen w-screen overflow-x-auto overflow-y-hidden min-w-[960px] bg-ts-bg text-ts-text justify-center">
        <div className="flex h-full w-full max-w-[1344px] overflow-hidden border-x border-ts-border/60">
          {/* 1. Left Sidebar */}
          <Sidebar
            theaters={theaters}
            selectedTheaterId={theaterId}
            selectedTheaterName={currentTheater?.name || ""}
            onSelectTheater={handleSelectTheater}
            favoriteTheaterIds={favoriteTheaterIds}
            onToggleFavorite={handleToggleFavoriteTheater}
            isTheaterModalOpen={isTheaterModalOpen}
            onOpenTheaterModal={() => setIsTheaterModalOpen(true)}
            onCloseTheaterModal={() => setIsTheaterModalOpen(false)}
            onOpenSettings={() => openSettingsModal("scheduling")}
            selectedDate={selectedDate}
            todayStr={todayStr}
            onSelectDate={handleSelectDate}
            isScraping={isBusyLoading}
            highlightDatePicker={effectiveMoviesShowQuickStart}
          />

          {/* 2. Main Content Area */}
          <main className="flex-1 flex flex-col h-full overflow-hidden p-4 space-y-4 min-w-0 bg-ts-bg">
            <div className="w-full max-w-5xl flex-1 flex flex-col h-full overflow-hidden space-y-4">
              {/* Top Header Row with Tabs and Utility Controls */}
              <div className="flex items-center justify-between border-b border-ts-border pb-3 flex-shrink-0">
                {/* Left: View Tabs */}
                <div className="flex items-center space-x-2 overflow-x-auto no-scrollbar py-0.5">
                  <button
                    onClick={() => setActiveTab("movies")}
                    className={`px-3.5 h-8 rounded text-xs font-semibold flex items-center space-x-1.5 transition-colors duration-100 flex-shrink-0 ${
                      activeTab === "movies"
                        ? "bg-ts-gold text-ts-onGold"
                        : "border border-ts-border bg-ts-card hover:bg-ts-high text-ts-text"
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>
                      <span className="hidden sm:inline">Available </span>Movies
                      <span className="hidden md:inline"> &amp; Watchlist</span>
                    </span>
                  </button>

                  <button
                    disabled={!canViewSchedules}
                    title={!canViewSchedules ? "Select a theater and date first" : undefined}
                    onClick={() => canViewSchedules && setActiveTab("schedules")}
                    className={`px-3.5 h-8 rounded text-xs font-semibold flex items-center space-x-1.5 transition-colors duration-100 flex-shrink-0 ${
                      !canViewSchedules
                        ? "border border-ts-border bg-ts-card text-ts-muted opacity-50 cursor-not-allowed"
                        : activeTab === "schedules"
                        ? "bg-ts-gold text-ts-onGold"
                        : "border border-ts-border bg-ts-card hover:bg-ts-high text-ts-text"
                    }`}
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                    <span>Schedules</span>
                    <ScheduleCountPill
                      count={effectiveSchedules.length}
                      isActive={activeTab === "schedules"}
                      holdWhenZero={effectiveMoviesIsLoading || effectiveIsSolving}
                    />
                  </button>

                  <div className="w-px h-5 bg-ts-border mx-0.5 flex-shrink-0" />

                  <button
                    type="button"
                    onClick={() => setIsSavedModalOpen(true)}
                    aria-haspopup="dialog"
                    aria-label={
                      savedSchedules.length > 0
                        ? `Saved schedules (${savedSchedules.length})`
                        : "Saved schedules"
                    }
                    className="px-3 h-8 rounded text-xs font-semibold flex items-center space-x-1.5 transition-colors duration-100 flex-shrink-0 bg-ts-card border border-ts-border hover:bg-ts-high text-ts-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                    title="View saved schedules across dates and theaters"
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 transition-[color,fill] duration-200 ease-out ${
                        savedSchedules.length > 0
                          ? "text-ts-gold fill-ts-gold"
                          : "text-ts-muted fill-transparent"
                      }`}
                    />
                    <span>Saved</span>
                    <ScheduleCountPill
                      count={savedSchedules.length}
                      isActive={false}
                    />
                  </button>
                </div>

                {/* Right: Settings, Guide, and About & Legal */}
                <div className="flex items-center space-x-1 text-xs text-ts-muted">
                  <button
                    type="button"
                    onClick={() =>
                      openSettingsModal(showSettingsKeyDot ? "integrations" : "scheduling")
                    }
                    title={
                      showSettingsKeyDot
                        ? "MDBList API key needs attention"
                        : "Settings & Preferences"
                    }
                    className="relative py-1 px-2 rounded hover:bg-ts-high hover:text-ts-text flex items-center gap-1.5 transition-colors duration-100 group"
                  >
                    <Settings className="w-3.5 h-3.5 text-ts-muted group-hover:text-ts-gold transition-colors" />
                    <span className="text-xs font-semibold">Settings</span>
                    {showSettingsKeyDot && (
                      <span
                        aria-label="MDBList API key invalid"
                        className="w-2 h-2 rounded-full bg-rose-500 flex-shrink-0"
                      />
                    )}
                  </button>

                  <div className="w-px h-3.5 bg-ts-border" />

                  <button
                    type="button"
                    onClick={() => setIsQuickStartModalOpen(true)}
                    className="py-1 px-2 rounded hover:bg-ts-high hover:text-ts-text flex items-center gap-1.5 transition-colors duration-100 group"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-ts-muted group-hover:text-ts-gold transition-colors" />
                    <span className="text-xs font-semibold">Guide</span>
                  </button>

                  <div className="w-px h-3.5 bg-ts-border" />

                  <button
                    type="button"
                    onClick={() => setIsAboutModalOpen(true)}
                    className="py-1 px-2 rounded hover:bg-ts-high hover:text-ts-text flex items-center gap-1.5 transition-colors duration-100 group"
                  >
                    <Info className="w-3.5 h-3.5 text-ts-muted group-hover:text-ts-gold transition-colors" />
                    <span className="text-xs font-semibold">About &amp; Legal</span>
                  </button>
                </div>
              </div>

              {/* Remote Version Gate / Maintenance Status Banner (Only shown when currentVersion < min_version) */}
              {effectiveRemoteStatus &&
                effectiveRemoteStatus.is_outdated &&
                (effectiveRemoteStatus.update_available || !isStatusDismissed) && (
                  <div
                    role="region"
                    aria-label="Update available"
                    className="rounded-md border border-ts-warning/40 bg-ts-card px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs flex-shrink-0"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <AlertTriangle className="w-4 h-4 text-ts-warning shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-ts-text leading-snug">
                          <strong className="font-semibold text-ts-text">
                            {effectiveRemoteStatus.update_available
                              ? `Update Required (v${effectiveRemoteStatus.min_version} Available)`
                              : `Maintenance Notice (v${effectiveRemoteStatus.min_version} In Progress)`}
                          </strong>
                          <span className="text-ts-muted">
                            {" — "}
                            {effectiveRemoteStatus.message ||
                              (effectiveRemoteStatus.update_available
                                ? `Matineer v${effectiveRemoteStatus.min_version} is available with support for AMC's latest page layout. Please update to ensure showtimes load properly.`
                                : `AMC recently changed their page layout. A fix (v${effectiveRemoteStatus.min_version}) is currently rolling out and will be available soon.`)}
                          </span>
                        </p>
                        {updateFeedback && (
                          <p className="text-[11px] text-ts-warning pt-0.5">
                            {updateFeedback}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {effectiveRemoteStatus.update_available ? (
                        <button
                          type="button"
                          onClick={handleTriggerUpdate}
                          disabled={isUpdatingExtension}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-sm bg-ts-warning hover:bg-ts-gold disabled:opacity-60 text-ts-onWarning font-semibold text-xs transition-colors"
                        >
                          {isUpdatingExtension ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>{isUpdatingExtension ? "Checking..." : "Update Now"}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setIsStatusDismissed(true)}
                          className="p-1 rounded-sm hover:bg-ts-high text-ts-muted hover:text-ts-text transition-colors"
                          title="Dismiss notice"
                          aria-label="Dismiss notice"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

              {/* Active Tab Scrollable Content */}
              <div className="flex-1 overflow-y-auto pr-1">
                <div
                  className={
                    activeTab === "movies"
                      ? hasSwitchedTabRef.current
                        ? "animate-tab-from-left"
                        : ""
                      : "hidden"
                  }
                >
                  <MoviesTab
                    movies={effectiveMovies}
                    isLoading={effectiveMoviesIsLoading}
                    isCheckingCache={
                      ENABLE_DEBUG_PANE && debugStates?.movies !== "normal"
                        ? false
                        : isCheckingCache
                    }
                    loadError={effectiveMoviesLoadError}
                    queueState={effectiveQueueState}
                    selectedDate={effectiveMoviesSelectedDate}
                    selectedTheaterId={effectiveMoviesTheaterId}
                    theaterName={currentTheater?.name || ""}
                    showtimesUrl={effectiveShowtimesUrl}
                    lastFetchedAt={lastFetchedAt}
                    metadataProgress={effectiveMetadataProgress}
                    metadataError={effectiveMetadataError}
                    onDismissMetadataError={dismissMetadataError}
                    onRetryMetadata={handleRetryMetadata}
                    onCancelLoading={handleCancelLoadOrQueue}
                    onFocusQueueTab={handleFocusQueueTab}
                    onRetryQueueTab={handleRetryQueueTab}
                    onCancelMetadata={handleCancelMetadata}
                    pinnedShowing={pinnedShowing}
                    onOpenTheaterModal={handleOpenTheaterModal}
                    onOpenSettings={handleOpenIntegrationsSettings}
                    onMovieStatusChange={handleMovieStatusChange}
                    onFormatToggle={handleFormatToggle}
                    onUserStatusChange={handleUserStatusChange}
                    onPinShowing={handlePinShowing}
                    onUnpinShowing={handleUnpinShowing}
                    onIncludeAll={handleIncludeAll}
                    onExcludeAll={handleExcludeAll}
                    onRefreshShowtimes={handleRefreshShowtimes}
                    showQuickStart={effectiveMoviesShowQuickStart}
                    isInitializing={isInitializing}
                  />
                </div>

                <div
                  className={
                    activeTab === "schedules"
                      ? `space-y-4 ${
                          hasSwitchedTabRef.current ? "animate-tab-from-right" : ""
                        }`
                      : "hidden"
                  }
                >
                  {effectiveSchedules.length > 0 && <HeaderBanner />}
                  <SchedulesTab
                    schedules={effectiveSchedules}
                    isSolving={effectiveIsSolving}
                    isPendingSolve={isPendingSolve}
                    mustSeeTitles={effectiveMustSeeTitles}
                    selectedMoviesCount={effectiveSelectedMoviesCount}
                    pinnedShowing={effectivePinnedShowing}
                    isScheduleSaved={handleIsScheduleSaved}
                    onToggleSaveSchedule={handleToggleSaveCurrentSchedule}
                    isActive={activeTab === "schedules"}
                  />
                </div>
              </div>
            </div>
          </main>

          {/* Modals */}
          <SettingsModal
            isOpen={isSettingsModalOpen}
            onClose={() => setIsSettingsModalOpen(false)}
            initialTab={settingsInitialTab}
            apiKey={settings.mdblistApiKey}
            isKeyInvalid={mdblistKeyInvalid}
            onKeyVerified={(verifiedKey) => {
              if (verifiedKey === settings.mdblistApiKey.trim()) {
                const shouldRetry = mdblistKeyInvalid || Boolean(metadataError);
                setKeyInvalidState(false);
                dismissMetadataError();
                if (shouldRetry) {
                  handleRetryMetadata();
                }
              }
            }}
            onHistoryReset={handleHistoryReset}
            onSaveKey={handleSaveMdblistApiKey}
            onCacheCleared={handleCacheCleared}
          />
          <AboutModal
            isOpen={isAboutModalOpen}
            onClose={() => setIsAboutModalOpen(false)}
          />
          <QuickStartModal
            isOpen={isQuickStartModalOpen}
            onClose={() => setIsQuickStartModalOpen(false)}
          />
          <WhatsNewModal
            isOpen={
              isWhatsNewModalOpen ||
              Boolean(ENABLE_DEBUG_PANE && debugStates?.showWhatsNewModal)
            }
            onClose={() => {
              if (ENABLE_DEBUG_PANE && debugStates?.showWhatsNewModal) {
                setDebugStates((prev) =>
                  prev ? { ...prev, showWhatsNewModal: false } : prev
                );
              }
              if (isWhatsNewModalOpen) {
                setIsWhatsNewModalOpen(false);
                setStorageItem(STORAGE_KEYS.WHATS_NEW_V2_SEEN, true).catch(() => {});
              }
            }}
          />
          <SavedSchedulesModal
            isOpen={isSavedModalOpen}
            onClose={() => setIsSavedModalOpen(false)}
            savedSchedules={savedSchedules}
            todayStr={todayStr}
            onRemoveSchedule={handleRemoveSavedSchedule}
            onOpenInPlanner={handleOpenSavedInPlanner}
            onBrowseSchedules={() => {
              setIsSavedModalOpen(false);
              setActiveTab("schedules");
            }}
          />

          {ENABLE_DEBUG_PANE && isDebugPaneVisible && debugStates && (
            <DebugStatesPane
              value={debugStates}
              onChange={setDebugStates}
              onSwitchTab={setActiveTab}
            />
          )}
        </div>
      </div>
    </MarathonConfigProvider>
  );
};

export const App: React.FC = () => {
  return (
    <SettingsProvider>
      <AppContent />
    </SettingsProvider>
  );
};

export default App;
