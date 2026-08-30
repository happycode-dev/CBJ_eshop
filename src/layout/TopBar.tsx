import { ThemeToggle } from "./ThemeToggle";
import type { Tab, Theme } from "../types";

type Props = {
  tab: Tab | null;
  jobLabel?: string;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  onHome?: () => void;
  onFinish?: () => void;
};

export function TopBar({ tab, jobLabel, theme, onTheme, onHome, onFinish }: Props) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" />
        Product Photo Editor
      </div>
      {tab && (
        <>
          <button className="ghost" onClick={onHome}>
            Back to jobs
          </button>
          <div className="job-pill">{jobLabel}</div>
        </>
      )}
      <div className="top-actions">
        {!tab && <ThemeToggle theme={theme} onTheme={onTheme} />}
        {tab && (
          <button className="primary" onClick={onFinish}>
            Finish
          </button>
        )}
      </div>
    </header>
  );
}
