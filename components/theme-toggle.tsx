"use client";

import { Moon, TerminalSquare, MousePointer2 } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { useViewMode } from "@/lib/swarm/view-mode";
import { SwarmMount } from "@/components/SwarmOverlay";

export function ThemeToggle() {
  const { theme, setTheme, mounted } = useTheme();

  // Wrap the existing Day/PS theme with the 3-state view mode: Day → PS → Swarm → Day
  const { mode, select } = useViewMode(
    theme === "powershell" ? "ps" : "day",
    (b) => setTheme(b === "ps" ? "powershell" : "light"),
  );

  const index = !mounted ? 0 : mode === "ps" ? 1 : mode === "swarm" ? 2 : 0;

  return (
    <>
      <div
        data-swarm-ignore
        aria-label="Select visual mode"
        className="group relative flex h-10 w-[168px] shrink-0 items-center rounded-full border border-line bg-surface p-1 text-[11px] font-semibold backdrop-blur-md transition-colors duration-300 hover:border-line-strong powershell:rounded-[3px]"
      >
        <span
          aria-hidden
          className={`absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full border border-line-strong bg-surface-strong shadow-sm transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] powershell:rounded-[2px] ${
            index === 2 ? "translate-x-[200%]" : index === 1 ? "translate-x-full" : "translate-x-0"
          }`}
        />
        <button type="button" aria-pressed={index === 0} onClick={() => select("day")}
          className={`relative z-10 flex w-1/3 items-center justify-center gap-1 transition-colors ${
            index === 0 ? "text-accent" : "text-muted"
          }`}
        >
          <Moon className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">Day</span>
          </button>
        <button type="button" aria-pressed={index === 1} onClick={() => select("ps")}
          className={`relative z-10 flex w-1/3 items-center justify-center gap-1 transition-colors ${
            index === 1 ? "text-accent" : "text-muted"
          }`}
        >
          <TerminalSquare className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">PS</span>
        </button>
        <button type="button" aria-pressed={index === 2} onClick={() => select("swarm")}
          className={`relative z-10 flex w-1/3 items-center justify-center gap-1 transition-colors ${
            index === 2 ? "text-accent" : "text-muted"
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">Swarm</span>
        </button>
      </div>
      <SwarmMount />
    </>
  );
}
