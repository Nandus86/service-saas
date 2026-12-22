"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "servicesaas-theme";
const SYNC_EVENT = "servicesaas-theme-change";

interface ThemeToggleProps {
  variant?: "floating" | "full" | "icon";
}

export function ThemeToggle({ variant = "icon" }: ThemeToggleProps) {
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    const sync = () => setIsDark(document.documentElement.classList.contains("dark"));
    queueMicrotask(sync);
    window.addEventListener(SYNC_EVENT, sync);
    return () => window.removeEventListener(SYNC_EVENT, sync);
  }, []);

  function handleToggle() {
    const nextDark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem(STORAGE_KEY, nextDark ? "dark" : "light");
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    setIsDark(nextDark);
    window.dispatchEvent(new Event(SYNC_EVENT));
  }

  const label = isDark ? "Modo Claro" : "Modo Escuro";
  const Icon = isDark ? Sun : Moon;

  if (variant === "floating") {
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={label}
        className="fixed top-4 right-4 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-card border border-outline-variant text-on-surface hover:bg-surface-container text-[12px] font-medium cursor-pointer transition-colors"
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  if (variant === "full") {
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={label}
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] glass-card border border-outline-variant text-on-surface hover:bg-surface-container text-[13px] font-medium cursor-pointer transition-colors"
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center p-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high cursor-pointer transition-colors shrink-0"
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}
