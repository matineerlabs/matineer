import React, { useState, useEffect, useRef, useMemo } from "react";
import { Check, ChevronDown, Map, Search, Star, X } from "lucide-react";
import { Theater } from "../../types/api";
import { useClickOutside } from "../../hooks/useClickOutside";

interface TheaterPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  theaters: Theater[];
  selectedTheaterId: string;
  onSelectTheater: (theaterId: string) => void;
  favoriteTheaterIds?: string[];
  onToggleFavorite?: (theaterId: string) => void;
}

export const TheaterPickerModal: React.FC<TheaterPickerModalProps> = ({
  isOpen,
  onClose,
  theaters,
  selectedTheaterId,
  onSelectTheater,
  favoriteTheaterIds = [],
  onToggleFavorite,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const PAGE_SIZE = 50;
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  const currentTheater = useMemo(() => {
    return theaters.find((t) => t.id === selectedTheaterId);
  }, [theaters, selectedTheaterId]);

  const favoriteIdSet = useMemo(() => new Set(favoriteTheaterIds), [favoriteTheaterIds]);

  const favoriteCount = useMemo(() => {
    if (favoriteIdSet.size === 0) return 0;
    let count = 0;
    for (const t of theaters) {
      if (favoriteIdSet.has(t.id)) count++;
    }
    return count;
  }, [theaters, favoriteIdSet]);

  // Unique list of states + precomputed counts
  const { availableStates, stateCounts } = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of theaters) {
      if (t.state) counts[t.state] = (counts[t.state] || 0) + 1;
    }
    const states = Object.keys(counts).sort((a, b) => a.localeCompare(b));
    return { availableStates: states, stateCounts: counts };
  }, [theaters]);

  const [selectedState, setSelectedState] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const wasOpenRef = useRef<boolean>(false);

  // Sync state filter with current theater when modal transitions from closed to open
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (currentTheater?.state) {
        setSelectedState(currentTheater.state);
      } else {
        setSelectedState("ALL");
      }
      setSearchQuery("");
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, currentTheater]);

  // Auto-focus search input whenever modal opens (kept separate so catalog updates don't cancel focus)
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // Close on Escape or click outside via shared hook
  useClickOutside(modalRef, onClose, isOpen);

  // Filter theaters by state and search text
  const filteredTheaters = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return theaters.filter((t) => {
      if (selectedState === "FAVORITES") {
        if (!favoriteIdSet.has(t.id)) return false;
      } else if (selectedState !== "ALL" && t.state !== selectedState) {
        return false;
      }
      if (q) {
        const matchName = t.name.toLowerCase().includes(q);
        const matchCitySlug = t.city_slug?.toLowerCase().replace(/-/g, " ").includes(q);
        const matchCity = t.city?.toLowerCase().includes(q);
        const matchState = t.state?.toLowerCase().includes(q);
        const matchAddress = t.address?.toLowerCase().includes(q);
        return matchName || matchCitySlug || matchCity || matchState || matchAddress;
      }
      return true;
    });
  }, [theaters, selectedState, searchQuery, favoriteIdSet]);

  // Reset rendered window and scroll position when filters or modal open state change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }
  }, [isOpen, selectedState, searchQuery]);

  const visibleTheaters = useMemo(
    () => filteredTheaters.slice(0, visibleCount),
    [filteredTheaters, visibleCount]
  );

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (visibleCount >= filteredTheaters.length) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) {
      setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredTheaters.length));
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={modalRef}
        role="dialog"
        aria-label="Choose Theater"
        className="w-full max-w-2xl bg-ts-card border border-ts-outline rounded-md shadow-2xl overflow-hidden text-ts-text flex flex-col h-[min(640px,85vh)]"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-ts-border bg-ts-low flex-shrink-0">
          <div>
            <h2 className="font-headline font-semibold text-base text-ts-text leading-tight">
              Choose Theater
            </h2>
            <p className="text-xs text-ts-muted mt-0.5">
              Pick a theater to load showtimes, or star locations for quick switching.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-ts-muted hover:text-ts-text hover:bg-ts-high transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Consolidated Filter Dropdown */}
        <div className="px-4 py-2 border-b border-ts-border flex items-center gap-2 bg-ts-card flex-shrink-0">
          <div className="relative shrink-0">
            <select
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              aria-label="Filter theaters"
              className="h-9 appearance-none rounded border border-ts-border bg-ts-low pl-2.5 pr-8 text-xs font-semibold text-ts-text focus:border-ts-gold focus:outline-none cursor-pointer transition-colors"
            >
              <option value="ALL" className="bg-ts-low text-ts-text">
                All Locations ({theaters.length})
              </option>
              <option value="FAVORITES" className="bg-ts-low text-ts-gold font-semibold">
                ⭐ Favorites ({favoriteCount})
              </option>
              <optgroup label="By State" className="bg-ts-low text-ts-muted">
                {availableStates.map((st) => (
                  <option key={st} value={st} className="bg-ts-low text-ts-text">
                    {st} ({stateCounts[st] || 0})
                  </option>
                ))}
              </optgroup>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-ts-muted pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>

          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-ts-muted pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search theater, city, or state..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full rounded border border-ts-border bg-ts-low pl-8 pr-7 text-xs text-ts-text placeholder:text-ts-muted focus:border-ts-gold focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ts-muted hover:text-ts-text"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Theater Rows */}
        <div
          ref={listRef}
          onScroll={handleListScroll}
          className="flex-1 overflow-y-auto p-3 flex flex-col gap-1 min-h-[220px]"
        >
          {filteredTheaters.length === 0 ? (
            <div className="my-auto py-8 text-center text-ts-muted space-y-2">
              <p className="text-xs">
                {selectedState === "FAVORITES"
                  ? "No favorite theaters match your search."
                  : "No theaters match your search."}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedState("ALL");
                  setSearchQuery("");
                }}
                className="text-xs text-ts-gold hover:underline font-medium"
              >
                Reset filters
              </button>
            </div>
          ) : (
            visibleTheaters.map((t) => {
              const isSelected = t.id === selectedTheaterId;
              const isFav = favoriteIdSet.has(t.id);
              const cityState = [t.city, t.state].filter(Boolean).join(", ");
              const subLine =
                t.address ||
                (t.city_slug ? t.city_slug.replace(/-/g, " ") : "") ||
                cityState;
              return (
                <div
                  key={t.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    onSelectTheater(t.id);
                    onClose();
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectTheater(t.id);
                      onClose();
                    }
                  }}
                  className={`cursor-pointer flex items-center justify-between gap-2 px-3 py-2 rounded border transition-colors ${
                    isSelected
                      ? "border-ts-gold bg-ts-high"
                      : "border-ts-border bg-ts-low hover:border-ts-outline hover:bg-ts-card"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Check
                      className={`w-4 h-4 shrink-0 ${
                        isSelected ? "text-ts-gold" : "text-transparent"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-xs text-ts-text truncate">
                          {t.name}
                        </span>
                        {cityState && (
                          <span className="text-xs text-ts-muted shrink-0">
                            {cityState}
                          </span>
                        )}
                      </div>
                      {subLine && (
                        <div className="text-xs text-ts-muted truncate mt-0.5">
                          {subLine}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {t.google_maps_url && (
                      <a
                        href={t.google_maps_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title={`Open ${t.name} in Google Maps`}
                        className="h-8 inline-flex items-center justify-center gap-1 px-2.5 rounded-sm border border-ts-border bg-ts-card text-ts-muted hover:text-[#ADC6FF] text-xs font-semibold transition-colors"
                      >
                        <Map className="w-3.5 h-3.5" />
                        <span>Maps</span>
                      </a>
                    )}
                    {onToggleFavorite && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(t.id);
                        }}
                        title={isFav ? "Unfavorite" : "Favorite"}
                        className={`h-8 w-8 inline-flex items-center justify-center rounded-sm border transition-colors ${
                          isFav
                            ? "bg-ts-card border-ts-gold text-ts-gold"
                            : "bg-ts-card border-ts-border text-ts-muted hover:text-ts-text"
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${isFav ? "fill-ts-gold" : ""}`}
                        />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-ts-border bg-ts-low flex items-center justify-between text-xs text-ts-muted flex-shrink-0">
          <span>
            Showing <strong className="text-ts-text font-mono tabular-nums">{filteredTheaters.length}</strong>{" "}
            location{filteredTheaters.length === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-ts-card hover:bg-ts-high text-ts-text border border-ts-border transition-colors font-medium"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
