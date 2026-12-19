import { useClickOutside } from "../../../hooks/useClickOutside";
import React, { useState, useMemo, useEffect, useRef } from "react";
import { Check, ChevronDown, MapPin, Search } from "lucide-react";
import { Theater } from "../../../types/api";
import { TheaterPickerModal } from "../../common/TheaterPickerModal";

export interface TheaterSelectorProps {
  theaters: Theater[];
  selectedTheaterId: string;
  selectedTheaterName?: string;
  onSelectTheater: (theaterId: string) => void;
  favoriteTheaterIds?: string[];
  onToggleFavorite?: (theaterId: string) => void;
  isTheaterModalOpen?: boolean;
  onOpenTheaterModal?: () => void;
  onCloseTheaterModal?: () => void;
  isScraping: boolean;
}

export const TheaterSelector: React.FC<TheaterSelectorProps> = ({
  theaters,
  selectedTheaterId,
  selectedTheaterName,
  onSelectTheater,
  favoriteTheaterIds = [],
  onToggleFavorite,
  isTheaterModalOpen: externalTheaterModalOpen,
  onOpenTheaterModal,
  onCloseTheaterModal,
  isScraping,
}) => {
  const [internalTheaterModalOpen, setInternalTheaterModalOpen] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isTheaterModalOpen =
    externalTheaterModalOpen !== undefined
      ? externalTheaterModalOpen
      : internalTheaterModalOpen;
  const handleOpenTheaterModal =
    onOpenTheaterModal || (() => setInternalTheaterModalOpen(true));
  const handleCloseTheaterModal =
    onCloseTheaterModal || (() => setInternalTheaterModalOpen(false));

  const currentTheater = useMemo(() => {
    return theaters.find((t) => t.id === selectedTheaterId);
  }, [theaters, selectedTheaterId]);

  const displayTheaterName = currentTheater?.name || selectedTheaterName || "";
  const primaryLabel = displayTheaterName || "Select AMC Theater";
  const secondaryLabel = currentTheater
    ? [currentTheater.city, currentTheater.state].filter(Boolean).join(", ") || "Change location"
    : displayTheaterName
    ? isScraping
      ? "Loading showtimes..."
      : "Change location"
    : "Choose your theater";

  const favoriteTheaters = useMemo(() => {
    if (!favoriteTheaterIds || favoriteTheaterIds.length === 0) return [];
    return theaters.filter((t) => favoriteTheaterIds.includes(t.id));
  }, [theaters, favoriteTheaterIds]);

  // Close dropdown on click outside or escape key
  useClickOutside(dropdownRef, () => setIsDropdownOpen(false), isDropdownOpen);

  return (
    <div className="relative" ref={dropdownRef}>
      <div
        role="button"
        tabIndex={isScraping ? -1 : 0}
        aria-disabled={isScraping || undefined}
        onKeyDown={(e) => {
          if (isScraping) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (favoriteTheaters.length > 0) {
              setIsDropdownOpen((prev) => !prev);
            } else {
              handleOpenTheaterModal();
            }
          }
        }}
        onClick={() => {
          if (isScraping) return;
          if (favoriteTheaters.length > 0) {
            setIsDropdownOpen((prev) => !prev);
          } else {
            handleOpenTheaterModal();
          }
        }}
        className={`border rounded-md p-2.5 flex items-start justify-between gap-2 transition-colors duration-100 ${
          isScraping
            ? "opacity-60 cursor-not-allowed bg-ts-low border-ts-border/60 pointer-events-none"
            : isDropdownOpen
            ? "bg-ts-high border-ts-gold cursor-pointer group"
            : currentTheater
            ? "bg-ts-card hover:bg-ts-high border-ts-border cursor-pointer group"
            : "bg-ts-card hover:bg-ts-high border-ts-gold/70 cursor-pointer group"
        }`}
        title={
          isScraping
            ? "Showtimes are currently loading..."
            : favoriteTheaters.length > 0
            ? "Click to switch location or search theaters"
            : currentTheater
            ? "Click to change theater"
            : "Click to select your AMC theater"
        }
      >
        <div className="flex items-start space-x-2.5 min-w-0 flex-1">
          <div className="w-7 h-7 mt-0.5 rounded bg-ts-low border border-ts-border flex items-center justify-center flex-shrink-0 text-ts-gold transition-colors">
            <MapPin className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <span
              className="font-semibold text-xs text-ts-text line-clamp-2 leading-snug text-balance block"
              title={primaryLabel}
            >
              {primaryLabel}
            </span>
            <span className="text-[11px] text-ts-muted mt-1 block leading-none truncate">
              {secondaryLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center space-x-1 flex-shrink-0 mt-1.5 text-ts-muted group-hover:text-ts-text transition-colors">
          <ChevronDown
            className={`w-4 h-4 transition-transform ${
              isDropdownOpen ? "rotate-180" : ""
            }`}
          />
        </div>
      </div>

      {/* Favorites Quick Switcher Dropdown */}
      {isDropdownOpen && favoriteTheaters.length > 0 && (
        <div className="absolute left-0 min-w-full w-max max-w-[320px] top-full mt-1.5 bg-ts-high border border-ts-outline rounded-md shadow-2xl overflow-hidden z-50 flex flex-col">
          <div className="p-1 flex flex-col gap-0.5 max-h-64 overflow-y-auto">
            {currentTheater && !favoriteTheaterIds.includes(currentTheater.id) && (
              <>
                <div className="px-2 pt-0.5 text-[11px] font-semibold text-ts-muted">
                  Current
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTheater(currentTheater.id);
                    setIsDropdownOpen(false);
                  }}
                  className="w-full text-left flex items-center gap-2 pl-3 pr-2 py-1 rounded-sm bg-ts-card border border-ts-gold transition-colors"
                >
                  <Check className="w-3.5 h-3.5 text-ts-gold shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-ts-text line-clamp-2 leading-tight">
                      {currentTheater.name}
                    </div>
                    <div className="text-[11px] text-ts-muted truncate leading-tight">
                      {[currentTheater.city, currentTheater.state].filter(Boolean).join(", ")}
                    </div>
                  </div>
                </button>
              </>
            )}

            <div className="px-2 pt-0.5 flex items-center justify-between text-[11px] font-semibold text-ts-muted">
              <span>Favorites</span>
              <span className="font-mono tabular-nums">{favoriteTheaters.length}</span>
            </div>

            {favoriteTheaters.map((ft) => {
              const isSelected = ft.id === selectedTheaterId;
              return (
                <button
                  key={ft.id}
                  type="button"
                  onClick={() => {
                    onSelectTheater(ft.id);
                    setIsDropdownOpen(false);
                  }}
                  className={`w-full text-left flex items-center gap-2 pl-3 pr-2 py-1 rounded-sm border transition-colors ${
                    isSelected
                      ? "bg-ts-card border-ts-gold"
                      : "hover:bg-ts-card border-transparent"
                  }`}
                >
                  <Check
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isSelected ? "text-ts-gold" : "text-transparent"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-ts-text line-clamp-2 leading-tight">
                      {ft.name}
                    </div>
                    <div className="text-[11px] text-ts-muted truncate leading-tight">
                      {[ft.city, ft.state].filter(Boolean).join(", ")}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="border-t border-ts-border p-1 bg-ts-card">
            <button
              type="button"
              onClick={() => {
                setIsDropdownOpen(false);
                handleOpenTheaterModal();
              }}
              className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-sm hover:bg-ts-high text-ts-gold font-semibold text-xs transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Browse all theaters…</span>
            </button>
          </div>
        </div>
      )}

      {/* Custom Dark Theater Picker Modal */}
      <TheaterPickerModal
        isOpen={isTheaterModalOpen}
        onClose={handleCloseTheaterModal}
        theaters={theaters}
        selectedTheaterId={selectedTheaterId}
        onSelectTheater={onSelectTheater}
        favoriteTheaterIds={favoriteTheaterIds}
        onToggleFavorite={onToggleFavorite}
      />
    </div>
  );
};
