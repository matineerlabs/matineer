import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { AlertTriangle, Film, Info, Loader2, Pin } from "lucide-react";
import { PinnedShowing, Schedule } from "../../types/api";
import { ScheduleCard } from "./ScheduleCard";
import { useOptionalMarathonConfig } from "../../context/MarathonConfigContext";

export interface SchedulesTabProps {
  schedules: Schedule[];
  isSolving: boolean;
  mustSeeTitles?: string[];
  numMovies?: number;
  selectedMoviesCount?: number;
  pinnedShowing?: PinnedShowing | null;
  isScheduleSaved?: (schedule: Schedule) => boolean;
  onToggleSaveSchedule?: (schedule: Schedule) => void;
}

interface EmptyScheduleNoticeProps {
  numMovies: number;
  selectedMoviesCount?: number;
  mustSeeTitles: string[];
  pinnedShowing?: PinnedShowing | null;
}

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
      <div className="flex items-center justify-center py-20 px-6">
        <div
          role="status"
          aria-live="polite"
          className="max-w-md w-full flex flex-col items-center text-center gap-3"
        >
          <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
            <Film className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
              Select at least {numMovies} movies
            </h3>
            <p className="text-xs text-ts-muted leading-relaxed text-pretty">
              Your marathon is set to{" "}
              <strong className="text-ts-text font-medium">{numMovies}</strong> movies, and you have{" "}
              {selectedMoviesCount} included so far. Go to{" "}
              <strong className="text-ts-text font-medium">Available Movies</strong> and mark {deficit} more as{" "}
              <strong className="text-ts-text font-medium">Included</strong> or{" "}
              <strong className="text-ts-text font-medium">Must-See</strong>
              {numMovies > 2 ? ", or lower Target Movie Count in the sidebar." : "."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 2. Too many Must-See movies for chosen marathon size
  if (mustSeeTitles.length > numMovies) {
    const excess = mustSeeTitles.length - numMovies;
    return (
      <div className="flex items-center justify-center py-20 px-6">
        <div
          role="status"
          aria-live="polite"
          className="max-w-lg w-full flex flex-col items-center text-center gap-3"
        >
          <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
              Too many Must-See movies selected
            </h3>
            <p className="text-xs text-ts-muted leading-relaxed text-pretty">
              Your marathon is set to{" "}
              <strong className="text-ts-text font-medium">{numMovies}</strong> movies, so you can select up to{" "}
              {numMovies} Must-See movies. You currently have {mustSeeTitles.length} (
              <strong className="text-ts-text font-medium">{mustSeeTitles.join(", ")}</strong>). Unmark {excess} in{" "}
              <strong className="text-ts-text font-medium">Available Movies</strong>
              {numMovies < 4 ? ", or raise your marathon size in the sidebar." : "."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 3. Pinned screening conflict
  if (pinnedShowing) {
    return (
      <div className="flex items-center justify-center py-20 px-6">
        <div
          role="status"
          aria-live="polite"
          className="max-w-lg w-full flex flex-col items-center text-center gap-3"
        >
          <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
            <Pin className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
              No schedules fit your pinned showtime
            </h3>
            <p className="text-xs text-ts-muted leading-relaxed text-pretty">
              We couldn&apos;t build a lineup around{" "}
              <strong className="text-ts-gold font-medium">
                {pinnedShowing.title} at {pinnedShowing.time} ({pinnedShowing.format_name})
              </strong>
              . Try adjusting{" "}
              <strong className="text-ts-text font-medium">Time Between Movies</strong>, widening your time window,
              adjusting your breaks, or including more movies (or unpinning this showtime) in{" "}
              <strong className="text-ts-text font-medium">Available Movies</strong>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 4. Must-See chain connection conflict
  if (mustSeeTitles.length > 0) {
    return (
      <div className="flex items-center justify-center py-20 px-6">
        <div
          role="status"
          aria-live="polite"
          className="max-w-lg w-full flex flex-col items-center text-center gap-3"
        >
          <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
              No schedules fit your Must-See selections
            </h3>
            <p className="text-xs text-ts-muted leading-relaxed text-pretty">
              We couldn&apos;t find a lineup that includes{" "}
              <strong className="text-ts-gold font-medium">{mustSeeTitles.join(", ")}</strong>. Try adjusting{" "}
              <strong className="text-ts-text font-medium">Time Between Movies</strong>, widening your time window,
              adding or removing a break, or including more movies and formats in{" "}
              <strong className="text-ts-text font-medium">Available Movies</strong>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 5. General fallback
  return (
    <div className="flex items-center justify-center py-20 px-6">
      <div
        role="status"
        aria-live="polite"
        className="max-w-md w-full flex flex-col items-center text-center gap-3"
      >
        <div className="w-12 h-12 rounded-full bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
          <Info className="w-5 h-5" />
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="font-headline text-lg font-semibold text-ts-text text-balance">
            No matching schedules found
          </h3>
          <p className="text-xs text-ts-muted leading-relaxed text-pretty">
            Try widening your start and end times, adjusting{" "}
            <strong className="text-ts-text font-medium">Time Between Movies</strong>, adding or removing a break, or
            including more movies in{" "}
            <strong className="text-ts-text font-medium">Available Movies</strong>.
          </p>
        </div>
      </div>
    </div>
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
  mustSeeTitles = [],
  numMovies: propNumMovies,
  selectedMoviesCount,
  pinnedShowing = null,
  isScheduleSaved,
  onToggleSaveSchedule,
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

  // Swap-out / fade-in transition state so old cards exit cleanly before new ones enter
  const listRef = useRef<HTMLDivElement>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeAnimRef = useRef<Animation | null>(null);
  const pendingEnterRef = useRef(false);
  const latestRef = useRef({ schedules: safeSchedules, sig: incomingSig });
  latestRef.current = { schedules: safeSchedules, sig: incomingSig };

  const [displayed, setDisplayed] = useState(() => ({
    schedules: safeSchedules,
    sig: incomingSig,
  }));

  useEffect(() => {
    const listEl = listRef.current;
    const isVisible = !!listEl && listEl.offsetParent !== null;

    if (incomingSig === displayed.sig) {
      // Same movie lineup (e.g. wait/break tweak): update silently without swapping
      if (safeSchedules !== displayed.schedules) {
        setDisplayed({ schedules: safeSchedules, sig: incomingSig });
      }
      return;
    }

    const canAnimate =
      isVisible &&
      typeof listEl?.animate === "function" &&
      displayed.schedules.length > 0 &&
      safeSchedules.length > 0;

    if (!canAnimate) {
      if (swapTimerRef.current) {
        clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
      }
      activeAnimRef.current?.cancel();
      activeAnimRef.current = null;
      pendingEnterRef.current = false;
      setDisplayed({ schedules: safeSchedules, sig: incomingSig });
      return;
    }

    // Already mid-exit: let the pending timer commit the newest schedule set
    if (swapTimerRef.current) return;

    activeAnimRef.current?.cancel();
    activeAnimRef.current = listEl!.animate(
      [
        { opacity: 1, transform: "translateY(0)" },
        { opacity: 0, transform: "translateY(-4px)" },
      ],
      { duration: 90, easing: "ease-in", fill: "forwards" }
    );

    swapTimerRef.current = setTimeout(() => {
      swapTimerRef.current = null;
      pendingEnterRef.current = true;
      setDisplayed({
        schedules: latestRef.current.schedules,
        sig: latestRef.current.sig,
      });
    }, 90);
  }, [incomingSig, safeSchedules, displayed.sig, displayed.schedules]);

  useLayoutEffect(() => {
    if (!pendingEnterRef.current) return;
    pendingEnterRef.current = false;

    const listEl = listRef.current;
    activeAnimRef.current?.cancel();
    activeAnimRef.current = null;

    if (!listEl || typeof listEl.animate !== "function") return;
    activeAnimRef.current = listEl.animate(
      [
        { opacity: 0, transform: "translateY(5px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 160, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }, [displayed.sig]);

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

  const withKeys = getWithKeys(displayed.schedules);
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
        {isSolving && safeSchedules.length === 0 ? (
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
        ) : safeSchedules.length === 0 ? (
          <EmptyScheduleNotice
            numMovies={numMovies}
            selectedMoviesCount={selectedMoviesCount}
            mustSeeTitles={mustSeeTitles}
            pinnedShowing={pinnedShowing}
          />
        ) : (
          <>
            {strictSchedules.map(({ schedule, key }, idx) => (
              <div key={key} data-schedule-id={key}>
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
              <div key={key} data-schedule-id={key}>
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
