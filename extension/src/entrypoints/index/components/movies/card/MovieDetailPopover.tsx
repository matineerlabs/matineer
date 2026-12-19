import React from "react";
import { Movie } from "../../../types/api";

export interface MovieDetailPopoverProps {
  movie: Movie;
  placement?: "bottom" | "top";
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const MovieDetailPopover: React.FC<MovieDetailPopoverProps> = ({
  movie,
  placement = "bottom",
  onMouseEnter,
  onMouseLeave,
}) => {
  const genres = movie.genre
    ? movie.genre
        .split(/[,/•]/)
        .map((g) => g.trim())
        .filter(Boolean)
    : [];

  const plot = movie.plot?.trim();

  if (genres.length === 0 && !plot) return null;

  return (
    <div
      role="tooltip"
      aria-label={`${movie.title} Details`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`absolute z-50 w-72 sm:w-80 p-3 rounded-md bg-ts-high border border-ts-outline shadow-2xl space-y-2 pointer-events-auto transition-all ${
        placement === "top" ? "bottom-full mb-2" : "top-full mt-2"
      } left-0`}
    >
      {genres.length > 0 && (
        <p className="text-[10px] font-semibold uppercase tracking-wider text-ts-muted">
          {genres.join(" · ")}
        </p>
      )}

      {plot && (
        <p
          className={`text-xs text-ts-text/90 leading-relaxed max-h-36 overflow-y-auto pr-1 ${
            genres.length > 0 ? "pt-2 border-t border-ts-border/70" : ""
          }`}
        >
          {plot}
        </p>
      )}
    </div>
  );
};
