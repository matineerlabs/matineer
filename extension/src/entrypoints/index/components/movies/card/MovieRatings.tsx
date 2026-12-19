import React from "react";
import { Star } from "lucide-react";
import { isValidImdbId } from "../../../../../shared/utils/url";

export interface MovieRatingsProps {
  rtScore?: string | null;
  audienceScore?: string | null;
  imdbRating?: string | null;
  imdbId?: string | null;
  title: string;
  animate?: boolean;
}

export const MovieRatings: React.FC<MovieRatingsProps> = ({
  rtScore,
  audienceScore,
  imdbRating,
  imdbId,
  title,
  animate = false,
}) => {
  const [hasAnimated, setHasAnimated] = React.useState(false);
  const shouldAnimate = animate && !hasAnimated;
  if (!rtScore && !audienceScore && !imdbRating) {
    return null;
  }

  const rtSearchUrl = `https://www.rottentomatoes.com/search?search=${encodeURIComponent(
    title
  )}`;
  const imdbUrl = isValidImdbId(imdbId)
    ? `https://www.imdb.com/title/${imdbId.trim()}/`
    : `https://www.imdb.com/find/?q=${encodeURIComponent(title)}&s=tt`;

  const getRtColor = (valStr?: string | null) => {
    if (!valStr) return "text-ts-muted";
    const n = parseInt(valStr.replace(/[^\d]/g, ""), 10);
    if (isNaN(n)) return "text-ts-muted";
    if (n >= 75) return "text-ts-success font-semibold";
    if (n >= 60) return "text-ts-gold font-semibold";
    return "text-ts-error font-medium";
  };

  const getImdbColor = (valStr?: string | null) => {
    if (!valStr) return "text-ts-muted";
    const n = parseFloat(valStr);
    if (isNaN(n)) return "text-ts-muted";
    if (n > 7.3) return "text-ts-success font-semibold";
    if (n >= 6.0) return "text-ts-gold font-semibold";
    return "text-ts-error font-medium";
  };

  const tooltipParts = [];
  if (rtScore) tooltipParts.push(`Critics: ${rtScore}`);
  if (audienceScore) tooltipParts.push(`Audience: ${audienceScore}`);
  if (imdbRating) tooltipParts.push(`IMDb: ${imdbRating}`);
  const tooltipText = tooltipParts.join(" · ");

  const hasRt = Boolean(rtScore || audienceScore);
  const hasImdb = Boolean(imdbRating);

  return (
    <div
      className={`bg-ts-low border border-ts-border rounded-sm px-2 py-0.5 inline-flex items-center space-x-2 font-mono text-[10px] tabular-nums whitespace-nowrap flex-shrink-0 ${
        shouldAnimate ? "animate-ratings-pop" : ""
      }`}
      onAnimationEnd={() => setHasAnimated(true)}
      title={tooltipText}
    >
      {/* Rotten Tomatoes Section */}
      {hasRt && (
        <a
          href={rtSearchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center space-x-1 transition hover:opacity-80"
          title={
            [
              rtScore ? `Critics: ${rtScore}` : "",
              audienceScore ? `Audience: ${audienceScore}` : "",
            ]
              .filter(Boolean)
              .join(" · ")
          }
          onClick={(e) => e.stopPropagation()}
        >
          {rtScore && (
            <span className={`flex items-center space-x-0.5 ${getRtColor(rtScore)}`}>
              <span>🍅</span>
              <span>{rtScore}</span>
            </span>
          )}
          {rtScore && audienceScore && (
            <span className="text-slate-600 font-normal select-none">·</span>
          )}
          {audienceScore && (
            <span className={`flex items-center space-x-0.5 ${getRtColor(audienceScore)}`}>
              <span>🍿</span>
              <span>{audienceScore}</span>
            </span>
          )}
        </a>
      )}

      {/* Divider between RT and IMDb */}
      {hasRt && hasImdb && (
        <span className="text-slate-600 font-normal select-none px-0.5">|</span>
      )}

      {/* IMDb Section */}
      {hasImdb && (
        <a
          href={imdbUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center space-x-1 transition hover:opacity-80"
          title={`IMDb: ${imdbRating}`}
          onClick={(e) => e.stopPropagation()}
        >
          <Star className="w-2.5 h-2.5 fill-ts-gold text-ts-gold flex-shrink-0" />
          <span className={getImdbColor(imdbRating)}>{imdbRating}</span>
        </a>
      )}
    </div>
  );
};
