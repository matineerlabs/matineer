import React, { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatLocalDateStr } from "../../../../shared/utils/time";

interface DatePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string; // "YYYY-MM-DD"
  todayStr?: string; // "YYYY-MM-DD"
  onSelectDate: (dateStr: string) => void;
}

export const DatePickerModal: React.FC<DatePickerModalProps> = ({
  isOpen,
  onClose,
  selectedDate,
  todayStr: todayStrProp,
  onSelectDate,
}) => {
  // Today in local timezone formatted as YYYY-MM-DD
  const todayStr = todayStrProp || formatLocalDateStr();
  const [todayY, todayM, todayD] = todayStr.split("-").map(Number);
  const today = todayY && todayM && todayD ? new Date(todayY, todayM - 1, todayD) : new Date();

  // Current view year & month (0-indexed)
  const initialYear = selectedDate ? parseInt(selectedDate.split("-")[0] ?? "", 10) || today.getFullYear() : today.getFullYear();
  const initialMonth = selectedDate ? (parseInt(selectedDate.split("-")[1] ?? "", 10) || (today.getMonth() + 1)) - 1 : today.getMonth();

  const [viewYear, setViewYear] = useState<number>(initialYear);
  const [viewMonth, setViewMonth] = useState<number>(initialMonth);

  // Sync view when modal opens or selectedDate changes
  useEffect(() => {
    if (isOpen) {
      if (selectedDate) {
        const parts = selectedDate.split("-").map(Number);
        const y = parts[0];
        const m = parts[1];
        if (y !== undefined && m !== undefined && !isNaN(y) && !isNaN(m)) {
          setViewYear(y);
          setViewMonth(m - 1);
        } else {
          setViewYear(today.getFullYear());
          setViewMonth(today.getMonth());
        }
      } else {
        setViewYear(today.getFullYear());
        setViewMonth(today.getMonth());
      }
    }
  }, [isOpen, selectedDate]);

  if (!isOpen) return null;

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Prevent navigating further back than current month of this year
  const isPrevDisabled =
    viewYear < today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth <= today.getMonth());

  // Generate calendar days
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay(); // 0 is Sun
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const calendarDays = [];
  // Leading empty blanks
  for (let i = 0; i < firstDayOfWeek; i++) {
    calendarDays.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    calendarDays.push(d);
  }

  // Quick-strip window (today + next 7 days = 8 days) for subtle calendar highlight
  const quickDates = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    quickDates.add(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Choose date"
      className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-md border border-ts-outline bg-ts-high shadow-2xl overflow-hidden flex flex-col text-ts-text"
    >
        {/* Month Header */}
        <div className="px-2 py-1.5 border-b border-ts-border bg-ts-card flex items-center justify-between">
          <button
            type="button"
            onClick={handlePrevMonth}
            disabled={isPrevDisabled}
            aria-label="Previous month"
            className="h-7 w-7 inline-flex items-center justify-center rounded-sm text-ts-muted hover:text-ts-text hover:bg-ts-high disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span className="font-headline font-semibold text-xs text-ts-text">
            {monthNames[viewMonth]} {viewYear}
          </span>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Next month"
            className="h-7 w-7 inline-flex items-center justify-center rounded-sm text-ts-muted hover:text-ts-text hover:bg-ts-high transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Weekday Labels */}
        <div className="px-2 pt-2 pb-1 grid grid-cols-7 text-center">
          {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
            <span key={day} className="text-[11px] font-semibold text-ts-muted">
              {day}
            </span>
          ))}
        </div>

        {/* Day Grid */}
        <div className="px-2 pb-2 grid grid-cols-7 gap-1">
          {calendarDays.map((dayNum, idx) => {
            if (dayNum === null) {
              return <div key={`empty-${idx}`} className="h-8" />;
            }

            const dayStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(
              dayNum
            ).padStart(2, "0")}`;

            const isPast = dayStr < todayStr;
            const isToday = dayStr === todayStr;
            const isSelected = dayStr === selectedDate;
            const isQuickStrip = quickDates.has(dayStr);

            let cellClass =
              "h-8 rounded-sm font-mono text-xs tabular-nums flex items-center justify-center transition-colors select-none ";
            if (isPast) {
              cellClass += "text-ts-muted opacity-30 cursor-not-allowed";
            } else if (isSelected) {
              cellClass += "bg-ts-gold text-ts-onGold font-semibold";
            } else if (isToday) {
              cellClass +=
                "border border-ts-gold text-ts-gold hover:bg-ts-card font-semibold";
            } else if (isQuickStrip) {
              cellClass +=
                "bg-ts-card text-ts-text hover:border hover:border-ts-outline";
            } else {
              cellClass += "text-ts-text hover:bg-ts-card";
            }

            return (
              <button
                key={dayStr}
                type="button"
                disabled={isPast}
                onClick={() => {
                  onSelectDate(dayStr);
                  onClose();
                }}
                className={cellClass}
              >
                {dayNum}
              </button>
            );
          })}
      </div>
    </div>
  );
};
