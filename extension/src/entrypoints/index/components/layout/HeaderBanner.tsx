import React from "react";
import { ExternalLink, Ticket } from "lucide-react";

export const HeaderBanner: React.FC = () => {
  return (
    <div className="bg-ts-low border border-ts-border rounded-md py-1.5 px-3 flex items-center justify-between gap-3">
      <div className="flex items-center space-x-2 text-xs text-ts-muted">
        <span className="text-ts-gold">💡</span>
        <span>
          Using A-List? Make sure you&apos;re signed into AMC in your browser to auto-apply your free reservations.
        </span>
      </div>
      <a
        href="https://www.amctheatres.com/my-amc"
        target="_blank"
        rel="noopener noreferrer"
        className="bg-ts-card hover:bg-ts-high border border-ts-border text-ts-text text-xs font-semibold px-2.5 py-1 rounded flex items-center space-x-1.5 transition-colors flex-shrink-0"
      >
        <Ticket className="w-3.5 h-3.5 text-ts-gold" />
        <span>My AMC</span>
        <ExternalLink className="w-3 h-3 text-ts-muted" />
      </a>
    </div>
  );
};
