import React, { useEffect, useRef } from "react";
import { Sparkles, X } from "lucide-react";
import { useClickOutside } from "../../hooks/useClickOutside";

interface WhatsNewModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({ isOpen, onClose }) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  useClickOutside(modalRef, onClose, isOpen);

  useEffect(() => {
    if (!isOpen) {
      previousFocusRef.current?.focus?.();
      previousFocusRef.current = null;
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    modalRef.current?.focus();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
      <div
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="w-full max-w-md bg-ts-low border border-ts-outline rounded-md shadow-2xl overflow-hidden text-ts-text flex flex-col focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 px-5 border-b border-ts-border bg-ts-card">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
              <Sparkles className="w-4 h-4" />
            </div>
            <h2
              id="whats-new-title"
              className="font-headline text-base font-semibold text-ts-text leading-tight"
            >
              What&apos;s New in Matineer 2.0
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-ts-muted hover:text-ts-text p-1.5 rounded hover:bg-ts-high transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs text-ts-muted leading-relaxed">
          <ul className="space-y-3">
            <li>
              <span className="font-semibold text-ts-text">Faster, smoother showtime loading:</span>{" "}
              Showtimes cache locally for an hour for instant date switching, and AMC waiting rooms
              are handled automatically in a temporary background tab.
            </li>
            <li>
              <span className="font-semibold text-ts-text">New theme:</span> Updated colors,
              fonts, and icons across the app.
            </li>
            <li>
              <span className="font-semibold text-ts-text">UI polish:</span> Smoother
              animations, cleaner empty states, more consistent time and break controls, and
              various other improvements.
            </li>
          </ul>
          <p className="text-[11px] text-ts-outline pt-1">
            Your preferences, saved schedules, and optional MDBList key carried over.
          </p>
        </div>

        {/* Footer */}
        <div className="p-4 px-5 border-t border-ts-border bg-ts-card flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
