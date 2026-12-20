import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Coffee,
  Pause,
  Plus,
  Utensils,
  X,
  LucideIcon,
} from "lucide-react";
import { useMarathonConfig } from "../../../context/MarathonConfigContext";
import { BREAK_INTENTS_MAP, BreakIntent } from "../../../../../shared/types/breaks";

export interface BreakPresentationInfo {
  title: string;
  icon: LucideIcon;
  sizes: string[];
  defaultSize: string;
}

const ICON_MAP: Record<BreakIntent, LucideIcon> = {
  Lunch: Utensils,
  Dinner: Utensils,
  Intermission: Pause,
};

export const BREAK_INFO: Record<BreakIntent, BreakPresentationInfo> = {
  Lunch: {
    title: BREAK_INTENTS_MAP.Lunch.title,
    icon: ICON_MAP.Lunch,
    sizes: BREAK_INTENTS_MAP.Lunch.sizes,
    defaultSize: BREAK_INTENTS_MAP.Lunch.defaultSize,
  },
  Dinner: {
    title: BREAK_INTENTS_MAP.Dinner.title,
    icon: ICON_MAP.Dinner,
    sizes: BREAK_INTENTS_MAP.Dinner.sizes,
    defaultSize: BREAK_INTENTS_MAP.Dinner.defaultSize,
  },
  Intermission: {
    title: BREAK_INTENTS_MAP.Intermission.title,
    icon: ICON_MAP.Intermission,
    sizes: BREAK_INTENTS_MAP.Intermission.sizes,
    defaultSize: BREAK_INTENTS_MAP.Intermission.defaultSize,
  },
};

export const BreakConfigurator: React.FC = () => {
  const {
    breaks,
    numMovies,
    onAddBreak,
    onRemoveBreak,
    onUpdateBreakSize,
  } = useMarathonConfig();

  const [removingId, setRemovingId] = useState<string | null>(null);
  const removeTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timers = removeTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const hasLunch = breaks.some((b) => b.intent === "Lunch");
  const hasDinner = breaks.some((b) => b.intent === "Dinner");
  const maxAllowedBreaks = Math.max(0, numMovies - 1);
  const isMaxBreaksReached = breaks.length >= maxAllowedBreaks;

  const isLunchDisabled = hasLunch || isMaxBreaksReached;
  const isDinnerDisabled = hasDinner || isMaxBreaksReached;
  const isIntermissionDisabled = isMaxBreaksReached;

  const maxBreaksTooltip = `Maximum ${maxAllowedBreaks} ${
    maxAllowedBreaks === 1 ? "break" : "breaks"
  } allowed for ${numMovies} ${numMovies === 1 ? "movie" : "movies"}`;

  const handleRemove = (id: string) => {
    setRemovingId(id);
    const existing = removeTimersRef.current.get(id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      removeTimersRef.current.delete(id);
      onRemoveBreak(id);
      setRemovingId((curr) => (curr === id ? null : curr));
    }, 75);
    removeTimersRef.current.set(id, timer);
  };

  return (
    <section className="space-y-2 border-t border-ts-border pt-3">
      <div className="flex items-center space-x-2 text-ts-text font-semibold text-xs">
        <Coffee className="w-3.5 h-3.5 text-ts-gold" />
        <span>Flexible Activity Breaks</span>
      </div>

      {/* Add Break Buttons */}
      <div className="grid grid-cols-3 gap-1">
        <button
          onClick={() => onAddBreak("Lunch")}
          disabled={isLunchDisabled}
          title={
            isMaxBreaksReached
              ? maxBreaksTooltip
              : hasLunch
              ? "Only 1 Lunch break allowed"
              : "Add Lunch break"
          }
          className={`text-xs font-semibold py-1.5 rounded flex items-center justify-center space-x-1 border transition-colors duration-100 ${
            isLunchDisabled
              ? "bg-ts-low text-ts-outline border-ts-border/50 cursor-not-allowed"
              : "bg-ts-card hover:bg-ts-high text-ts-text border-ts-border hover:border-ts-gold"
          }`}
        >
          <Plus className={`w-3 h-3 ${isLunchDisabled ? "text-ts-outline" : "text-ts-muted"}`} />
          <span>Lunch</span>
        </button>
        <button
          onClick={() => onAddBreak("Dinner")}
          disabled={isDinnerDisabled}
          title={
            isMaxBreaksReached
              ? maxBreaksTooltip
              : hasDinner
              ? "Only 1 Dinner break allowed"
              : "Add Dinner break"
          }
          className={`text-xs font-semibold py-1.5 rounded flex items-center justify-center space-x-1 border transition-colors duration-100 ${
            isDinnerDisabled
              ? "bg-ts-low text-ts-outline border-ts-border/50 cursor-not-allowed"
              : "bg-ts-card hover:bg-ts-high text-ts-text border-ts-border hover:border-ts-gold"
          }`}
        >
          <Plus className={`w-3 h-3 ${isDinnerDisabled ? "text-ts-outline" : "text-ts-muted"}`} />
          <span>Dinner</span>
        </button>
        <button
          onClick={() => onAddBreak("Intermission")}
          disabled={isIntermissionDisabled}
          title={isMaxBreaksReached ? maxBreaksTooltip : "Add Break"}
          className={`text-xs font-semibold py-1.5 rounded flex items-center justify-center space-x-1 border transition-colors duration-100 ${
            isIntermissionDisabled
              ? "bg-ts-low text-ts-outline border-ts-border/50 cursor-not-allowed"
              : "bg-ts-card hover:bg-ts-high text-ts-text border-ts-border hover:border-ts-gold"
          }`}
        >
          <Plus className={`w-3 h-3 ${isIntermissionDisabled ? "text-ts-outline" : "text-ts-muted"}`} />
          <span>Break</span>
        </button>
      </div>

      {/* Active Breaks List */}
      <div className="space-y-2 pt-1">
        {breaks.length === 0 ? (
          <p className="text-xs text-ts-outline italic text-center py-2">
            No breaks active (movies back-to-back)
          </p>
        ) : (
          breaks.map((b, idx) => {
            const info = BREAK_INFO[b.intent as BreakIntent] || BREAK_INFO.Lunch;
            const isInactive = idx >= maxAllowedBreaks;
            const isRemoving = removingId === b.id;
            return (
              <div
                key={b.id}
                className={`bg-ts-card border border-ts-border border-l-4 border-l-ts-gold rounded-md p-2.5 space-y-2 hover:border-l-ts-goldContainer ${
                  isRemoving
                    ? "opacity-0 -translate-y-1 scale-95 transition-all duration-75 ease-out pointer-events-none"
                    : "animate-break-in transition-all duration-100"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 min-w-0">
                    <info.icon className="w-3.5 h-3.5 text-ts-gold flex-shrink-0" />
                    <span className="font-semibold text-xs text-ts-text truncate">
                      {info.title}
                    </span>
                  </div>
                  <button
                    onClick={() => handleRemove(b.id)}
                    title={`Remove ${info.title}`}
                    className="w-5 h-5 rounded flex items-center justify-center text-ts-muted hover:text-ts-error hover:bg-ts-errorContainer/40 active:scale-90 transition-colors flex-shrink-0 ml-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Size chips */}
                <div className="flex space-x-1">
                  {info.sizes.map((s) => (
                    <button
                      key={s}
                      onClick={() => onUpdateBreakSize(b.id, s)}
                      className={`text-[11px] px-2 py-0.5 rounded-sm flex-1 text-center font-medium transition-colors ${
                        b.size === s
                          ? "bg-ts-high border border-ts-gold text-ts-gold font-semibold"
                          : "bg-ts-low border border-transparent text-ts-muted hover:text-ts-text hover:bg-ts-high"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                {isInactive && (
                  <div className="flex items-start gap-1.5 text-[11px] leading-snug text-ts-warning pt-0.5">
                    <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-[2px]" />
                    <span>
                      Inactive: {numMovies} {numMovies === 1 ? "movie" : "movies"} only accommodates {maxAllowedBreaks} {maxAllowedBreaks === 1 ? "break" : "breaks"}
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
