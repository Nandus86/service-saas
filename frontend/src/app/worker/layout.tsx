"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Clock, Briefcase, Wallet, User as UserIcon, LogOut, HardHat } from "lucide-react";
import { clearAuth, getStoredUser, getToken } from "@/lib/api";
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
    <div className="min-h-screen bg-slate-100 pb-20 flex flex-col max-w-md mx-auto shadow-xl bg-white">
      <header className="bg-slate-900 text-white px-4 py-3.5 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center">
            <HardHat className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">ServiceSAAS</p>
            <p className="text-[11px] text-slate-300 truncate max-w-[190px]">{user?.full_name}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="text-xs text-slate-300 hover:text-white flex items-center gap-1"
        >
          <LogOut className="w-4 h-4" /> Sair
        </button>
      </header>

      <main className="flex-1 p-4 bg-slate-50">{children}</main>

      {/* Fixed bottom mobile navigation */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-white border-t border-slate-200 grid grid-cols-4 z-30">
        {WORKER_TABS.map((t) => {
          const Icon = t.icon;
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`py-2.5 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                active ? "text-amber-600" : "text-slate-500"
              }`}
            >
              <Icon className="w-5 h-5" />
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
