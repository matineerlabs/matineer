import React from "react";
import { AlertTriangle, Clock, Film } from "lucide-react";
import { Movie } from "../../../types/api";
import { normalizeMpaRating } from "../../../../../shared/utils/movie";
import { MovieRatings } from "./MovieRatings";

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
  const mpaa = normalizeMpaRating(movie.rated);

  const genres = movie.genre
    ? movie.genre
        .split(/[,/•]/)
        .map((g) => g.trim())
        .filter(Boolean)
    : [];

  const formats = movie.all_formats || [];
  const programs = movie.program_labels || [];

  return (
    <div
      role="tooltip"
      aria-label={`${movie.title} Details`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`absolute z-50 w-80 sm:w-96 p-3 rounded-md bg-ts-high border border-ts-outline shadow-2xl space-y-1.5 pointer-events-auto transition-all ${
        placement === "top" ? "bottom-full mb-2" : "top-full mt-2"
      } left-0`}
    >
      {/* Header: Masked circular AMC poster + Title and Meta */}
      <div className="flex items-start space-x-2.5">
        {/* Masked circular thumbnail */}
        <div className="w-12 h-12 rounded-full overflow-hidden bg-ts-low border border-ts-border flex-shrink-0 flex items-center justify-center">
          {movie.poster_url ? (
            <img
              src={movie.poster_url}
              alt={movie.title}
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.target as HTMLElement).style.display = "none";
              }}
            />
          ) : (
            <Film className="w-5 h-5 text-ts-muted" />
          )}
        </div>

        {/* Title, Specs, Badges */}
        <div className="space-y-0.5 min-w-0 flex-1">
          <h4 className="font-headline font-semibold text-ts-text text-sm leading-snug break-words">
            {movie.title}
          </h4>

          {/* Badges Row: Runtime, MPAA, A-List */}
          <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
            {movie.runtime_str && (
              <span className="inline-flex items-center space-x-1 text-ts-muted font-mono tabular-nums">
                <Clock className="w-3 h-3" />
                <span>{movie.runtime_str}</span>
              </span>
            )}

            {mpaa && (
              <span className="text-[10px] bg-ts-card text-[#D0D5E2] font-semibold px-1.5 py-0.5 rounded-sm border border-ts-border">
                {mpaa}
              </span>
            )}

            {movie.is_a_list_eligible === false && (
              <span className="inline-flex items-center space-x-1 text-[10px] bg-ts-errorContainer/60 text-[#FFD0CA] font-semibold px-1.5 py-0.5 rounded-sm border border-ts-error/40">
                <AlertTriangle className="w-3 h-3 text-white flex-shrink-0" />
                <span>Excluded from A-List</span>
              </span>
            )}
          </div>

          {/* Genres */}
          {genres.length > 0 && (
            <p className="text-[11px] text-ts-muted font-medium truncate">
              {genres.join(" • ")}
            </p>
          )}
        </div>
      </div>

      {/* Ratings Row (RT Critics, RT Audience, IMDb) */}
      {(movie.rt_score || movie.audience_score || movie.imdb_rating) && (
        <div className="flex">
          <MovieRatings
            rtScore={movie.rt_score}
            audienceScore={movie.audience_score}
            imdbRating={movie.imdb_rating}
            imdbId={movie.imdb_id}
            title={movie.title}
          />
        </div>
      )}

      {/* Synopsis / Description */}
      {movie.plot && (
        <div className="space-y-0.5 bg-ts-low border border-ts-border rounded-sm p-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-ts-muted">
            Overview
          </p>
          <p className="text-xs text-ts-text/90 leading-snug max-h-36 overflow-y-auto pr-1">
            {movie.plot}
          </p>
        </div>
      )}

      {/* Footer: Programs & Formats */}
      {(programs.length > 0 || formats.length > 0) && (
        <div className="pt-1.5 border-t border-ts-border flex items-center flex-wrap gap-1">
          {programs.map((prog, idx) => (
            <span
              key={`prog-${idx}`}
              className="text-[10px] bg-ts-gold/15 text-ts-gold border border-ts-gold/40 px-1.5 py-0.5 rounded-sm font-medium"
            >
              ★ {prog}
            </span>
          ))}
          {formats.slice(0, 4).map((fmt, idx) => (
            <span
              key={`fmt-${idx}`}
              className="text-[10px] bg-ts-low text-ts-muted border border-ts-border px-1.5 py-0.5 rounded-sm"
            >
              {fmt}
            </span>
          ))}
          {formats.length > 4 && (
            <span className="text-[10px] text-ts-muted font-mono pl-0.5">
              +{formats.length - 4} more
            </span>
          )}
        </div>
      )}
    </div>
  );
};
