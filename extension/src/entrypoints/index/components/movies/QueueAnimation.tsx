import React from "react";

interface QueueAnimationProps {
  size?: "sm" | "md";
  className?: string;
}

const ITEM_CONFIGS = [
  { delay: "0s", fill: "#FFD165" },
  { delay: "-0.6s", fill: "#DFE2EC" },
  { delay: "-1.2s", fill: "#A8ABB5" },
] as const;

/**
 * Compact, angular queue visualization matching the Theater Slate UI:
 * three staggered blocks moving along a rail into a gold gate.
 */
export const QueueAnimation: React.FC<QueueAnimationProps> = ({
  size = "sm",
  className = "",
}) => {
  const dimensions = size === "md" ? "w-9 h-4" : "w-7 h-3.5";

  return (
    <svg
      viewBox="0 0 36 16"
      aria-hidden="true"
      data-testid="queue-animation"
      className={`${dimensions} flex-shrink-0 overflow-visible ${className}`}
    >
      {/* Clean rail */}
      <line
        x1="1"
        y1="13.5"
        x2="34"
        y2="13.5"
        stroke="#2D3038"
        strokeWidth="1"
      />

      {/* Angular gold gate */}
      <g className="queue-door-pulse">
        <rect
          x="29"
          y="2.5"
          width="5"
          height="11"
          fill="rgba(255, 209, 101, 0.14)"
        />
        <path
          d="M29 2.5H34V13.5H29"
          fill="none"
          stroke="#FFD165"
          strokeWidth="1.25"
          strokeLinejoin="miter"
        />
      </g>

      {/* Sliding queue items */}
      {ITEM_CONFIGS.map(({ delay, fill }, idx) => (
        <rect
          key={idx}
          x="2"
          y="5"
          width="4"
          height="6"
          rx="0.75"
          fill={fill}
          className="queue-item"
          style={{ animationDelay: delay }}
        />
      ))}
    </svg>
  );
};
