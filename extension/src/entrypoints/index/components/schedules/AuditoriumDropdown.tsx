import React, { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ExternalLink, Ticket } from "lucide-react";
import { safeHttpUrl } from "../../../../shared/utils/url";

export interface AuditoriumDropdownProps {
  urls: string[];
  movieTitle: string;
  startTimeStr: string;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  menuIndex: number;
}

export const AuditoriumDropdown: React.FC<AuditoriumDropdownProps> = ({
  urls,
  movieTitle,
  startTimeStr,
  isOpen,
  onToggle,
  onClose,
  menuIndex,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [openUpward, setOpenUpward] = useState(false);

  useLayoutEffect(() => {
    if (!isOpen) {
      setOpenUpward(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      setOpenUpward(rect.bottom + 180 > window.innerHeight);
    }
  }, [isOpen]);

  if (urls.length === 0) {
    return (
      <span className="text-gray-400 text-[11px] flex-shrink-0 whitespace-nowrap">
        No link
      </span>
    );
  }

  if (urls.length > 1) {
    return (
      <div
        className="relative flex-shrink-0"
        data-booking-menu={menuIndex}
        data-booking-open={isOpen ? "true" : undefined}
      >
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={isOpen}
          aria-haspopup="menu"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggle();
          }}
          className="bg-ts-success hover:opacity-90 text-black text-xs font-semibold px-3 py-1.5 rounded flex items-center space-x-1.5 transition-opacity whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-success"
          title={`Select seats for either of the ${urls.length} screenings at ${startTimeStr}`}
        >
          <Ticket className="w-3.5 h-3.5" />
          <span>Select Seats ({urls.length})</span>
          <ChevronDown
            className={`w-3 h-3 opacity-80 transition-transform ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {isOpen && (
          <div
            role="menu"
            className={`absolute right-0 ${
              openUpward ? "bottom-full mb-1" : "top-full mt-1"
            } w-44 bg-ts-high border border-ts-border rounded-md shadow-2xl py-1 z-50`}
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold text-gray-400 uppercase tracking-wider border-b border-dark-border/40 mb-1">
              Auditorium Options
            </div>
            {urls.map((u, uIdx) => {
              const safeUrl = safeHttpUrl(u);
              if (!safeUrl) return null;
              return (
                <a
                  key={`${movieTitle}-${startTimeStr}-${uIdx}`}
                  role="menuitem"
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className="flex items-center justify-between px-2.5 py-1.5 text-xs text-gray-200 hover:text-gray-100 hover:bg-dark-hover focus-visible:outline-none focus-visible:bg-dark-hover transition group/item"
                >
                  <span className="font-semibold">Screening #{uIdx + 1}</span>
                  <ExternalLink className="w-3 h-3 opacity-70 group-hover/item:opacity-100 text-emerald-600 dark:text-emerald-400" />
                </a>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const singleSafeUrl = safeHttpUrl(urls[0]);
  if (!singleSafeUrl) return null;

  return (
    <a
      href={singleSafeUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="bg-ts-success hover:opacity-90 text-black text-xs font-semibold px-3 py-1.5 rounded flex items-center space-x-1.5 flex-shrink-0 transition-opacity whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-success"
    >
      <Ticket className="w-3.5 h-3.5" />
      <span>Select Seats</span>
      <ExternalLink className="w-3 h-3 opacity-70" />
    </a>
  );
};
