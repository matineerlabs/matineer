import { TimelineItemType, isPremiumFormat } from "../../../../shared/types/movie";
import { formatDisplayName } from "../../../../shared/types/formats";
import { getBreakDisplayName } from "../../../../shared/types/breaks";
import { formatDurationMinutes } from "../../../../shared/utils/time";
import { safeHttpUrl } from "../../../../shared/utils/url";
import React, { useRef, useState } from "react";
import { Bookmark, Clock, Film, Sparkles, Trash2 } from "lucide-react";
import { Schedule } from "../../types/api";
import { TimelineBar, getTimelineItemKey } from "./TimelineBar";
import { AuditoriumDropdown } from "./AuditoriumDropdown";
import { useClickOutside } from "../../hooks/useClickOutside";

interface ScheduleCardProps {
  schedule: Schedule;
  rank?: number;
  savedAtLabel?: string | null;
  isSaved?: boolean;
  onToggleSave?: () => void;
  onRemove?: () => void;
}

export const ScheduleCard: React.FC<ScheduleCardProps> = ({
  schedule,
  rank,
  savedAtLabel,
  isSaved = false,
  onToggleSave,
  onRemove,
}) => {
  const [openBookingDropdownIdx, setOpenBookingDropdownIdx] = useState<number | null>(null);
  const [hoveredItemKey, setHoveredItemKey] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState<boolean>(false);
  const [failedPosters, setFailedPosters] = useState<Record<string, boolean>>({});
  const removeRef = useRef<HTMLDivElement>(null);

  useClickOutside(removeRef, () => setConfirmingRemove(false), confirmingRemove);

  useClickOutside({
    onClose: () => setOpenBookingDropdownIdx(null),
    enabled: openBookingDropdownIdx !== null,
    ignoreSelector: openBookingDropdownIdx !== null
      ? `[data-booking-menu="${openBookingDropdownIdx}"]`
      : undefined,
  });

  const totalSpanMin = Math.max(0, schedule.end_min - schedule.start_min);
  const durationStr = formatDurationMinutes(totalSpanMin);

  const relaxations = schedule.relaxations || [];
  const startWindowRel = relaxations.find((r) => r.type === "time_window" && r.target === "start");
  const endWindowRel = relaxations.find((r) => r.type === "time_window" && r.target === "end");
  const omittedBreakRels = relaxations.filter((r) => r.type === "break_omitted");
  const waitMinutes = Number.isFinite(schedule.total_wasted_wait_min)
    ? Math.max(0, Math.round(schedule.total_wasted_wait_min))
    : 0;
  const hasWait = waitMinutes > 0;
  const hasHeaderBadges = omittedBreakRels.length > 0 || hasWait || Boolean(schedule.has_premium);
  const hasActions = Boolean(onToggleSave || onRemove);

  return (
    <div
      className={`bg-ts-card border border-ts-border rounded-md p-4 space-y-3 hover:border-ts-outline/60 transition-colors ${
        openBookingDropdownIdx !== null ? "relative z-30" : "relative"
      }`}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between flex-wrap gap-2.5">
        <div className="flex items-center space-x-2.5 min-w-0 flex-wrap gap-y-1">
          {rank !== undefined && (
            <span className="bg-ts-dim border border-ts-border text-ts-text font-mono font-semibold text-xs px-2 py-0.5 rounded-sm flex-shrink-0 tabular-nums">
              #{rank}
            </span>
          )}
          <div className="flex items-baseline space-x-2">
            <span className="font-headline font-semibold text-ts-text text-[15px] tabular-nums">
              {schedule.start_time_str} – {schedule.end_time_str}
            </span>
            <span className="text-xs text-ts-muted tabular-nums">
              ({durationStr})
            </span>
          </div>
          {savedAtLabel && (
            <span className="text-[11px] text-ts-muted font-medium">
              · {savedAtLabel}
            </span>
          )}
          {(startWindowRel || endWindowRel) && (
            <span className="text-[11px] font-medium text-ts-warning">
              · {[startWindowRel?.note || startWindowRel?.description, endWindowRel?.note || endWindowRel?.description].filter(Boolean).join(", ")}
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2 text-xs flex-wrap gap-y-1">
          {omittedBreakRels.map((rel, rIdx) => (
            <span
              key={`omitted-${rIdx}`}
              className="text-[11px] font-medium px-2 py-1 rounded-sm bg-ts-warning/15 text-ts-warning border border-ts-warning/30"
            >
              {rel.note || rel.description}
            </span>
          ))}

          {hasWait && (
            <span className="text-ts-muted bg-ts-high px-2 py-1 rounded flex items-center space-x-1.5 font-medium text-[11px] tabular-nums">
              <Clock className="w-3 h-3 text-ts-muted" />
              <span>{formatDurationMinutes(waitMinutes)} wait</span>
            </span>
          )}

          {schedule.has_premium && (
            <span className="bg-ts-premiumContainer text-ts-onPremiumContainer font-semibold px-2 py-1 rounded flex items-center space-x-1">
              <Sparkles className="w-3 h-3 text-[#E8CCFF]" />
              <span>
                {(schedule.premium_movie_count ?? 0) > 0
                  ? `${schedule.premium_movie_count} Premium`
                  : "Premium"}
              </span>
            </span>
          )}

          {hasActions && (
            <div
              className={`flex items-center space-x-1.5 ${
                hasHeaderBadges ? "pl-2 border-l border-ts-border" : ""
              }`}
            >
              {onToggleSave && (
                <button
                  type="button"
                  onClick={onToggleSave}
                  aria-pressed={isSaved}
                  aria-label={isSaved ? "Saved schedule (click to remove)" : "Save schedule"}
                  title={isSaved ? "Remove from saved schedules" : "Save schedule for comparison"}
                  className={`px-2.5 py-1 rounded border flex items-center space-x-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold ${
                    isSaved
                      ? "bg-ts-gold hover:bg-ts-goldContainer border-ts-gold text-ts-onGold font-semibold"
                      : "bg-ts-high hover:border-ts-gold border-ts-border text-ts-text font-semibold"
                  }`}
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${
                      isSaved ? "fill-current" : "text-ts-muted"
                    }`}
                  />
                  <span>{isSaved ? "Saved" : "Save"}</span>
                </button>
              )}

              {onRemove && (
                <div className="relative" ref={removeRef}>
                  <button
                    type="button"
                    onClick={() => setConfirmingRemove((prev) => !prev)}
                    aria-expanded={confirmingRemove}
                    aria-label="Remove saved schedule"
                    title="Remove saved schedule"
                    className={`p-1.5 rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                      confirmingRemove
                        ? "bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-500/50 text-red-700 dark:text-red-300"
                        : "bg-dark-bg hover:bg-red-50 dark:hover:bg-red-950/40 border-dark-border hover:border-red-300 dark:hover:border-red-500/50 text-gray-400 hover:text-red-700 dark:hover:text-red-300"
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>

                  {confirmingRemove && (
                    <div
                      role="group"
                      aria-label="Confirm removal"
                      className="absolute right-0 top-full mt-1 z-30 bg-dark-card border border-dark-border rounded-md shadow-xl p-1 flex items-center space-x-1 whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingRemove(false);
                          onRemove();
                        }}
                        className="px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold transition shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingRemove(false)}
                        className="px-2 py-1 rounded text-[11px] text-gray-400 hover:text-gray-100 hover:bg-dark-hover transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Visual Timeline Bar with Gantt Hover Emphasis */}
      <TimelineBar
        items={schedule.timeline_items}
        totalStartMin={schedule.start_min}
        totalEndMin={schedule.end_min}
        hoveredKey={hoveredItemKey}
        onHoverKey={setHoveredItemKey}
      />

      {/* Detailed Itinerary List */}
      <div className="space-y-2 pt-1 text-xs">
          {schedule.timeline_items.map((item, idx) => {
            const itemKey = getTimelineItemKey(item, idx);
            const isHovered = hoveredItemKey === itemKey;

            if (item.item_type === TimelineItemType.MOVIE && item.showing) {
              const s = item.showing;
              const fmtName = formatDisplayName(s.format_name);
              const isPrem = s.is_premium || isPremiumFormat(fmtName);

              const cardBorderClass = isPrem
                ? isHovered
                  ? "border-[#E8CCFF]/60 ring-1 ring-inset ring-ts-premium/40"
                  : "border-ts-border"
                : isHovered
                ? "border-[#ADC6FF]/60 ring-1 ring-inset ring-ts-regular/40"
                : "border-ts-border";

              const prevItem = idx > 0 ? schedule.timeline_items[idx - 1] : null;
              const zeroGapMinWaitRel =
                prevItem?.item_type === TimelineItemType.MOVIE
                  ? relaxations.find(
                      (r) => r.type === "min_wait" && r.target === s.title
                    )
                  : undefined;

              return (
                <React.Fragment key={itemKey}>
                  {zeroGapMinWaitRel && (
                    <div className="text-[11px] pl-4 py-0.5 border-l-2 my-0.5 flex items-center space-x-1 border-l-amber-500/60 dark:border-l-amber-400/60 text-amber-900 dark:text-amber-100 font-medium">
                      <span>
                        Back-to-back (0m wait)
                        <span className="text-amber-700 dark:text-amber-400">
                          {" "}· {zeroGapMinWaitRel.note || zeroGapMinWaitRel.description}
                        </span>
                      </span>
                    </div>
                  )}
                  <div
                    className={`bg-ts-low border rounded px-3 py-2 flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap transition-all duration-150 ${cardBorderClass} ${
                      openBookingDropdownIdx === idx ? "relative z-20" : "relative z-0"
                    }`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                      {/* Format indicator bar */}
                      <span
                        className={`w-1.5 self-stretch rounded-full flex-shrink-0 ${
                          isPrem ? "bg-ts-premium" : "bg-ts-regular"
                        }`}
                        aria-hidden="true"
                      />

                      {/* Poster thumbnail */}
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-ts-dim border border-ts-border flex-shrink-0 flex items-center justify-center">
                        {safeHttpUrl(s.poster_url) && !failedPosters[s.poster_url!] ? (
                          <img
                            src={safeHttpUrl(s.poster_url)!}
                            alt={s.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedPosters((prev) => ({ ...prev, [s.poster_url!]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-4 h-4 text-ts-outline" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-ts-text flex items-center flex-wrap gap-x-3 gap-y-0.5">
                          <span className="truncate text-[13px]">{s.title}</span>
                          <span className="inline-flex items-center gap-x-1.5 flex-shrink-0">
                            <span
                              className={`text-[10px] font-medium leading-tight px-1.5 py-0.5 rounded-sm whitespace-nowrap inline-flex items-center space-x-1 ${
                                isPrem
                                  ? "bg-ts-premium/15 text-[#E8CCFF]/85"
                                  : "bg-ts-regular/10 text-[#ADC6FF]/80"
                              }`}
                            >
                              {isPrem && <Sparkles className="w-2.5 h-2.5 flex-shrink-0" />}
                              <span>{fmtName}</span>
                            </span>
                            {s.is_format_fallback && (
                              <span className="text-[11px] font-normal text-ts-warning whitespace-nowrap">
                                · unselected format
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="text-[11px] text-ts-muted truncate mt-0.5 tabular-nums">
                          <span>Showtime <strong className="text-ts-text font-semibold">{s.start_time_str}</strong></span>
                          <span className="text-ts-outline mx-1.5">·</span>
                          <span>Feature {s.feature_start_str} – {s.end_time_str}</span>
                        </div>
                      </div>
                    </div>

                    {/* Booking link button */}
                    <AuditoriumDropdown
                      urls={s.booking_urls && s.booking_urls.length > 0 ? s.booking_urls : (s.booking_url ? [s.booking_url] : [])}
                      movieTitle={s.title}
                      startTimeStr={s.start_time_str}
                      isOpen={openBookingDropdownIdx === idx}
                      onToggle={() => setOpenBookingDropdownIdx((prev) => (prev === idx ? null : idx))}
                      onClose={() => setOpenBookingDropdownIdx(null)}
                      menuIndex={idx}
                    />
                  </div>
                </React.Fragment>
              );
          } else if (item.item_type === TimelineItemType.BREAK) {
            const breakNotes = relaxations
              .filter(
                (r) =>
                  (r.type === "break_added" || r.type === "break_resized" || r.type === "break_window") &&
                  r.target === item.label &&
                  (r.start_min === undefined || r.start_min === item.start_min)
              )
              .map((r) => r.note || r.description);

            return (
              <div
                key={itemKey}
                className={`text-[11px] pl-[15px] pr-3 py-1.5 flex items-center space-x-2 font-medium tabular-nums rounded border transition-colors duration-100 bg-[#2E1E0A] ${
                  isHovered
                    ? "border-[#F59E0B] ring-1 ring-inset ring-[#F59E0B]/40 text-white"
                    : "border-[#F59E0B]/30 text-[#FCD34D]"
                }`}
              >
                <span
                  className={`w-0.5 h-3 flex-shrink-0 ${
                    isHovered ? "bg-[#FBBF24]" : "bg-[#F59E0B]"
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {getBreakDisplayName(item.label)}: {item.start_str} – {item.end_str} ({formatDurationMinutes(item.duration_min)})
                  {breakNotes.length > 0 && (
                    <span className="font-normal text-[#FCD34D]/80">
                      {" "}· {breakNotes.join(", ")}
                    </span>
                  )}
                </span>
              </div>
            );
          } else if (item.item_type === TimelineItemType.GAP && item.duration_min > 0) {
            // Find the next movie in the timeline to check for wait relaxations
            const nextMovieIdx = schedule.timeline_items.findIndex(
              (it, i) => i > idx && it.item_type === TimelineItemType.MOVIE
            );
            const nextMovieItem = nextMovieIdx !== -1 ? schedule.timeline_items[nextMovieIdx] : undefined;
            const isLastGapBeforeNextMovie =
              nextMovieIdx !== -1 &&
              !schedule.timeline_items
                .slice(idx + 1, nextMovieIdx)
                .some((it) => it.item_type === TimelineItemType.GAP && it.duration_min > 0);
            const waitRel =
              nextMovieItem?.showing && isLastGapBeforeNextMovie
                ? relaxations.find(
                    (r) =>
                      (r.type === "max_wait" || r.type === "min_wait") &&
                      r.target === nextMovieItem.showing!.title
                  )
                : undefined;

            return (
              <div
                key={itemKey}
                className={`text-[11px] pl-[15px] pr-3 py-0.5 flex items-center space-x-2 font-medium tabular-nums ${
                  isHovered ? "text-ts-text" : "text-ts-muted"
                }`}
              >
                <span className={`w-0.5 h-3 flex-shrink-0 ${isHovered ? "bg-[#ADC6FF]" : "bg-ts-outline"}`} />
                <span>
                  Wait {formatDurationMinutes(item.duration_min)} until the next showtime
                  {waitRel && (
                    <span className="text-ts-warning">
                      {" "}· {waitRel.note || waitRel.description}
                    </span>
                  )}
                </span>
              </div>
            );
          } else if (item.item_type === TimelineItemType.FAST_CONNECTION || (item.item_type === TimelineItemType.GAP && item.duration_min < 0)) {
            const overlapMin = Math.abs(item.duration_min);
            const nextItem = schedule.timeline_items[idx + 1];
            const trailerDur = nextItem?.showing?.trailer_min ?? 25;
            const remainingTrailerMin = Math.max(0, trailerDur - overlapMin);
            const waitRel = nextItem?.showing
              ? relaxations.find(
                  (r) => r.type === "min_wait" && r.target === nextItem.showing!.title
                )
              : undefined;

            return (
              <div
                key={itemKey}
                className={`text-[11px] pl-[15px] pr-3 py-0.5 flex items-center space-x-2 font-medium tabular-nums rounded transition-colors duration-100 ${
                  isHovered
                    ? "bg-slate-700/40 text-white"
                    : "text-slate-300"
                }`}
              >
                <span className={`w-0.5 h-3 flex-shrink-0 ${isHovered ? "bg-slate-200" : "bg-slate-400/70"}`} />
                <span>
                  Skip {formatDurationMinutes(overlapMin)} of trailers · {formatDurationMinutes(remainingTrailerMin)} until the next feature begins
                  {waitRel && (
                    <span className="text-ts-warning">
                      {" "}· {waitRel.note || waitRel.description}
                    </span>
                  )}
                </span>
              </div>
            );
          }
          return null;
        })}
      </div>
    </div>
  );
};
