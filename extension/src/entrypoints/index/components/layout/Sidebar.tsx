import React from "react";
import { DateOption, Theater } from "../../types/api";
import {
  TheaterSelector,
  DateSelector,
  MarathonControls,
  BreakConfigurator,
} from "./sidebar/index";

export interface SidebarProps {
  theaters: Theater[];
  selectedTheaterId: string;
  selectedTheaterName?: string;
  onSelectTheater: (theaterId: string) => void;
  favoriteTheaterIds?: string[];
  onToggleFavorite?: (theaterId: string) => void;
  isTheaterModalOpen?: boolean;
  onOpenTheaterModal?: () => void;
  onCloseTheaterModal?: () => void;
  onOpenSettings?: () => void;

  dates?: DateOption[];
  selectedDate: string;
  todayStr?: string;
  onSelectDate: (d: string) => void;
  isScraping: boolean;
  highlightDatePicker?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  theaters,
  selectedTheaterId,
  selectedTheaterName,
  onSelectTheater,
  favoriteTheaterIds = [],
  onToggleFavorite,
  isTheaterModalOpen,
  onOpenTheaterModal,
  onCloseTheaterModal,
  onOpenSettings,
  dates,
  selectedDate,
  todayStr,
  onSelectDate,
  isScraping,
  highlightDatePicker = false,
}) => {
  return (
    <aside className="w-[268px] bg-ts-dim border-r border-ts-border flex flex-col h-full overflow-y-auto p-3.5 space-y-3 text-sm flex-shrink-0 relative z-20">
      {/* Brand Header */}
      <div className="flex items-center gap-3 py-0.5">
        <img
          src="/icon/matineer-logo.svg"
          alt="Matineer Logo"
          className="w-10 h-10 object-contain flex-shrink-0"
        />
        <div className="flex flex-col justify-center min-w-0">
          <h1 className="font-headline text-lg font-semibold tracking-tight leading-none uppercase text-ts-text">
            Matineer
          </h1>
          <p className="text-[11px] font-medium text-ts-muted leading-tight mt-0.5">
            Movie Marathon Planner
          </p>
        </div>
      </div>

      {/* 0. Theater Location Card with Favorites Dropdown */}
      <TheaterSelector
        theaters={theaters}
        selectedTheaterId={selectedTheaterId}
        selectedTheaterName={selectedTheaterName}
        onSelectTheater={onSelectTheater}
        favoriteTheaterIds={favoriteTheaterIds}
        onToggleFavorite={onToggleFavorite}
        isTheaterModalOpen={isTheaterModalOpen}
        onOpenTheaterModal={onOpenTheaterModal}
        onCloseTheaterModal={onCloseTheaterModal}
        isScraping={isScraping}
      />

      {/* 1. Date Selection */}
      <DateSelector
        dates={dates}
        selectedDate={selectedDate}
        todayStr={todayStr}
        selectedTheaterId={selectedTheaterId}
        onSelectDate={onSelectDate}
        isScraping={isScraping}
        highlightDatePicker={highlightDatePicker}
      />

      {/* 2. Scheduling Rules */}
      <MarathonControls onOpenSettings={onOpenSettings} />

      {/* 3. Flexible Activity Breaks */}
      <BreakConfigurator />
    </aside>
  );
};
