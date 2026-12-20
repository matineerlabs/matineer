import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clock } from "lucide-react";
import { Movie } from "../../../types/api";
import { safeHttpUrl } from "../../../../../shared/utils/url";
import { formatLocalDateStr } from "../../../../../shared/utils/time";
import { normalizeMpaRating } from "../../../../../shared/utils/movie";
import { useOptionalSettings } from "../../../context/SettingsContext";
import { MovieRatings } from "./MovieRatings";

export interface MovieDetailPopoverProps {
  movie: Movie;
  placement?: "bottom" | "top";
  isOpen?: boolean;
  anchorRef?: React.RefObject<HTMLElement | null>;
  verticalAnchorRef?: React.RefObject<HTMLElement | null>;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

const VIEWPORT_MARGIN = 8;
const TRIGGER_GAP = 8;

function getClipBounds(el: HTMLElement): { top: number; bottom: number; left: number; right: number } {
  let top = 0;
  let bottom = window.innerHeight;
  let left = 0;
  let right = window.innerWidth;

  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay" || overflowY === "hidden") {
      const rect = parent.getBoundingClientRect();
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
    const overflowX = style.overflowX;
    if (overflowX === "auto" || overflowX === "scroll" || overflowX === "overlay" || overflowX === "hidden") {
      const rect = parent.getBoundingClientRect();
      left = Math.max(left, rect.left);
      right = Math.min(right, rect.right);
    }
    parent = parent.parentElement;
  }

  return { top, bottom, left, right };
}

function formatReleaseDate(released?: string | null, year?: string | null): string | null {
  if (released) {
    const trimmed = released.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
      if (!Number.isNaN(date.getTime())) {
        const prefix = trimmed > formatLocalDateStr(new Date()) ? "Releasing" : "Released";
        return `${prefix} ${date.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        })}`;
      }
    }
  }
  const cleanYear = year?.trim();
  if (cleanYear && /^\d{4}$/.test(cleanYear)) {
    return cleanYear;
  }
  return null;
}

export function hasMoviePopoverDetails(movie: Pick<Movie, "genre" | "plot" | "released" | "year" | "backdrop_url">): boolean {
  const hasGenres = Boolean(
    movie.genre &&
      movie.genre
        .split(/[,/•]/)
        .map((g) => g.trim())
        .filter(Boolean).length > 0
  );
  const hasPlot = Boolean(movie.plot?.trim());
  const hasExactRelease = Boolean(formatReleaseDate(movie.released, null));
  const hasBackdrop = Boolean(movie.backdrop_url?.trim());
  return hasGenres || hasPlot || hasExactRelease || hasBackdrop;
}

export const MovieDetailPopover: React.FC<MovieDetailPopoverProps> = ({
  movie,
  placement = "bottom",
  isOpen = true,
  anchorRef,
  verticalAnchorRef,
  onMouseEnter,
  onMouseLeave,
}) => {
  const settingsContext = useOptionalSettings();
  const showRatings = settingsContext?.settings?.showRatings ?? true;
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [entered, setEntered] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [fixedStyle, setFixedStyle] = useState<React.CSSProperties | null>(null);
  const [resolvedPlacement, setResolvedPlacement] = useState<"bottom" | "top">(placement);

  useEffect(() => {
    setBackdropFailed(false);
  }, [movie.backdrop_url]);

  useEffect(() => {
    setResolvedPlacement(placement);
  }, [placement]);

  useEffect(() => {
    if (!isOpen) {
      setEntered(false);
      return;
    }
    const rafId = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  const usePortal = Boolean(anchorRef) && typeof document !== "undefined";

  const updatePosition = useCallback(() => {
    const anchor = anchorRef?.current;
    const popover = popoverRef.current;
    if (!anchor || !popover) return;

    const anchorRect = anchor.getBoundingClientRect();
    const vAnchorRect = (verticalAnchorRef?.current ?? anchor).getBoundingClientRect();
    const bounds = getClipBounds(anchor);
    const maxHeight = Math.max(160, bounds.bottom - bounds.top - VIEWPORT_MARGIN * 2);

    const popoverWidth = popover.offsetWidth || 390;
    const naturalHeight = popover.scrollHeight || popover.offsetHeight || 300;
    const popoverHeight = Math.min(naturalHeight, maxHeight);

    const spaceBelow = bounds.bottom - VIEWPORT_MARGIN - (vAnchorRect.bottom + TRIGGER_GAP);
    const spaceAbove = vAnchorRect.top - TRIGGER_GAP - (bounds.top + VIEWPORT_MARGIN);

    let nextPlacement: "bottom" | "top";
    if (spaceBelow >= popoverHeight) {
      nextPlacement = "bottom";
    } else if (spaceAbove >= popoverHeight) {
      nextPlacement = "top";
    } else {
      nextPlacement = spaceAbove > spaceBelow ? "top" : "bottom";
    }

    const sideAvailable = Math.max(120, nextPlacement === "bottom" ? spaceBelow : spaceAbove);
    const renderedHeight = Math.min(naturalHeight, sideAvailable);
    const top =
      nextPlacement === "bottom"
        ? vAnchorRect.bottom + TRIGGER_GAP
        : vAnchorRect.top - TRIGGER_GAP - renderedHeight;

    const minLeft = VIEWPORT_MARGIN;
    const maxLeft = Math.max(minLeft, window.innerWidth - VIEWPORT_MARGIN - popoverWidth);
    const left = Math.min(Math.max(anchorRect.left, minLeft), maxLeft);

    setResolvedPlacement(nextPlacement);
    setFixedStyle({
      position: "fixed",
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      maxHeight: `${Math.round(sideAvailable)}px`,
    });
  }, [anchorRef, verticalAnchorRef]);

  useLayoutEffect(() => {
    if (!usePortal || !isOpen) return;
    updatePosition();
  }, [usePortal, isOpen, updatePosition, movie.title, movie.plot, movie.genre, backdropFailed]);

  useEffect(() => {
    if (!usePortal || !isOpen) return;
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [usePortal, isOpen, updatePosition]);

  const genres = (() => {
    if (!movie.genre) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of movie.genre.split(/[,/•]/)) {
      const g = raw.trim();
      if (!g) continue;
      const lower = g.toLowerCase();
      const key = lower === "science fiction" ? "sci-fi" : lower;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(g);
    }
    return result;
  })();

  const hasExactRelease = Boolean(formatReleaseDate(movie.released, null));
  const releaseLabel = formatReleaseDate(movie.released, movie.year);
  const mpaRating = normalizeMpaRating(movie.rated);
  const plot = movie.plot?.trim();
  const backdropUrl = !backdropFailed ? movie.backdrop_url?.trim() || null : null;

  if (genres.length === 0 && !plot && !hasExactRelease && !backdropUrl) return null;

  const hasRatings =
    showRatings && Boolean(movie.rt_score || movie.audience_score || movie.imdb_rating);

  const isVisible = isOpen && entered && (!usePortal || Boolean(fixedStyle));
  const activePlacement = usePortal ? resolvedPlacement : placement;
  const closedOffsetClass = activePlacement === "top" ? "translate-y-1" : "-translate-y-1";

  const positioningClass = usePortal
    ? activePlacement === "top"
      ? "origin-bottom-left"
      : "origin-top-left"
    : activePlacement === "top"
    ? "absolute bottom-full mb-2 left-0 origin-bottom-left"
    : "absolute top-full mt-2 left-0 origin-top-left";

  const popoverNode = (
    <div
      ref={popoverRef}
      role="tooltip"
      aria-label={`${movie.title} Details`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={usePortal ? fixedStyle ?? { position: "fixed", top: 0, left: 0, visibility: "hidden" } : undefined}
      className={`z-50 w-[340px] sm:w-[390px] overflow-x-hidden overflow-y-auto rounded-md bg-ts-high border border-ts-outline shadow-2xl transition-[opacity,transform] duration-100 ease-out ${positioningClass} ${
        isVisible
          ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
          : `opacity-0 ${closedOffsetClass} scale-[0.98] pointer-events-none`
      }`}
    >
      {safeHttpUrl(backdropUrl) && (
        <div className="relative h-[140px] w-full bg-ts-low">
          <img
            src={safeHttpUrl(backdropUrl)!}
            alt=""
            aria-hidden="true"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBackdropFailed(true)}
            className="h-full w-full object-cover object-[50%_10%]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-ts-high via-ts-high/45 to-transparent" />
        </div>
      )}

      <div className={`px-4 pb-3.5 space-y-2.5 ${backdropUrl ? "-mt-6 relative" : "pt-3.5"}`}>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5">
            <h4 className="font-headline font-semibold text-ts-text text-[17px] leading-tight break-words min-w-0">
              {movie.title}
            </h4>

            {hasRatings && (
              <MovieRatings
                rtScore={movie.rt_score}
                audienceScore={movie.audience_score}
                imdbRating={movie.imdb_rating}
                imdbId={movie.imdb_id}
                title={movie.title}
              />
            )}
          </div>

          {(movie.runtime_str || mpaRating || releaseLabel) && (
            <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-[11px] text-ts-muted">
              {movie.runtime_str && (
                <span className="font-mono flex items-center gap-1 whitespace-nowrap flex-shrink-0 tabular-nums">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  <span>{movie.runtime_str}</span>
                </span>
              )}
              {mpaRating && (
                <span className="font-mono text-[10px] bg-ts-low text-[#D0D5E2] font-medium px-1.5 py-0.5 rounded-sm border border-ts-border whitespace-nowrap flex-shrink-0">
                  {mpaRating}
                </span>
              )}
              {releaseLabel && (
                <span className="whitespace-nowrap">
                  {releaseLabel}
                </span>
              )}
            </div>
          )}

          {genres.length > 0 && (
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ts-muted/90">
              {genres.join(" · ")}
            </p>
          )}
        </div>

        {plot && (
          <p className="text-xs text-ts-text/90 leading-relaxed line-clamp-4 pt-2.5 border-t border-ts-border/70">
            {plot}
          </p>
        )}

        <p className="text-[9.5px] italic text-ts-outline leading-tight pt-0.5">
          Auto-matched; ratings and details may occasionally be inaccurate.
        </p>
      </div>
    </div>
  );

  return usePortal ? createPortal(popoverNode, document.body) : popoverNode;
};
