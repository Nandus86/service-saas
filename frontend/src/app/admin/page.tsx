"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Building, Users, Briefcase, Clock, AlertTriangle, Wallet, ArrowRight } from "lucide-react";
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

export default function AdminDashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [assignments, setAssignments] = useState<JobAssignment[]>([]);
  const [pendingEntries, setPendingEntries] = useState<TimeEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const [sum, assigns, entries] = await Promise.all([
          apiFetch<DashboardSummary>("/api/dashboard/summary"),
          apiFetch<JobAssignment[]>("/api/assignments"),
          apiFetch<TimeEntry[]>("/api/timekeeping/entries?validation_status=PENDING_APPROVAL"),
        ]);
        setSummary(sum);
        setAssignments(assigns.slice(0, 8));
        setPendingEntries(entries);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return <p className="text-sm text-slate-500">Carregando indicadores...</p>;
  }

  const cards = [
    { label: "Obras Ativas", value: summary?.active_sites ?? 0, icon: Building, color: "text-blue-600 bg-blue-50" },
    { label: "Equipe Vinculada", value: summary?.team_workers ?? 0, icon: Users, color: "text-emerald-600 bg-emerald-50" },
    { label: "Vagas em Aberto", value: summary?.open_jobs ?? 0, icon: Briefcase, color: "text-amber-600 bg-amber-50" },
    { label: "Alocações Ativas", value: summary?.active_assignments ?? 0, icon: Clock, color: "text-indigo-600 bg-indigo-50" },
    {
      label: "Pontos Pendentes",
      value: summary?.pending_punch_approvals ?? 0,
      icon: AlertTriangle,
      color: "text-rose-600 bg-rose-50",
    },
    {
      label: "Folha em Aberto",
      value: `R$ ${(summary?.open_payroll_amount ?? 0).toFixed(2)}`,
      icon: Wallet,
      color: "text-slate-700 bg-slate-100",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Painel Operacional</h1>
          <p className="text-sm text-slate-500">
            Acompanhe obras, trabalhadores alocados e batidas de ponto em tempo real.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/admin/servicos"
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg transition"
          >
            + Abrir Serviço
          </Link>
          <Link
            href="/admin/whatsapp"
            className="bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm px-4 py-2 rounded-lg transition"
          >
            Simulador WhatsApp
          </Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${c.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <p className="text-xs text-slate-500 font-medium">{c.label}</p>
              <p className="text-xl font-bold text-slate-900 mt-0.5">{c.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Pending approvals */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-slate-900">Pontos Aguardando Aprovação</h2>
            <Link href="/admin/ponto" className="text-xs text-amber-600 font-semibold flex items-center gap-1">
              Gerenciar <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {pendingEntries.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma batida fora do raio pendente.</p>
          ) : (
            <div className="space-y-3">
              {pendingEntries.slice(0, 5).map((e) => (
                <div key={e.id} className="flex items-center justify-between border border-amber-200 bg-amber-50/50 rounded-lg p-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{e.worker_name}</p>
                    <p className="text-xs text-slate-600">
                      {e.work_site_name} • {e.entry_type} • {e.validation_reason}
                    </p>
                  </div>
                  <Link href="/admin/ponto" className="text-xs font-bold text-amber-700 hover:underline">
                    Revisar
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active assignments */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-slate-900">Trabalhadores Escalados</h2>
            <Link href="/admin/servicos" className="text-xs text-amber-600 font-semibold flex items-center gap-1">
              Ver serviços <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {assignments.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum trabalhador escalado ainda.</p>
          ) : (
            <div className="space-y-2.5">
              {assignments.map((a) => (
                <div key={a.id} className="flex items-center justify-between border border-slate-100 rounded-lg p-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {a.worker_name} <span className="text-xs font-normal text-slate-500">({a.specialty})</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {a.work_site_name} • {a.start_time?.slice(0, 5)} às {a.end_time?.slice(0, 5)}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                      a.status === "IN_PROGRESS"
                        ? "bg-emerald-100 text-emerald-700"
                        : a.status === "CONFIRMED"
                        ? "bg-blue-100 text-blue-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {a.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
