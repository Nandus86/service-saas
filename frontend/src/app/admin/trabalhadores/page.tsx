"use client";

import { useEffect, useState } from "react";
import { Plus, Lock, Globe, Star, Phone } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Worker } from "@/types";

const SPECIALTIES = [
  "PEDREIRO",
  "SERVENTE",
  "AZULEJISTA",
  "ELETRICISTA",
  "ENCANADOR",
  "PINTOR",
  "CARPINTEIRO",
  "ARMADOR",
];

export default function TrabalhadoresPage() {
  const [scope, setScope] = useState<"all" | "team" | "marketplace">("all");
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [specialty, setSpecialty] = useState("PEDREIRO");
  const [city, setCity] = useState("São Paulo");
  const [dailyRate, setDailyRate] = useState("200");
  const [pixKey, setPixKey] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadWorkers(currentScope = scope) {
    const data = await apiFetch<Worker[]>(`/api/workers?scope=${currentScope}`);
    setWorkers(data);
  }

  useEffect(() => {
    apiFetch<Worker[]>(`/api/workers?scope=${scope}`).then(setWorkers);
  }, [scope]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiFetch("/api/workers", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          phone,
          specialties: [specialty],
          city,
          expected_daily_rate: parseFloat(dailyRate),
          pix_key: pixKey || null,
          is_marketplace_visible: !isPrivate,
          is_exclusive_private: isPrivate,
        }),
      });
      setShowForm(false);
      setFullName("");
      setPhone("");
      setPixKey("");
      setIsPrivate(false);
      await loadWorkers(scope);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cadastrar");
    } finally {
      setSaving(false);
    }
  }

  async function handleLinkToTeam(workerId: string) {
    await apiFetch(`/api/workers/${workerId}/tenant-status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "APPROVED" }),
    });
    await loadWorkers(scope);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Trabalhadores</h1>
          <p className="text-sm text-slate-500">
            Gerencie sua equipe própria (inclusive cadastros privados) ou busque profissionais no marketplace.
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Cadastrar Trabalhador
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2">
        {[
          { key: "all", label: "Todos Disponíveis" },
          { key: "team", label: "Minha Equipe" },
          { key: "marketplace", label: "Marketplace Público" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setScope(t.key as "all" | "team" | "marketplace")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition ${
              scope === t.key
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp</label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="11999990000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Função Principal</label>
              <select
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {SPECIALTIES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cidade</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Diária Base (R$)</label>
              <input
                type="number"
                required
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Chave PIX</label>
              <input
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
            <span>
              <strong>Cadastro privado</strong> — não aparecer para outras empresas do SaaS
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg"
            >
              {saving ? "Salvando..." : "Salvar Trabalhador"}
            </button>
          </div>
        </form>
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {workers.map((w) => (
          <div key={w.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-900">{w.full_name}</h3>
                <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                  <Phone className="w-3 h-3" /> {w.phone}
                </p>
              </div>
              {w.is_marketplace_visible ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
                  <Globe className="w-3 h-3" /> Público
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                  <Lock className="w-3 h-3" /> Privado
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {w.specialties.map((s) => (
                <span key={s} className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded">
                  {s}
                </span>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 pt-2 border-t border-slate-100">
              <span className="flex items-center gap-1 font-semibold">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                {w.rating_avg.toFixed(1)} • {w.punctuality_score.toFixed(0)}% pontual
              </span>
              <span className="font-bold text-slate-900">R$ {w.expected_daily_rate.toFixed(0)}/dia</span>
            </div>

            {!w.tenant_status && (
              <button
                onClick={() => handleLinkToTeam(w.id)}
                className="w-full text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white py-2 rounded-lg"
              >
                Adicionar à Minha Equipe
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
