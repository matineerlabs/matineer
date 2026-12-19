import React from "react";
import { ChevronDown, Pin, Ticket } from "lucide-react";
import { Movie, PinnedShowing, ShowingItem } from "../../../types/api";
import { formatComparator } from "./FormatChipList";
import { formatDisplayName, isPremiumFormat, normalizeFormatName } from "../../../../../shared/types/formats";
import { safeHttpUrl } from "../../../../../shared/utils/url";

export interface ShowtimesAccordionProps {
  movie: Movie;
  isOpen: boolean;
  pinnedShowing?: PinnedShowing | null;
  onPinShowing?: (movie: Movie, formatName: string, showing: ShowingItem) => void;
  onUnpinShowing?: (title: string) => void;
  onSelectAnchor?: (movie: Movie, formatName: string, showing: ShowingItem) => void;
  screeningDropdownKey?: string | null;
  onToggleScreeningDropdown: (key: string) => void;
  onCloseScreeningDropdown: () => void;
}

export const ShowtimesAccordion: React.FC<ShowtimesAccordionProps> = ({
  movie,
  isOpen,
  pinnedShowing,
  onPinShowing,
  onUnpinShowing,
  onSelectAnchor,
  screeningDropdownKey,
  onToggleScreeningDropdown,
  onCloseScreeningDropdown,
}) => {
  const [isRendered, setIsRendered] = React.useState(isOpen);
  const [isAnimating, setIsAnimating] = React.useState(false);
  const [isFullyOpen, setIsFullyOpen] = React.useState(false);

  React.useEffect(() => {
    let animTimer: ReturnType<typeof setTimeout> | null = null;
    let fullOpenTimer: ReturnType<typeof setTimeout> | null = null;

    if (isOpen) {
      setIsRendered(true);
      const frame = requestAnimationFrame(() => {
        setIsAnimating(true);
      });
      fullOpenTimer = setTimeout(() => {
        setIsFullyOpen(true);
      }, 110);

      return () => {
        cancelAnimationFrame(frame);
        if (fullOpenTimer) clearTimeout(fullOpenTimer);
      };
    } else if (isRendered) {
      setIsFullyOpen(false);
      setIsAnimating(false);
      onCloseScreeningDropdown();
      animTimer = setTimeout(() => {
        setIsRendered(false);
      }, 100);

      return () => {
        if (animTimer) clearTimeout(animTimer);
      };
    }
  }, [isOpen, isRendered]);

  const showingsByFormat = movie.showings_by_format || {};
  const allowedFormats = movie.allowed_formats || [];

  if (!isRendered && !isOpen) return null;
  if (Object.keys(showingsByFormat).length === 0) return null;

  return (
    <div
      className={`grid transition-[grid-template-rows,opacity,transform] duration-100 ease-out !mt-0 ${
        isAnimating && isOpen
          ? "grid-rows-[1fr] opacity-100 translate-y-0"
          : "grid-rows-[0fr] opacity-0 -translate-y-1 pointer-events-none"
      }`}
    >
      <div className={`min-h-0 ${isFullyOpen ? "overflow-visible" : "overflow-hidden"}`}>
        <div className="pt-2.5">
          <div className="border-t border-ts-border pt-3 space-y-2 text-xs bg-ts-low p-3 rounded">
      {Object.entries(showingsByFormat)
        .sort(([aFmt], [bFmt]) => formatComparator(aFmt, bFmt))
        .map(([rawFmtName, showList]) => {
          const fmtName = formatDisplayName(rawFmtName);
          const isPrem = isPremiumFormat(fmtName);
          const hasOpenDropdownInRow = showList.some(
            (s) => `${fmtName}-${s.time}` === screeningDropdownKey
          );

          return (
            <div
              key={rawFmtName}
              className={`flex items-start space-x-3 py-1 border-b border-ts-border/40 last:border-b-0 ${
                hasOpenDropdownInRow ? "relative z-20" : "relative"
              }`}
            >
              {/* Left column: Format Name */}
              <div className="w-28 sm:w-36 flex-shrink-0 pt-1">
                <span
                  className={`font-semibold block ${
                    isPrem ? "text-[#E8CCFF]" : "text-ts-text"
                  }`}
                >
                  {fmtName}:
                </span>
              </div>

              {/* Right column: Times pills */}
              <div className="flex-1 grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-2">
                {showList.map((s, idx) => {
                  const showingKey = `${fmtName}-${s.time}-${idx}`;
                  const fmtNameNorm = normalizeFormatName(fmtName);
                  const isFormatAllowed = allowedFormats.some(
                    (f) => normalizeFormatName(f) === fmtNameNorm
                  );
                  const isThisPinned =
                    isFormatAllowed &&
                    pinnedShowing != null &&
                    pinnedShowing.title.trim().toLowerCase() ===
                      movie.title.trim().toLowerCase() &&
                    normalizeFormatName(pinnedShowing.format_name) === fmtNameNorm &&
                    pinnedShowing.time.trim().toLowerCase() === s.time.trim().toLowerCase();

                  const urls =
                    s.booking_urls && s.booking_urls.length > 0
                      ? s.booking_urls
                      : s.url
                      ? [s.url]
                      : [];
                  const hasMultipleScreenings = urls.length > 1;
                  const dropdownKey = `${fmtName}-${s.time}`;
                  const isDropdownOpen = screeningDropdownKey === dropdownKey;

                  if (s.is_sold_out) {
                    return (
                      <div
                        key={showingKey}
                        className="flex w-full items-stretch rounded border shadow-sm text-xs transition relative z-auto bg-dark-surface/50 border-dark-border/50 text-gray-500 opacity-60 cursor-not-allowed"
                        title="Sold Out"
                      >
                        <div className="flex-1 px-2 py-1 font-medium flex items-center space-x-1.5 rounded-l line-through">
                          <span className="tabular-nums whitespace-nowrap">{s.time}</span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={showingKey}
                      className={`flex w-full items-stretch rounded border shadow-sm text-xs transition relative ${
                        isDropdownOpen ? "z-30" : "z-auto"
                      } ${
                        isThisPinned
                          ? "bg-blue-100 dark:bg-blue-950/50 border-blue-300 dark:border-blue-500/80 text-blue-900 dark:text-blue-100 ring-1 ring-blue-500/40"
                          : "bg-dark-surface border-dark-border text-gray-200"
                      }`}
                    >
                      {/* Left: Showtime or Multi-screening Dropdown */}
                      {hasMultipleScreenings ? (
                        <div className="relative flex-1 min-w-0" data-screening-menu={dropdownKey}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onToggleScreeningDropdown(dropdownKey);
                            }}
                            className="w-full h-full px-2 py-1 hover:bg-dark-hover font-medium flex items-center justify-between gap-1 transition group rounded-l"
                            title={`${urls.length} screenings available at ${s.time}. Click to select auditorium.`}
                          >
                            <span className="tabular-nums whitespace-nowrap">{s.time}</span>
                            <ChevronDown
                              className={`w-3 h-3 shrink-0 text-blue-600 dark:text-blue-400 transition-transform ${
                                isDropdownOpen ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          {isDropdownOpen && (
                            <div className="absolute left-0 top-full mt-1 w-44 bg-dark-card border border-dark-border rounded shadow-2xl py-1 z-50 ring-1 ring-black/50">
                              <div className="px-2.5 py-1 text-[10px] font-semibold text-gray-400 uppercase tracking-wider border-b border-dark-border/40 mb-1">
                                Screenings @ {s.time}
                              </div>
                              {urls.map((u, uIdx) => {
                                const safeUrl = safeHttpUrl(u);
                                if (!safeUrl) return null;
                                return (
                                  <a
                                    key={`${s.time}-aud-${uIdx}`}
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => onCloseScreeningDropdown()}
                                    className="flex items-center justify-between px-2.5 py-1.5 text-xs text-gray-200 hover:text-gray-100 hover:bg-dark-hover transition group/item"
                                  >
                                    <span className="font-medium">
                                      Screening #{uIdx + 1}
                                    </span>
                                    <Ticket className="w-3 h-3 text-blue-600 dark:text-blue-400 group-hover/item:text-blue-500 dark:group-hover/item:text-blue-300" />
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : (() => {
                        const bookingUrl = safeHttpUrl(s.url || urls[0]);
                        return bookingUrl ? (
                          <a
                            href={bookingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-w-0 px-2 py-1 hover:bg-dark-hover font-medium flex items-center justify-between gap-1 transition group rounded-l"
                            title={`Open AMC tickets for ${s.time}`}
                          >
                            <span className="tabular-nums whitespace-nowrap">{s.time}</span>
                            <Ticket className="w-3 h-3 shrink-0 text-blue-600 dark:text-blue-400 group-hover/item:text-blue-500 dark:group-hover/item:text-blue-300" />
                          </a>
                        ) : (
                          <span
                            className="flex-1 min-w-0 px-2 py-1 font-medium flex items-center justify-between gap-1 rounded-l"
                            title={`${s.time} showtime`}
                          >
                            <span className="tabular-nums whitespace-nowrap">{s.time}</span>
                          </span>
                        );
                      })()}

                      {/* Right: Pin / unpin this showing button */}
                      {(onPinShowing || onSelectAnchor) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (isThisPinned) {
                              onUnpinShowing?.(movie.title);
                            } else if (onPinShowing) {
                              onPinShowing(movie, fmtName, s);
                            } else if (onSelectAnchor) {
                              onSelectAnchor(movie, fmtName, s);
                            }
                          }}
                          className={`px-2 py-1 border-l shrink-0 transition flex items-center justify-center rounded-r group/pin ${
                            isThisPinned
                              ? "bg-brand-accent text-brand-text border-blue-400/50 hover:bg-rose-600 hover:text-white"
                              : "bg-dark-surface hover:bg-brand-blue/30 text-gray-400 hover:text-brand-accent border-dark-border"
                          }`}
                          title={
                            isThisPinned
                              ? `Unpin ${movie.title} @ ${s.time}`
                              : `Pin ${movie.title} @ ${s.time} (${fmtName})`
                          }
                        >
                          <Pin
                            className={`w-3.5 h-3.5 transition-transform ${
                              isThisPinned
                                ? "fill-current -rotate-45"
                                : "-rotate-45 group-hover/pin:scale-115 text-gray-400 group-hover/pin:text-brand-accent"
                            }`}
                          />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
          </div>
        </div>
      </div>
    </div>
  );
};
