"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Building,
  Users,
  Briefcase,
  Clock,
  Wallet,
  MessageSquare,
  Settings,
  LogOut,
  HardHat,
  Menu,
  X,
  ShieldCheck,
} from "lucide-react";
import { clearAuth, getStoredUser, getToken } from "@/lib/api";
import type { User } from "@/types";

const ALL_NAV_ITEMS = [
  { href: "/admin", label: "Visão Geral", icon: LayoutDashboard, supervisorAllowed: true },
  { href: "/admin/obras", label: "Obras & Geofence", icon: Building, supervisorAllowed: true },
  { href: "/admin/trabalhadores", label: "Trabalhadores", icon: Users, supervisorAllowed: true },
  { href: "/admin/servicos", label: "Serviços & Matching", icon: Briefcase, supervisorAllowed: true },
  { href: "/admin/ponto", label: "Ponto ao Vivo", icon: Clock, supervisorAllowed: true },
  { href: "/admin/financeiro", label: "Financeiro & PDF", icon: Wallet, supervisorAllowed: false },
  { href: "/admin/whatsapp", label: "WhatsApp & Simulador", icon: MessageSquare, supervisorAllowed: true },
  { href: "/admin/configuracoes", label: "Configurações", icon: Settings, supervisorAllowed: false },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const token = getToken();
    const stored = getStoredUser();
    if (!token || !stored) {
      router.replace("/login");
      return;
    }
    if (stored.role === "WORKER") {
      router.replace("/worker");
      return;
    }
    queueMicrotask(() => setUser(stored));
  }, [router]);

  function handleLogout() {
    clearAuth();
    router.replace("/login");
  }

  const isSupervisor = user?.role === "SUPERVISOR";
  const isSuperAdmin = user?.role === "SUPERADMIN";
  const navItems = ALL_NAV_ITEMS.filter((i) => !isSupervisor || i.supervisorAllowed);
  const subtitle = isSupervisor
    ? "Painel do Mestre de Obras"
    : isSuperAdmin
    ? "SuperAdmin • Modo Empresa"
    : "Painel do Empregador";

  return (
    <div className="min-h-screen flex bg-slate-100">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-slate-900 text-white shrink-0">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center">
            <HardHat className="w-5 h-5" />
          </div>
          <div>
            <p className="font-bold text-sm leading-tight">ServiceSAAS</p>
            <p className="text-[11px] text-slate-400">{subtitle}</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? "bg-amber-500 text-slate-950 font-semibold"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
          {isSuperAdmin && (
            <Link
              href="/superadmin"
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-amber-300 hover:bg-slate-800 transition mt-3 border-t border-slate-800 pt-3"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              Voltar ao SuperAdmin
            </Link>
          )}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="mb-3">
            <p className="text-xs font-semibold text-white truncate">{user?.full_name}</p>
            <p className="text-[11px] text-amber-400 font-medium">{user?.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold py-2 rounded-lg transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-slate-900 text-white flex flex-col p-4">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="font-bold">ServiceSAAS</p>
                <p className="text-[10px] text-slate-400">{subtitle}</p>
              </div>
              <button onClick={() => setMobileOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="space-y-1 flex-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm ${
                      active ? "bg-amber-500 text-slate-950 font-semibold" : "text-slate-300"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
              {isSuperAdmin && (
                <Link
                  href="/superadmin"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-amber-300"
                >
                  <ShieldCheck className="w-4 h-4" />
                  SuperAdmin
                </Link>
              )}
            </nav>
            <button
              onClick={handleLogout}
              className="mt-4 flex items-center justify-center gap-2 bg-slate-800 py-2 rounded-lg text-xs"
            >
              <LogOut className="w-3.5 h-3.5" /> Sair
            </button>
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
          <button onClick={() => setMobileOpen(true)}>
            <Menu className="w-6 h-6" />
          </button>
          <span className="font-bold text-sm">{isSupervisor ? "Mestre de Obras" : "ServiceSAAS"}</span>
          <button onClick={handleLogout} className="text-xs text-amber-400 font-semibold">
            Sair
          </button>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
