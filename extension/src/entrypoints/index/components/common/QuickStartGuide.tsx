import React, { useRef } from "react";
import { Clapperboard, ExternalLink, Film, SlidersHorizontal, Ticket, X } from "lucide-react";
import { useClickOutside } from "../../hooks/useClickOutside";

const FULL_GUIDE_URL = "https://github.com/matineerlabs/matineer#readme";
const GITHUB_ISSUES_URL = "https://github.com/matineerlabs/matineer/issues";
const FEEDBACK_EMAIL = "matineerlabs+feedback@gmail.com";

const FeedbackLinks: React.FC = () => (
  <>
    <a
      href={GITHUB_ISSUES_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#ADC6FF] hover:underline underline-offset-2 transition-colors"
    >
      GitHub Issues
    </a>
    {" or "}
    <a
      href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent("Matineer Feedback")}`}
      className="text-[#ADC6FF] hover:underline underline-offset-2 transition-colors"
    >
      {FEEDBACK_EMAIL}
    </a>
  </>
);

const FullGuideLink: React.FC = () => (
  <a
    href={FULL_GUIDE_URL}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-1 text-[#ADC6FF] hover:underline underline-offset-2 transition-colors"
  >
    <span>Read the full guide on GitHub</span>
    <ExternalLink className="w-3 h-3" />
  </a>
);

const QuickStartSteps: React.FC = () => (
  <div className="space-y-2.5 text-left">
    <div className="flex items-start gap-3 p-3 rounded-md bg-ts-card border border-ts-border">
      <div className="w-6 h-6 rounded-sm bg-ts-high border border-ts-border text-ts-gold font-mono flex items-center justify-center text-xs font-semibold tabular-nums flex-shrink-0 mt-0.5">
        1
      </div>
      <div className="space-y-1 text-xs">
        <div className="font-semibold text-ts-text flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-ts-gold" />
          <span>Set your schedule rules (Left sidebar)</span>
        </div>
        <p className="text-ts-muted leading-relaxed">
          Pick how many movies you want to see, your time window, how long you&apos;re willing to wait between showings, and any breaks for food or errands.
        </p>
      </div>
    </div>

    <div className="flex items-start gap-3 p-3 rounded-md bg-ts-card border border-ts-border">
      <div className="w-6 h-6 rounded-sm bg-ts-high border border-ts-border text-ts-gold font-mono flex items-center justify-center text-xs font-semibold tabular-nums flex-shrink-0 mt-0.5">
        2
      </div>
      <div className="space-y-1.5 text-xs">
        <div className="font-semibold text-ts-text flex items-center gap-1.5">
          <Film className="w-3.5 h-3.5 text-ts-gold" />
          <span>Narrow down your movies (Available Movies tab)</span>
        </div>
        <p className="text-ts-muted leading-relaxed">
          Every movie starts as <strong className="text-ts-text">Include</strong>, so it&apos;s already in the mix. Mark anything you want to skip as <strong className="text-ts-text">Exclude</strong>, and save <strong className="text-ts-text">Must See</strong> for movies that have to be in every schedule. You can also toggle format chips (like IMAX or Dolby) or pin a specific showtime.
        </p>
      </div>
    </div>

    <div className="flex items-start gap-3 p-3 rounded-md bg-ts-card border border-ts-border">
      <div className="w-6 h-6 rounded-sm bg-ts-high border border-ts-border text-ts-gold font-mono flex items-center justify-center text-xs font-semibold tabular-nums flex-shrink-0 mt-0.5">
        3
      </div>
      <div className="space-y-1 text-xs">
        <div className="font-semibold text-ts-text flex items-center gap-1.5">
          <Ticket className="w-3.5 h-3.5 text-ts-gold" />
          <span>Pick a marathon (Schedules tab)</span>
        </div>
        <p className="text-ts-muted leading-relaxed">
          Matineer finds valid back-to-back combinations, ranks them by least wait time, and gives you direct links to book on AMC.
        </p>
      </div>
    </div>
  </div>
);

interface QuickStartCardProps {
  selectedTheaterId?: string;
  onDismiss?: () => void;
}

export const QuickStartCard: React.FC<QuickStartCardProps> = ({
  selectedTheaterId,
  onDismiss,
}) => (
  <div className="bg-ts-low border border-ts-border rounded-md p-6 sm:p-7 my-4 max-w-2xl mx-auto space-y-5">
    <div className="flex items-start justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold flex-shrink-0">
          <Clapperboard className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-headline text-base font-semibold text-ts-text">Welcome to Matineer!</h3>
          <p className="text-xs text-ts-muted">
            {selectedTheaterId ? (
              <>
                Choose a date under <strong className="text-ts-text">Date Selection</strong> on the left to load showtimes.
              </>
            ) : (
              <>
                Click <strong className="text-ts-text">Select AMC Theater</strong> on the left to choose your theater.
              </>
            )}
          </p>
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-semibold text-ts-muted hover:text-ts-text px-2.5 py-1 rounded hover:bg-ts-high border border-transparent hover:border-ts-border transition-colors flex-shrink-0"
        >
          Dismiss
        </button>
      )}
    </div>

    <QuickStartSteps />

    <div className="pt-3 border-t border-ts-border space-y-1">
      <p className="text-[11px] text-ts-muted text-center">
        {selectedTheaterId ? "Pick a date on the left to get started" : "Pick a theater on the left to get started"}, or <FullGuideLink /> for ratings setup and more tips.
      </p>
      <p className="text-[11px] text-ts-muted text-center">
        Questions or feedback? Reach out via <FeedbackLinks />.
      </p>
    </div>
  </div>
);

interface QuickStartModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QuickStartModal: React.FC<QuickStartModalProps> = ({ isOpen, onClose }) => {
  const modalRef = useRef<HTMLDivElement>(null);

  useClickOutside(modalRef, onClose, isOpen);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-start-modal-title"
        className="w-full max-w-lg bg-ts-low border border-ts-outline rounded-md shadow-2xl overflow-hidden text-ts-text flex flex-col"
      >
        <div className="flex items-center justify-between p-4 px-5 border-b border-ts-border bg-ts-card">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
              <Clapperboard className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="quick-start-modal-title"
                className="font-headline text-base font-semibold text-ts-text leading-tight"
              >
                Quick Start Guide
              </h2>
              <p className="text-xs text-ts-muted">How to plan a movie marathon with Matineer</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded border border-transparent text-ts-muted hover:text-ts-text hover:bg-ts-high hover:border-ts-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
            aria-label="Close quick start guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 bg-ts-low">
          <QuickStartSteps />
        </div>

        <div className="p-4 px-5 border-t border-ts-border bg-ts-card flex items-center justify-between gap-3">
          <div className="text-[11px] text-ts-muted space-y-0.5">
            <div>
              <FullGuideLink />
            </div>
            <div>
              Feedback: <FeedbackLinks />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold flex-shrink-0"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
