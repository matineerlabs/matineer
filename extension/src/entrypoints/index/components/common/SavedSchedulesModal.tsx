import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Calendar,
  MapPin,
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
  todayStr: string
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
      subgroups.sort((a, b) => a.key.localeCompare(b.key));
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
    groups.sort((a, b) => a.key.localeCompare(b.key));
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
  onOpenInPlanner,
  onBrowseSchedules,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [groupBy, setGroupBy] = useState<GroupByMode>("date");

  useClickOutside({
    ref: modalRef,
    onClose,
    enabled: isOpen,
    closeOnEscape: false,
  });

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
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
        onCloseRef.current();
        return;
      }

      if (e.key === "Tab" && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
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
  }, [isOpen]);

  const groups = useMemo(
    () => groupSchedules(savedSchedules, groupBy, todayStr),
    [savedSchedules, groupBy, todayStr]
  );

  if (!isOpen) return null;

  const isSingle = savedSchedules.length === 1;

  const renderGroupList = (groups: ScheduleGroup[]) =>
    groups.map((group) => {
      if (isSingle && group.subgroups.length === 1 && group.subgroups[0]!.items.length === 1) {
        const subgroup = group.subgroups[0]!;
        const item = subgroup.items[0]!;
        const isUpcoming = !todayStr || subgroup.dateStr >= todayStr;

        return (
          <section key={group.key} className="space-y-2.5">
            <div className="flex items-center justify-between gap-3 py-1">
              <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 min-w-0 text-sm">
                <span className="inline-flex items-center gap-1.5 font-headline font-semibold text-ts-text min-w-0">
                  <Calendar className="w-4 h-4 text-ts-gold flex-shrink-0" />
                  <span className="truncate">{group.title}</span>
                </span>
                <span className="text-ts-outline text-xs select-none" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-xs text-ts-text min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-[#ADC6FF] flex-shrink-0" />
                  <span className="truncate">{subgroup.title}</span>
                </span>
              </div>

              {isUpcoming && onOpenInPlanner && (
                <button
                  type="button"
                  onClick={() => onOpenInPlanner(subgroup.theaterId, subgroup.dateStr)}
                  title="Switch planner to this theater and date"
                  className="px-2 py-0.5 rounded text-[11px] font-semibold text-[#ADC6FF] hover:text-ts-gold hover:bg-ts-high inline-flex items-center gap-1 transition-colors flex-shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                >
                  <span>Open in planner</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            <ScheduleCard
              key={item.id}
              schedule={item.schedule}
              savedAtLabel={formatSavedAgo(item.saved_at)}
              onRemove={() => onRemoveSchedule(item.id)}
            />
          </section>
        );
      }

      return (
        <section key={group.key} className="space-y-3">
          <div className="sticky top-0 z-20 py-1.5 bg-ts-card border-b border-ts-border flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2 min-w-0">
              {groupBy === "date" ? (
                <Calendar className="w-4 h-4 text-ts-gold flex-shrink-0" />
              ) : (
                <MapPin className="w-4 h-4 text-ts-gold flex-shrink-0" />
              )}
              <h3 className="font-headline font-semibold text-sm text-ts-text truncate">
                {group.title}
              </h3>
              {groups.length > 1 && (
                <span className="px-1.5 py-0.5 rounded-sm bg-ts-high font-mono text-[11px] text-ts-muted tabular-nums flex-shrink-0">
                  {group.count} {group.count === 1 ? "schedule" : "schedules"}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-4">
            {group.subgroups.map((subgroup) => {
              const isUpcoming = !todayStr || subgroup.dateStr >= todayStr;

              return (
                <div key={subgroup.key} className="flex flex-col gap-2">
                  <div className="sticky top-[33px] z-10 py-1 bg-ts-card flex items-center justify-between gap-3">
                    <div className="flex items-center space-x-1.5 text-xs font-semibold text-ts-text min-w-0 flex-1">
                      {groupBy === "date" ? (
                        <MapPin className="w-3.5 h-3.5 text-[#ADC6FF] flex-shrink-0" />
                      ) : (
                        <Calendar className="w-3.5 h-3.5 text-[#ADC6FF] flex-shrink-0" />
                      )}
                      <h4 className="font-semibold text-xs text-ts-text truncate">
                        {subgroup.title}
                      </h4>
                      {group.subgroups.length > 1 && (
                        <span className="font-mono text-[11px] text-ts-muted tabular-nums flex-shrink-0">
                          ({subgroup.items.length})
                        </span>
                      )}
                    </div>

                    {isUpcoming && onOpenInPlanner && (
                      <button
                        type="button"
                        onClick={() => onOpenInPlanner(subgroup.theaterId, subgroup.dateStr)}
                        title="Switch planner to this theater and date"
                        className="px-2 py-0.5 rounded text-[11px] font-semibold text-[#ADC6FF] hover:text-ts-gold hover:bg-ts-high inline-flex items-center gap-1 transition-colors flex-shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                      >
                        <span>Open in planner</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-2.5">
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
      );
    });

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Saved Schedules"
        className="w-full max-w-4xl bg-ts-card border border-ts-outline rounded-md shadow-2xl overflow-hidden p-5 space-y-3 text-ts-text flex flex-col max-h-[88vh] focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-ts-border flex-shrink-0 flex-wrap">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded bg-ts-low border border-ts-border flex items-center justify-center text-ts-gold">
              <Bookmark className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2">
              <h2 className="font-headline font-semibold text-base text-ts-text leading-tight">
                Saved Schedules
              </h2>
              {savedSchedules.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-ts-high font-mono text-[11px] text-ts-gold tabular-nums">
                  {savedSchedules.length} saved
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {savedSchedules.length > 1 && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ts-muted hidden sm:inline">
                  Group by
                </span>
                <div
                  role="group"
                  aria-label="Group saved schedules"
                  className="inline-flex rounded bg-ts-low border border-ts-border p-0.5 gap-0.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setGroupBy("date")}
                    aria-pressed={groupBy === "date"}
                    className={`px-2.5 py-1 rounded-sm font-semibold flex items-center space-x-1 transition-colors ${
                      groupBy === "date"
                        ? "bg-ts-gold text-ts-onGold"
                        : "text-ts-muted hover:text-ts-text"
                    }`}
                  >
                    <Calendar className="w-3 h-3" />
                    <span>By Date</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupBy("theater")}
                    aria-pressed={groupBy === "theater"}
                    className={`px-2.5 py-1 rounded-sm font-semibold flex items-center space-x-1 transition-colors ${
                      groupBy === "theater"
                        ? "bg-ts-gold text-ts-onGold"
                        : "text-ts-muted hover:text-ts-text"
                    }`}
                  >
                    <MapPin className="w-3 h-3" />
                    <span>By Theater</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded text-ts-muted hover:text-ts-text hover:bg-ts-high transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto space-y-6 pr-2 min-h-[200px]">
          {savedSchedules.length === 0 ? (
            <div className="rounded-md border border-dashed border-ts-border bg-ts-low p-12 flex flex-col items-center justify-center text-center gap-2.5">
              <Bookmark className="w-7 h-7 text-ts-muted" />
              <div className="font-headline text-sm font-semibold text-ts-text">
                No saved schedules yet
              </div>
              <p className="text-xs text-ts-muted max-w-md">
                Click <strong className="text-ts-text font-medium">Save</strong> on any itinerary in the{" "}
                <strong className="text-ts-text font-medium">Schedules</strong> tab to bookmark it here for
                comparing across dates and theaters.
              </p>
              {onBrowseSchedules && (
                <button
                  type="button"
                  onClick={onBrowseSchedules}
                  className="mt-1 inline-flex items-center px-3.5 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                >
                  Browse Schedules
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">{renderGroupList(groups)}</div>
          )}
        </div>
      </div>
    </div>
  );
};
