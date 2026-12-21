import React, { useState } from "react";
import { Bug, RotateCcw, X } from "lucide-react";

export type DebugBannerState = "none" | "update_required" | "maintenance";

export type DebugMoviesState =
  | "normal"
  | "quick_start"
  | "no_theater"
  | "no_date"
  | "loading"
  | "queue_clearing"
  | "queue_escalated"
  | "queue_manual"
  | "network_error"
  | "generic_error"
  | "empty_showtimes"
  | "all_hidden";

export type DebugMetadataErrorState = "none" | "invalid_key" | "rate_limited";
export type DebugMetadataProgressState = "none" | "running" | "complete";

export type DebugSchedulesState =
  | "normal"
  | "solving"
  | "too_few_movies"
  | "too_many_must_see"
  | "pinned_conflict"
  | "must_see_conflict"
  | "no_schedules";

export interface DebugStatesConfig {
  banner: DebugBannerState;
  settingsKeyInvalidBadge: boolean;
  showWhatsNewModal: boolean;
  movies: DebugMoviesState;
  metadataError: DebugMetadataErrorState;
  metadataProgress: DebugMetadataProgressState;
  schedules: DebugSchedulesState;
}

export const DEFAULT_DEBUG_STATES: DebugStatesConfig = {
  banner: "none",
  settingsKeyInvalidBadge: false,
  showWhatsNewModal: false,
  movies: "normal",
  metadataError: "none",
  metadataProgress: "none",
  schedules: "normal",
};

export function hasActiveDebugOverride(cfg: DebugStatesConfig): boolean {
  return (
    cfg.banner !== "none" ||
    cfg.settingsKeyInvalidBadge ||
    cfg.showWhatsNewModal ||
    cfg.movies !== "normal" ||
    cfg.metadataError !== "none" ||
    cfg.metadataProgress !== "none" ||
    cfg.schedules !== "normal"
  );
}

interface DebugStatesPaneProps {
  value: DebugStatesConfig;
  onChange: (next: DebugStatesConfig) => void;
  onSwitchTab: (tab: "movies" | "schedules") => void;
}

const OptionButton: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ active, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-2 py-1 rounded text-[11px] font-medium border text-left transition-colors ${
      active
        ? "bg-ts-gold text-ts-onGold border-ts-gold"
        : "bg-ts-card hover:bg-ts-high text-ts-text border-ts-border"
    }`}
  >
    {children}
  </button>
);

export const DebugStatesPane: React.FC<DebugStatesPaneProps> = ({
  value,
  onChange,
  onSwitchTab,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const active = hasActiveDebugOverride(value);

  const set = <K extends keyof DebugStatesConfig>(
    key: K,
    nextVal: DebugStatesConfig[K],
    switchTo?: "movies" | "schedules"
  ) => {
    onChange({ ...value, [key]: nextVal });
    if (switchTo) onSwitchTab(switchTo);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-4 right-4 z-50 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-ts-card hover:bg-ts-high border border-ts-border text-ts-text text-[11px] font-semibold shadow-lg transition-colors"
        title="Open debug state switcher"
      >
        <Bug className="w-3.5 h-3.5 text-ts-gold" />
        <span>States</span>
        {active && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-ts-gold"
            aria-label="Debug override active"
          />
        )}
      </button>
    );
  }

  return (
    <div
      role="region"
      aria-label="Debug state switcher"
      className="fixed bottom-4 right-4 z-50 w-[320px] max-h-[80vh] flex flex-col bg-ts-low border border-ts-border rounded-lg shadow-2xl overflow-hidden text-ts-text"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 bg-ts-card border-b border-ts-border flex-shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <Bug className="w-3.5 h-3.5 text-ts-gold" />
          <span>Debug States</span>
        </div>
        <div className="flex items-center gap-1">
          {active && (
            <button
              type="button"
              onClick={() => onChange(DEFAULT_DEBUG_STATES)}
              className="px-1.5 py-0.5 rounded bg-ts-low hover:bg-ts-high border border-ts-border text-[10px] font-medium text-ts-muted hover:text-ts-text flex items-center gap-1 transition-colors"
              title="Reset all overrides"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="p-1 rounded hover:bg-ts-high text-ts-muted hover:text-ts-text transition-colors"
            aria-label="Close debug pane"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="overflow-y-auto p-3 space-y-3 text-[11px]">
        {/* Global Banners */}
        <section className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-ts-muted">
            Global Banners
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <OptionButton
              active={value.banner === "none"}
              onClick={() => set("banner", "none")}
            >
              None
            </OptionButton>
            <OptionButton
              active={value.banner === "update_required"}
              onClick={() => set("banner", "update_required")}
            >
              Update Required
            </OptionButton>
            <OptionButton
              active={value.banner === "maintenance"}
              onClick={() => set("banner", "maintenance")}
            >
              Maintenance Notice
            </OptionButton>
            <OptionButton
              active={value.settingsKeyInvalidBadge}
              onClick={() =>
                set("settingsKeyInvalidBadge", !value.settingsKeyInvalidBadge)
              }
            >
              Settings Key Dot
            </OptionButton>
            <OptionButton
              active={value.showWhatsNewModal}
              onClick={() =>
                set("showWhatsNewModal", !value.showWhatsNewModal)
              }
            >
              What&apos;s New v2 Modal
            </OptionButton>
          </div>
        </section>

        {/* Movies Tab */}
        <section className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-ts-muted">
            Movies Tab
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <OptionButton
              active={value.movies === "normal"}
              onClick={() => set("movies", "normal", "movies")}
            >
              Normal
            </OptionButton>
            <OptionButton
              active={value.movies === "loading"}
              onClick={() => set("movies", "loading", "movies")}
            >
              Loading Skeleton
            </OptionButton>
            <OptionButton
              active={value.movies === "queue_clearing"}
              onClick={() => set("movies", "queue_clearing", "movies")}
            >
              Queue Clearing
            </OptionButton>
            <OptionButton
              active={value.movies === "queue_escalated"}
              onClick={() => set("movies", "queue_escalated", "movies")}
            >
              Queue Escalated
            </OptionButton>
            <OptionButton
              active={value.movies === "queue_manual"}
              onClick={() => set("movies", "queue_manual", "movies")}
            >
              Queue Manual
            </OptionButton>
            <OptionButton
              active={value.movies === "quick_start"}
              onClick={() => set("movies", "quick_start", "movies")}
            >
              Quick Start
            </OptionButton>
            <OptionButton
              active={value.movies === "no_theater"}
              onClick={() => set("movies", "no_theater", "movies")}
            >
              No Theater
            </OptionButton>
            <OptionButton
              active={value.movies === "no_date"}
              onClick={() => set("movies", "no_date", "movies")}
            >
              No Date
            </OptionButton>
            <OptionButton
              active={value.movies === "empty_showtimes"}
              onClick={() => set("movies", "empty_showtimes", "movies")}
            >
              No Showtimes
            </OptionButton>
            <OptionButton
              active={value.movies === "all_hidden"}
              onClick={() => set("movies", "all_hidden", "movies")}
            >
              All Movies Hidden
            </OptionButton>
            <OptionButton
              active={value.movies === "network_error"}
              onClick={() => set("movies", "network_error", "movies")}
            >
              Network Error
            </OptionButton>
            <OptionButton
              active={value.movies === "generic_error"}
              onClick={() => set("movies", "generic_error", "movies")}
            >
              Generic Load Error
            </OptionButton>
          </div>
        </section>

        {/* Movies Inline Alerts & Pills */}
        <section className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-ts-muted">
            Movies Alerts &amp; Ratings
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <OptionButton
              active={value.metadataError === "invalid_key"}
              onClick={() =>
                set(
                  "metadataError",
                  value.metadataError === "invalid_key" ? "none" : "invalid_key",
                  "movies"
                )
              }
            >
              Key Rejected
            </OptionButton>
            <OptionButton
              active={value.metadataError === "rate_limited"}
              onClick={() =>
                set(
                  "metadataError",
                  value.metadataError === "rate_limited"
                    ? "none"
                    : "rate_limited",
                  "movies"
                )
              }
            >
              Rate Limited
            </OptionButton>
            <OptionButton
              active={value.metadataProgress === "running"}
              onClick={() =>
                set(
                  "metadataProgress",
                  value.metadataProgress === "running" ? "none" : "running",
                  "movies"
                )
              }
            >
              Ratings Loading
            </OptionButton>
            <OptionButton
              active={value.metadataProgress === "complete"}
              onClick={() =>
                set(
                  "metadataProgress",
                  value.metadataProgress === "complete" ? "none" : "complete",
                  "movies"
                )
              }
            >
              Ratings Done
            </OptionButton>
          </div>
        </section>

        {/* Schedules Tab */}
        <section className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-ts-muted">
            Schedules Tab
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <OptionButton
              active={value.schedules === "normal"}
              onClick={() => set("schedules", "normal", "schedules")}
            >
              Normal
            </OptionButton>
            <OptionButton
              active={value.schedules === "solving"}
              onClick={() => set("schedules", "solving", "schedules")}
            >
              Solving Spinner
            </OptionButton>
            <OptionButton
              active={value.schedules === "too_few_movies"}
              onClick={() => set("schedules", "too_few_movies", "schedules")}
            >
              Too Few Movies
            </OptionButton>
            <OptionButton
              active={value.schedules === "too_many_must_see"}
              onClick={() => set("schedules", "too_many_must_see", "schedules")}
            >
              Too Many Must-See
            </OptionButton>
            <OptionButton
              active={value.schedules === "pinned_conflict"}
              onClick={() => set("schedules", "pinned_conflict", "schedules")}
            >
              Pinned Conflict
            </OptionButton>
            <OptionButton
              active={value.schedules === "must_see_conflict"}
              onClick={() => set("schedules", "must_see_conflict", "schedules")}
            >
              Must-See Conflict
            </OptionButton>
            <OptionButton
              active={value.schedules === "no_schedules"}
              onClick={() => set("schedules", "no_schedules", "schedules")}
            >
              No Schedules
            </OptionButton>
          </div>
        </section>
      </div>
    </div>
  );
};
