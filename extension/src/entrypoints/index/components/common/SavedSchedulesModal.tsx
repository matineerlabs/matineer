import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Calendar,
  ChevronDown,
  ChevronRight,
  MapPin,
  Trash2,
  X,
} from "lucide-react";
import type { SavedSchedule } from "../../types/api";
import { useClickOutside } from "../../hooks/useClickOutside";
import { ScheduleCard } from "../schedules/ScheduleCard";

export interface SavedSchedulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  savedSchedules: SavedSchedule[];
  todayStr: string;
  onRemoveSchedule: (id: string) => void;
  onClearPastSchedules: () => void;
  onOpenInPlanner?: (theaterId: string, dateStr: string) => void;
  onBrowseSchedules?: () => void;
}

type GroupByMode = "date" | "theater";

interface ScheduleSubgroup {
  key: string;
  title: string;
  theaterId: string;
  dateStr: string;
  items: SavedSchedule[];
}

interface ScheduleGroup {
  key: string;
  title: string;
  count: number;
  subgroups: ScheduleSubgroup[];
}

function parseLocalDate(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getRelativeDayTag(dateStr: string, todayStr: string): string | null {
  if (!todayStr) return null;
  if (dateStr === todayStr) return "Today";
  const d = parseLocalDate(dateStr);
  const today = parseLocalDate(todayStr);
  if (!d || !today) return null;
  const diffDays = Math.round((d.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays === 1) return "Tomorrow";
  return null;
}

export function formatSavedDateLabel(dateStr: string, todayStr: string): string {
  const d = parseLocalDate(dateStr);
  if (!d) return dateStr;
  const formatted = d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
  const tag = getRelativeDayTag(dateStr, todayStr);
  return tag ? `${formatted} · ${tag}` : formatted;
}

export function formatSavedDateShort(dateStr: string, todayStr: string): string {
  const d = parseLocalDate(dateStr);
  if (!d) return dateStr;
  const formatted = d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const tag = getRelativeDayTag(dateStr, todayStr);
  return tag === "Today" ? `Today · ${formatted}` : formatted;
}

function groupSchedules(
  items: SavedSchedule[],
  groupBy: GroupByMode,
  todayStr: string,
  isPast: boolean
): ScheduleGroup[] {
  const map = new Map<
    string,
    { key: string; title: string; count: number; subMap: Map<string, ScheduleSubgroup> }
  >();

  for (const item of items) {
    const key = groupBy === "date" ? item.date_str : item.theater_id;
    const title =
      groupBy === "date"
        ? formatSavedDateLabel(item.date_str, todayStr)
        : item.theater_name || item.theater_id;

    const subKey = groupBy === "date" ? item.theater_id : item.date_str;
    const subTitle =
      groupBy === "date"
        ? item.theater_name || item.theater_id
        : formatSavedDateShort(item.date_str, todayStr);

    let group = map.get(key);
    if (!group) {
      group = { key, title, count: 0, subMap: new Map() };
      map.set(key, group);
    }
    group.count += 1;

    let subgroup = group.subMap.get(subKey);
    if (!subgroup) {
      subgroup = {
        key: subKey,
        title: subTitle,
        theaterId: item.theater_id,
        dateStr: item.date_str,
        items: [],
      };
      group.subMap.set(subKey, subgroup);
    }
    subgroup.items.push(item);
  }

  const groups: ScheduleGroup[] = Array.from(map.values()).map((g) => {
    const subgroups = Array.from(g.subMap.values());
    if (groupBy === "date") {
      subgroups.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      subgroups.sort((a, b) =>
        isPast ? b.key.localeCompare(a.key) : a.key.localeCompare(b.key)
      );
    }
    for (const sg of subgroups) {
      sg.items.sort((a, b) => a.schedule.start_min - b.schedule.start_min);
    }
    return {
      key: g.key,
      title: g.title,
      count: g.count,
      subgroups,
    };
  });

  if (groupBy === "date") {
    groups.sort((a, b) =>
      isPast ? b.key.localeCompare(a.key) : a.key.localeCompare(b.key)
    );
  } else {
    groups.sort((a, b) => a.title.localeCompare(b.title));
  }

  return groups;
}

export function formatSavedAgo(savedAt: number, nowMs: number = Date.now()): string | null {
  if (!Number.isFinite(savedAt) || savedAt <= 0) return null;
  const diffMin = Math.max(0, Math.floor((nowMs - savedAt) / 60000));
  if (diffMin < 1) return "Saved just now";
  if (diffMin < 60) return `Saved ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Saved ${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `Saved ${diffDays}d ago`;
}

export const SavedSchedulesModal: React.FC<SavedSchedulesModalProps> = ({
  isOpen,
  onClose,
  savedSchedules,
  todayStr,
  onRemoveSchedule,
  onClearPastSchedules,
  onOpenInPlanner,
  onBrowseSchedules,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const clearPastCancelRef = useRef<HTMLButtonElement>(null);
  const [groupBy, setGroupBy] = useState<GroupByMode>("date");
  const [isPastExpanded, setIsPastExpanded] = useState<boolean>(false);
  const [confirmingClearPast, setConfirmingClearPast] = useState<boolean>(false);

  useClickOutside({
    ref: modalRef,
    onClose,
    enabled: isOpen,
    closeOnEscape: false,
  });

  useEffect(() => {
    if (!isOpen) {
      setConfirmingClearPast(false);
      previousFocusRef.current?.focus?.();
      previousFocusRef.current = null;
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    modalRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (modalRef.current?.querySelector('[data-booking-open="true"]')) {
          return;
        }
        onClose();
        return;
      }

      if (e.key === "Tab" && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && (document.activeElement === first || document.activeElement === modalRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (confirmingClearPast) {
      clearPastCancelRef.current?.focus();
    }
  }, [confirmingClearPast]);

  const { upcoming, past } = useMemo(() => {
    const up: SavedSchedule[] = [];
    const pa: SavedSchedule[] = [];
    for (const s of savedSchedules) {
      if (todayStr && s.date_str < todayStr) {
        pa.push(s);
      } else {
        up.push(s);
      }
    }
    return { upcoming: up, past: pa };
  }, [savedSchedules, todayStr]);

  const upcomingGroups = useMemo(
    () => groupSchedules(upcoming, groupBy, todayStr, false),
    [upcoming, groupBy, todayStr]
  );

  const pastGroups = useMemo(
    () => groupSchedules(past, groupBy, todayStr, true),
    [past, groupBy, todayStr]
  );

  if (!isOpen) return null;

  const renderGroupList = (groups: ScheduleGroup[]) =>
    groups.map((group) => (
      <section key={group.key} className="space-y-2.5">
        <div className="sticky top-0 z-20 h-7 bg-dark-card flex items-center justify-between border-b border-dark-border/70">
          <div className="flex items-center space-x-2 text-xs font-bold text-gray-200 min-w-0">
            {groupBy === "date" ? (
              <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
            ) : (
              <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
            )}
            <h3 className="font-bold text-xs text-gray-200 truncate">{group.title}</h3>
            <span className="bg-dark-surface border border-dark-border text-gray-300 px-1.5 py-0.5 rounded-full text-[10px] font-semibold leading-none flex-shrink-0">
              {group.count}
            </span>
          </div>
        </div>

        <div className="space-y-3.5">
          {group.subgroups.map((subgroup) => {
            const isUpcoming = !todayStr || subgroup.dateStr >= todayStr;

            return (
              <div key={subgroup.key} className="space-y-2">
                <div className="sticky top-7 z-10 min-h-8 py-1 bg-dark-card flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center space-x-1.5 text-xs font-semibold text-gray-300 min-w-0">
                    {groupBy === "date" ? (
                      <MapPin className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                    ) : (
                      <Calendar className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                    )}
                    <h4 className="font-semibold text-xs text-gray-200 break-words">
                      {subgroup.title}
                    </h4>
                  </div>

                  {isUpcoming && onOpenInPlanner && (
                    <button
                      type="button"
                      onClick={() => onOpenInPlanner(subgroup.theaterId, subgroup.dateStr)}
                      title="Switch planner to this theater and date"
                      className="px-2 py-0.5 rounded-md bg-dark-surface hover:bg-dark-hover border border-dark-border hover:border-blue-500/60 text-[11px] font-semibold text-gray-200 hover:text-blue-600 dark:hover:text-blue-300 inline-flex items-center space-x-1 transition flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <span>Open in planner</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {subgroup.items.map((item) => (
                    <ScheduleCard
                      key={item.id}
                      schedule={item.schedule}
                      savedAtLabel={formatSavedAgo(item.saved_at)}
                      onRemove={() => onRemoveSchedule(item.id)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    ));

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Saved Schedules"
        className="w-full max-w-4xl bg-dark-card border border-dark-border rounded-xl shadow-2xl overflow-hidden p-5 space-y-4 text-gray-200 flex flex-col max-h-[88vh] focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-dark-border/80 flex-shrink-0 flex-wrap">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-dark-surface border border-dark-border flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Bookmark className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="font-bold text-base text-gray-100 leading-tight">
                  Saved Schedules
                </h2>
                {upcoming.length > 0 && (
                  <span className="bg-brand-blue/20 text-blue-600 dark:text-blue-300 border border-brand-blue/30 px-2 py-0.5 rounded-full text-[11px] font-bold">
                    {upcoming.length} upcoming
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-400 leading-tight">
                Compare bookmarked itineraries across dates and theaters
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {savedSchedules.length > 0 && (
              <div
                role="group"
                aria-label="Group saved schedules"
                className="inline-flex rounded-lg bg-dark-surface border border-dark-border p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setGroupBy("date")}
                  aria-pressed={groupBy === "date"}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center space-x-1 transition ${
                    groupBy === "date"
                      ? "bg-brand-blue text-brand-text shadow-sm"
                      : "text-gray-400 hover:text-gray-100"
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  <span>By Date</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGroupBy("theater")}
                  aria-pressed={groupBy === "theater"}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center space-x-1 transition ${
                    groupBy === "theater"
                      ? "bg-brand-blue text-brand-text shadow-sm"
                      : "text-gray-400 hover:text-gray-100"
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  <span>By Theater</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-dark-surface transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto space-y-6 pr-1 min-h-[200px]">
          {savedSchedules.length === 0 ? (
            <div className="bg-dark-surface/50 border border-dark-border/80 rounded-lg p-12 text-center text-gray-400 space-y-3">
              <div className="w-10 h-10 rounded-full bg-dark-card border border-dark-border flex items-center justify-center mx-auto text-blue-600 dark:text-blue-400">
                <Bookmark className="w-5 h-5" />
              </div>
              <div className="text-sm font-semibold text-gray-200">
                No saved schedules yet
              </div>
              <p className="text-xs text-gray-400 max-w-md mx-auto">
                Click <strong className="text-gray-200 font-medium">Save</strong> on any itinerary in the{" "}
                <strong className="text-gray-200 font-medium">Schedules</strong> tab to bookmark it here for
                comparing across dates and theaters.
              </p>
              {onBrowseSchedules && (
                <button
                  type="button"
                  onClick={onBrowseSchedules}
                  className="mt-2 inline-flex items-center px-3.5 py-1.5 rounded-lg bg-brand-blue hover:bg-brand-blueHover text-brand-text text-xs font-bold shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  Browse Schedules
                </button>
              )}
            </div>
          ) : (
            <>
              {upcomingGroups.length > 0 ? (
                <div className="space-y-6">{renderGroupList(upcomingGroups)}</div>
              ) : (
                <div className="bg-dark-surface/40 border border-dark-border/70 rounded-lg p-6 text-center text-xs text-gray-400">
                  No upcoming saved schedules. Your past itineraries are archived below.
                </div>
              )}

              {past.length > 0 && (
                <div className="border border-dark-border/80 rounded-lg bg-dark-surface/40">
                  <div
                    className={`flex items-center justify-between px-3.5 py-2.5 bg-dark-surface/70 ${
                      isPastExpanded ? "rounded-t-lg" : "rounded-lg"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setIsPastExpanded((prev) => !prev)}
                      aria-expanded={isPastExpanded}
                      className="flex items-center space-x-2 text-xs font-bold text-gray-300 hover:text-gray-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                    >
                      {isPastExpanded ? (
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-gray-400" />
                      )}
                      <span>Past Itineraries ({past.length})</span>
                    </button>

                    {confirmingClearPast ? (
                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmingClearPast(false);
                            onClearPastSchedules();
                          }}
                          className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold transition shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                        >
                          Confirm
                        </button>
                        <button
                          ref={clearPastCancelRef}
                          type="button"
                          onClick={() => setConfirmingClearPast(false)}
                          className="px-2 py-1 rounded text-[11px] text-gray-400 hover:text-gray-100 hover:bg-dark-border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingClearPast(true)}
                        className="px-2.5 py-1 rounded bg-dark-card hover:bg-red-50 dark:hover:bg-red-950/40 border border-dark-border hover:border-red-300 dark:hover:border-red-500/50 text-[11px] font-semibold text-gray-300 hover:text-red-700 dark:hover:text-red-300 flex items-center space-x-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear Past</span>
                      </button>
                    )}
                  </div>

                  {isPastExpanded && (
                    <div className="p-3.5 space-y-6 border-t border-dark-border/70 rounded-b-lg">
                      {renderGroupList(pastGroups)}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
