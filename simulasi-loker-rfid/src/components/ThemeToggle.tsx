"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

type ThemeChoice = "light" | "dark";

const THEME_KEY = "smartlocker_bw_theme";

function subscribeSystemTheme(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", callback);
  window.addEventListener("storage", callback);
  return () => {
    media.removeEventListener("change", callback);
    window.removeEventListener("storage", callback);
  };
}

function getEffectiveThemeSnapshot(): ThemeChoice {
  if (typeof window === "undefined") return "light";
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function ThemeToggle() {
  const effectiveTheme = useSyncExternalStore(
    subscribeSystemTheme,
    getEffectiveThemeSnapshot,
    () => "light" as const
  );
  const [override, setOverride] = useState<ThemeChoice | null>(null);
  const currentTheme = override ?? effectiveTheme;

  useEffect(() => {
    document.documentElement.dataset.theme = currentTheme;
  }, [currentTheme]);

  function toggleTheme() {
    const next: ThemeChoice = currentTheme === "dark" ? "light" : "dark";
    setOverride(next);
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={
        currentTheme === "dark"
          ? "Ganti ke tema Putih-Hitam"
          : "Ganti ke tema Hitam-Putih"
      }
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-medium text-[var(--bw-ink)] transition hover:border-[var(--bw-border-strong)]"
    >
      {currentTheme === "dark" ? (
        <>
          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Putih</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Hitam</span>
        </>
      )}
    </button>
  );
}
