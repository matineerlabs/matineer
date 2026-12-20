import React from "react";
import { ExternalLink, Lightbulb, Ticket } from "lucide-react";

export const HeaderBanner: React.FC = () => {
  return (
    <div className="bg-ts-low border border-ts-border rounded-md py-1.5 px-4 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <Lightbulb className="w-4 h-4 text-ts-warning shrink-0" />
        <p className="leading-snug">
          <strong className="font-semibold text-ts-text">Using A-List?</strong>
          <span className="text-ts-muted">
            {" — "}Make sure you&apos;re signed into AMC in your browser to auto-apply your free reservations.
          </span>
        </p>
      </div>
      <a
        href="https://www.amctheatres.com/my-amc"
        target="_blank"
        rel="noopener noreferrer"
        className="bg-ts-card hover:bg-ts-high border border-ts-border text-ts-text text-xs font-semibold px-2.5 py-1 rounded-sm flex items-center space-x-1.5 transition-colors flex-shrink-0"
      >
        <Ticket className="w-3.5 h-3.5 text-ts-gold" />
        <span>My AMC</span>
        <ExternalLink className="w-3 h-3 text-ts-muted" />
      </a>
    </div>
  );
};
