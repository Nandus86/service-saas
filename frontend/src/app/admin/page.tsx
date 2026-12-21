"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building,
  Users,
  Briefcase,
  Clock,
  AlertTriangle,
  Wallet,
  ArrowRight,
  MessageSquare,
  Plus,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { JobAssignment, TimeEntry } from "@/types";

interface DashboardSummary {
  active_sites: number;
  team_workers: number;
  open_jobs: number;
  active_assignments: number;
  pending_punch_approvals: number;
  punches_today: number;
  open_payroll_amount: number;
}

const ENTRY_TYPE_LABEL: Record<string, string> = {
  CHECK_IN: "Entrada",
  BREAK_START: "Saída Almoço",
  BREAK_END: "Retorno",
  CHECK_OUT: "Saída",
};

const ASSIGNMENT_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  IN_PROGRESS: { label: "Em Obra", cls: "bg-success-container text-on-success-container" },
  CONFIRMED: { label: "Confirmado", cls: "bg-surface-container text-on-surface-variant" },
  COMPLETED: { label: "Concluído", cls: "bg-surface-container-high text-on-surface" },
  CANCELLED: { label: "Cancelado", cls: "bg-error-container text-on-error-container" },
  WAITLIST: { label: "Lista Espera", cls: "bg-warning-container text-on-warning-container" },
};

export default function AdminDashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [assignments, setAssignments] = useState<JobAssignment[]>([]);
  const [pendingEntries, setPendingEntries] = useState<TimeEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<DashboardSummary>("/api/dashboard/summary"),
      apiFetch<JobAssignment[]>("/api/assignments"),
      apiFetch<TimeEntry[]>("/api/timekeeping/entries?validation_status=PENDING_APPROVAL"),
    ])
      .then(([sum, assigns, entries]) => {
        setSummary(sum);
        setAssignments(assigns.slice(0, 8));
        setPendingEntries(entries);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p className="text-[14px] text-on-surface-variant">Carregando indicadores...</p>;
  }

  const pendingTotal = summary?.pending_punch_approvals ?? 0;
  const formattedPayroll = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(summary?.open_payroll_amount ?? 0);

  const cards = [
    { label: "Obras Ativas", value: summary?.active_sites ?? 0, icon: Building, highlight: false },
    { label: "Equipe", value: summary?.team_workers ?? 0, icon: Users, highlight: false },
    { label: "Vagas Abertas", value: summary?.open_jobs ?? 0, icon: Briefcase, highlight: false },
    { label: "Alocações", value: summary?.active_assignments ?? 0, icon: Clock, highlight: false },
    {
      label: "Pendentes",
      value: pendingTotal,
      icon: AlertTriangle,
      highlight: pendingTotal > 0,
    },
    {
      label: "Folha Aberta",
      value: formattedPayroll,
      icon: Wallet,
      highlight: false,
      compact: true,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
            Painel Operacional
          </h1>
          <p className="text-[14px] leading-[21px] text-on-surface-variant">
            Acompanhe obras, trabalhadores alocados e batidas de ponto em tempo real.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/whatsapp"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] bg-surface-container-low text-on-surface border border-outline-variant hover:bg-surface-container text-[13px] font-medium whitespace-nowrap transition-colors"
          >
            <MessageSquare className="w-[18px] h-[18px] text-on-surface-variant" />
            Simulador WhatsApp
          </Link>
          <Link
            href="/admin/servicos"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium whitespace-nowrap transition"
          >
            <Plus className="w-[18px] h-[18px]" />
            Abrir Serviço
          </Link>
        </div>
      </header>

      {/* 6-Tile Soft Gray KPI Strip */}
      <section
        aria-label="Indicadores do dia"
        className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 items-stretch"
      >
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <article
              key={c.label}
              className={`rounded-2xl border border-outline-variant p-3.5 flex flex-col justify-between gap-2 ${
                c.highlight ? "bg-surface-container" : "bg-surface-container-low"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-on-surface-variant">{c.label}</span>
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    c.highlight ? "text-warning" : "text-on-surface-variant"
                  }`}
                />
              </div>
              <p
                className={`font-semibold text-on-surface tabular-nums ${
                  c.compact ? "text-[18px] leading-6" : "text-[24px] leading-[30px] tracking-[-0.4px]"
                }`}
              >
                {c.value}
              </p>
            </article>
          );
        })}
      </section>

      {/* Asymmetric 2-Column Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Pending Punch Approvals */}
        <article className="lg:col-span-7 bg-surface-container-low border border-outline-variant rounded-[20px] p-5 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2 pb-3 border-b border-outline-variant">
            <div className="flex items-center gap-2">
              <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.2px] text-on-surface">
                Pontos Aguardando Aprovação
              </h2>
              <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-surface-container text-on-surface text-[12px] font-medium tabular-nums">
                {pendingEntries.length}
              </span>
            </div>
            <Link
              href="/admin/ponto"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-on-surface-variant hover:text-on-surface whitespace-nowrap"
            >
              Gerenciar <ArrowRight className="w-4 h-4" />
            </Link>
          </header>

          {pendingEntries.length === 0 ? (
            <p className="text-[14px] text-on-surface-variant py-4">
              Nenhuma batida fora do raio pendente.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-outline-variant">
              {pendingEntries.slice(0, 5).map((e) => {
                const entryLabel = ENTRY_TYPE_LABEL[e.entry_type] || e.entry_type;
                const timeStr = e.recorded_at
                  ? new Date(e.recorded_at).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "";
                return (
                  <div
                    key={e.id}
                    className="py-3 flex items-center justify-between gap-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-on-surface">
                          {e.worker_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container text-[12px] font-medium tabular-nums">
                          {entryLabel}
                          {timeStr ? ` • ${timeStr}` : ""}
                        </span>
                      </div>
                      <p className="text-[14px] text-on-surface-variant tabular-nums truncate">
                        {e.work_site_name}
                        {e.validation_reason ? ` • ${e.validation_reason}` : ""}
                      </p>
                    </div>
                    <Link
                      href="/admin/ponto"
                      className="px-3 py-1.5 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium shrink-0 transition-colors"
                    >
                      Revisar
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        {/* Right: Active Assignments */}
        <article className="lg:col-span-5 bg-surface-container-low border border-outline-variant rounded-[20px] p-5 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2 pb-3 border-b border-outline-variant">
            <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.2px] text-on-surface">
              Trabalhadores Escalados
            </h2>
            <Link
              href="/admin/servicos"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-on-surface-variant hover:text-on-surface whitespace-nowrap"
            >
              Ver serviços <ArrowRight className="w-4 h-4" />
            </Link>
          </header>

          {assignments.length === 0 ? (
            <p className="text-[14px] text-on-surface-variant py-4">
              Nenhum trabalhador escalado ainda.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-outline-variant">
              {assignments.map((a) => {
                const st = ASSIGNMENT_STATUS_MAP[a.status] ?? {
                  label: a.status,
                  cls: "bg-surface-container text-on-surface-variant",
                };
                return (
                  <div
                    key={a.id}
                    className="py-3 flex items-center justify-between gap-2.5 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-on-surface truncate">
                        {a.worker_name}{" "}
                        {a.specialty && (
                          <span className="text-on-surface-variant font-normal">
                            ({a.specialty})
                          </span>
                        )}
                      </p>
                      <p className="text-[12px] font-medium text-on-surface-variant tabular-nums truncate">
                        {a.work_site_name}
                        {a.start_time && a.end_time
                          ? ` • ${a.start_time.slice(0, 5)} – ${a.end_time.slice(0, 5)}`
                          : ""}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[12px] font-medium shrink-0 ${st.cls}`}
                    >
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
