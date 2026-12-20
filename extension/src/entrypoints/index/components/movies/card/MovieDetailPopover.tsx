import React, { useEffect, useState } from "react";
import { Movie } from "../../../types/api";
import { safeHttpUrl } from "../../../../../shared/utils/url";
import { formatLocalDateStr } from "../../../../../shared/utils/time";

export interface MovieDetailPopoverProps {
  movie: Movie;
  placement?: "bottom" | "top";
  isOpen?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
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
  onMouseEnter,
  onMouseLeave,
}) => {
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    setBackdropFailed(false);
  }, [movie.backdrop_url]);

  useEffect(() => {
    if (!isOpen) {
      setEntered(false);
      return;
    }
    const rafId = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  const genres = movie.genre
    ? movie.genre
        .split(/[,/•]/)
        .map((g) => g.trim())
        .filter(Boolean)
    : [];

  const hasExactRelease = Boolean(formatReleaseDate(movie.released, null));
  const releaseLabel = formatReleaseDate(movie.released, movie.year);
  const plot = movie.plot?.trim();
  const backdropUrl = !backdropFailed ? movie.backdrop_url?.trim() || null : null;

  if (genres.length === 0 && !plot && !hasExactRelease && !backdropUrl) return null;

  const hasHeader = genres.length > 0 || Boolean(releaseLabel);

  const isVisible = isOpen && entered;
  const closedOffsetClass = placement === "top" ? "translate-y-1" : "-translate-y-1";

  return (
    <div
      role="tooltip"
      aria-label={`${movie.title} Details`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`absolute z-50 w-80 sm:w-[360px] overflow-hidden rounded-md bg-ts-high border border-ts-outline shadow-2xl transition-[opacity,transform] duration-100 ease-out ${
        placement === "top"
          ? "bottom-full mb-2 origin-bottom-left"
          : "top-full mt-2 origin-top-left"
      } ${
        isVisible
          ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
          : `opacity-0 ${closedOffsetClass} scale-[0.98] pointer-events-none`
      } left-0`}
    >
      {safeHttpUrl(backdropUrl) && (
        <div className="relative h-24 w-full bg-ts-low">
          <img
            src={safeHttpUrl(backdropUrl)!}
            alt=""
            aria-hidden="true"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBackdropFailed(true)}
            className="h-full w-full object-cover object-[50%_10%]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-ts-high via-ts-high/35 to-transparent" />
        </div>
      )}

      <div className={`p-3 space-y-2 ${backdropUrl ? "-mt-5 relative" : ""}`}>
        {hasHeader && (
          <div className="space-y-0.5">
            {releaseLabel && (
              <p className="text-[11px] font-medium text-ts-text/80">{releaseLabel}</p>
            )}
            {genres.length > 0 && (
              <p className="text-[10px] font-semibold uppercase tracking-wider text-ts-muted">
                {genres.join(" · ")}
              </p>
            )}
          </div>
        )}

        {plot && (
          <p
            className={`text-xs text-ts-text/90 leading-relaxed max-h-36 overflow-y-auto pr-1 ${
              hasHeader ? "pt-2 border-t border-ts-border/70" : ""
            }`}
          >
            {plot}
          </p>
        )}

        <p className="text-[9.5px] italic text-ts-outline leading-tight pt-0.5">
          Auto-matched; ratings and details may occasionally be inaccurate.
        </p>
      </div>
    </div>
  );
};
