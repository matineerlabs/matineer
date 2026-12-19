import React, { useState, useEffect, useRef } from "react";
import {
  AlertCircle,
  Ban,
  Calendar,
  Check,
  ChevronDown,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Key,
  LayoutGrid,
  Loader2,
  RotateCcw,
  Settings,
  Sliders,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { clearCache, verifyMdblistKey } from "../../api/client";
import { useClickOutside } from "../../hooks/useClickOutside";
import { useOptionalSettings } from "../../context/SettingsContext";
import { DEFAULT_APP_SETTINGS, AppSettings } from "../../../../shared/types/settings";
import { UserMovieStatus } from "../../../../shared/types/movie";
import { TimePicker } from "./TimePicker";
import { DualRangeSlider } from "./DualRangeSlider";
import { parseMarathonDayMinutes, minutesToTimeString } from "../../../../shared/utils/time";

export type SettingsTab = "scheduling" | "display" | "integrations" | "data";

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: SettingsTab;
  apiKey?: string;
  isKeyInvalid?: boolean;
  onKeyVerified?: (key: string) => void;
  onSaveKey?: (key: string) => void;
  onCacheCleared?: (target: "showtimes" | "metadata" | "all") => void;
  onHistoryReset?: (status: UserMovieStatus, count: number) => void;
}

interface ToggleProps {
  checked: boolean;
  onChange: (val: boolean) => void;
  disabled?: boolean;
  id?: string;
}

const Toggle: React.FC<ToggleProps> = ({ checked, onChange, disabled = false, id }) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex items-center h-5 w-9 px-[1px] flex-shrink-0 cursor-pointer rounded-full border transition-colors duration-150 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold ${
      checked
        ? "bg-ts-gold border-ts-gold"
        : "bg-ts-highest border-ts-border"
    } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
  >
    <span
      aria-hidden="true"
      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full shadow transition duration-150 ease-in-out ${
        checked ? "translate-x-4 bg-ts-onGold" : "translate-x-0 bg-ts-text"
      }`}
    />
  </button>
);

const NAV_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "scheduling", label: "Scheduling", icon: Sliders },
  { id: "display", label: "Display", icon: LayoutGrid },
  { id: "integrations", label: "Integrations", icon: Key },
  { id: "data", label: "Data & Reset", icon: Database },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab = "scheduling",
  apiKey,
  isKeyInvalid = false,
  onKeyVerified,
  onSaveKey,
  onCacheCleared,
  onHistoryReset,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const verifyStatusRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef<boolean>(false);
  const verifySeqRef = useRef<number>(0);
  const clearFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const settingsContext = useOptionalSettings();
  const currentSettings = settingsContext?.settings || DEFAULT_APP_SETTINGS;

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);

  // Draft form state
  const [draftEarliestStart, setDraftEarliestStart] = useState<string>(
    currentSettings.defaultEarliestStart
  );
  const [draftLatestEnd, setDraftLatestEnd] = useState<string>(
    currentSettings.defaultLatestEnd
  );
  const [draftTrailerMin, setDraftTrailerMin] = useState<number>(
    currentSettings.defaultTrailerMin
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draftMinWaitMin, setDraftMinWaitMin] = useState<number>(
    currentSettings.defaultMinWaitMin
  );
  const [draftMaxWaitMin, setDraftMaxWaitMin] = useState<number>(
    currentSettings.defaultMaxWaitMin
  );
  const [draftPreferPremium, setDraftPreferPremium] = useState<boolean>(
    currentSettings.preferPremiumFormats
  );
  const [draftShowRatings, setDraftShowRatings] = useState<boolean>(
    currentSettings.showRatings
  );
  const [draftRankNonAListLast, setDraftRankNonAListLast] = useState<boolean>(
    currentSettings.rankNonAListLast
  );
  const [inputKey, setInputKey] = useState<string>(
    apiKey !== undefined ? apiKey : currentSettings.mdblistApiKey
  );

  const [showKey, setShowKey] = useState<boolean>(false);
  const [showSetupGuide, setShowSetupGuide] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [verifyStatus, setVerifyStatus] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);

  // Cache clear feedback
  const [clearingTarget, setClearingTarget] = useState<
    "showtimes" | "metadata" | "all" | null
  >(null);
  const [clearFeedback, setClearFeedback] = useState<{
    target: string;
    message: string;
    isError?: boolean;
  } | null>(null);

  // History reset confirmation and feedback
  const [confirmingReset, setConfirmingReset] = useState<
    "seen" | "wont_watch" | "showtimes" | "metadata" | null
  >(null);
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [resetFeedback, setResetFeedback] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (clearFeedbackTimerRef.current) clearTimeout(clearFeedbackTimerRef.current);
      if (resetFeedbackTimerRef.current) clearTimeout(resetFeedbackTimerRef.current);
    };
  }, []);

  // Sync draft state and active tab only when transitioning from closed to open
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      verifySeqRef.current += 1;
      setActiveTab(initialTab);
      setDraftEarliestStart(currentSettings.defaultEarliestStart);
      setDraftLatestEnd(currentSettings.defaultLatestEnd);
      setDraftTrailerMin(currentSettings.defaultTrailerMin);
      setDraftMinWaitMin(currentSettings.defaultMinWaitMin);
      setDraftMaxWaitMin(currentSettings.defaultMaxWaitMin);
      setDraftPreferPremium(currentSettings.preferPremiumFormats);
      setDraftShowRatings(currentSettings.showRatings);
      setDraftRankNonAListLast(currentSettings.rankNonAListLast);
      const initialKey = apiKey !== undefined ? apiKey : currentSettings.mdblistApiKey;
      setInputKey(initialKey);

      setShowKey(false);
      setShowSetupGuide(!initialKey.trim() || isKeyInvalid);
      setVerifyStatus(null);
      setIsVerifying(false);
      setSaveError(null);
      setConfirmingReset(null);
      setResetFeedback(null);
      setClearFeedback(null);
    } else if (!isOpen && wasOpenRef.current) {
      verifySeqRef.current += 1;
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialTab, currentSettings, apiKey, isKeyInvalid]);

  // Auto-focus API key input when opening directly to Integrations
  useEffect(() => {
    if (isOpen && activeTab === "integrations") {
      const timer = setTimeout(() => {
        keyInputRef.current?.focus();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [isOpen, activeTab]);

  // Auto-scroll verification feedback into view on short viewports
  useEffect(() => {
    if (verifyStatus && isOpen) {
      verifyStatusRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }
  }, [verifyStatus, isOpen]);

  // Handle escape key and click outside (let open TimePicker dropdown close first)
  useClickOutside(
    modalRef,
    () => {
      if (modalRef.current?.querySelector('[data-timepicker-dropdown="true"]')) {
        return;
      }
      onClose();
    },
    isOpen
  );

  if (!isOpen) return null;

  // Time window adjustments
  const handleEarliestStartChange = (val: string) => {
    const startMins = parseMarathonDayMinutes(val);
    const endMins = parseMarathonDayMinutes(draftLatestEnd);
    if (startMins >= 1560) {
      setDraftEarliestStart(minutesToTimeString(1530 % 1440));
      setDraftLatestEnd(minutesToTimeString(1560 % 1440));
      return;
    }
    setDraftEarliestStart(val);
    if (startMins >= endMins) {
      const bumpedMins = Math.min(1560, startMins + 120);
      setDraftLatestEnd(minutesToTimeString(bumpedMins % 1440));
    }
  };

  const handleLatestEndChange = (val: string) => {
    const endMins = parseMarathonDayMinutes(val);
    const startMins = parseMarathonDayMinutes(draftEarliestStart);
    if (endMins <= startMins) {
      const adjustedMins = Math.max(360, endMins - 120);
      setDraftEarliestStart(minutesToTimeString(adjustedMins % 1440));
    }
    setDraftLatestEnd(val);
  };

  const handleTrailerMinChange = (val: number) => {
    setDraftTrailerMin(val);
    const minLimit = val === 0 ? 0 : -val;
    if (draftMinWaitMin < minLimit) {
      setDraftMinWaitMin(minLimit);
    }
    if (draftMaxWaitMin < minLimit + 5) {
      setDraftMaxWaitMin(minLimit + 5);
    }
  };

  const verifyKey = async (trimmedKey: string): Promise<boolean> => {
    const seq = ++verifySeqRef.current;
    setIsVerifying(true);
    setVerifyStatus(null);
    try {
      const res = await verifyMdblistKey(trimmedKey);
      if (seq !== verifySeqRef.current || (keyInputRef.current && keyInputRef.current.value.trim() !== trimmedKey)) {
        return false;
      }
      setVerifyStatus(res);
      if (res.valid) {
        onKeyVerified?.(trimmedKey);
      }
      return res.valid;
    } catch {
      if (seq !== verifySeqRef.current || (keyInputRef.current && keyInputRef.current.value.trim() !== trimmedKey)) {
        return false;
      }
      setVerifyStatus({
        valid: false,
        message: "Network error verifying API key",
      });
      return false;
    } finally {
      if (seq === verifySeqRef.current) {
        setIsVerifying(false);
      }
    }
  };

  const handleVerifyKeyOnly = async () => {
    const trimmedKey = inputKey.trim();
    if (!trimmedKey) return;
    await verifyKey(trimmedKey);
  };

  const handleSaveAll = async () => {
    const trimmedKey = inputKey.trim();
    const savedKey = (apiKey !== undefined ? apiKey : currentSettings.mdblistApiKey).trim();

    // If key has changed and is not empty, verify it first
    if (trimmedKey && trimmedKey !== savedKey) {
      const valid = await verifyKey(trimmedKey);
      if (!valid) {
        setActiveTab("integrations");
        return;
      }
    }

    const updatedSettings: Partial<AppSettings> = {
      defaultEarliestStart: draftEarliestStart,
      defaultLatestEnd: draftLatestEnd,
      defaultTrailerMin: draftTrailerMin,
      defaultMinWaitMin: draftMinWaitMin,
      defaultMaxWaitMin: draftMaxWaitMin,
      preferPremiumFormats: draftPreferPremium,
      showRatings: draftShowRatings,
      rankNonAListLast: draftRankNonAListLast,
      mdblistApiKey: trimmedKey,
    };

    setSaveError(null);
    if (settingsContext) {
      try {
        await settingsContext.updateSettings(updatedSettings);
      } catch (err) {
        console.error("Failed to save app settings:", err);
        setSaveError("Could not save settings to browser storage. Please try again.");
        return;
      }
    }
    if (onSaveKey) {
      onSaveKey(trimmedKey);
    }

    onClose();
  };

  const handleClearCache = async (target: "showtimes" | "metadata" | "all") => {
    setClearingTarget(target);
    setClearFeedback(null);
    try {
      await clearCache(target);
      const label =
        target === "showtimes"
          ? "showtimes cache"
          : target === "metadata"
            ? "ratings cache"
            : "all cached data";
      setClearFeedback({ target, message: `Successfully reset ${label}.` });
      onCacheCleared?.(target);
      if (clearFeedbackTimerRef.current) clearTimeout(clearFeedbackTimerRef.current);
      clearFeedbackTimerRef.current = setTimeout(() => {
        setClearFeedback(null);
        clearFeedbackTimerRef.current = null;
      }, 4000);
    } catch (e: any) {
      setClearFeedback({
        target,
        message: e.message || "Failed to clear cache",
        isError: true,
      });
    } finally {
      setClearingTarget(null);
    }
  };

  const handleResetMovieHistory = async (status: UserMovieStatus) => {
    setIsResetting(true);
    setResetFeedback(null);
    try {
      let count = 0;
      if (settingsContext) {
        count = await settingsContext.resetHistory(status);
      }
      const label = status === UserMovieStatus.SEEN ? "watched" : "won't watch";
      onHistoryReset?.(status, count);
      setResetFeedback({
        message: `Successfully reset ${count} ${label} ${count === 1 ? "movie" : "movies"}.`,
      });
      setConfirmingReset(null);
      if (resetFeedbackTimerRef.current) clearTimeout(resetFeedbackTimerRef.current);
      resetFeedbackTimerRef.current = setTimeout(() => {
        setResetFeedback(null);
        resetFeedbackTimerRef.current = null;
      }, 4000);
    } catch (e: any) {
      setResetFeedback({
        message: e.message || "Failed to reset movie history.",
        isError: true,
      });
    } finally {
      setIsResetting(false);
    }
  };

  const hasSavedKey = Boolean(
    (apiKey !== undefined ? apiKey : currentSettings.mdblistApiKey).trim()
  );
  const hasDraftKey = Boolean(inputKey.trim());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="w-full max-w-2xl bg-ts-low border border-ts-outline rounded-md shadow-2xl overflow-hidden text-ts-text h-[min(680px,90vh)] flex flex-col"
      >
        {/* Pinned Header */}
        <div className="flex items-center justify-between p-4 px-5 border-b border-ts-border flex-shrink-0 bg-ts-card">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded bg-ts-high border border-ts-border flex items-center justify-center text-ts-gold">
              <Settings className="w-4 h-4" />
            </div>
            <div>
              <h2 id="settings-modal-title" className="font-headline text-base font-semibold text-ts-text leading-tight">
                Settings & Preferences
              </h2>
              <p className="text-xs text-ts-muted">
                Scheduling defaults, display preferences, integrations, and local data
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded border border-transparent text-ts-muted hover:text-ts-text hover:bg-ts-high hover:border-ts-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Left-Rail Navigation + Focused Content Pane */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          <nav
            aria-label="Settings sections"
            role="tablist"
            className="w-full sm:w-44 flex-shrink-0 border-b sm:border-b-0 sm:border-r border-ts-border bg-ts-dim p-2 sm:p-3 flex sm:flex-col gap-1 overflow-x-auto"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const showIntegrationsDot = tab.id === "integrations";
              return (
                <button
                  key={tab.id}
                  id={`settings-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`settings-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded text-xs font-semibold whitespace-nowrap transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold ${
                    isActive
                      ? "bg-ts-high text-ts-text border border-ts-border"
                      : "text-ts-muted hover:text-ts-text hover:bg-ts-card border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-3.5 h-3.5 flex-shrink-0 ${
                        isActive ? "text-ts-gold" : "text-ts-muted"
                      }`}
                    />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {showIntegrationsDot && (
                    <span
                      title={
                        isKeyInvalid && hasSavedKey && !verifyStatus?.valid
                          ? "API key rejected"
                          : hasDraftKey
                          ? "API key entered"
                          : "API key not configured"
                      }
                      className={`w-2 h-2 rounded-full flex-shrink-0 ${
                        isKeyInvalid && hasSavedKey && !verifyStatus?.valid
                          ? "bg-rose-500"
                          : hasDraftKey
                          ? "bg-ts-success"
                          : draftShowRatings
                          ? "bg-ts-warning"
                          : "bg-ts-outline/50"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Content Pane */}
          <div
            id={`settings-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`settings-tab-${activeTab}`}
            className="flex-1 overflow-y-auto [scrollbar-gutter:stable] p-5 text-xs bg-ts-low"
          >
            {activeTab === "scheduling" && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-headline text-sm font-semibold text-ts-text">
                    Scheduling Defaults
                  </h3>
                  <p className="text-ts-muted mt-0.5 leading-relaxed">
                    Global trailer duration and default marathon rules applied when Matineer opens.
                  </p>
                </div>

                {/* Time Bounds */}
                <div className="grid grid-cols-2 gap-3">
                  <TimePicker
                    label="Default Earliest Start"
                    value={draftEarliestStart}
                    onChange={handleEarliestStartChange}
                    stepMinutes={15}
                    maxTime={draftLatestEnd}
                  />
                  <TimePicker
                    label="Default Latest End"
                    value={draftLatestEnd}
                    onChange={handleLatestEndChange}
                    stepMinutes={15}
                    minTime={draftEarliestStart}
                  />
                </div>

                {/* Trailer Duration */}
                <div className="space-y-2 bg-ts-card border border-ts-border rounded-md p-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-ts-text font-semibold">Trailer Duration:</span>
                    <span className="px-2 py-0.5 rounded-sm bg-ts-gold text-ts-onGold font-mono text-[11px] font-semibold tabular-nums">
                      {draftTrailerMin}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={35}
                    step={5}
                    value={draftTrailerMin}
                    onChange={(e) => handleTrailerMinChange(Number(e.target.value))}
                    className="w-full h-1.5 bg-ts-bg rounded-full appearance-none cursor-pointer accent-[#FFD165]"
                  />
                  <div className="relative w-full font-mono text-[10px] text-ts-muted tabular-nums h-4 mt-0.5 select-none pointer-events-none">
                    <span className="absolute left-0">0m (Exact)</span>
                    <span
                      className="absolute -translate-x-1/2 text-center whitespace-nowrap text-ts-gold font-medium"
                      style={{ left: `${(25 / 35) * 100}%` }}
                    >
                      25m (AMC standard)
                    </span>
                    <span className="absolute right-0">35m</span>
                  </div>
                </div>

                {/* Wait Between Movies */}
                <div className="space-y-2 bg-ts-card border border-ts-border rounded-md p-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-ts-text font-semibold">
                      Default Wait Between Movies:
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-ts-text">
                      {draftMinWaitMin < 0 ? (
                        <span className="text-ts-warning">{draftMinWaitMin}m</span>
                      ) : draftMinWaitMin === 0 ? (
                        <span>0m</span>
                      ) : (
                        <span>+{draftMinWaitMin}m</span>
                      )}{" "}
                      <span className="font-sans text-ts-muted font-normal">to</span>{" "}
                      <span className="text-[#ADC6FF]">{draftMaxWaitMin}m</span>
                    </span>
                  </div>

                  <div className="py-1">
                    <DualRangeSlider
                      minValue={draftMinWaitMin}
                      maxValue={draftMaxWaitMin}
                      minBound={draftTrailerMin === 0 ? 0 : -draftTrailerMin}
                      maxBound={60}
                      step={5}
                      minGap={5}
                      trackBgClass="bg-ts-bg"
                      onMinChange={setDraftMinWaitMin}
                      onMaxChange={setDraftMaxWaitMin}
                    />
                  </div>
                  <p className="text-[11px] text-ts-muted leading-normal">
                    Negative values allow arriving during pre-show trailers; positive values provide comfortable transition time.
                  </p>
                </div>

                {/* Prefer Premium Formats */}
                <div className="flex items-start justify-between p-3 bg-ts-card border border-ts-border rounded-md gap-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center space-x-1.5 font-semibold text-ts-text">
                      <Sparkles className="w-3.5 h-3.5 text-ts-warning" />
                      <span>Prefer Premium Formats</span>
                    </div>
                    <p className="text-ts-muted text-[11px] leading-relaxed">
                      When enabled, optimal schedules prioritize IMAX, Dolby Cinema, PRIME, and 3D showings.
                    </p>
                  </div>
                  <Toggle
                    checked={draftPreferPremium}
                    onChange={setDraftPreferPremium}
                    id="toggle-prefer-premium"
                  />
                </div>
              </div>
            )}

            {activeTab === "display" && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-headline text-sm font-semibold text-ts-text">
                    Browsing & Display
                  </h3>
                  <p className="text-ts-muted mt-0.5 leading-relaxed">
                    Control how movies are ordered in the catalog list.
                  </p>
                </div>

                <div className="flex items-start justify-between p-3 bg-ts-card border border-ts-border rounded-md gap-4">
                  <div className="space-y-0.5">
                    <span className="font-semibold text-ts-text">
                      Rank Non-A-List Movies Last
                    </span>
                    <p className="text-ts-muted text-[11px] leading-relaxed">
                      When enabled, Fathom Events and other screenings excluded from AMC A-List are placed at the bottom of the list.
                    </p>
                  </div>
                  <Toggle
                    checked={draftRankNonAListLast}
                    onChange={setDraftRankNonAListLast}
                    id="toggle-rank-non-a-list-last"
                  />
                </div>
              </div>
            )}

            {activeTab === "integrations" && (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-headline text-sm font-semibold text-ts-text">
                        MDBList API Key
                      </h3>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm border ${
                          isKeyInvalid && hasSavedKey && !verifyStatus?.valid
                            ? "bg-ts-errorContainer text-ts-onErrorContainer border-ts-error/30"
                            : hasSavedKey
                            ? "bg-ts-successContainer text-ts-onSuccessContainer border-ts-success/30"
                            : "bg-ts-high text-ts-muted border-ts-border"
                        }`}
                      >
                        {isKeyInvalid && hasSavedKey && !verifyStatus?.valid
                          ? "Invalid key"
                          : hasSavedKey
                          ? "Connected"
                          : "Not configured"}
                      </span>
                    </div>
                    <p className="text-ts-muted mt-0.5 leading-relaxed">
                      A free MDBList API key adds IMDb and Rotten Tomatoes scores to each movie, plus a hover detail card with genres, descriptions, and ratings.
                    </p>
                  </div>
                </div>

                {/* Display Ratings Toggle & Preview */}
                <div className="p-3 bg-ts-card border border-ts-border rounded-md space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <span className="font-semibold text-ts-text">Display Ratings Data</span>
                      <p className="text-ts-muted text-[11px] leading-relaxed">
                        {hasDraftKey
                          ? "Show scores on movie cards. When off, no ratings requests are sent."
                          : "Add an API key below to enable ratings on movie cards."}
                      </p>
                    </div>
                    <Toggle
                      checked={hasDraftKey && draftShowRatings}
                      disabled={!hasDraftKey}
                      onChange={setDraftShowRatings}
                      id="toggle-show-ratings"
                    />
                  </div>

                  {/* Contextual Movie Card Preview */}
                  <div
                    aria-hidden="true"
                    className="relative overflow-hidden rounded-md border border-ts-border bg-ts-dim p-2.5 select-none pointer-events-none"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-ts-card border border-ts-border flex items-center justify-center flex-shrink-0 opacity-50">
                        <Film className="w-4 h-4 text-ts-muted" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="text-xs font-semibold text-ts-text/60">
                            The Odyssey
                          </span>
                          <span className="font-mono text-[10px] text-ts-muted/60 tabular-nums">
                            2h52m
                          </span>
                          <span className="font-mono text-[9px] bg-ts-card text-ts-muted/80 font-semibold px-1 py-0.5 rounded-sm border border-ts-border">
                            R
                          </span>
                          <span className="relative z-10 bg-ts-card border border-ts-gold/40 rounded-sm px-2 py-0.5 inline-flex items-center space-x-1.5 font-mono text-[10px] tabular-nums whitespace-nowrap">
                            <span className="text-ts-success font-semibold">🍅 94%</span>
                            <span className="text-ts-outline">·</span>
                            <span className="text-ts-success font-semibold">🍿 96%</span>
                            <span className="text-ts-border">|</span>
                            <span className="inline-flex items-center space-x-1">
                              <Star className="w-2.5 h-2.5 fill-ts-warning text-ts-warning flex-shrink-0" />
                              <span className="text-ts-warning font-semibold">8.3</span>
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 opacity-40 whitespace-nowrap">
                          <span className="text-[10px] bg-ts-card border border-ts-border text-ts-muted px-1.5 py-0.5 rounded-sm">
                            Trailer
                          </span>
                          <span className="text-[10px] text-ts-muted">Formats:</span>
                          <span className="text-[10px] bg-ts-card border border-ts-border text-ts-muted px-1.5 py-0.5 rounded-sm">
                            ✓ 4DX at AMC
                          </span>
                          <span className="text-[10px] bg-ts-card border border-ts-border text-ts-muted px-1.5 py-0.5 rounded-sm">
                            ✓ IMAX with Laser at AMC
                          </span>
                        </div>
                      </div>
                    </div>
                    {/* Fade out irrelevant right-side card area */}
                    <div className="absolute inset-y-0 right-0 w-24 bg-gradient-to-r from-transparent to-ts-dim" />
                  </div>
                </div>

                {/* API Key & Collapsible Setup Guide */}
                <div className="space-y-2.5 bg-ts-card border border-ts-border rounded-md p-3">
                  <div className="flex items-center justify-between">
                    <label htmlFor="settings-mdblist-key" className="font-semibold text-ts-text">
                      API Key
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex items-center flex-1">
                      <input
                        id="settings-mdblist-key"
                        ref={keyInputRef}
                        type={showKey ? "text" : "password"}
                        value={inputKey}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          if (!inputKey.trim() && nextVal.trim()) {
                            setDraftShowRatings(true);
                          }
                          verifySeqRef.current += 1;
                          setIsVerifying(false);
                          setInputKey(nextVal);
                          setVerifyStatus(null);
                        }}
                        aria-label="MDBList API Key"
                        placeholder="Paste MDBList API key..."
                        className="w-full bg-ts-bg border border-ts-border focus:border-ts-gold rounded px-3 py-2 pr-9 text-xs text-ts-text placeholder-ts-muted outline-none transition-colors font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey(!showKey)}
                        aria-label={showKey ? "Hide API key" : "Show API key"}
                        className="absolute right-2 p-1 rounded text-ts-muted hover:text-ts-text transition-colors"
                      >
                        {showKey ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={!inputKey.trim() || isVerifying}
                      onClick={handleVerifyKeyOnly}
                      className="px-3 py-2 rounded bg-ts-high hover:bg-ts-highest border border-ts-border hover:border-ts-outline disabled:opacity-50 text-ts-text font-semibold transition-colors flex-shrink-0"
                    >
                      {isVerifying ? "Testing..." : "Test Key"}
                    </button>
                    {inputKey.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          verifySeqRef.current += 1;
                          setIsVerifying(false);
                          setInputKey("");
                          setVerifyStatus(null);
                        }}
                        className="px-2.5 py-2 rounded text-ts-muted hover:text-ts-error hover:bg-ts-high transition-colors flex-shrink-0"
                        title="Clear API key"
                        aria-label="Clear API key"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {verifyStatus && (
                    <div
                      ref={verifyStatusRef}
                      role="status"
                      className={`text-xs p-2 rounded flex items-center space-x-2 border transition-colors ${
                        verifyStatus.valid
                          ? "bg-ts-successContainer/70 text-ts-onSuccessContainer border-ts-success/40"
                          : "bg-ts-errorContainer/70 text-ts-onErrorContainer border-ts-error/40"
                      }`}
                    >
                      {verifyStatus.valid ? (
                        <Check className="w-4 h-4 text-ts-success flex-shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-ts-error flex-shrink-0" />
                      )}
                      <span className="leading-snug">{verifyStatus.message}</span>
                    </div>
                  )}

                  <p className="text-[10px] text-ts-muted leading-normal">
                    Stored locally in your browser and sent only to api.mdblist.com. Metadata fetched via your key is provided by MDBList.
                  </p>

                  {/* Collapsible 3-step setup guide */}
                  <div className="border-t border-ts-border pt-2.5">
                    <button
                      type="button"
                      onClick={() => setShowSetupGuide((prev) => !prev)}
                      aria-expanded={showSetupGuide}
                      className="w-full flex items-center justify-between text-left text-[11px] font-semibold text-ts-text hover:text-ts-gold transition-colors"
                    >
                      <span>
                        {hasSavedKey && !isKeyInvalid
                          ? "Need a new key? Setup instructions"
                          : "How to get your free key (~30 seconds)"}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-ts-muted flex-shrink-0 transition-transform duration-150 ${
                          showSetupGuide ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {showSetupGuide && (
                      <ol className="mt-2 list-decimal list-inside space-y-1 text-[11px] text-ts-muted leading-relaxed">
                        <li>
                          Sign in or create a free account at{" "}
                          <a
                            href="https://mdblist.com/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#ADC6FF] hover:underline inline-flex items-center gap-0.5 font-medium"
                          >
                            <span>mdblist.com</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                          .
                        </li>
                        <li>
                          Click your username dropdown in the top right → <strong className="text-ts-text">Preferences</strong>, then scroll to <strong className="text-ts-text">API Access</strong> and copy your key.
                        </li>
                        <li>
                          Paste it above and click <strong className="text-ts-text">Save Settings</strong>.
                        </li>
                      </ol>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "data" && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-headline text-sm font-semibold text-ts-text">
                    Local Data & History
                  </h3>
                  <p className="text-ts-muted mt-0.5 leading-relaxed">
                    Reset movie tracking history or purge local showtimes and ratings caches. Reset actions apply immediately.
                  </p>
                </div>

                <div className="bg-ts-card border border-ts-border rounded-md divide-y divide-ts-border">
                  {[
                    {
                      id: "seen" as const,
                      title: "Watched Movies",
                      description: "Clear all movies marked as seen.",
                      buttonLabel: "Reset Watched",
                      Icon: Film,
                      iconColor: "text-ts-gold",
                      hoverBorder: "hover:border-ts-outline",
                      disabled: isResetting,
                      loading: isResetting,
                      showSpinner: false,
                      onConfirm: () => handleResetMovieHistory(UserMovieStatus.SEEN),
                    },
                    {
                      id: "wont_watch" as const,
                      title: "Won't Watch",
                      description: "Clear all movies marked won't watch.",
                      buttonLabel: "Reset Won't Watch",
                      Icon: Ban,
                      iconColor: "text-ts-gold",
                      hoverBorder: "hover:border-ts-outline",
                      disabled: isResetting,
                      loading: isResetting,
                      showSpinner: false,
                      onConfirm: () => handleResetMovieHistory(UserMovieStatus.WONT_WATCH),
                    },
                    {
                      id: "showtimes" as const,
                      title: "Showtimes Cache",
                      description: "Clear all cached AMC schedules.",
                      buttonLabel: "Reset Showtimes",
                      Icon: Calendar,
                      iconColor: "text-ts-gold",
                      hoverBorder: "hover:border-ts-outline",
                      disabled: clearingTarget !== null,
                      loading: clearingTarget === "showtimes",
                      showSpinner: true,
                      onConfirm: () => {
                        setConfirmingReset(null);
                        handleClearCache("showtimes");
                      },
                    },
                    {
                      id: "metadata" as const,
                      title: "Ratings Cache",
                      description: "Clear cached RT & IMDb scores.",
                      buttonLabel: "Reset Ratings",
                      Icon: Sparkles,
                      iconColor: "text-ts-gold",
                      hoverBorder: "hover:border-ts-outline",
                      disabled: clearingTarget !== null,
                      loading: clearingTarget === "metadata",
                      showSpinner: true,
                      onConfirm: () => {
                        setConfirmingReset(null);
                        handleClearCache("metadata");
                      },
                    },
                  ].map((card) => {
                    const CardIcon = card.Icon;
                    const isConfirming = confirmingReset === card.id;
                    return (
                      <div
                        key={card.id}
                        className="p-3.5 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-start space-x-2.5 min-w-0">
                          <div className="w-7 h-7 rounded bg-ts-low border border-ts-border flex items-center justify-center flex-shrink-0 mt-0.5">
                            <CardIcon className={`w-3.5 h-3.5 ${card.iconColor}`} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-ts-text font-semibold leading-snug">
                              {card.title}
                            </div>
                            <p className="text-[11px] text-ts-muted leading-snug mt-0.5">
                              {card.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex-shrink-0">
                          {isConfirming ? (
                            <div className="flex items-center space-x-1.5">
                              <button
                                type="button"
                                disabled={card.disabled}
                                onClick={card.onConfirm}
                                className="bg-ts-errorContainer hover:opacity-90 border border-ts-error/40 disabled:opacity-50 text-ts-onErrorContainer text-[11px] font-semibold py-1.5 px-2.5 rounded transition-opacity"
                              >
                                {card.loading ? "Resetting..." : "Confirm"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingReset(null)}
                                className="px-2 py-1.5 text-[11px] text-ts-muted hover:text-ts-text rounded hover:bg-ts-high transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={card.disabled}
                              onClick={() => setConfirmingReset(card.id)}
                              className={`bg-ts-low hover:bg-ts-high border border-ts-border ${card.hoverBorder} text-ts-text text-[11px] font-semibold py-1.5 px-3 rounded flex items-center space-x-1.5 transition-colors disabled:opacity-50 whitespace-nowrap`}
                            >
                              {card.showSpinner && card.loading ? (
                                <Loader2 className={`w-3 h-3 animate-spin ${card.iconColor}`} />
                              ) : (
                                <RotateCcw className={`w-3 h-3 ${card.iconColor}`} />
                              )}
                              <span>{card.buttonLabel}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {[resetFeedback, clearFeedback].filter(Boolean).map((fb, i) => (
                  <div
                    key={i}
                    className={`text-xs p-2.5 rounded flex items-center space-x-2 border transition-colors ${
                      fb!.isError
                        ? "bg-ts-errorContainer/70 text-ts-onErrorContainer border-ts-error/40"
                        : "bg-ts-successContainer/70 text-ts-onSuccessContainer border-ts-success/40"
                    }`}
                  >
                    {fb!.isError ? (
                      <AlertCircle className="w-4 h-4 text-ts-error flex-shrink-0" />
                    ) : (
                      <Check className="w-4 h-4 text-ts-success flex-shrink-0" />
                    )}
                    <span className="leading-snug">{fb!.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Pinned Footer Actions */}
        <div className="p-4 px-5 border-t border-ts-border flex items-center justify-between gap-3 flex-shrink-0 bg-ts-card">
          <span className={`text-[11px] ${saveError ? "text-ts-error" : "text-ts-muted"}`}>
            {saveError ?? (activeTab === "data" ? "Resets apply immediately." : "")}
          </span>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-ts-muted hover:text-ts-text rounded hover:bg-ts-high transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={isVerifying}
              className="bg-ts-gold hover:bg-ts-goldContainer disabled:opacity-50 text-ts-onGold text-xs font-semibold px-4 py-1.5 rounded flex items-center space-x-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ts-gold"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Settings</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
