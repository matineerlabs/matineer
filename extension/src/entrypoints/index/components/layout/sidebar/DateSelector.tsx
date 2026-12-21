import React, { useState, useMemo, useRef } from "react";
import { Calendar } from "lucide-react";
import { DateOption } from "../../../types/api";
import { DatePickerModal } from "../../common/DatePickerModal";
import { useClickOutside } from "../../../hooks/useClickOutside";
import { getAvailableDates, formatLocalDateStr } from "../../../../../shared/utils/time";

export interface DateSelectorProps {
  dates?: DateOption[];
  selectedDate: string;
  todayStr?: string;
  selectedTheaterId: string;
  onSelectDate: (d: string) => void;
  isScraping: boolean;
  highlightDatePicker?: boolean;
}

export const DateSelector: React.FC<DateSelectorProps> = ({
  dates,
  selectedDate,
  todayStr,
  selectedTheaterId,
  onSelectDate,
  isScraping,
  highlightDatePicker = false,
}) => {
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useClickOutside(dropdownRef, () => setIsDatePickerOpen(false), isDatePickerOpen);

  const activeTodayStr = todayStr || formatLocalDateStr();
  const availableDates = useMemo(() => {
    if (dates) return dates;
    const [y, m, d] = activeTodayStr.split("-").map(Number);
    const baseDate = y && m && d ? new Date(y, m - 1, d) : new Date();
    return getAvailableDates(8, baseDate);
  }, [dates, activeTodayStr]);
  const quickPills = availableDates.slice(0, 8);
  const quickPillMatch = quickPills.find((d) => d.date_str === selectedDate);
  const isCustomDateSelected = Boolean(selectedDate && !quickPillMatch);

  const formatCustomDate = (dateStr: string) => {
    if (!dateStr) return "";
    try {
      const [y, m, d] = dateStr.split("-").map(Number);
      if (y === undefined || m === undefined || d === undefined || isNaN(y) || isNaN(m) || isNaN(d)) {
        return dateStr;
      }
      const dt = new Date(y, m - 1, d);
      return dt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        weekday: "short",
      });
    } catch {
      return dateStr;
    }
  };

  const activeDisplayLabel = quickPillMatch
    ? quickPillMatch.display_label
    : formatCustomDate(selectedDate);

  return (
    <section className="space-y-1.5 border-t border-ts-border pt-3">
      <div className="flex items-center space-x-2 text-ts-text font-semibold text-xs">
        <Calendar className="w-3.5 h-3.5 text-ts-gold" />
        <span>Date Selection</span>
      </div>

      {/* Quick Date Pills + Other Date Picker */}
      {!selectedTheaterId ? (
        <>
          <div className="py-3 px-2 rounded-md bg-ts-card/50 border border-dashed border-ts-border text-center text-xs text-ts-muted">
            Select a theater above to view available dates.
          </div>

          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => {
                if (selectedTheaterId && !isScraping) {
                  setIsDatePickerOpen((prev) => !prev);
                }
              }}
              disabled={!selectedTheaterId || isScraping}
              className="w-full py-1.5 px-2.5 rounded text-xs font-medium border flex items-center justify-between transition-colors duration-100 select-none opacity-50 cursor-not-allowed bg-ts-low border-ts-border/50 text-ts-outline"
              title="Select a theater first"
            >
              <div className="flex items-center space-x-1.5 truncate">
                <Calendar className="w-3.5 h-3.5 flex-shrink-0 text-ts-muted" />
                <span className="truncate">Other Date...</span>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-ts-muted">
                Calendar
              </span>
            </button>
          </div>
        </>
      ) : (
        <div
          className={`space-y-1.5 transition-all duration-150 ${
            highlightDatePicker && !selectedDate
              ? "rounded-md ring-1 ring-ts-gold/60 bg-ts-gold/5 p-1.5 -m-1.5"
              : ""
          }`}
        >
          <div className="grid grid-cols-4 gap-1">
            {quickPills.map((d) => {
              const isSelected = d.date_str === selectedDate;
              return (
                <button
                  key={d.date_str}
                  onClick={() => !isScraping && onSelectDate(d.date_str)}
                  disabled={isScraping}
                  className={`py-1.5 px-1 rounded text-xs font-semibold text-center transition-colors duration-100 ${
                    isScraping ? "opacity-60 cursor-not-allowed" : ""
                  } ${
                    isSelected
                      ? "bg-ts-gold text-ts-onGold"
                      : "border border-ts-border bg-ts-card hover:bg-ts-high text-ts-muted hover:text-ts-text"
                  }`}
                  title={isScraping ? "Showtimes are currently loading..." : undefined}
                >
                  {d.display_label}
                </button>
              );
            })}
          </div>

          {/* Secondary: Other Date Picker Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => {
                if (!isScraping) {
                  setIsDatePickerOpen((prev) => !prev);
                }
              }}
              disabled={isScraping}
              className={`w-full py-1.5 px-2.5 rounded text-xs font-medium border flex items-center justify-between transition-colors duration-100 select-none ${
                isScraping ? "opacity-60 cursor-not-allowed " : ""
              }${
                isCustomDateSelected
                  ? "bg-ts-gold text-ts-onGold border-ts-gold font-semibold"
                  : isDatePickerOpen
                  ? "bg-ts-high text-ts-text border-ts-gold"
                  : "bg-ts-card hover:bg-ts-high text-ts-muted hover:text-ts-text border-ts-border"
              }`}
              title={
                isScraping
                  ? "Showtimes are currently loading..."
                  : "Choose a specific calendar date"
              }
            >
              <div className="flex items-center space-x-1.5 truncate">
                <Calendar
                  className={`w-3.5 h-3.5 flex-shrink-0 ${
                    isCustomDateSelected ? "text-ts-onGold" : "text-ts-muted"
                  }`}
                />
                <span className="truncate">
                  {isCustomDateSelected ? `${activeDisplayLabel} (Custom)` : "Other Date..."}
                </span>
              </div>
              <span
                className={`font-mono text-[11px] uppercase tracking-wider ${
                  isCustomDateSelected ? "text-ts-onGold/80 font-semibold" : "text-ts-muted"
                }`}
              >
                {isCustomDateSelected ? "Change" : "Calendar"}
              </span>
            </button>

            {/* Calendar Popover */}
            <DatePickerModal
              isOpen={isDatePickerOpen}
              onClose={() => setIsDatePickerOpen(false)}
              selectedDate={selectedDate}
              todayStr={activeTodayStr}
              onSelectDate={onSelectDate}
            />
          </div>
        </div>
      )}
    </section>
  );
};
