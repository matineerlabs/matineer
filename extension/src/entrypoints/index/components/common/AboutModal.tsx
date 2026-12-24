import React, { useRef } from "react";
import { ExternalLink, Info, Mail, MessageSquareWarning, X } from "lucide-react";
import { useClickOutside } from "../../hooks/useClickOutside";
import { FEEDBACK_EMAIL, GITHUB_ISSUES_URL } from "./QuickStartGuide";

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose }) => {
  const modalRef = useRef<HTMLDivElement>(null);

  // Handle escape key and click outside via shared hook
  useClickOutside(modalRef, onClose, isOpen);

  if (!isOpen) return null;

  const version = typeof chrome !== "undefined" ? chrome.runtime?.getManifest?.().version : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-modal-title"
        className="w-full max-w-2xl bg-ts-low border border-ts-outline rounded-md shadow-2xl overflow-hidden text-ts-text flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 px-5 border-b border-ts-border bg-ts-card flex-shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="about-modal-title"
                className="font-headline text-base font-semibold text-ts-text leading-tight"
              >
                About &amp; Legal
              </h2>
              <p className="font-mono text-[11px] text-ts-muted tabular-nums">
                Matineer{version ? ` v${version}` : ""}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded border border-transparent text-ts-muted hover:text-ts-text hover:bg-ts-high hover:border-ts-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
            aria-label="Close about"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0 bg-ts-low">
          {/* Feedback & Issues */}
          <div className="bg-ts-card border border-ts-border rounded-md p-3.5 space-y-2">
            <div className="text-xs font-semibold text-ts-text">
              Feedback &amp; Bug Reports
            </div>
            <p className="text-[11px] text-ts-muted leading-relaxed">
              Spot an issue or have a suggestion? Open an issue on GitHub or send an email.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <a
                href={GITHUB_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-ts-low hover:bg-ts-high border border-ts-border hover:border-ts-outline text-xs font-semibold text-ts-text transition-colors"
              >
                <MessageSquareWarning className="w-3.5 h-3.5 text-ts-gold" />
                <span>GitHub Issues</span>
                <ExternalLink className="w-3 h-3 text-ts-muted" />
              </a>
              <a
                href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent("Matineer Feedback")}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-ts-low hover:bg-ts-high border border-ts-border hover:border-ts-outline text-xs font-semibold text-ts-text transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-ts-gold" />
                <span>{FEEDBACK_EMAIL}</span>
              </a>
            </div>
          </div>

          {/* Third-Party Data & Attribution */}
          <div className="bg-ts-card border border-ts-border rounded-md p-4 space-y-2.5">
            <h3 className="text-xs font-semibold text-ts-text">
              Third-Party Data &amp; Attribution
            </h3>
            <div className="space-y-1.5 text-[11px] text-ts-muted leading-relaxed">
              <div className="font-semibold text-ts-text">MDBList</div>
              <p>Movie metadata and ratings provided by MDBList.</p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  <span className="text-ts-text font-medium">Source:</span>{" "}
                  <a
                    href="https://mdblist.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-ts-gold hover:underline"
                  >
                    <span>https://mdblist.com/</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
                <li>
                  <span className="text-ts-text font-medium">Note:</span> This product uses MDBList
                  but is not endorsed or certified by MDBList, IMDb.com, or Rotten Tomatoes.
                </li>
              </ul>
            </div>
          </div>

          {/* Legal Disclaimer & Terms of Use */}
          <div className="bg-ts-card border border-ts-border rounded-md p-4 space-y-4 text-[11px] text-ts-muted leading-relaxed">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-ts-border">
              <h3 className="text-xs font-semibold text-ts-text">
                Legal Disclaimer &amp; Terms of Use
              </h3>
              <span className="font-mono text-[10px] text-ts-muted tabular-nums">
                Last Updated: 12/23/2026
              </span>
            </div>

            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-ts-text">
                1. Independent Fan Project &amp; No Affiliation
              </h4>
              <p>
                Matineer is an independent, open-source fan project created by a movie enthusiast to
                assist fellow filmgoers in organizing and planning movie schedules.
              </p>
              <p>
                This project is not affiliated with, associated with, authorized by, endorsed by, or
                in any way officially connected with AMC Entertainment Holdings, Inc.
                (&ldquo;AMC&rdquo;), Rotten Tomatoes, IMDb (an Amazon subsidiary), Fandango, or any
                of their respective subsidiaries or affiliates.
              </p>
              <p>
                All product names, logos, brands, trademarks, and registered trademarks mentioned or
                referenced in this extension/application are the property of their respective
                owners. Any reference to these names, brands, or trademarks is strictly for
                descriptive, identification, and nominative fair use purposes to indicate
                compatibility with third-party platforms and does not imply any sponsorship,
                endorsement, or commercial relationship.
              </p>
            </section>

            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-ts-text">
                2. Accuracy of Information &amp; User Verification
              </h4>
              <p>
                All showtime, theater, format, and movie data displayed through this extension is
                retrieved on a best-effort basis directly from publicly accessible web pages.
              </p>
              <p>
                <strong className="font-semibold text-ts-text">Verify Before Booking:</strong>{" "}
                Showtimes, auditoriums, dates, pricing, and availability are subject to change
                without notice by theater operators and ticket vendors.
              </p>
              <p>
                Always verify all dates, theater locations, showtimes, and ticket selections
                directly on the official vendor’s website (e.g., amctheatres.com) before completing
                any transaction or arriving at a theater.
              </p>
              <p>
                This extension does not sell tickets, process payments, or guarantee seat
                availability. All transactions occur entirely on third-party websites under their
                respective terms and policies.
              </p>
            </section>

            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-ts-text">
                3. No Warranty (&ldquo;As-Is&rdquo; Provision)
              </h4>
              <p>
                THIS EXTENSION AND SERVICE ARE PROVIDED ON AN &ldquo;AS IS&rdquo; AND &ldquo;AS
                AVAILABLE&rdquo; BASIS, WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED.
                TO THE FULLEST EXTENT PERMISSIBLE UNDER APPLICABLE LAW, THE CREATOR(S) AND
                CONTRIBUTORS DISCLAIM ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING, BUT NOT LIMITED
                TO, IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE,
                AND NON-INFRINGEMENT.
              </p>
              <p>WE DO NOT WARRANT OR GUARANTEE THAT:</p>
              <ul className="list-disc pl-4 space-y-1">
                <li>THE DATA DISPLAYED WILL BE ACCURATE, COMPLETE, CURRENT, OR ERROR-FREE;</li>
                <li>THE EXTENSION WILL OPERATE UNINTERRUPTED OR SECURELY;</li>
                <li>
                  THIRD-PARTY WEBSITE CHANGES OR UPDATES WILL NOT DISRUPT OR PREVENT THE
                  FUNCTIONALITY OF THIS EXTENSION.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-ts-text">4. Limitation of Liability</h4>
              <p>
                TO THE MAXIMUM EXTENT PERMITTED BY LAW, IN NO EVENT SHALL THE CREATOR(S),
                DEVELOPER(S), OR CONTRIBUTORS OF MATINEER BE LIABLE FOR ANY DIRECT, INDIRECT,
                INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES ARISING OUT OF OR IN
                CONNECTION WITH YOUR ACCESS TO, USE OF, OR INABILITY TO USE THIS EXTENSION. THIS
                INCLUDES, WITHOUT LIMITATION, DAMAGES RESULTING FROM MISSED SHOWINGS, INCORRECT
                BOOKINGS, TRAVEL DELAYS, TICKET EXPENSES, OR RELIANCE ON ANY INFORMATION OBTAINED
                THROUGH THE EXTENSION.
              </p>
            </section>

            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-ts-text">
                5. Third-Party Websites &amp; Services
              </h4>
              <p>
                This extension may direct you to or interact with third-party websites. We have no
                control over the content, privacy practices, terms, or availability of those
                external sites. Your interactions with third-party sites are governed solely by the
                terms and policies of those respective third parties.
              </p>
            </section>

            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-ts-text">6. Privacy &amp; Local Data</h4>
              <p>
                All preferences, saved schedules, watchlist history, cached showtimes, and your
                optional MDBList API key are stored locally in your browser. Matineer does not
                include analytics or transmit data to developer-operated servers. Network requests
                go only to AMC Theatres (showtimes), MDBList (optional, only if you add a key), a
                static compatibility status JSON on GitHub, and movie artwork CDNs (such as TMDB)
                for posters and backdrops.
              </p>
            </section>

            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-ts-text">7. Responsible Use</h4>
              <p>
                Matineer is intended for personal, reasonable use to help plan movie schedules. By
                using this extension, you agree not to misuse it, make excessive automated requests
                to third-party websites (such as AMC Theatres or MDBList), or attempt to bypass rate
                limits or access controls.
              </p>
            </section>

            <section className="space-y-2">
              <h4 className="text-xs font-semibold text-ts-text">
                8. Changes &amp; Open-Source License
              </h4>
              <p>
                This extension and these terms may be modified, suspended, or discontinued at any
                time without notice. Continued use of the extension after changes are posted
                constitutes acceptance of the updated terms.
              </p>
              <p>
                Matineer’s source code is licensed under the GNU General Public License v3.0
                (GPL-3.0), which includes its own warranty and liability disclaimers.
              </p>
            </section>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 px-5 border-t border-ts-border bg-ts-card flex justify-end flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="bg-ts-gold hover:bg-ts-goldContainer text-ts-onGold text-xs font-semibold px-4 py-1.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
