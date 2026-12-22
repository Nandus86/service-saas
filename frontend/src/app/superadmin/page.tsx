"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, LogOut, Plus, Power, ArrowRight, ShieldCheck } from "lucide-react";
import { apiFetch, clearAuth, getStoredUser, getToken } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";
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
    <div className="min-h-screen text-on-surface p-5 sm:p-7">
      <main className="max-w-5xl mx-auto flex flex-col gap-5">
        {/* Top Header Card */}
        <header className="flex flex-wrap items-center justify-between gap-4 glass-card border border-outline-variant rounded-[20px] p-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
                ServiceSAAS — SuperAdmin
              </h1>
              <p className="text-[14px] text-on-surface-variant">
                Visão global multi-tenant da plataforma.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium whitespace-nowrap transition"
            >
              Abrir Painel Empresa <ArrowRight className="w-4 h-4" />
            </Link>
            <ThemeToggle variant="icon" />
            <button
              onClick={() => {
                clearAuth();
                router.replace("/login");
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" /> Sair
            </button>
          </div>
        </header>

        {feedback && (
          <div
            className={`rounded-xl border border-outline-variant px-4 py-2.5 text-[14px] font-medium ${
              feedback.ok
                ? "bg-success-container text-on-success-container"
                : "bg-error-container text-on-error-container"
            }`}
          >
            {feedback.msg}
          </div>
        )}

        {/* 4-Tile Global KPI Strip */}
        <section
          aria-label="Métricas globais"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 items-stretch"
        >
          {[
            { l: "Empresas (Tenants)", v: overview.tenants_total ?? 0 },
            { l: "Trabalhadores", v: overview.workers_total ?? 0 },
            { l: "Serviços Criados", v: overview.job_orders_total ?? 0 },
            { l: "Batidas de Ponto", v: overview.time_entries_total ?? 0 },
          ].map((k) => (
            <article
              key={k.l}
              className="glass-card border border-outline-variant rounded-2xl p-5 flex flex-col justify-between gap-2"
            >
              <span className="text-[12px] font-medium text-on-surface-variant">{k.l}</span>
              <p className="text-[28px] md:text-[36px] font-semibold leading-[1.16] tracking-[-0.75px] text-on-surface tabular-nums">
                {k.v.toLocaleString("pt-BR")}
              </p>
            </article>
          ))}
        </section>

        {/* Create Tenant Form Card */}
        <section className="glass-card border border-outline-variant rounded-[20px] p-5">
          <form
            onSubmit={createTenant}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <label className="md:col-span-5 flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Nova Empresa</span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Construtora Alvorada"
                className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </label>
            <label className="md:col-span-3 flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Slug</span>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="construtora-alvorada"
                className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </label>
            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Plano</span>
              <select
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              >
                <option value="STARTER">STARTER</option>
                <option value="PRO">PRO</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
              </select>
            </label>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium whitespace-nowrap cursor-pointer transition"
              >
                <Plus className="w-[18px] h-[18px]" /> Criar Tenant
              </button>
            </div>
          </form>
        </section>

        {/* Tenants List Card */}
        <section className="glass-card border border-outline-variant rounded-[20px] divide-y divide-outline-variant">
          {tenants.map((t) => (
            <div
              key={t.id}
              className="p-5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-surface-container text-on-surface-variant flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[14px] font-semibold text-on-surface">{t.name}</p>
                  <p className="text-[12px] font-medium text-on-surface-variant">{t.slug}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label={`Plano ${t.name}`}
                  value={t.plan}
                  onChange={(e) =>
                    updateTenant(
                      t,
                      { plan: e.target.value },
                      `Plano de ${t.name} alterado para ${e.target.value}!`
                    )
                  }
                  className="rounded-[10px] border border-outline-variant bg-surface px-3 py-1.5 text-[13px] font-medium text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="STARTER">STARTER</option>
                  <option value="PRO">PRO</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    updateTenant(
                      t,
                      { is_active: !t.is_active },
                      t.is_active ? `${t.name} desativada.` : `${t.name} ativada!`
                    )
                  }
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer transition-opacity hover:opacity-90 ${
                    t.is_active
                      ? "bg-success-container text-on-success-container"
                      : "bg-surface-container text-on-surface-variant"
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {t.is_active ? "Ativo" : "Inativo"}
                </button>
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
