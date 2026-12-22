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
import { apiFetch, clearAuth, getStoredUser, getToken } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { User } from "@/types";

const ALL_NAV_ITEMS = [
  { href: "/admin", label: "Visão Geral", icon: LayoutDashboard, supervisorAllowed: true },
  { href: "/admin/obras", label: "Obras & Geofence", icon: Building, supervisorAllowed: true },
  { href: "/admin/trabalhadores", label: "Trabalhadores", icon: Users, supervisorAllowed: true },
  { href: "/admin/servicos", label: "Serviços & Matching", icon: Briefcase, supervisorAllowed: true },
  { href: "/admin/ponto", label: "Ponto ao Vivo", icon: Clock, supervisorAllowed: true, badgeKey: "pending" as const },
  { href: "/admin/financeiro", label: "Financeiro & PDF", icon: Wallet, supervisorAllowed: false },
  { href: "/admin/whatsapp", label: "WhatsApp & Simulador", icon: MessageSquare, supervisorAllowed: true },
  { href: "/admin/configuracoes", label: "Configurações", icon: Settings, supervisorAllowed: false },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [pendingCount, setPendingCount] = useState<number>(0);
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
    apiFetch<{ pending_punch_approvals?: number }>("/api/dashboard/summary")
      .then((sum) => {
        if (typeof sum.pending_punch_approvals === "number") {
          setPendingCount(sum.pending_punch_approvals);
        }
      })
      .catch(() => {});
  }, [router, pathname]);

  function handleLogout() {
    clearAuth();
    router.replace("/login");
  }

  const isSupervisor = user?.role === "SUPERVISOR";
  const isSuperAdmin = user?.role === "SUPERADMIN";
  const navItems = ALL_NAV_ITEMS.filter((i) => !isSupervisor || i.supervisorAllowed);
  const subtitle = isSupervisor
    ? "Mestre de Obras"
    : isSuperAdmin
    ? "SuperAdmin • Empresa"
    : "Painel Empregador";

  return (
    <div className="min-h-screen flex text-on-surface">
      {/* Quiet Minimalist Sidebar Desktop */}
      <aside className="hidden lg:flex w-60 glass-card border-r border-outline-variant min-h-screen flex-col justify-between shrink-0 p-3">
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-2.5 px-2 py-1">
            <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
              <HardHat className="w-[18px] h-[18px]" />
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold leading-5 text-on-surface">ServiceSAAS</p>
              <p className="text-[12px] font-medium text-on-surface-variant truncate">{subtitle}</p>
            </div>
          </div>

          <nav aria-label="Menu principal" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              const showBadge = item.badgeKey === "pending" && pendingCount > 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-primary-container text-on-primary-container"
                      : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {showBadge && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-high text-on-surface text-[12px] font-medium tabular-nums shrink-0">
                      {pendingCount}
                    </span>
                  )}
                </Link>
              );
            })}
            {isSuperAdmin && (
              <Link
                href="/superadmin"
                className="flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13px] font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors mt-2 border-t border-outline-variant pt-3"
              >
                <ShieldCheck className="w-[18px] h-[18px] shrink-0" />
                Voltar ao SuperAdmin
              </Link>
            )}
          </nav>
        </div>

        <div className="border-t border-outline-variant pt-3 flex flex-col gap-2">
          <div className="px-1 mb-0.5">
            <p className="text-[14px] font-semibold text-on-surface truncate">
              {user?.full_name || "Carregando..."}
            </p>
            <p className="text-[12px] font-medium text-on-surface-variant">{user?.role}</p>
          </div>
          <ThemeToggle variant="full" />
          <button
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 glass-card border-r border-outline-variant text-on-surface flex flex-col justify-between p-4">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-primary text-on-primary flex items-center justify-center">
                    <HardHat className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-[14px] font-semibold">ServiceSAAS</p>
                    <p className="text-[11px] text-on-surface-variant">{subtitle}</p>
                  </div>
                </div>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="p-1 rounded-md text-on-surface-variant hover:bg-surface-container"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex flex-col gap-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  const showBadge = item.badgeKey === "pending" && pendingCount > 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] text-[13px] font-medium ${
                        active
                          ? "bg-primary-container text-on-primary-container"
                          : "text-on-surface-variant hover:bg-surface-container"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-[18px] h-[18px]" />
                        {item.label}
                      </span>
                      {showBadge && (
                        <span className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-surface-container-high text-on-surface text-[12px] tabular-nums">
                          {pendingCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
                {isSuperAdmin && (
                  <Link
                    href="/superadmin"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-[13px] font-medium text-on-surface-variant hover:bg-surface-container mt-2 border-t border-outline-variant pt-3"
                  >
                    <ShieldCheck className="w-[18px] h-[18px]" />
                    Voltar ao SuperAdmin
                  </Link>
                )}
              </nav>
            </div>
            <div className="flex flex-col gap-2 mt-4">
              <ThemeToggle variant="full" />
              <button
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-1.5 bg-surface-container border border-outline-variant text-on-surface py-2 rounded-[10px] text-[13px] font-medium"
              >
                <LogOut className="w-4 h-4" /> Sair
              </button>
            </div>
          </div>
          <div className="flex-1 bg-black/40 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden glass-card border-b border-outline-variant text-on-surface px-4 py-3 flex items-center justify-between sticky top-0 z-20">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menu"
            className="p-1 -ml-1 rounded-md text-on-surface-variant hover:bg-surface-container"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-semibold text-[14px]">
            {isSupervisor ? "Mestre de Obras" : "ServiceSAAS"}
          </span>
          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon" />
            <button
              onClick={handleLogout}
              className="text-[12px] font-medium text-on-surface-variant hover:text-on-surface"
            >
              Sair
            </button>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1280px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
