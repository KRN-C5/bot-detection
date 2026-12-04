"use client";

import { Moon, Sun } from "lucide-react";
import { usePreferences } from "./preferences";
import { cn } from "@/lib/utils";

/**
 * One click, two states. The icon is chosen in CSS from html[data-theme] (or the
 * device setting when no choice is stored), so the server render is never wrong.
 */
export function ThemeSwitch({ className }: { className?: string }) {
  const { toggleTheme } = usePreferences();
  return (
    <button
      type="button"
      aria-label="Switch between light and dark theme"
      title="Switch theme"
      className={cn("theme-toggle icon-button", className)}
      onClick={toggleTheme}
    >
      <Moon className="moon" size={18} aria-hidden />
      <Sun className="sun" size={18} aria-hidden />
    </button>
  );
}
