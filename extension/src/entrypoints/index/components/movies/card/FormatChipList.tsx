import React from "react";
import { Movie } from "../../../types/api";
import { formatComparator, formatDisplayName, isPremiumFormat, normalizeFormatName } from "../../../../../shared/types/formats";

export { formatComparator };

export interface FormatChipListProps {
  movie: Movie;
  onFormatToggle: (fmt: string) => void;
  readOnly?: boolean;
}

export const FormatChipList: React.FC<FormatChipListProps> = ({
  movie,
  onFormatToggle,
  readOnly = false,
}) => {
  const allFormats = movie.all_formats || [];
  const showingsByFormat = movie.showings_by_format || {};
  const allowedFormats = movie.allowed_formats || [];

  const sortedFormats = [...allFormats].sort(formatComparator);

  if (sortedFormats.length === 0) return null;

  return (
    <>
      <span className="text-gray-500 text-[11px] ml-0.5 whitespace-nowrap">
        Formats:
      </span>
      {sortedFormats.map((fmt) => {
        const displayName = formatDisplayName(fmt);

        const allShowtimesForFormat = showingsByFormat[fmt] || [];
        const allSoldOut =
          allShowtimesForFormat.length > 0 &&
          allShowtimesForFormat.every((s) => s.is_sold_out);

        const fmtNorm = normalizeFormatName(fmt);
        const isAllowed = allowedFormats.some((f) => normalizeFormatName(f) === fmtNorm);
        const isPremFmt = isPremiumFormat(displayName);

        if (readOnly) {
          return (
            <span
              key={fmt}
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-sm border flex items-center space-x-1 whitespace-nowrap flex-shrink-0 ${
                allSoldOut
                  ? "bg-ts-low/60 text-ts-outline opacity-60 border-ts-border"
                  : isPremFmt
                  ? "bg-ts-premiumContainer border-[#E8CCFF]/50 text-[#F2DFFF]"
                  : "bg-ts-regularContainer border-[#ADC6FF]/50 text-[#DEE9FF]"
              }`}
              title={allSoldOut ? `All showtimes for ${displayName} are sold out` : displayName}
            >
              <span className={allSoldOut ? "line-through" : ""}>{displayName}</span>
            </span>
          );
        }

        const isOnlyAllowed = isAllowed && allowedFormats.length <= 1;

        const isDisabled = isOnlyAllowed || allSoldOut;

        let title = isAllowed ? `Disable ${displayName}` : `Enable ${displayName}`;
        if (allSoldOut) {
          title = `All showtimes for ${displayName} are sold out`;
        } else if (isOnlyAllowed) {
          title = "At least one format must remain selected";
        }

        return (
          <button
            key={fmt}
            onClick={() => {
              if (!isDisabled) {
                onFormatToggle(fmt);
              }
            }}
            disabled={isDisabled}
            title={title}
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-sm border transition-colors flex items-center space-x-1 whitespace-nowrap flex-shrink-0 ${
              allSoldOut
                ? "bg-ts-low/60 text-ts-outline cursor-not-allowed opacity-60 border-ts-border"
                : isAllowed
                ? isPremFmt
                  ? isOnlyAllowed
                    ? "bg-ts-premiumContainer border-[#E8CCFF]/50 text-[#F2DFFF] cursor-not-allowed opacity-90"
                    : "bg-ts-premiumContainer border-[#E8CCFF]/60 hover:bg-ts-premium/40 text-[#F2DFFF]"
                  : isOnlyAllowed
                  ? "bg-ts-regularContainer border-[#ADC6FF]/50 text-[#DEE9FF] cursor-not-allowed opacity-90"
                  : "bg-ts-regularContainer border-[#ADC6FF]/60 hover:bg-ts-regular/40 text-[#DEE9FF]"
                : "bg-ts-low text-ts-muted hover:text-ts-text border-ts-border hover:bg-ts-high"
            }`}
          >
            {isAllowed ? (
              <svg
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                className={`w-2.5 h-2.5 flex-shrink-0 ${
                  allSoldOut ? "text-ts-outline" : "text-white"
                }`}
              >
                <path
                  d="M1.5 6.2L4.6 9.3L10.5 2.7"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                />
              </svg>
            ) : (
              <svg
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                className={`w-2.5 h-2.5 flex-shrink-0 ${
                  allSoldOut ? "text-ts-outline" : "text-white/40"
                }`}
              >
                <path
                  d="M2 6H10"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="square"
                />
              </svg>
            )}
            <span className={allSoldOut ? "line-through" : ""}>{displayName}</span>
          </button>
        );
      })}
    </>
  );
};
