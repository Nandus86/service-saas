"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, LogOut, Plus } from "lucide-react";
import { apiFetch, clearAuth, getStoredUser, getToken } from "@/lib/api";
import type { Tenant } from "@/types";

export default function SuperAdminPage() {
  const router = useRouter();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [overview, setOverview] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");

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
    await apiFetch("/api/tenants", {
      method: "POST",
      body: JSON.stringify({ name, slug, plan: "PRO" }),
    });
    setName("");
    setSlug("");
    await load();
  }

  return (
    <div className="min-h-screen bg-slate-100 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">ServiceSAAS — SuperAdmin</h1>
            <p className="text-sm text-slate-500">Visão global multi-tenant da plataforma.</p>
          </div>
          <button
            onClick={() => { clearAuth(); router.replace("/login"); }}
            className="bg-slate-900 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" /> Sair
          </button>
        </div>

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
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="w-48">
            <label className="block text-xs font-semibold mb-1">Slug</label>
            <input required value={slug} onChange={(e) => setSlug(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="bg-amber-500 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-1">
            <Plus className="w-4 h-4" /> Criar Tenant
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {tenants.map((t) => (
            <div key={t.id} className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Building2 className="w-5 h-5 text-amber-500" />
                <div>
                  <p className="font-bold text-sm text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-500">{t.slug} • Plano {t.plan}</p>
                </div>
              </div>
              <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${t.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200"}`}>
                {t.is_active ? "ATIVO" : "INATIVO"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
