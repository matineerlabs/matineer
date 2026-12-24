import { MovieDayStatus, UserMovieStatus, MOVIE_DAY_STATUS_LABELS } from '../../../../shared/types/movie';
import { normalizeMpaRating } from '../../../../shared/utils/movie';
import React, { useState, useRef, useEffect } from "react";
import {
  AlertTriangle,
  Ban,
  ChevronDown,
  Clock,
  Eye,
  MoreVertical,
  RotateCcw,
} from "lucide-react";
import { Movie, PinnedShowing, ShowingItem } from "../../types/api";
import {
  MoviePoster,
  MovieRatings,
  MovieDetailPopover,
  FormatChipList,
  ShowtimesAccordion,
  PinnedBadge,
} from "./card/index";
import { hasMoviePopoverDetails } from "./card/MovieDetailPopover";
import { useClickOutside } from "../../hooks/useClickOutside";
import { useOptionalSettings } from "../../context/SettingsContext";

export interface MovieCardProps {
  movie: Movie;
  hideStatusBadge?: boolean;
  pinnedShowing?: PinnedShowing | null;
  onStatusChange: (status: MovieDayStatus) => void;
  onFormatToggle: (fmt: string) => void;
  onUserStatusChange: (st: UserMovieStatus) => void;
  onPinShowing?: (movie: Movie, formatName: string, showing: ShowingItem) => void;
  onUnpinShowing?: (title: string) => void;
  isMenuOpen?: boolean;
  onToggleMenu?: () => void;
  onCloseMenu?: () => void;
  openScreeningDropdownKey?: string | null;
  onToggleScreeningDropdown?: (key: string) => void;
  onCloseScreeningDropdown?: () => void;
}

export const MovieCard: React.FC<MovieCardProps> = ({
  movie,
  hideStatusBadge = false,
  pinnedShowing = null,
  onStatusChange,
  onFormatToggle,
  onUserStatusChange,
  onPinShowing,
  onUnpinShowing,
  isMenuOpen,
  onToggleMenu,
  onCloseMenu,
  openScreeningDropdownKey: controlledScreeningDropdownKey,
  onToggleScreeningDropdown,
  onCloseScreeningDropdown,
}) => {
  const settingsContext = useOptionalSettings();
  const showRatings = settingsContext?.settings?.showRatings ?? true;
  const [accordionOpen, setAccordionOpen] = useState(false);
  const [internalMenuOpen, setInternalMenuOpen] = useState(false);
  const [internalScreeningDropdownKey, setInternalScreeningDropdownKey] = useState<string | null>(null);

  // Detail Popover state & handlers
  const hasRichDetails = hasMoviePopoverDetails(movie);
  const [isDetailHovered, setIsDetailHovered] = useState(false);
  const [renderDetailPopover, setRenderDetailPopover] = useState(false);
  const [detailPlacement, setDetailPlacement] = useState<"bottom" | "top">("bottom");
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detailTriggerRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (isDetailHovered) {
      setRenderDetailPopover(true);
      return;
    }
    const unmountTimer = setTimeout(() => {
      setRenderDetailPopover(false);
    }, 110);
    return () => clearTimeout(unmountTimer);
  }, [isDetailHovered]);

  const updateDetailPlacement = () => {
    if (!detailTriggerRef.current) return;
    const rect = detailTriggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    setDetailPlacement(spaceBelow < 280 && rect.top > 280 ? "top" : "bottom");
  };

  const clearDetailTimers = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleDetailMouseEnter = () => {
    if (!hasRichDetails) return;
    clearDetailTimers();
    hoverTimerRef.current = setTimeout(() => {
      updateDetailPlacement();
      setIsDetailHovered(true);
    }, 200);
  };

  const handleDetailMouseLeave = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    closeTimerRef.current = setTimeout(() => {
      setIsDetailHovered(false);
    }, 150);
  };

  const handleDetailFocus = () => {
    if (!hasRichDetails) return;
    clearDetailTimers();
    updateDetailPlacement();
    setIsDetailHovered(true);
  };

  const handleDetailBlur = () => {
    clearDetailTimers();
    setIsDetailHovered(false);
  };

  const handleDetailKeyDown = (e: React.KeyboardEvent<HTMLHeadingElement>) => {
    if (e.key === "Escape" && isDetailHovered) {
      e.stopPropagation();
      clearDetailTimers();
      setIsDetailHovered(false);
    }
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const screeningDropdownKey =
    controlledScreeningDropdownKey !== undefined
      ? controlledScreeningDropdownKey
      : internalScreeningDropdownKey;
  const toggleScreeningDropdown =
    onToggleScreeningDropdown ||
    ((key: string) =>
      setInternalScreeningDropdownKey((prev) => (prev === key ? null : key)));
  const closeScreeningDropdown =
    onCloseScreeningDropdown || (() => setInternalScreeningDropdownKey(null));

  const menuOpen = isMenuOpen !== undefined ? isMenuOpen : internalMenuOpen;
  const toggleMenu = onToggleMenu || (() => setInternalMenuOpen((v) => !v));
  const closeMenu = onCloseMenu || (() => setInternalMenuOpen(false));
  const menuRef = useRef<HTMLDivElement>(null);

  // Click-outside listener for uncontrolled menu usage
  useClickOutside(
    menuRef,
    () => setInternalMenuOpen(false),
    isMenuOpen === undefined && internalMenuOpen
  );

  // Click-outside listener for uncontrolled screening dropdown usage
  useClickOutside({
    onClose: () => setInternalScreeningDropdownKey(null),
    enabled: controlledScreeningDropdownKey === undefined && Boolean(internalScreeningDropdownKey),
    ignoreSelector: internalScreeningDropdownKey
      ? `[data-screening-menu="${
          typeof CSS !== "undefined" && typeof CSS.escape === "function"
            ? CSS.escape(internalScreeningDropdownKey)
            : internalScreeningDropdownKey.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
        }"]`
      : undefined,
  });

  const totalShowtimes = Object.values(movie.showings_by_format || {}).reduce(
    (sum, arr) => sum + (arr?.length || 0),
    0
  );

  return (
    <div
      className={`bg-ts-card border border-ts-border hover:border-ts-outline/60 rounded-md p-3.5 space-y-2.5 transition-colors duration-100 ${
        menuOpen ? "relative z-40" : screeningDropdownKey ? "relative z-30" : "relative"
      }`}
    >
      {/* Main Row: Poster + Info (Row 1 Title/Badges, Row 2 Formats) + Right Controls */}
      <div className="flex items-start justify-between gap-3 min-h-[50px]">
        {/* Left: Poster + Movie Details */}
        <div
          ref={detailTriggerRef}
          className="relative flex items-start space-x-3 min-w-0 flex-1"
        >
          {/* Hover trigger on poster thumbnail */}
          <div
            className={hasRichDetails ? "cursor-help flex-shrink-0" : "flex-shrink-0"}
            onMouseEnter={handleDetailMouseEnter}
            onMouseLeave={handleDetailMouseLeave}
          >
            <MoviePoster posterUrl={movie.poster_url} title={movie.title} />
          </div>

          <div className="space-y-1.5 min-w-0 flex-1">
            {/* Row 1: Title + Specs (Runtime, MPAA) + Ratings Capsule + Badges */}
            <div className="flex items-center flex-wrap gap-1.5">
              <h3
                ref={titleRef}
                tabIndex={hasRichDetails ? 0 : undefined}
                aria-expanded={hasRichDetails ? isDetailHovered : undefined}
                className={`font-headline font-semibold text-ts-text text-[15px] leading-snug mr-1 break-words ${
                  hasRichDetails
                    ? "cursor-help hover:text-ts-gold focus-visible:text-ts-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold rounded-sm transition-colors"
                    : ""
                }`}
                onMouseEnter={handleDetailMouseEnter}
                onMouseLeave={handleDetailMouseLeave}
                onFocus={handleDetailFocus}
                onBlur={handleDetailBlur}
                onKeyDown={handleDetailKeyDown}
              >
                {movie.title}
              </h3>

              {/* Runtime badge */}
              <span className="font-mono text-[11px] text-ts-muted flex items-center space-x-1 whitespace-nowrap flex-shrink-0 tabular-nums">
                <Clock className="w-3 h-3" />
                <span>{movie.runtime_str}</span>
              </span>

              {/* MPAA Rating */}
              {normalizeMpaRating(movie.rated) && (
                <span className="font-mono text-[10px] bg-ts-low text-[#D0D5E2] font-medium px-1.5 py-0.5 rounded-sm border border-ts-border whitespace-nowrap flex-shrink-0">
                  {normalizeMpaRating(movie.rated)}
                </span>
              )}

              {/* Ratings Capsule */}
              {showRatings && (
                <MovieRatings
                  rtScore={movie.rt_score}
                  audienceScore={movie.audience_score}
                  imdbRating={movie.imdb_rating}
                  imdbId={movie.imdb_id}
                  title={movie.title}
                  animate={Boolean(movie.live_ratings_populated)}
                />
              )}

              {/* Excluded from A-List badge */}
              {!movie.is_a_list_eligible && (
                <span className="text-[10px] bg-ts-errorContainer/70 text-[#FFD0CA] font-semibold px-2 py-0.5 rounded-sm border border-ts-error/40 flex items-center space-x-1 whitespace-nowrap flex-shrink-0">
                  <AlertTriangle className="w-3 h-3 text-white flex-shrink-0" />
                  <span>Excluded from A-List</span>
                </span>
              )}

              {/* Watched / Won't watch indicator */}
              {!hideStatusBadge && movie.user_status && movie.user_status !== UserMovieStatus.ACTIVE && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-sm border whitespace-nowrap flex-shrink-0 ${
                    movie.user_status === UserMovieStatus.SEEN
                      ? "bg-ts-successContainer/80 border-ts-success/50 text-[#D7FBE9]"
                      : "bg-ts-errorContainer/70 border-ts-error/40 text-[#FFD0CA]"
                  }`}
                >
                  {movie.user_status === UserMovieStatus.SEEN ? (
                    <>
                      <Eye className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                      <span>Watched</span>
                    </>
                  ) : (
                    <>
                      <Ban className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                      <span>Won&apos;t Watch</span>
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Row 2: Trailer + Formats + Showtimes expander */}
            <div className="flex items-center flex-wrap gap-1.5 pt-0.5 text-xs">
              {/* Trailer button */}
              <a
                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                  movie.title + " trailer"
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-ts-low hover:bg-ts-high text-ts-muted hover:text-ts-text px-1.5 py-0.5 rounded-sm border border-ts-border flex items-center space-x-1 text-[11px] font-medium whitespace-nowrap flex-shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 text-ts-error fill-current flex-shrink-0" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
                <span>Trailer</span>
              </a>

              {/* Formats */}
              <FormatChipList
                movie={movie}
                onFormatToggle={onFormatToggle}
                readOnly={Boolean(movie.user_status && movie.user_status !== UserMovieStatus.ACTIVE)}
              />

              {/* Showtimes accordion button */}
              <button
                type="button"
                onClick={() => setAccordionOpen(!accordionOpen)}
                className="text-[11px] text-[#ADC6FF] hover:text-ts-text font-semibold flex items-center space-x-1 ml-1 whitespace-nowrap flex-shrink-0 transition-colors group rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
                aria-expanded={accordionOpen}
              >
                <span>Showtimes ({totalShowtimes})</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform duration-100 ease-out ${
                    accordionOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Hover Detail Card Popover */}
          {hasRichDetails && renderDetailPopover && (
            <MovieDetailPopover
              movie={movie}
              placement={detailPlacement}
              isOpen={isDetailHovered}
              anchorRef={titleRef}
              onMouseEnter={handleDetailMouseEnter}
              onMouseLeave={handleDetailMouseLeave}
            />
          )}
        </div>

        {/* Right: Preference segmented buttons + More menu TOGETHER, with tucked pinned badge underneath */}
        <div className="flex flex-col items-start gap-1 flex-shrink-0 self-start">
          <div className="flex items-center space-x-1.5">
            {(!movie.user_status || movie.user_status === UserMovieStatus.ACTIVE) && (
            <div
              role="group"
              aria-label={`Status for ${movie.title}`}
              className="relative inline-grid grid-cols-3 bg-ts-low p-0.5 rounded border border-ts-border flex-shrink-0"
            >
              <span
                aria-hidden="true"
                className={`absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-sm pointer-events-none transition-[transform,background-color] duration-150 ease-out ${
                  movie.status === MovieDayStatus.MUST_SEE
                    ? "translate-x-0 bg-ts-gold"
                    : movie.status === MovieDayStatus.INCLUDE
                    ? "translate-x-full bg-ts-regular"
                    : "translate-x-[200%] bg-ts-highest"
                }`}
              />
              {[MovieDayStatus.MUST_SEE, MovieDayStatus.INCLUDE, MovieDayStatus.EXCLUDE].map((st) => {
                const active = movie.status === st;
                return (
                  <button
                    key={MOVIE_DAY_STATUS_LABELS[st]}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onStatusChange(st)}
                    className={`relative z-10 text-xs px-2 py-0.5 rounded-sm font-semibold transition-colors duration-150 ease-out whitespace-nowrap text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold ${
                      active
                        ? st === MovieDayStatus.MUST_SEE
                          ? "text-ts-onGold"
                          : st === MovieDayStatus.INCLUDE
                          ? "text-white"
                          : "text-ts-text"
                        : "text-ts-muted hover:text-ts-text"
                    }`}
                  >
                    {MOVIE_DAY_STATUS_LABELS[st]}
                  </button>
                );
              })}
            </div>
            )}

            {/* Context menu */}
            <div className="relative flex-shrink-0" ref={menuRef} data-movie-menu>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMenu();
                }}
                className={`p-1 rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold ${
                  menuOpen
                    ? "text-ts-gold bg-ts-high"
                    : "text-ts-muted hover:text-ts-text hover:bg-ts-high"
                }`}
                title="More options"
                aria-label={`More options for ${movie.title}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <MoreVertical className="w-4 h-4" />
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1 w-48 bg-ts-high border border-ts-border rounded-md shadow-2xl py-1 z-50 text-xs"
                >
                  {!movie.user_status || movie.user_status === UserMovieStatus.ACTIVE ? (
                    <>
                      <div className="px-3 pt-1 pb-1 mb-1 border-b border-ts-border text-[10px] font-semibold uppercase tracking-wider text-ts-muted">
                        Hide from list
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onUserStatusChange(UserMovieStatus.SEEN);
                          closeMenu();
                        }}
                        className="w-full text-left px-3 py-1.5 hover:bg-ts-highest text-ts-text transition-colors flex items-center gap-2 whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5 text-ts-gold flex-shrink-0" />
                        <span>Watched</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onUserStatusChange(UserMovieStatus.WONT_WATCH);
                          closeMenu();
                        }}
                        className="w-full text-left px-3 py-1.5 hover:bg-ts-highest text-ts-text transition-colors flex items-center gap-2 whitespace-nowrap"
                      >
                        <span className="w-3.5 h-3.5 flex items-center justify-center flex-shrink-0">
                          <Ban className="w-3 h-3 text-ts-gold" />
                        </span>
                        <span>Won't Watch</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onUserStatusChange(UserMovieStatus.ACTIVE);
                          closeMenu();
                        }}
                        className="w-full text-left px-3 py-1.5 hover:bg-ts-highest text-ts-text transition-colors flex items-center gap-2 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-ts-gold flex-shrink-0" />
                        <span>Restore to list</span>
                      </button>
                      {movie.user_status === UserMovieStatus.SEEN ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onUserStatusChange(UserMovieStatus.WONT_WATCH);
                            closeMenu();
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-ts-highest text-ts-text transition-colors flex items-center gap-2 whitespace-nowrap"
                        >
                          <span className="w-3.5 h-3.5 flex items-center justify-center flex-shrink-0">
                            <Ban className="w-3 h-3 text-ts-gold" />
                          </span>
                          <span>Move to Won't Watch</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onUserStatusChange(UserMovieStatus.SEEN);
                            closeMenu();
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-ts-highest text-ts-text transition-colors flex items-center gap-2 whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5 text-ts-gold flex-shrink-0" />
                          <span>Move to Watched</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Tucked pinned badge if this movie has a pinned showing */}
          <PinnedBadge
            movie={movie}
            pinnedShowing={pinnedShowing}
            onUnpinShowing={onUnpinShowing}
          />
        </div>
      </div>

      {/* Expandable Showtimes Accordion */}
      <ShowtimesAccordion
        movie={movie}
        isOpen={accordionOpen}
        pinnedShowing={pinnedShowing}
        onPinShowing={
          movie.user_status && movie.user_status !== UserMovieStatus.ACTIVE
            ? undefined
            : onPinShowing
        }
        onUnpinShowing={onUnpinShowing}
        screeningDropdownKey={screeningDropdownKey}
        onToggleScreeningDropdown={toggleScreeningDropdown}
        onCloseScreeningDropdown={closeScreeningDropdown}
      />
    </div>
  );
};
