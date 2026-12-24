import { MovieDayStatus, UserMovieStatus } from '../../../shared/types/movie';
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { BreakConfig, Movie, PinnedShowing, Schedule } from "../types/api";
import { solveSchedules } from "../api/client";
import { parseMarathonDayMinutes, minutesToTimeString } from "../../../shared/utils/time";
import { getDefaultBreakSize } from "../../../shared/types/breaks";
import { MarathonConfigContextType } from "../context/MarathonConfigContext";
import { useOptionalSettings } from "../context/SettingsContext";

interface UseScheduleSolverOptions {
  theaterId: string;
  selectedDate: string;
  movies: Movie[];
  pinnedShowing?: PinnedShowing | null;
  selectedMoviesCount?: number;
  mustSeeTitles?: string[];
}

export function useScheduleSolver({
  theaterId,
  selectedDate,
  movies,
  pinnedShowing = null,
  selectedMoviesCount,
  mustSeeTitles,
}: UseScheduleSolverOptions) {
  const settingsContext = useOptionalSettings();
  const settings = settingsContext?.settings;

  // Marathon Rules initialized from settings defaults
  const [numMovies, setNumMovies] = useState<number>(3);
  const [earliestStart, setEarliestStart] = useState<string>(
    settings?.defaultEarliestStart || "9:30am"
  );
  const [latestEnd, setLatestEnd] = useState<string>(
    settings?.defaultLatestEnd || "10:30pm"
  );
  const [trailerMin, setTrailerMin] = useState<number>(
    typeof settings?.defaultTrailerMin === "number" ? settings.defaultTrailerMin : 25
  );
  const [minWaitMin, setMinWaitMin] = useState<number>(
    typeof settings?.defaultMinWaitMin === "number" ? settings.defaultMinWaitMin : -20
  );
  const [maxWaitMin, setMaxWaitMin] = useState<number>(
    typeof settings?.defaultMaxWaitMin === "number" ? settings.defaultMaxWaitMin : 15
  );
  const [breaks, setBreaks] = useState<BreakConfig[]>([]);

  const handleTrailerMinChange = useCallback((val: number) => {
    setTrailerMin(val);
    const minLimit = val === 0 ? 0 : -val;
    setMinWaitMin((prevMin) => {
      const nextMin = Math.max(prevMin, minLimit);
      return nextMin === 0 ? 0 : nextMin;
    });
    setMaxWaitMin((prevMax) => Math.max(prevMax, minLimit + 10));
  }, []);

  // Update defaults on initial load of settings from storage and sync trailerMin when changed in settings
  const hasLoadedSettingsRef = useRef<boolean>(false);
  const prevDefaultTrailerMinRef = useRef<number | undefined>(settings?.defaultTrailerMin);
  useEffect(() => {
    if (settingsContext?.isLoaded) {
      if (!hasLoadedSettingsRef.current) {
        hasLoadedSettingsRef.current = true;
        if (settings?.defaultEarliestStart) setEarliestStart(settings.defaultEarliestStart);
        if (settings?.defaultLatestEnd) setLatestEnd(settings.defaultLatestEnd);
        if (typeof settings?.defaultTrailerMin === "number") setTrailerMin(settings.defaultTrailerMin);
        if (typeof settings?.defaultMinWaitMin === "number") setMinWaitMin(settings.defaultMinWaitMin);
        if (typeof settings?.defaultMaxWaitMin === "number") setMaxWaitMin(settings.defaultMaxWaitMin);
        prevDefaultTrailerMinRef.current = settings?.defaultTrailerMin;
      } else if (
        typeof settings?.defaultTrailerMin === "number" &&
        settings.defaultTrailerMin !== prevDefaultTrailerMinRef.current
      ) {
        prevDefaultTrailerMinRef.current = settings.defaultTrailerMin;
        handleTrailerMinChange(settings.defaultTrailerMin);
      }
    }
  }, [settingsContext?.isLoaded, settings, handleTrailerMinChange]);

  // Schedules state
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [isSolving, setIsSolving] = useState<boolean>(false);
  const [lastSolvedKey, setLastSolvedKey] = useState<string>("");

  const moviesRef = useRef<Movie[]>(movies);
  moviesRef.current = movies;

  const abortControllerRef = useRef<AbortController | null>(null);
  const solveRequestIdRef = useRef<number>(0);

  // Stable signature of movie scheduling inputs (title, status, formats).
  // Live metadata streaming updates (ratings, plots, posters) will NOT mutate this signature.
  const solverMovieSignature = useMemo(() => {
    return movies
      .map(
        (m) =>
          `${m.title}|${m.status}|${m.user_status}|${(m.allowed_formats || []).join(",")}`
      )
      .join(";");
  }, [movies]);

  // Derive candidate movies count and must-see list stably based on solverMovieSignature
  const { derivedCandidateCount, derivedMustSeeTitles } = useMemo(() => {
    const isActive = (m: Movie) => !m.user_status || m.user_status === UserMovieStatus.ACTIVE;
    const candidateCount = moviesRef.current.filter(
      (m) =>
        isActive(m) &&
        (m.status === MovieDayStatus.MUST_SEE || m.status === MovieDayStatus.INCLUDE) &&
        (!m.allowed_formats || m.allowed_formats.length > 0)
    ).length;
    const mustSees = moviesRef.current
      .filter((m) => isActive(m) && m.status === MovieDayStatus.MUST_SEE)
      .map((m) => m.title);
    return {
      derivedCandidateCount: candidateCount,
      derivedMustSeeTitles: mustSees,
    };
  }, [solverMovieSignature]);

  const effectiveCandidateCount =
    selectedMoviesCount !== undefined ? selectedMoviesCount : derivedCandidateCount;
  const effectiveMustSeeTitles = mustSeeTitles ?? derivedMustSeeTitles;
  const effectiveMustSeeCount = effectiveMustSeeTitles.length;

  const canSolve =
    Boolean(selectedDate && theaterId) &&
    effectiveCandidateCount >= numMovies &&
    effectiveMustSeeCount <= numMovies &&
    parseMarathonDayMinutes(latestEnd) > parseMarathonDayMinutes(earliestStart);

  const solveKey = useMemo(() => {
    const pinSig = pinnedShowing
      ? `${pinnedShowing.title}|${pinnedShowing.format_name}|${pinnedShowing.time}`
      : "";
    return JSON.stringify([
      theaterId,
      selectedDate,
      numMovies,
      earliestStart,
      latestEnd,
      trailerMin,
      minWaitMin,
      maxWaitMin,
      breaks,
      solverMovieSignature,
      pinSig,
      settings?.preferPremiumFormats ?? true,
    ]);
  }, [
    theaterId,
    selectedDate,
    numMovies,
    earliestStart,
    latestEnd,
    trailerMin,
    minWaitMin,
    maxWaitMin,
    breaks,
    solverMovieSignature,
    pinnedShowing,
    settings?.preferPremiumFormats,
  ]);

  const isPendingSolve = canSolve && solveKey !== lastSolvedKey;

  // Coordinated rule changes
  const latestEndMaxMinutes = useMemo(() => {
    const BASE_MAX = 1560; // 2:00am next day
    const HARD_MAX = 1770; // 5:30am next day (stays on 30m grid & < 6:00am wraparound)
    let maxEnd = BASE_MAX;
    for (const movie of movies) {
      const runtime = movie.runtime_min || 0;
      const byFormat = movie.showings_by_format;
      if (!byFormat) continue;
      for (const showings of Object.values(byFormat)) {
        for (const showing of showings) {
          const cleanedTime = showing?.time?.replace(/\([^)]*\)/g, '').trim();
          if (!cleanedTime || !/^\d{1,2}:\d{2}\s*([ap]\.?m\.?)?$/i.test(cleanedTime)) continue;
          const endMin = parseMarathonDayMinutes(cleanedTime) + trailerMin + runtime;
          if (endMin > maxEnd) {
            maxEnd = endMin;
          }
        }
      }
    }
    if (maxEnd <= BASE_MAX) return BASE_MAX;
    return Math.min(HARD_MAX, Math.ceil(maxEnd / 30) * 30);
  }, [movies, trailerMin]);

  // If switching dates/theaters lowers the ceiling below the user's selected latestEnd, clamp it down
  useEffect(() => {
    if (movies.length === 0) return;
    const currentEnd = parseMarathonDayMinutes(latestEnd);
    if (currentEnd > latestEndMaxMinutes) {
      setLatestEnd(minutesToTimeString(latestEndMaxMinutes % 1440));
      const currentStart = parseMarathonDayMinutes(earliestStart);
      if (currentStart >= latestEndMaxMinutes) {
        const adjustedStart = Math.max(360, latestEndMaxMinutes - 120);
        setEarliestStart(minutesToTimeString(adjustedStart % 1440));
      }
    }
  }, [movies.length, earliestStart, latestEnd, latestEndMaxMinutes]);

  const handleEarliestStartChange = useCallback(
    (val: string) => {
      const startMins = parseMarathonDayMinutes(val);
      const endMins = parseMarathonDayMinutes(latestEnd);
      if (startMins >= latestEndMaxMinutes) {
        const clampedStart = Math.max(360, latestEndMaxMinutes - 30);
        setEarliestStart(minutesToTimeString(clampedStart % 1440));
        setLatestEnd(minutesToTimeString(latestEndMaxMinutes % 1440));
        return;
      }
      setEarliestStart(val);
      if (startMins >= endMins) {
        // Auto-bump latestEnd to be at least 2h after earliestStart (clamped to latestEndMaxMinutes)
        const bumpedMins = Math.min(latestEndMaxMinutes, startMins + 120);
        const bumpedEnd = minutesToTimeString(bumpedMins % 1440);
        setLatestEnd(bumpedEnd);
      }
    },
    [latestEnd, latestEndMaxMinutes]
  );

  const handleLatestEndChange = useCallback(
    (val: string) => {
      const endMins = parseMarathonDayMinutes(val);
      const startMins = parseMarathonDayMinutes(earliestStart);
      if (endMins <= startMins) {
        // Auto-adjust earliestStart to be at least 2h before latestEnd (clamped to 6:00am = 360m)
        const adjustedMins = Math.max(360, endMins - 120);
        const adjustedStart = minutesToTimeString(adjustedMins % 1440);
        setEarliestStart(adjustedStart);
      }
      setLatestEnd(val);
    },
    [earliestStart]
  );

  const handleMinWaitMinChange = useCallback(
    (val: number) => {
      const minLimit = trailerMin === 0 ? 0 : -trailerMin;
      const clampedVal = Math.max(minLimit, val);
      const res = Math.min(clampedVal, maxWaitMin - 10);
      setMinWaitMin(res === 0 ? 0 : res);
    },
    [maxWaitMin, trailerMin]
  );

  const handleMaxWaitMinChange = useCallback(
    (val: number) => {
      const maxLimit = 60;
      const clampedVal = Math.min(maxLimit, val);
      const res = Math.max(clampedVal, minWaitMin + 10);
      setMaxWaitMin(res === 0 ? 0 : res);
    },
    [minWaitMin]
  );

  // Handlers for breaks
  const handleAddBreak = useCallback(
    (intent: BreakConfig["intent"]) => {
      // Disallow if max allowed breaks already added
      if (breaks.length >= Math.max(0, numMovies - 1)) {
        return;
      }
      // Only allow 1 lunch or 1 dinner break
      if (intent === "Lunch" && breaks.some((b) => b.intent === "Lunch")) {
        return;
      }
      if (intent === "Dinner" && breaks.some((b) => b.intent === "Dinner")) {
        return;
      }
      const newBrk: BreakConfig = {
        id: `brk-${Date.now()}-${Math.random()}`,
        intent,
        size: getDefaultBreakSize(intent),
      };
      setBreaks((prev) => [...prev, newBrk]);
    },
    [breaks, numMovies]
  );

  const handleRemoveBreak = useCallback((id: string) => {
    setBreaks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const handleUpdateBreakSize = useCallback((id: string, size: string) => {
    setBreaks((prev) => prev.map((b) => (b.id === id ? { ...b, size } : b)));
  }, []);

  // Pack unified marathon configuration object for MarathonConfigProvider
  const marathonConfig = useMemo<MarathonConfigContextType>(
    () => ({
      numMovies,
      onNumMoviesChange: setNumMovies,
      earliestStart,
      onEarliestStartChange: handleEarliestStartChange,
      latestEnd,
      onLatestEndChange: handleLatestEndChange,
      latestEndMaxMinutes,
      trailerMin,
      onTrailerMinChange: handleTrailerMinChange,
      minWaitMin,
      onMinWaitMinChange: handleMinWaitMinChange,
      maxWaitMin,
      onMaxWaitMinChange: handleMaxWaitMinChange,
      breaks,
      onAddBreak: handleAddBreak,
      onRemoveBreak: handleRemoveBreak,
      onUpdateBreakSize: handleUpdateBreakSize,
    }),
    [
      numMovies,
      earliestStart,
      handleEarliestStartChange,
      latestEnd,
      handleLatestEndChange,
      latestEndMaxMinutes,
      trailerMin,
      handleTrailerMinChange,
      minWaitMin,
      handleMinWaitMinChange,
      maxWaitMin,
      handleMaxWaitMinChange,
      breaks,
      handleAddBreak,
      handleRemoveBreak,
      handleUpdateBreakSize,
    ]
  );

  // Solve schedules function with cancellation & request sequencing
  const handleSolve = useCallback(async () => {
    if (!selectedDate || !theaterId) return;
    const startMins = parseMarathonDayMinutes(earliestStart);
    const endMins = parseMarathonDayMinutes(latestEnd);
    if (
      effectiveCandidateCount < numMovies ||
      effectiveMustSeeCount > numMovies ||
      endMins <= startMins
    ) {
      setSchedules([]);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const currentRequestId = ++solveRequestIdRef.current;

    setIsSolving(true);
    try {
      const movieFormats: Record<string, string[]> = {};
      moviesRef.current.forEach((m) => {
        movieFormats[m.title] = m.allowed_formats || [];
      });

      const results = await solveSchedules(
        {
          theater_id: theaterId,
          date: selectedDate,
          num_movies: numMovies,
          earliest_start: earliestStart,
          latest_end: latestEnd,
          trailer_min: trailerMin,
          min_wait_min: minWaitMin,
          max_wait_min: maxWaitMin,
          breaks: breaks,
          movie_formats: movieFormats,
          pinned_showing: pinnedShowing || undefined,
          prefer_premium_formats: settings?.preferPremiumFormats ?? true,
          movies: moviesRef.current,
        },
        abortController.signal
      );

      if (currentRequestId === solveRequestIdRef.current) {
        setSchedules(results);
        setLastSolvedKey(solveKey);
      }
    } catch (e: any) {
      if (e?.name === "AbortError" || currentRequestId !== solveRequestIdRef.current) {
        return;
      }
      console.error(e);
      setLastSolvedKey(solveKey);
    } finally {
      if (currentRequestId === solveRequestIdRef.current) {
        setIsSolving(false);
      }
    }
  }, [
    theaterId,
    selectedDate,
    numMovies,
    earliestStart,
    latestEnd,
    trailerMin,
    minWaitMin,
    maxWaitMin,
    breaks,
    solverMovieSignature,
    pinnedShowing,
    effectiveCandidateCount,
    effectiveMustSeeCount,
    settings?.preferPremiumFormats,
    solveKey,
  ]);

  // Debounced auto-solve on rules, schedule inputs, or pinned showing change
  useEffect(() => {
    if (!canSolve) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      solveRequestIdRef.current += 1;
      setIsSolving(false);
      setLastSolvedKey("");
      setSchedules([]);
      return;
    }

    const timer = setTimeout(() => {
      handleSolve();
    }, 250);
    return () => clearTimeout(timer);
  }, [handleSolve, canSolve]);

  // Clear schedules when theater or date is unselected
  useEffect(() => {
    if (!theaterId || !selectedDate) {
      setSchedules([]);
    }
  }, [theaterId, selectedDate]);

  // Clean up in-flight solve requests on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return {
    marathonConfig,
    numMovies,
    setNumMovies,
    earliestStart,
    setEarliestStart: handleEarliestStartChange,
    latestEnd,
    setLatestEnd: handleLatestEndChange,
    trailerMin,
    setTrailerMin,
    handleTrailerMinChange,
    minWaitMin,
    setMinWaitMin: handleMinWaitMinChange,
    maxWaitMin,
    setMaxWaitMin: handleMaxWaitMinChange,
    breaks,
    setBreaks,
    handleAddBreak,
    handleRemoveBreak,
    handleUpdateBreakSize,
    schedules,
    setSchedules,
    isSolving,
    isPendingSolve,
    handleSolve,
  };
}
