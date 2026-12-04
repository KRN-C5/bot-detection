"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** "system" only exists until the visitor first uses the toggle; after that it is light or dark. */
type Theme = "system" | "light" | "dark";
type Rail = "expanded" | "collapsed";

interface Preferences {
  theme: Theme;
  setTheme: (value: "light" | "dark") => void;
  toggleTheme: () => void;
  rail: Rail;
  setRail: (value: Rail) => void;
  /** Follows the operating system setting only; there is no in-app motion switch. */
  reducedMotion: boolean;
}

const Context = createContext<Preferences | null>(null);
const YEAR = 31_536_000;

function remember(name: string, value: string) {
  document.cookie = `${name}=${value}; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
}

export function MotionProvider({
  children,
  initialTheme,
  initialRail = "expanded",
}: {
  children: ReactNode;
  initialTheme: Theme;
  initialRail?: Rail;
}) {
  const [theme, updateTheme] = useState(initialTheme);
  const [rail, updateRail] = useState<Rail>(initialRail);
  const [systemReduce, setSystemReduce] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setSystemReduce(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const setTheme = useCallback((value: "light" | "dark") => {
    const root = document.documentElement;
    // Colours swap in one frame; without this every transitioned surface would lag behind the page.
    root.dataset.themeSwitching = "";
    root.dataset.theme = value;
    remember("zesk-theme", value);
    updateTheme(value);
    window.setTimeout(() => delete root.dataset.themeSwitching, 80);
  }, []);

  const toggleTheme = useCallback(() => {
    const current = document.documentElement.dataset.theme;
    const dark = current === "dark" || (current !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setTheme(dark ? "light" : "dark");
  }, [setTheme]);

  const setRail = useCallback((value: Rail) => {
    document.documentElement.dataset.rail = value;
    remember("zesk-rail", value);
    updateRail(value);
  }, []);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme, rail, setRail, reducedMotion: systemReduce }),
    [theme, setTheme, toggleTheme, rail, setRail, systemReduce],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePreferences() {
  const value = useContext(Context);
  if (!value) throw new Error("Preferences require MotionProvider");
  return value;
}

/** Preview control for the component gallery and Storybook. */
export function AppearanceSettings() {
  const { toggleTheme } = usePreferences();
  return (
    <div className="grid gap-2 py-4">
      <button type="button" className="filter-trigger w-fit" onClick={toggleTheme}>
        Switch light / dark
      </button>
    </div>
  );
}
