"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Clock, Briefcase, Wallet, User as UserIcon, LogOut, HardHat } from "lucide-react";
import { clearAuth, getStoredUser, getToken } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { User } from "@/types";

const WORKER_TABS = [
  { href: "/worker", label: "Ponto", icon: Clock },
  { href: "/worker/vagas", label: "Vagas", icon: Briefcase },
  { href: "/worker/ganhos", label: "Ganhos", icon: Wallet },
  { href: "/worker/perfil", label: "Perfil", icon: UserIcon },
];

export default function WorkerLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const token = getToken();
    const stored = getStoredUser();
    if (!token || !stored) {
      router.replace("/login");
      return;
    }
    if (stored.role !== "WORKER") {
      router.replace("/admin");
      return;
    }
    queueMicrotask(() => setUser(stored));
  }, [router]);

  function logout() {
    clearAuth();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen text-on-surface pb-20 flex flex-col max-w-md mx-auto border-x border-outline-variant/60">
      <header className="glass-card border-b border-outline-variant px-4 py-3 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
            <HardHat className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold leading-5 text-on-surface">ServiceSAAS</p>
            <p className="text-[12px] font-medium text-on-surface-variant truncate max-w-[165px]">
              {user?.full_name || "Trabalhador"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeToggle variant="icon" />
          <button
            onClick={logout}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[12px] font-medium cursor-pointer shrink-0 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" /> Sair
          </button>
        </div>
      </header>

      <main className="flex-1 p-3">{children}</main>

      {/* Fixed bottom mobile navigation */}
      <nav
        aria-label="Navegação do trabalhador"
        className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md glass-card border-t border-outline-variant grid grid-cols-4 z-30"
      >
        {WORKER_TABS.map((t) => {
          const Icon = t.icon;
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`py-2.5 flex flex-col items-center justify-center gap-1 text-[12px] font-medium transition-colors ${
                active
                  ? "text-primary font-semibold"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <Icon className="w-[22px] h-[22px]" />
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
