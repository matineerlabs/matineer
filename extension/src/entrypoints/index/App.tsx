import React, { useEffect, useState, useMemo, useRef } from "react";
import { AlertTriangle, Bookmark, Download, Film, HelpCircle, ListOrdered, Loader2, Settings, Info, Moon, Sun, X } from "lucide-react";
import { fetchTheaters, fetchRemoteStatus, triggerExtensionUpdate, setTabOverlayState, fetchCachedShowtimes } from "./api/client";
import type { RemoteStatusResponse, ShowtimesResponse } from "../../shared/types/schemas";
import type { MatineerHostToIframeMessage, MatineerIframeToHostMessage } from "../../shared/types/overlay";
import { HeaderBanner } from "./components/layout/HeaderBanner";
import { Sidebar } from "./components/layout/Sidebar";
import { SettingsModal, SettingsTab } from "./components/common/SettingsModal";
import { AboutModal } from "./components/common/AboutModal";
import { QuickStartModal } from "./components/common/QuickStartGuide";
import { SavedSchedulesModal } from "./components/common/SavedSchedulesModal";
import { MoviesTab } from "./components/movies/MoviesTab";
import { SchedulesTab } from "./components/schedules/SchedulesTab";
import { Theater } from "./types/api";
import { useShowtimes, useMoviePreferences, useScheduleSolver, useCurrentDate, useSavedSchedules } from "./hooks";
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

const AppContent: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const isOverlayMode = useMemo(
    () => new URLSearchParams(window.location.search).get("mode") === "overlay",
    []
  );
  // Navigation
  const [activeTab, setActiveTab] = useState<"movies" | "schedules">("movies");

  // Theaters & Dates
  const [theaters, setTheaters] = useState<Theater[]>([]);
  const [theaterId, setTheaterId] = useState<string>("");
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

  const openSettingsModal = (tab: SettingsTab = "scheduling") => {
    setSettingsInitialTab(tab);
    setIsSettingsModalOpen(true);
  };
  const [isAboutModalOpen, setIsAboutModalOpen] = useState<boolean>(false);
  const [isQuickStartModalOpen, setIsQuickStartModalOpen] = useState<boolean>(false);
  const [isSavedModalOpen, setIsSavedModalOpen] = useState<boolean>(false);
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

  // Overlay / launcher cache-first sync state
  const [overlayState, setOverlayState] = useState<{
    isLoading: boolean;
    showtimes: ShowtimesResponse | null;
    error: string | null;
    amcFiltersActive: boolean;
    theaterName: string;
  }>({
    isLoading: isOverlayMode,
    showtimes: null,
    error: null,
    amcFiltersActive: false,
    theaterName: "",
  });

  const hostPageContextRef = useRef<{ theaterId: string; dateStr: string }>({
    theaterId: "",
    dateStr: "",
  });
  const cachedViewTargetRef = useRef<{ theaterId: string; dateStr: string } | null>(null);
  const cacheLookupSeqRef = useRef<number>(0);

  const postToHost = (msg: MatineerIframeToHostMessage) => {
    if (!isOverlayMode || window.parent === window) return;
    window.parent.postMessage(msg, AMC_HOST_ORIGIN);
  };

  const currentTheater = useMemo(() => {
    return theaters.find((t) => t.id === theaterId);
  }, [theaters, theaterId]);

  const buildAmcShowtimesUrl = (targetTheaterId: string, targetDateStr?: string): string => {
    const resolvedId = resolveTheaterId(targetTheaterId);
    const targetTheater = theaters.find((t) => t.id === resolvedId);
    let baseUrl =
      targetTheater?.showtimes_url ||
      (targetTheater?.city_slug
        ? `${AMC_HOST_ORIGIN}/movie-theatres/${targetTheater.city_slug}/${targetTheater.id}/showtimes`
        : "");
    if (!baseUrl && resolvedId && resolvedId === resolveTheaterId(theaterId)) {
      baseUrl = overlayState.showtimes?.showtimes_url || "";
    }
    if (!baseUrl) return "";
    const cleanBase = baseUrl.split("?")[0] ?? baseUrl;
    return targetDateStr ? `${cleanBase}?date=${targetDateStr}` : cleanBase;
  };

  const launcherTargetUrl = useMemo(() => {
    if (isOverlayMode || !theaterId || !selectedDate) return "";
    return buildAmcShowtimesUrl(theaterId, selectedDate);
  }, [isOverlayMode, theaterId, selectedDate, theaters, overlayState.showtimes?.showtimes_url]);

  // 1. Hook: Showtime fetching, caching, and RT/IMDb live streaming
  const {
    movies,
    setMovies,
    showtimesUrl,
    isScraping,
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
  } = useShowtimes(
    theaterId,
    selectedDate,
    settings.mdblistApiKey,
    settings.showRatings,
    mdblistKeyInvalid,
    (reason) => {
      if (reason === "invalid_key") {
        setKeyInvalidState(true);
      }
    },
    isOverlayMode
      ? {
          enabled: true,
          isLoading: overlayState.isLoading,
          showtimes: overlayState.showtimes,
          error: overlayState.error,
          onRequestResync: () => {
            if (!theaterId || !selectedDate) {
              postToHost({ type: "MATINEER_REQUEST_RESYNC" });
              return;
            }
            cachedViewTargetRef.current = null;
            const host = hostPageContextRef.current;
            if (host.theaterId === theaterId && host.dateStr === selectedDate) {
              postToHost({ type: "MATINEER_REQUEST_RESYNC" });
              return;
            }
            const url = buildAmcShowtimesUrl(theaterId, selectedDate);
            if (url) {
              setOverlayState((prev) => ({ ...prev, isLoading: true, error: null }));
              postToHost({
                type: "MATINEER_NAVIGATE_AMC",
                payload: { theaterId, dateStr: selectedDate, url },
              });
            }
          },
        }
      : launcherTargetUrl
      ? {
          enabled: true,
          isLoading: overlayState.isLoading,
          showtimes: overlayState.showtimes,
          error: overlayState.error,
          onRequestResync: () => {
            void (async () => {
              await setStorageItem(STORAGE_KEYS.THEATER_ID, theaterId).catch(() => {});
              await setTabOverlayState(true).catch(() => {});
              window.location.href = launcherTargetUrl;
            })();
          },
        }
      : undefined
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
  } = useScheduleSolver({
    theaterId,
    selectedDate,
    movies,
    pinnedShowing,
  });

  // Apply theme class to document body
  useEffect(() => {
    if (settings.theme === "light") {
      document.documentElement.classList.add("light");
      document.documentElement.classList.remove("dark");
    } else {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
    }
  }, [settings.theme]);

  // Initial load: fetch theaters and load preferences asynchronously from chrome.storage
  useEffect(() => {
    Promise.all([
      getStorageItem<string>(STORAGE_KEYS.THEATER_ID, ""),
      getStorageItem<string[]>(STORAGE_KEYS.FAVORITE_THEATERS, []),
      getStorageItem<boolean>(STORAGE_KEYS.QUICK_START_SEEN, false),
      fetchTheaters(),
    ]).then(([savedTheaterId, savedFavorites, quickStartSeen, th]) => {
      const catalogIds = new Set(th.map((t) => t.id));
      const candidateTheaterId = resolveTheaterId(savedTheaterId);
      const effectiveTheaterId =
        candidateTheaterId && catalogIds.has(candidateTheaterId)
          ? candidateTheaterId
          : savedTheaterId;

      if (effectiveTheaterId && effectiveTheaterId !== savedTheaterId) {
        setStorageItem(STORAGE_KEYS.THEATER_ID, effectiveTheaterId);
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

      if (isOverlayMode) {
        return;
      }

      if (effectiveTheaterId && catalogIds.has(effectiveTheaterId)) {
        setTheaterId(effectiveTheaterId);
        setIsTheaterModalOpen(false);
        setShowQuickStart(false);
      } else {
        setIsTheaterModalOpen(false);
        setShowQuickStart(!quickStartSeen);
      }
    });
  }, [isOverlayMode]);

  const prevOverlayTheaterIdRef = useRef<string>("");
  const prevOverlayDateRef = useRef<string>("");

  // Overlay mode: listen for MATINEER_SYNC_STATE from content script & notify readiness
  useEffect(() => {
    if (!isOverlayMode) return;

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== AMC_HOST_ORIGIN) return;
      if (event.source !== window.parent) return;

      const msg = event.data as MatineerHostToIframeMessage | undefined;
      if (!msg || msg.type !== "MATINEER_SYNC_STATE") return;

      const {
        theaterId: nextTheaterId,
        theaterName: nextTheaterName,
        dateStr: nextDateStr,
        isLoading,
        amcFiltersActive,
        showtimes,
        error,
      } = msg.payload;

      hostPageContextRef.current = { theaterId: nextTheaterId, dateStr: nextDateStr };

      const cachedTarget = cachedViewTargetRef.current;
      if (
        cachedTarget &&
        (nextTheaterId !== cachedTarget.theaterId || nextDateStr !== cachedTarget.dateStr)
      ) {
        return;
      }
      cachedViewTargetRef.current = null;

      const theaterChanged =
        Boolean(prevOverlayTheaterIdRef.current) &&
        Boolean(nextTheaterId) &&
        prevOverlayTheaterIdRef.current !== nextTheaterId;
      const dateChanged =
        Boolean(prevOverlayDateRef.current) &&
        Boolean(nextDateStr) &&
        prevOverlayDateRef.current !== nextDateStr;

      if (theaterChanged || dateChanged) {
        handleUnpinShowing();
        setSchedules([]);
      }

      prevOverlayTheaterIdRef.current = nextTheaterId;
      prevOverlayDateRef.current = nextDateStr;

      setTheaterId(nextTheaterId);
      setSelectedDate(nextDateStr);
      setOverlayState({
        isLoading,
        showtimes,
        error: error ?? null,
        amcFiltersActive,
        theaterName: nextTheaterName,
      });
    };

    window.addEventListener("message", handleMessage);
    postToHost({ type: "MATINEER_IFRAME_READY" });
    return () => window.removeEventListener("message", handleMessage);
  }, [isOverlayMode, handleUnpinShowing, setSchedules]);

  // Launcher mode: serve 1h cached showtimes immediately if available; otherwise enable tab overlay and redirect to AMC
  useEffect(() => {
    if (isOverlayMode || !theaterId || !selectedDate || !launcherTargetUrl) return;
    let cancelled = false;
    setOverlayState({
      isLoading: true,
      showtimes: null,
      error: null,
      amcFiltersActive: false,
      theaterName: currentTheater?.name || "",
    });
    (async () => {
      const cached = await fetchCachedShowtimes(theaterId, selectedDate).catch(() => null);
      if (cancelled) return;
      if (cached && cached.movies && cached.movies.length > 0) {
        setOverlayState({
          isLoading: false,
          showtimes: cached,
          error: null,
          amcFiltersActive: false,
          theaterName: cached.theater_name || currentTheater?.name || "",
        });
        return;
      }
      await setStorageItem(STORAGE_KEYS.THEATER_ID, theaterId).catch(() => {});
      await setTabOverlayState(true).catch(() => {});
      if (!cancelled) {
        window.location.href = launcherTargetUrl;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOverlayMode, theaterId, selectedDate, launcherTargetUrl, currentTheater?.name]);

  const navigateOrLoadCachedOverlay = (targetTheaterId: string, targetDateStr: string) => {
    const seq = ++cacheLookupSeqRef.current;
    void (async () => {
      const cached = await fetchCachedShowtimes(targetTheaterId, targetDateStr).catch(() => null);
      if (seq !== cacheLookupSeqRef.current) return;
      if (cached && cached.movies && cached.movies.length > 0) {
        cachedViewTargetRef.current = { theaterId: targetTheaterId, dateStr: targetDateStr };
        prevOverlayTheaterIdRef.current = targetTheaterId;
        prevOverlayDateRef.current = targetDateStr;
        handleUnpinShowing();
        setSchedules([]);
        setTheaterId(targetTheaterId);
        setSelectedDate(targetDateStr);
        setOverlayState({
          isLoading: false,
          showtimes: cached,
          error: null,
          amcFiltersActive: false,
          theaterName: cached.theater_name || "",
        });
        return;
      }

      cachedViewTargetRef.current = null;
      const url = buildAmcShowtimesUrl(targetTheaterId, targetDateStr);
      if (url) {
        setOverlayState((prev) => ({ ...prev, isLoading: true, error: null }));
        postToHost({
          type: "MATINEER_NAVIGATE_AMC",
          payload: { theaterId: targetTheaterId, dateStr: targetDateStr, url },
        });
      }
    })();
  };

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

  // If the calendar day rolls over past the currently selected date, advance to today
  useEffect(() => {
    if (selectedDate && selectedDate < todayStr) {
      handleUnpinShowing();
      setSchedules([]);
      if (isOverlayMode) {
        const url = buildAmcShowtimesUrl(theaterId, todayStr);
        if (url) {
          postToHost({
            type: "MATINEER_NAVIGATE_AMC",
            payload: { theaterId, dateStr: todayStr, url },
          });
        }
        return;
      }
      setSelectedDate(todayStr);
      setMovies([]);
    }
  }, [todayStr, selectedDate, isOverlayMode, theaterId, theaters, overlayState.showtimes?.showtimes_url, handleUnpinShowing, setMovies, setSchedules]);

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
      setStorageItem(STORAGE_KEYS.FAVORITE_THEATERS, next);
      return next;
    });
  };

  const effectiveShowtimesUrl = useMemo(() => {
    if (showtimesUrl) return showtimesUrl;
    if (!theaterId || !selectedDate) return "";
    return buildAmcShowtimesUrl(theaterId, selectedDate);
  }, [showtimesUrl, theaterId, selectedDate, theaters, overlayState.showtimes?.showtimes_url]);

  const handleSelectTheater = (newTheaterId: string) => {
    if (isScraping) return;
    const resolvedId = resolveTheaterId(newTheaterId);
    const effectiveId = theaters.some((t) => t.id === resolvedId) ? resolvedId : newTheaterId;
    setActiveTab("movies");
    handleUnpinShowing();
    if (effectiveId === theaterId) {
      setIsTheaterModalOpen(false);
      return;
    }
    setStorageItem(STORAGE_KEYS.THEATER_ID, effectiveId);
    setIsTheaterModalOpen(false);
    setSchedules([]);
    setScrapeStatus("");

    if (isOverlayMode) {
      navigateOrLoadCachedOverlay(effectiveId, selectedDate);
      return;
    }

    setTheaterId(effectiveId);
    setMovies([]);
  };

  const handleOpenSavedInPlanner = (targetTheaterId: string, targetDateStr: string) => {
    if (isOverlayMode) {
      const resolvedTargetId = targetTheaterId ? resolveTheaterId(targetTheaterId) : theaterId;
      const effectiveDate = targetDateStr || selectedDate;
      const needsNavigation =
        (resolvedTargetId && resolvedTargetId !== theaterId) ||
        (effectiveDate && effectiveDate !== selectedDate);
      if (needsNavigation) {
        if (resolvedTargetId && resolvedTargetId !== theaterId) {
          setStorageItem(STORAGE_KEYS.THEATER_ID, resolvedTargetId);
        }
        navigateOrLoadCachedOverlay(resolvedTargetId, effectiveDate);
      }
      setIsSavedModalOpen(false);
      return;
    }

    if (isScraping) return;
    if (targetDateStr && targetDateStr >= todayStr && targetDateStr !== selectedDate) {
      handleSelectDate(targetDateStr);
    }
    if (targetTheaterId && targetTheaterId !== theaterId) {
      handleSelectTheater(targetTheaterId);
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
    if (isScraping) return;
    handleUnpinShowing();

    if (isOverlayMode) {
      if (!dateStr || dateStr === selectedDate) return;
      setActiveTab("movies");
      setSchedules([]);
      setScrapeStatus("");
      navigateOrLoadCachedOverlay(theaterId, dateStr);
      return;
    }

    setSelectedDate(dateStr);
    if (dateStr !== selectedDate) {
      setMovies([]);
      setSchedules([]);
      setScrapeStatus("");
    }
    if (dateStr) {
      setActiveTab("movies");
      if (showQuickStart) {
        dismissQuickStart();
      }
    }
  };

  const handleCacheCleared = (target: "showtimes" | "metadata" | "all") => {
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

  return (
    <MarathonConfigProvider value={marathonConfig}>
      <div className="flex h-screen w-screen overflow-x-auto overflow-y-hidden min-w-[960px] bg-dark-bg text-gray-100 justify-center">
        <div className="flex h-full w-full max-w-[1344px] overflow-hidden border-x border-dark-border/30">
          {/* 1. Left Sidebar */}
          <Sidebar
            theaters={theaters}
            selectedTheaterId={theaterId}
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
            isScraping={isScraping}
          />

          {/* 2. Main Content Area */}
          <main className="flex-1 flex flex-col h-full overflow-hidden p-4 space-y-4 min-w-0">
            <div className="w-full max-w-5xl flex-1 flex flex-col h-full overflow-hidden space-y-4">
              {/* Top Header Row with Tabs and Utility Controls */}
              <div className="flex items-center justify-between border-b border-dark-border pb-3 flex-shrink-0">
                {/* Left: View Tabs */}
                <div className="flex items-center space-x-2 overflow-x-auto no-scrollbar py-0.5">
                  <button
                    onClick={() => setActiveTab("movies")}
                    className={`px-3.5 h-8 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition flex-shrink-0 ${
                      activeTab === "movies"
                        ? "bg-brand-blue text-brand-text shadow-md"
                        : "bg-dark-surface hover:bg-dark-hover text-gray-300"
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>
                      <span className="hidden sm:inline">Available </span>Movies
                      <span className="hidden md:inline"> & Watchlist</span>
                    </span>
                  </button>

                  <button
                    onClick={() => setActiveTab("schedules")}
                    className={`px-3.5 h-8 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition flex-shrink-0 ${
                      activeTab === "schedules"
                        ? "bg-brand-blue text-brand-text shadow-md"
                        : "bg-dark-surface hover:bg-dark-hover text-gray-300"
                    }`}
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                    <span>Schedules</span>
                    {schedules.length > 0 && (
                      <span className="bg-brand-blue/30 text-brand-text inline-flex items-center justify-center h-4 px-1.5 rounded-full text-[10px] leading-none">
                        {schedules.length}
                      </span>
                    )}
                  </button>

                  <div className="w-px h-5 bg-dark-border/80 mx-0.5 flex-shrink-0" />

                  <button
                    type="button"
                    onClick={() => setIsSavedModalOpen(true)}
                    aria-haspopup="dialog"
                    aria-label={
                      savedSchedules.length > 0
                        ? `Saved schedules (${savedSchedules.length})`
                        : "Saved schedules"
                    }
                    className="px-3 h-8 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition flex-shrink-0 bg-dark-card border border-dark-border hover:bg-dark-surface hover:border-gray-500 text-gray-200 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    title="View saved schedules across dates and theaters"
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${
                        savedSchedules.length > 0
                          ? "text-blue-600 dark:text-blue-400 fill-current"
                          : "text-gray-400"
                      }`}
                    />
                    <span>Saved</span>
                    {savedSchedules.length > 0 && (
                      <span className="bg-brand-blue/25 text-blue-700 dark:text-blue-300 inline-flex items-center justify-center h-4 px-1.5 rounded-full text-[10px] leading-none">
                        {savedSchedules.length}
                      </span>
                    )}
                  </button>
                </div>

                {/* Right: Theme Toggle, Settings, and About & Legal */}
                <div className="flex items-center space-x-2 text-xs text-gray-400">
                  {/* Distinct Square Theme Toggle Button */}
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        theme: settings.theme === "light" ? "dark" : "light",
                      })
                    }
                    className="w-8 h-8 rounded-lg bg-dark-card border border-dark-border hover:bg-dark-surface hover:border-gray-500 shadow-sm flex items-center justify-center transition active:scale-95 group"
                    title={
                      settings.theme === "light"
                        ? "Switch to Dark Mode"
                        : "Switch to Light Mode"
                    }
                    aria-label={
                      settings.theme === "light"
                        ? "Switch to Dark Mode"
                        : "Switch to Light Mode"
                    }
                  >
                    {settings.theme === "light" ? (
                      <Moon className="w-4 h-4 text-indigo-600 dark:text-blue-400 transition-transform group-hover:-rotate-12" />
                    ) : (
                      <Sun className="w-4 h-4 text-amber-400 transition-transform group-hover:rotate-45" />
                    )}
                  </button>

                  <div className="w-px h-4 bg-dark-border/80" />

                  <div className="flex items-center space-x-1">
                    <button
                      type="button"
                      onClick={() =>
                        openSettingsModal(
                          mdblistKeyInvalid && Boolean(settings.mdblistApiKey.trim())
                            ? "integrations"
                            : "scheduling"
                        )
                      }
                      title={
                        mdblistKeyInvalid && Boolean(settings.mdblistApiKey.trim())
                          ? "MDBList API key needs attention"
                          : "Settings & Preferences"
                      }
                      className="relative py-1 px-2 rounded-lg hover:bg-dark-surface hover:text-gray-100 flex items-center gap-1.5 transition group"
                    >
                      <Settings className="w-3.5 h-3.5 text-gray-400 group-hover:text-blue-400 transition" />
                      <span className="text-xs">Settings</span>
                      {mdblistKeyInvalid && Boolean(settings.mdblistApiKey.trim()) && (
                        <span
                          aria-label="MDBList API key invalid"
                          className="w-2 h-2 rounded-full bg-rose-500 flex-shrink-0"
                        />
                      )}
                    </button>

                    <div className="w-px h-3.5 bg-dark-border/80" />

                    <button
                      type="button"
                      onClick={() => setIsQuickStartModalOpen(true)}
                      className="py-1 px-2 rounded-lg hover:bg-dark-surface hover:text-gray-100 flex items-center gap-1.5 transition group"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-gray-400 group-hover:text-blue-400 transition" />
                      <span className="text-xs">Guide</span>
                    </button>

                    <div className="w-px h-3.5 bg-dark-border/80" />

                    <button
                      type="button"
                      onClick={() => setIsAboutModalOpen(true)}
                      className="py-1 px-2 rounded-lg hover:bg-dark-surface hover:text-gray-100 flex items-center gap-1.5 transition group"
                    >
                      <Info className="w-3.5 h-3.5 text-gray-400 group-hover:text-blue-400 transition" />
                      <span className="text-xs">About &amp; Legal</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Remote Version Gate / Maintenance Status Banner (Only shown when currentVersion < min_version) */}
              {remoteStatus &&
                remoteStatus.is_outdated &&
                (remoteStatus.update_available || !isStatusDismissed) && (
                  <div className="flex items-start justify-between gap-3 bg-amber-950/60 border border-amber-500/40 text-amber-100 rounded-lg p-3 px-4 text-xs shadow-sm flex-shrink-0">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                      <div className="space-y-1 min-w-0">
                        <p className="font-semibold text-amber-200">
                          {remoteStatus.update_available
                            ? `Update Required (v${remoteStatus.min_version} Available)`
                            : `Maintenance Notice (v${remoteStatus.min_version} In Progress)`}
                        </p>
                        <p className="text-amber-100/90 leading-relaxed">
                          {remoteStatus.message ||
                            (remoteStatus.update_available
                              ? `Matineer v${remoteStatus.min_version} is available with support for AMC's latest page layout. Please update to ensure showtimes load properly.`
                              : `AMC recently changed their page layout. A fix (v${remoteStatus.min_version}) is currently rolling out and will be available soon.`)}
                        </p>
                        {updateFeedback && (
                          <p className="text-[11px] text-amber-300/90 pt-0.5">
                            {updateFeedback}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {remoteStatus.update_available ? (
                        <button
                          type="button"
                          onClick={handleTriggerUpdate}
                          disabled={isUpdatingExtension}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-gray-950 font-bold text-xs flex items-center gap-1.5 shadow transition"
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
                          className="p-1 rounded hover:bg-amber-900/50 text-amber-300 hover:text-white transition"
                          title="Dismiss notice"
                          aria-label="Dismiss notice"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

              {/* A-List Banner (Only shown on schedule booking tab) */}
              {activeTab === "schedules" && <HeaderBanner />}

              {/* Active Tab Scrollable Content */}
              <div className="flex-1 overflow-y-auto pr-1">
                <div className={activeTab === "movies" ? "" : "hidden"}>
                  <MoviesTab
                    movies={movies}
                    isLoading={isScraping}
                    loadError={loadError}
                    selectedDate={selectedDate}
                    selectedTheaterId={theaterId}
                    theaterName={currentTheater?.name || overlayState.theaterName}
                    showtimesUrl={effectiveShowtimesUrl}
                    metadataProgress={metadataProgress}
                    metadataError={metadataError}
                    onDismissMetadataError={dismissMetadataError}
                    onRetryMetadata={handleRetryMetadata}
                    onCancelLoading={handleCancelShowtimesLoading}
                    onCancelMetadata={handleCancelMetadata}
                    pinnedShowing={pinnedShowing}
                    onOpenTheaterModal={() => setIsTheaterModalOpen(true)}
                    onOpenSettings={() => openSettingsModal("integrations")}
                    onMovieStatusChange={handleMovieStatusChange}
                    onFormatToggle={handleFormatToggle}
                    onUserStatusChange={handleUserStatusChange}
                    onPinShowing={handlePinShowing}
                    onUnpinShowing={handleUnpinShowing}
                    onIncludeAll={handleIncludeAll}
                    onExcludeAll={handleExcludeAll}
                    onRefreshShowtimes={() => loadShowtimes(true)}
                    showQuickStart={showQuickStart}
                    onDismissQuickStart={dismissQuickStart}
                    isOverlayMode={isOverlayMode}
                    amcFiltersActive={overlayState.amcFiltersActive}
                  />
                </div>

                <div className={activeTab === "schedules" ? "" : "hidden"}>
                  <SchedulesTab
                    schedules={schedules}
                    isSolving={isSolving}
                    mustSeeTitles={mustSeeTitles}
                    selectedMoviesCount={selectedMoviesCount}
                    pinnedShowing={pinnedShowing}
                    isScheduleSaved={(sched) => isScheduleSaved(theaterId, selectedDate, sched)}
                    onToggleSaveSchedule={(sched) =>
                      handleToggleSaveSchedule(
                        theaterId,
                        currentTheater?.name || theaterId,
                        selectedDate,
                        sched
                      )
                    }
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
