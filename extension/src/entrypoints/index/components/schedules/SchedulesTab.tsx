import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { AlertTriangle, Film, Info, Loader2, Pin } from "lucide-react";
import { PinnedShowing, Schedule } from "../../types/api";
import { ScheduleCard } from "./ScheduleCard";
import { useOptionalMarathonConfig } from "../../context/MarathonConfigContext";

export interface SchedulesTabProps {
  schedules: Schedule[];
  isSolving: boolean;
  isPendingSolve?: boolean;
  mustSeeTitles?: string[];
  numMovies?: number;
  selectedMoviesCount?: number;
  pinnedShowing?: PinnedShowing | null;
  isScheduleSaved?: (schedule: Schedule) => boolean;
  onToggleSaveSchedule?: (schedule: Schedule) => void;
  isActive?: boolean;
}

interface EmptyScheduleNoticeProps {
  numMovies: number;
  selectedMoviesCount?: number;
  mustSeeTitles: string[];
  pinnedShowing?: PinnedShowing | null;
}

const NoticeState: React.FC<{
  icon: React.ReactNode;
  title: string;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ icon, title, wide = false, children }) => (
  <div className="flex items-center justify-center py-20 px-6">
    <div
      role="status"
      aria-live="polite"
      className={`${wide ? "max-w-lg" : "max-w-md"} w-full flex flex-col items-center text-center gap-3`}
    >
      <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
        {icon}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
          {title}
        </h3>
        <p className="text-xs text-ts-muted leading-relaxed text-pretty">
          {children}
        </p>
      </div>
    </div>
  </div>
);

const EmptyScheduleNotice: React.FC<EmptyScheduleNoticeProps> = ({
  numMovies,
  selectedMoviesCount,
  mustSeeTitles,
  pinnedShowing,
}) => {
  // 1. Movie deficit: fewer movies included than required marathon size
  if (selectedMoviesCount !== undefined && selectedMoviesCount < numMovies) {
    const deficit = numMovies - selectedMoviesCount;
    return (
      <NoticeState icon={<Film className="w-5 h-5" />} title={`Select at least ${numMovies} movies`}>
        Your marathon is set to{" "}
        <strong className="text-ts-text font-medium">{numMovies}</strong> movies, and you have{" "}
        {selectedMoviesCount} included so far. Go to{" "}
        <strong className="text-ts-text font-medium">Available Movies</strong> and mark {deficit} more as{" "}
        <strong className="text-ts-text font-medium">Included</strong> or{" "}
        <strong className="text-ts-text font-medium">Must-See</strong>
        {numMovies > 2 ? ", or lower Target Movie Count in the sidebar." : "."}
      </NoticeState>
    );
  }

  // 2. Too many Must-See movies for chosen marathon size
  if (mustSeeTitles.length > numMovies) {
    const excess = mustSeeTitles.length - numMovies;
    return (
      <NoticeState icon={<AlertTriangle className="w-5 h-5" />} title="Too many Must-See movies selected" wide>
        Your marathon is set to{" "}
        <strong className="text-ts-text font-medium">{numMovies}</strong> movies, so you can select up to{" "}
        {numMovies} Must-See movies. You currently have {mustSeeTitles.length} (
        <strong className="text-ts-text font-medium">{mustSeeTitles.join(", ")}</strong>). Unmark {excess} in{" "}
        <strong className="text-ts-text font-medium">Available Movies</strong>
        {numMovies < 4 ? ", or raise your marathon size in the sidebar." : "."}
      </NoticeState>
    );
  }

  // 3. Pinned screening conflict
  if (pinnedShowing) {
    return (
      <NoticeState icon={<Pin className="w-5 h-5" />} title="No schedules fit your pinned showtime" wide>
        We couldn&apos;t build a lineup around{" "}
        <strong className="text-ts-gold font-medium">
          {pinnedShowing.title} at {pinnedShowing.time} ({pinnedShowing.format_name})
        </strong>
        . Try adjusting{" "}
        <strong className="text-ts-text font-medium">Time Between Movies</strong>, widening your time window,
        adjusting your breaks, or including more movies (or unpinning this showtime) in{" "}
        <strong className="text-ts-text font-medium">Available Movies</strong>.
      </NoticeState>
    );
  }

  // 4. Must-See chain connection conflict
  if (mustSeeTitles.length > 0) {
    return (
      <NoticeState icon={<AlertTriangle className="w-5 h-5" />} title="No schedules fit your Must-See selections" wide>
        We couldn&apos;t find a lineup that includes{" "}
        <strong className="text-ts-gold font-medium">{mustSeeTitles.join(", ")}</strong>. Try adjusting{" "}
        <strong className="text-ts-text font-medium">Time Between Movies</strong>, widening your time window,
        adding or removing a break, or including more movies and formats in{" "}
        <strong className="text-ts-text font-medium">Available Movies</strong>.
      </NoticeState>
    );
  }

  // 5. General fallback
  return (
    <NoticeState icon={<Info className="w-5 h-5" />} title="No matching schedules found">
      Try widening your start and end times, adjusting{" "}
      <strong className="text-ts-text font-medium">Time Between Movies</strong>, adding or removing a break, or
      including more movies in{" "}
      <strong className="text-ts-text font-medium">Available Movies</strong>.
    </NoticeState>
  );
};

function getScheduleKey(schedule: Schedule, fallbackIdx: number): string {
  const movieItems = Array.isArray(schedule.timeline_items)
    ? schedule.timeline_items
        .filter((it) => it.item_type === "movie")
        .map(
          (it) =>
            `m:${it.showing?.title ?? it.label}@${it.start_min}:${it.showing?.format_name ?? ""}`
        )
        .join(",")
    : "";
  return movieItems || `${schedule.schedule_id}-${fallbackIdx}`;
}

export const SchedulesTab: React.FC<SchedulesTabProps> = React.memo(({
  schedules,
  isSolving,
  isPendingSolve = false,
  mustSeeTitles = [],
  numMovies: propNumMovies,
  selectedMoviesCount,
  pinnedShowing = null,
  isScheduleSaved,
  onToggleSaveSchedule,
  isActive = true,
}) => {
  const marathonConfig = useOptionalMarathonConfig();
  const numMovies = propNumMovies ?? marathonConfig?.numMovies ?? 3;
  const safeSchedules = Array.isArray(schedules) ? schedules : [];

  const getWithKeys = (list: Schedule[]) => {
    const counts = new Map<string, number>();
    return list.map((schedule, idx) => {
      const base = getScheduleKey(schedule, idx);
      const count = counts.get(base) ?? 0;
      counts.set(base, count + 1);
      const key = count === 0 ? base : `${base}#${count}`;
      return { schedule, key };
    });
  };
  const getSig = (items: { schedule: Schedule; key: string }[]) =>
    items.map((e) => `${e.schedule.is_relaxed ? "r" : "s"}:${e.key}`).join("|");

  const incomingWithKeys = getWithKeys(safeSchedules);
  const incomingSig = getSig(incomingWithKeys);

  // Swap-out / waterfall entrance transition state so old cards exit cleanly before new ones cascade in
  const listRef = useRef<HTMLDivElement>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cascadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeAnimRef = useRef<Animation | null>(null);
  const pendingEnterRef = useRef(false);
  const prevIsActiveRef = useRef(isActive);
  const latestRef = useRef({ schedules: safeSchedules, sig: incomingSig });
  latestRef.current = { schedules: safeSchedules, sig: incomingSig };

  const [shouldCascade, setShouldCascade] = useState(false);

  const [displayed, setDisplayed] = useState(() => ({
    schedules: safeSchedules,
    sig: incomingSig,
  }));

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
    const wasActive = prevIsActiveRef.current;
    prevIsActiveRef.current = isActive;

    const justActivated = !wasActive && isActive;
    const listEl = listRef.current;
    const isVisible = isActive && !!listEl && listEl.offsetParent !== null;

    if (!isActive || justActivated) {
      if (swapTimerRef.current) {
        clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
      }
      activeAnimRef.current?.cancel();
      activeAnimRef.current = null;
      pendingEnterRef.current = false;
      if (incomingSig !== displayed.sig) {
        setDisplayed({ schedules: safeSchedules, sig: incomingSig });
      }
      return;
    }

    if (incomingSig === displayed.sig) {
      if (swapTimerRef.current) {
        clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
        activeAnimRef.current?.cancel();
        activeAnimRef.current = null;
        pendingEnterRef.current = false;
      }
      // Same movie lineup (e.g. wait/break tweak): rendered directly from safeSchedules below without extra state churn
      return;
    }

    const canAnimateExit =
      isVisible &&
      typeof listEl?.animate === "function" &&
      displayed.schedules.length > 0 &&
      safeSchedules.length > 0;

    const shouldEnterOnly =
      isVisible &&
      displayed.schedules.length === 0 &&
      safeSchedules.length > 0;

    if (!canAnimateExit) {
      if (swapTimerRef.current) {
        clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
      }
      activeAnimRef.current?.cancel();
      activeAnimRef.current = null;
      pendingEnterRef.current = shouldEnterOnly;
      setDisplayed({ schedules: safeSchedules, sig: incomingSig });
      return;
    }

    // Already mid-exit: let the pending timer commit the newest schedule set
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
      setDisplayed({
        schedules: latestRef.current.schedules,
        sig: latestRef.current.sig,
      });
    }, 90);
  }, [incomingSig, safeSchedules, displayed.sig, displayed.schedules, isActive]);

  useLayoutEffect(() => {
    if (!pendingEnterRef.current) return;
    pendingEnterRef.current = false;

    activeAnimRef.current?.cancel();
    activeAnimRef.current = null;

    if (displayed.schedules.length > 0) {
      triggerWaterfall();
    }
  }, [displayed.sig, displayed.schedules.length]);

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

  const withKeys = incomingSig === displayed.sig ? incomingWithKeys : getWithKeys(displayed.schedules);
  const strictSchedules = withKeys.filter((e) => !e.schedule.is_relaxed);
  const relaxedSchedules = withKeys.filter((e) => e.schedule.is_relaxed);

  // Only show "Recalculating..." spinner if solving takes longer than 250ms (avoids flicker)
  const [showRecalculating, setShowRecalculating] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (isSolving) {
      timer = setTimeout(() => {
        setShowRecalculating(true);
      }, 250);
    } else {
      setShowRecalculating(false);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isSolving]);

  return (
    <div className="space-y-4">
      {showRecalculating && safeSchedules.length > 0 && (
        <div className="flex justify-end">
          <div className="flex items-center space-x-1.5 bg-blue-100 dark:bg-blue-950/60 border border-blue-300 dark:border-blue-500/30 px-2.5 py-1 rounded-md text-xs text-blue-800 dark:text-blue-300 flex-shrink-0 animate-badge-in">
            <Loader2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin flex-shrink-0" />
            <span className="font-medium text-[11px]">Recalculating...</span>
          </div>
        </div>
      )}

      {/* Schedule Cards List */}
      <div ref={listRef} className="space-y-4">
        {isSolving && safeSchedules.length === 0 && (!isPendingSolve || showRecalculating) ? (
          <div className="flex items-center justify-center py-20 px-6">
            <div className="max-w-md w-full flex flex-col items-center text-center gap-3">
              <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center">
                <Loader2 className="w-5 h-5 text-ts-gold animate-spin" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
                  Building your schedules...
                </h3>
                <p className="text-xs text-ts-muted leading-relaxed text-pretty">
                  Checking showtimes against your time window, wait limits, and breaks.
                </p>
              </div>
            </div>
          </div>
        ) : (isPendingSolve || isSolving) && safeSchedules.length === 0 ? null : safeSchedules.length === 0 ? (
          <EmptyScheduleNotice
            numMovies={numMovies}
            selectedMoviesCount={selectedMoviesCount}
            mustSeeTitles={mustSeeTitles}
            pinnedShowing={pinnedShowing}
          />
        ) : (
          <>
            {strictSchedules.map(({ schedule, key }, idx) => (
              <div
                key={key}
                data-schedule-id={key}
                className={shouldCascade ? "animate-card-cascade" : undefined}
                style={
                  shouldCascade
                    ? {
                        animationDelay: `${Math.min(idx * 35, 245)}ms`,
                        animationFillMode: "both",
                      }
                    : undefined
                }
              >
                <ScheduleCard
                  schedule={schedule}
                  rank={idx + 1}
                  isSaved={isScheduleSaved?.(schedule)}
                  onToggleSave={onToggleSaveSchedule ? () => onToggleSaveSchedule(schedule) : undefined}
                />
              </div>
            ))}

            {relaxedSchedules.length > 0 && (
              <div className="relative flex items-center py-2">
                <div className="h-px w-full bg-ts-warning/25 absolute inset-x-0" aria-hidden="true" />
                <div className="relative flex items-center space-x-2.5 pl-[17px]">
                  <span
                    aria-hidden="true"
                    className="invisible border border-transparent font-mono font-semibold text-xs px-2 py-0.5 rounded-sm tabular-nums flex-shrink-0"
                  >
                    #1
                  </span>
                  <span className="text-xs font-semibold text-ts-text bg-ts-low border border-ts-warning/35 border-l-2 border-l-ts-warning rounded-sm px-2.5 py-1 flex-shrink-0">
                    {strictSchedules.length === 0
                      ? "No exact matches · Closest options outside your filters"
                      : "Closest options slightly outside your filters"}
                  </span>
                </div>
              </div>
            )}

            {relaxedSchedules.map(({ schedule, key }, idx) => (
              <div
                key={key}
                data-schedule-id={key}
                className={shouldCascade ? "animate-card-cascade" : undefined}
                style={
                  shouldCascade
                    ? {
                        animationDelay: `${Math.min((strictSchedules.length + idx) * 35, 245)}ms`,
                        animationFillMode: "both",
                      }
                    : undefined
                }
              >
                <ScheduleCard
                  schedule={schedule}
                  rank={strictSchedules.length + idx + 1}
                  isSaved={isScheduleSaved?.(schedule)}
                  onToggleSave={onToggleSaveSchedule ? () => onToggleSaveSchedule(schedule) : undefined}
                />
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
});
