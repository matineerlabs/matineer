import React from "react";
import { Pin } from "lucide-react";
import { Movie, PinnedShowing } from "../../../types/api";

export interface PinnedBadgeProps {
  movie: Movie;
  pinnedShowing: PinnedShowing | null;
  onUnpinShowing?: (title: string) => void;
}

export const PinnedBadge: React.FC<PinnedBadgeProps> = ({
  movie,
  pinnedShowing,
  onUnpinShowing,
}) => {
  if (
    !pinnedShowing ||
    pinnedShowing.title.trim().toLowerCase() !== movie.title.trim().toLowerCase()
  ) {
    return null;
  }

  const pinnedFmtNorm =
    !pinnedShowing.format_name ||
    pinnedShowing.format_name.toLowerCase() === "undefined"
      ? "digital"
      : pinnedShowing.format_name.trim().toLowerCase();

  const allowedFormats = movie.allowed_formats || [];
  const isPinFormatAllowed = allowedFormats.some(
    (f) =>
      (!f || f.toLowerCase() === "undefined"
        ? "digital"
        : f.trim().toLowerCase()) === pinnedFmtNorm
  );

  if (!isPinFormatAllowed) {
    return null;
  }

  return (
    <div className="flex items-center space-x-1.5 text-[10px] leading-none bg-ts-regularContainer border border-[#ADC6FF]/60 text-[#DEE9FF] font-semibold px-2 py-0.5 rounded-sm">
      <Pin className="w-2.5 h-2.5 fill-current text-white -rotate-45 flex-shrink-0" />
      <span>Pinned: {pinnedShowing.time}</span>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onUnpinShowing?.(movie.title);
        }}
        className="text-white/80 hover:text-white ml-0.5 hover:bg-ts-regular/50 rounded-sm px-1 transition-colors text-[11px] leading-none"
        title="Unpin this showtime"
      >
        ✕
      </button>
    </div>
  );
};
