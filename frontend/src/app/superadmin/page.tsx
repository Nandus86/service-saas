"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, LogOut, Plus, Power, ArrowRight } from "lucide-react";
import { apiFetch, clearAuth, getStoredUser, getToken } from "@/lib/api";
import type { Tenant } from "@/types";

export default function SuperAdminPage() {
  const router = useRouter();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [overview, setOverview] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [plan, setPlan] = useState("PRO");
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  async function load() {
    const [t, o] = await Promise.all([
      apiFetch<Tenant[]>("/api/tenants"),
      apiFetch<Record<string, number>>("/api/dashboard/superadmin"),
    ]);
    setTenants(t);
    setOverview(o);
  }

  useEffect(() => {
    const token = getToken();
    const user = getStoredUser();
    if (!token || !user || user.role !== "SUPERADMIN") {
      router.replace("/login");
      return;
    }
    Promise.all([
      apiFetch<Tenant[]>("/api/tenants"),
      apiFetch<Record<string, number>>("/api/dashboard/superadmin"),
    ]).then(([t, o]) => {
      setTenants(t);
      setOverview(o);
    });
  }, [router]);

  async function createTenant(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch("/api/tenants", {
        method: "POST",
        body: JSON.stringify({ name, slug, plan }),
      });
      setName("");
      setSlug("");
      setFeedback({ ok: true, msg: "Empresa (tenant) criada com sucesso!" });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao criar empresa" });
    }
  }

  async function updateTenant(t: Tenant, body: { plan?: string; is_active?: boolean }, msg: string) {
    setFeedback(null);
    try {
      await apiFetch(`/api/tenants/${t.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setFeedback({ ok: true, msg });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao atualizar tenant" });
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">ServiceSAAS — SuperAdmin</h1>
            <p className="text-sm text-slate-500">Visão global multi-tenant da plataforma.</p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/admin"
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5"
            >
              Abrir Painel Empresa <ArrowRight className="w-4 h-4" />
            </Link>
            <button
              onClick={() => { clearAuth(); router.replace("/login"); }}
              className="bg-slate-900 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" /> Sair
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-lg px-4 py-2.5 text-sm font-medium border ${
              feedback.ok
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {feedback.msg}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { l: "Empresas (Tenants)", v: overview.tenants_total ?? 0 },
            { l: "Trabalhadores", v: overview.workers_total ?? 0 },
            { l: "Serviços Criados", v: overview.job_orders_total ?? 0 },
            { l: "Batidas de Ponto", v: overview.time_entries_total ?? 0 },
          ].map((k) => (
            <div key={k.l} className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">{k.l}</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{k.v}</p>
            </div>
          ))}
        </div>

        <form onSubmit={createTenant} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-semibold mb-1">Nova Empresa</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da empresa" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="w-48">
            <label className="block text-xs font-semibold mb-1">Slug</label>
            <input required value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="ex: construtora-x" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="w-36">
            <label className="block text-xs font-semibold mb-1">Plano</label>
            <select value={plan} onChange={(e) => setPlan(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="STARTER">STARTER</option>
              <option value="PRO">PRO</option>
              <option value="ENTERPRISE">ENTERPRISE</option>
            </select>
          </div>
          <button type="submit" className="bg-amber-500 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-1">
            <Plus className="w-4 h-4" /> Criar Tenant
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {tenants.map((t) => (
            <div key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Building2 className="w-5 h-5 text-amber-500" />
                <div>
                  <p className="font-bold text-sm text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-500">{t.slug}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={t.plan}
                  onChange={(e) => updateTenant(t, { plan: e.target.value }, `Plano de ${t.name} alterado para ${e.target.value}!`)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                >
                  <option value="STARTER">STARTER</option>
                  <option value="PRO">PRO</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>
                <button
                  onClick={() =>
                    updateTenant(
                      t,
                      { is_active: !t.is_active },
                      t.is_active ? `${t.name} desativada.` : `${t.name} ativada!`
                    )
                  }
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg inline-flex items-center gap-1 ${
                    t.is_active ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200" : "bg-slate-200 text-slate-700"
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {t.is_active ? "ATIVO" : "INATIVO"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
