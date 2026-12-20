export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      borderColor: {
        DEFAULT: "#2D3038",
      },
      fontFamily: {
        sans: ['"Geist"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        headline: ['"Outfit"', '"Geist"', 'sans-serif'],
        display: ['"Outfit"', '"Geist"', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        // Theater Slate Semantic Tokens
        ts: {
          bg: "#0F131A",
          dim: "#0A0E15",
          low: "#181C23",
          card: "#1C2027",
          high: "#262A32",
          highest: "#31353D",
          bright: "#353941",
          border: "#2D3038",
          outline: "#737780",
          text: "#DFE2EC",
          muted: "#A8ABB5",
          gold: "#FFD165",
          goldContainer: "#EAB308",
          onGold: "#3F2E00",
          regular: "#1D63D0",
          regularContainer: "#002E6A",
          onRegularContainer: "#D8E2FF",
          premium: "#861FDD",
          premiumContainer: "#490080",
          onPremiumContainer: "#F0DBFF",
          success: "#10B981",
          onSuccess: "#042F1E",
          successContainer: "#064E3B",
          onSuccessContainer: "#D1FAE5",
          warning: "#F7BE1D",
          onWarning: "#3F2E00",
          error: "#FFB4AB",
          onError: "#690005",
          errorContainer: "#93000A",
          onErrorContainer: "#FFDAD6",
        },
        // Legacy CSS-variable tokens (mapped to Theater Slate)
        dark: {
          bg: "rgb(var(--color-dark-bg) / <alpha-value>)",
          card: "rgb(var(--color-dark-card) / <alpha-value>)",
          surface: "rgb(var(--color-dark-surface) / <alpha-value>)",
          border: "rgb(var(--color-dark-border) / <alpha-value>)",
          hover: "rgb(var(--color-dark-hover) / <alpha-value>)",
        },
        gray: {
          100: "rgb(var(--color-gray-100) / <alpha-value>)",
          200: "rgb(var(--color-gray-200) / <alpha-value>)",
          300: "rgb(var(--color-gray-300) / <alpha-value>)",
          400: "rgb(var(--color-gray-400) / <alpha-value>)",
          500: "rgb(var(--color-gray-500) / <alpha-value>)",
          600: "rgb(var(--color-gray-600) / <alpha-value>)",
          700: "rgb(var(--color-gray-700) / <alpha-value>)",
          800: "rgb(var(--color-gray-800) / <alpha-value>)",
          900: "rgb(var(--color-gray-900) / <alpha-value>)",
        },
        slate: {
          300: "rgb(var(--color-gray-300) / <alpha-value>)",
          400: "rgb(var(--color-gray-400) / <alpha-value>)",
          600: "rgb(var(--color-gray-600) / <alpha-value>)",
          700: "rgb(var(--color-gray-700) / <alpha-value>)",
          800: "rgb(var(--color-gray-800) / <alpha-value>)",
        },
        brand: {
          blue: "rgb(var(--color-brand-blue) / <alpha-value>)",
          blueHover: "rgb(var(--color-brand-blueHover) / <alpha-value>)",
          accent: "rgb(var(--color-brand-accent) / <alpha-value>)",
          accentHover: "rgb(var(--color-brand-accentHover) / <alpha-value>)",
          purple: "rgb(var(--color-brand-purple) / <alpha-value>)",
          purpleHover: "rgb(var(--color-brand-purpleHover) / <alpha-value>)",
          text: "rgb(var(--color-brand-text) / <alpha-value>)",
          green: "rgb(var(--color-brand-green) / <alpha-value>)",
          greenHover: "rgb(var(--color-brand-greenHover) / <alpha-value>)",
          orange: "#d97706"
        }
      }
    },
  },
  plugins: [],
}
