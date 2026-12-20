import { useEffect, useRef, useState } from "react";
import { UserMovieStatus } from "../../../../shared/types/movie";
import type { Movie } from "../../types/api";

interface DepartingCardEntry {
  movie: Movie;
  from: "active" | "seen" | "wont_watch";
  index: number;
  collapsing: boolean;
}

interface UseInactiveMoviesTransitionParams {
  contextKey: string;
  sortedActive: Movie[];
  sortedSeen: Movie[];
  sortedWontWatch: Movie[];
  inactiveCount: number;
  onUserStatusChange: (title: string, st: UserMovieStatus) => void;
  onClearActiveMenu: () => void;
}

export function useInactiveMoviesTransition({
  contextKey,
  sortedActive,
  sortedSeen,
  sortedWontWatch,
  inactiveCount,
  onUserStatusChange,
  onClearActiveMenu,
}: UseInactiveMoviesTransitionParams) {
  const [inactiveExpanded, setInactiveExpanded] = useState(false);
  const [isInactiveRendered, setIsInactiveRendered] = useState(false);
  const [isInactiveAnimating, setIsInactiveAnimating] = useState(false);
  const [isInactiveFullyOpen, setIsInactiveFullyOpen] = useState(false);
  const [isInactiveSectionRendered, setIsInactiveSectionRendered] = useState(false);
  const [isInactiveSectionOpen, setIsInactiveSectionOpen] = useState(false);
  const [isInactiveSectionSettled, setIsInactiveSectionSettled] = useState(false);
  const lastInactiveCountsRef = useRef({ total: 0, seen: 0, wontWatch: 0 });
  const [departingCards, setDepartingCards] = useState<Record<string, DepartingCardEntry>>({});
  const [restoredTitle, setRestoredTitle] = useState<string | null>(null);
  const [inactiveBarPulse, setInactiveBarPulse] = useState(false);

  const inactiveBarRef = useRef<HTMLDivElement>(null);
  const transitionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactiveScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasInactive = inactiveCount > 0;
  if (hasInactive) {
    lastInactiveCountsRef.current = {
      total: inactiveCount,
      seen: sortedSeen.length,
      wontWatch: sortedWontWatch.length,
    };
  }
  const displayInactiveCounts = hasInactive
    ? {
        total: inactiveCount,
        seen: sortedSeen.length,
        wontWatch: sortedWontWatch.length,
      }
    : lastInactiveCountsRef.current;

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

  useEffect(() => {
    transitionTimersRef.current.forEach((timer) => clearTimeout(timer));
    transitionTimersRef.current.clear();
    setDepartingCards({});
  }, [contextKey]);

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

    onClearActiveMenu();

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
      Boolean(sourceMovie) && !(isTargetActive && inactiveCount === 1);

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

  const hasDepartingActive = Object.values(departingCards).some((d) => d.from === "active");

  return {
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
  };
}
