import type { Theme } from "../types";

type Props = {
  theme: Theme;
  onTheme: (theme: Theme) => void;
};

export function ThemeToggle({ theme, onTheme }: Props) {
  const next = theme === "white" ? "dark" : "white";
  return (
    <button
      type="button"
      className="theme-icon"
      onClick={() => onTheme(next)}
      aria-label={next === "white" ? "Switch to white look" : "Switch to dark look"}
      title={next === "white" ? "White" : "Dark"}
    >
      {theme === "white" ? <MoonIcon /> : <SunIcon />}
    </button>
  );
}

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M16.5 13.2A7 7 0 0 1 10.8 4.4 7.2 7.2 0 1 0 19.6 13.8a7 7 0 0 1-3.1-.6z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
