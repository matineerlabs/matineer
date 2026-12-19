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
      <div className="bg-ts-card border border-ts-border rounded-md p-12 text-center text-ts-muted space-y-3">
        <div className="flex items-center justify-center space-x-2 text-ts-text font-semibold text-sm">
          <Film className="w-4 h-4 flex-shrink-0 text-ts-gold" />
          <span>At least {numMovies} movies must be selected for this marathon.</span>
        </div>
        <p className="text-xs text-gray-400 max-w-md mx-auto">
          You currently have {selectedMoviesCount} movie{selectedMoviesCount === 1 ? "" : "s"} included.
          Go to the <strong className="text-gray-200 font-medium">Available Movies</strong> tab and mark at least{" "}
          {deficit} more movie{deficit === 1 ? "" : "s"} as{" "}
          <strong className="text-gray-200 font-medium">Included</strong> or{" "}
          <strong className="text-gray-200 font-medium">Must-See</strong>.
        </p>
      </div>
    );
  }

  // 2. Too many Must-See movies for chosen marathon size
  if (mustSeeTitles.length > numMovies) {
    return (
      <div className="bg-dark-card border border-dark-border rounded-lg p-12 text-center text-gray-400 space-y-3">
        <div className="flex items-center justify-center space-x-2 text-gray-200 font-semibold text-sm">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 text-gray-400" />
          <span>
            Too many Must-See movies selected ({mustSeeTitles.length}) for a {numMovies}-movie marathon.
          </span>
        </div>
        <p className="text-xs text-gray-400 max-w-lg mx-auto">
          A {numMovies}-movie schedule cannot include all {mustSeeTitles.length} of your Must-See movies (
          <strong className="text-gray-200 font-medium">{mustSeeTitles.join(", ")}</strong>).{" "}
          {numMovies < 4 && mustSeeTitles.length <= 4 ? (
            <>
              Please either reduce your Must-See selections in the{" "}
              <strong className="text-gray-200 font-medium">Available Movies</strong> tab or increase the marathon size in the
              sidebar.
            </>
          ) : (
            <>
              Please reduce your Must-See selections in the{" "}
              <strong className="text-gray-200 font-medium">Available Movies</strong> tab (the maximum marathon size supported is 4
              movies).
            </>
          )}
        </p>
      </div>
    );
  }

  // 3. Pinned screening conflict
  if (pinnedShowing) {
    return (
      <div className="bg-dark-card border border-dark-border rounded-lg p-12 text-center text-gray-400 space-y-3">
        <div className="flex items-center justify-center space-x-2 text-gray-200 font-semibold text-sm">
          <Pin className="w-4 h-4 flex-shrink-0 text-gray-400" />
          <span>
            No valid schedules could accommodate your pinned screening:{" "}
            <strong className="text-gray-200 font-medium">
              {pinnedShowing.title} @ {pinnedShowing.time} ({pinnedShowing.format_name})
            </strong>
          </span>
        </div>
        <p className="text-xs text-gray-400 max-w-lg mx-auto">
          Other screenings around this showtime may exceed your Max Wait limit, violate break rules, or fall outside
          your Earliest/Latest time window. Try increasing the{" "}
          <strong className="text-gray-200 font-medium">Wait Between Movies</strong> slider in the
          sidebar, adjusting break rules, or unpinning this showtime in the{" "}
          <strong className="text-gray-200 font-medium">Available Movies</strong> tab.
        </p>
      </div>
    );
  }

  // 4. Must-See chain connection conflict
  if (mustSeeTitles.length > 0) {
    return (
      <div className="bg-dark-card border border-dark-border rounded-lg p-12 text-center text-gray-400 space-y-3">
        <div className="flex items-center justify-center space-x-2 text-gray-200 font-semibold text-sm">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 text-gray-400" />
          <span>
            No valid schedules could accommodate your Must-See movie{mustSeeTitles.length > 1 ? "s" : ""}:{" "}
            <strong className="text-gray-200 font-medium">{mustSeeTitles.join(", ")}</strong>
          </span>
        </div>
        <p className="text-xs text-gray-400 max-w-lg mx-auto">
          The available showtimes for the selected format(s) may exceed your Max Wait limit or fall outside your
          Earliest/Latest time window. Try increasing the{" "}
          <strong className="text-gray-200 font-medium">Wait Between Movies</strong> slider in the sidebar or
          enabling additional formats in the{" "}
          <strong className="text-gray-200 font-medium">Available Movies</strong> tab.
        </p>
      </div>
    );
  }

  // 5. General fallback
  return (
    <div className="bg-dark-card border border-dark-border rounded-lg p-12 text-center text-gray-400 space-y-3">
      <div className="flex items-center justify-center space-x-2 text-gray-200 font-semibold text-sm">
        <Info className="w-4 h-4 flex-shrink-0 text-gray-400" />
        <span>No valid schedules found matching the constraints.</span>
      </div>
      <p className="text-xs text-gray-400 max-w-md mx-auto">
        Try broadening your time bounds, adjusting wait window sliders, or removing one or more breaks.
      </p>
    </div>
  );
};

function getScheduleKey(schedule: Schedule, fallbackIdx: number): string {
  const items = Array.isArray(schedule.timeline_items)
    ? schedule.timeline_items
        .map((it) =>
          it.item_type === "movie"
            ? `m:${it.showing?.title ?? it.label}@${it.start_min}:${it.showing?.format_name ?? ""}`
            : `${it.item_type}:${it.label}@${it.start_min}-${it.end_min}`
        )
        .join(",")
    : "";
  return items || `${schedule.schedule_id}-${fallbackIdx}`;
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
  const withKeys = (() => {
    const counts = new Map<string, number>();
    return safeSchedules.map((schedule, idx) => {
      const base = getScheduleKey(schedule, idx);
      const count = counts.get(base) ?? 0;
      counts.set(base, count + 1);
      const key = count === 0 ? base : `${base}#${count}`;
      return { schedule, key };
    });
  })();
  const strictSchedules = withKeys.filter((e) => !e.schedule.is_relaxed);
  const relaxedSchedules = withKeys.filter((e) => e.schedule.is_relaxed);
  const schedulesSig = withKeys
    .map((e) => `${e.schedule.is_relaxed ? "r" : "s"}:${e.key}`)
    .join("|");

  // Hybrid FLIP + fade-in animation refs
  const listRef = useRef<HTMLDivElement>(null);
  const prevPositionsRef = useRef<Map<string, number>>(new Map());
  const prevSigRef = useRef<string>("");
  const activeAnimsRef = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const listEl = listRef.current;
    if (!listEl) return;

    const isVisible = listEl.offsetParent !== null;
    if (!isVisible) {
      prevPositionsRef.current = new Map();
      prevSigRef.current = schedulesSig;
      return;
    }

    const cardEls = Array.from(
      listEl.querySelectorAll<HTMLElement>("[data-schedule-id]")
    );
    const nextPositions = new Map<string, number>();
    for (const el of cardEls) {
      const id = el.dataset.scheduleId;
      if (id) {
        nextPositions.set(id, el.getBoundingClientRect().top);
      }
    }

    const prevPositions = prevPositionsRef.current;
    const prevSig = prevSigRef.current;
    prevPositionsRef.current = nextPositions;
    prevSigRef.current = schedulesSig;

    // Skip on initial mount or when the order/set hasn't changed
    if (prevSig === schedulesSig || cardEls.length === 0 || prevPositions.size === 0) {
      return;
    }

    // Cancel any in-flight animations from rapid slider/filter changes
    for (const anim of activeAnimsRef.current) {
      anim.cancel();
    }
    activeAnimsRef.current = [];

    let sharedCount = 0;
    for (const id of nextPositions.keys()) {
      if (prevPositions.has(id)) sharedCount += 1;
    }

    const canAnimate = typeof cardEls[0]?.animate === "function";
    if (!canAnimate) return;

    const easing = "cubic-bezier(0.22, 1, 0.36, 1)";
    const newAnims: Animation[] = [];

    if (sharedCount === 0) {
      // Complete replacement (e.g. 2 → 3 movies): gentle simultaneous settle (no flash to black)
      for (const el of cardEls.slice(0, 8)) {
        newAnims.push(
          el.animate(
            [
              { opacity: 0.65, transform: "translateY(6px)" },
              { opacity: 1, transform: "translateY(0)" },
            ],
            { duration: 180, easing }
          )
        );
      }
    } else {
      // Hybrid FLIP: shared cards glide to new rank, new cards settle in gently
      for (const el of cardEls) {
        const id = el.dataset.scheduleId;
        if (!id) continue;
        const prevTop = prevPositions.get(id);
        const nextTop = nextPositions.get(id);
        if (prevTop !== undefined && nextTop !== undefined) {
          const deltaY = prevTop - nextTop;
          if (Math.abs(deltaY) > 1 && Math.abs(deltaY) < 1800) {
            newAnims.push(
              el.animate(
                [
                  { transform: `translateY(${deltaY}px)` },
                  { transform: "translateY(0)" },
                ],
                { duration: 220, easing }
              )
            );
          }
        } else {
          newAnims.push(
            el.animate(
              [
                { opacity: 0.55, transform: "translateY(6px)" },
                { opacity: 1, transform: "translateY(0)" },
              ],
              { duration: 180, easing }
            )
          );
        }
      }
    }

    activeAnimsRef.current = newAnims;
  }, [schedulesSig]);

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
          <div className="bg-dark-card border border-dark-border rounded-lg p-16 text-center text-gray-400 space-y-3 shadow-sm">
            <Loader2 className="w-8 h-8 text-blue-600 dark:text-blue-400 animate-spin mx-auto" />
            <p className="font-semibold text-sm text-gray-200">Finding Marathon Schedules...</p>
            <p className="text-xs text-gray-400 max-w-sm mx-auto">
              Evaluating candidate showtimes, connections, and break windows.
            </p>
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
