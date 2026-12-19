import React from "react";
import { Info, Sliders, Settings } from "lucide-react";
import { TimePicker } from "../../common/TimePicker";
import { DualRangeSlider } from "../../common/DualRangeSlider";
import { useMarathonConfig } from "../../../context/MarathonConfigContext";

export interface MarathonControlsProps {
  onOpenSettings?: () => void;
}

export const MarathonControls: React.FC<MarathonControlsProps> = ({ onOpenSettings }) => {
  const {
    numMovies,
    onNumMoviesChange,
    earliestStart,
    onEarliestStartChange,
    latestEnd,
    onLatestEndChange,
    latestEndMaxMinutes,
    trailerMin,
    minWaitMin,
    onMinWaitMinChange,
    maxWaitMin,
    onMaxWaitMinChange,
  } = useMarathonConfig();

  const minBound = trailerMin === 0 ? 0 : -trailerMin;
  const maxBound = 60;

  return (
    <section className="space-y-2.5 border-t border-ts-border pt-3">
      <div className="flex items-center space-x-2 text-ts-text font-semibold text-xs">
        <Sliders className="w-3.5 h-3.5 text-ts-gold" />
        <span>Scheduling Rules</span>
      </div>

      {/* Target Movie Count */}
      <div className="space-y-1">
        <span className="text-xs text-ts-muted font-medium">Target Movie Count</span>
        <div className="relative grid grid-cols-3 bg-ts-bg p-0.5 rounded border border-ts-border">
          <span
            aria-hidden="true"
            className={`absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-sm bg-ts-gold pointer-events-none transition-transform duration-150 ease-out ${
              numMovies === 2
                ? "translate-x-0"
                : numMovies === 3
                ? "translate-x-full"
                : "translate-x-[200%]"
            }`}
          />
          {[2, 3, 4].map((n) => (
            <button
              key={n}
              onClick={() => onNumMoviesChange(n)}
              className={`relative z-10 py-1 rounded-sm text-xs font-semibold transition-colors duration-150 ease-out ${
                numMovies === n
                  ? "text-ts-onGold"
                  : "text-ts-muted hover:text-ts-text"
              }`}
            >
              {n} Movies
            </button>
          ))}
        </div>
      </div>

      {/* Time Bounds Picker */}
      <div className="grid grid-cols-2 gap-2">
        <TimePicker
          label="Earliest Start"
          value={earliestStart}
          onChange={onEarliestStartChange}
          stepMinutes={15}
          maxTime={latestEnd}
        />
        <TimePicker
          label="Latest End"
          value={latestEnd}
          onChange={onLatestEndChange}
          stepMinutes={15}
          minTime={earliestStart}
          rangeEndMinutes={latestEndMaxMinutes}
        />
      </div>

      {/* Sliders */}
      <div className="space-y-2 pt-0.5">
        {/* Trailer Duration (Interactive value chip) */}
        <div className="flex items-center justify-between text-xs py-0.5">
          <span className="text-ts-muted font-medium">Trailer Duration</span>
          {onOpenSettings ? (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Click to edit trailer duration in settings"
              aria-label="Edit trailer duration in settings"
              className="group flex items-center space-x-1 px-2 py-0.5 rounded bg-ts-card hover:bg-ts-high border border-ts-border hover:border-ts-gold text-ts-text transition-colors text-xs font-medium tabular-nums"
            >
              <span>{trailerMin}m</span>
              <Settings className="w-2.5 h-2.5 text-ts-muted group-hover:text-ts-gold transition-colors" />
            </button>
          ) : (
            <span className="text-ts-text font-semibold tabular-nums">{trailerMin}m</span>
          )}
        </div>

        {/* Dual-Handle Slider: Time Between Movies */}
        <div className="relative rounded border border-ts-border bg-ts-card px-3 pt-2.5 pb-3">
          <div className="flex items-center space-x-1.5 text-xs text-ts-muted font-medium">
            <span>Time Between Movies</span>
            <div className="group flex items-center">
              <Info className="w-3.5 h-3.5 text-ts-muted hover:text-ts-text cursor-help transition-colors" />
              <div className="absolute left-0 right-0 bottom-full mb-2 hidden group-hover:block p-3 bg-ts-high border border-ts-border text-ts-text text-[11px] rounded-md shadow-2xl z-50 pointer-events-none leading-relaxed text-left space-y-1.5">
                <p>
                  Most screenings run pre-show ads and trailers before the feature starts. Arriving during trailers unlocks tighter schedules.
                </p>
                <p>
                  <strong>Note:</strong> Special events (such as Fathom Events or Q&amp;A screenings) may start promptly at the ticketed time.
                </p>
              </div>
            </div>
          </div>

          {/* Sub-labels directly above the slider track */}
          <div className="flex justify-between items-center text-[11px] mt-1.5 mb-0.5 select-none font-medium tabular-nums">
            <span
              className={
                minWaitMin < 0
                  ? "text-ts-warning"
                  : "text-ts-muted"
              }
            >
              {minWaitMin < 0
                ? `Skip ${Math.abs(minWaitMin)}m trailers`
                : minWaitMin === 0
                ? "At Showtime"
                : `Wait at least ${minWaitMin}m`}
            </span>
            <span className="text-[#ADC6FF]">
              Wait up to {maxWaitMin}m
            </span>
          </div>

          <DualRangeSlider
            minValue={minWaitMin}
            maxValue={maxWaitMin}
            minBound={minBound}
            maxBound={maxBound}
            step={5}
            minGap={5}
            onMinChange={onMinWaitMinChange}
            onMaxChange={onMaxWaitMinChange}
          />
        </div>
      </div>
    </section>
  );
};
