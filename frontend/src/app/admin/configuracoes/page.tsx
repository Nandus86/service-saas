"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { Tenant } from "@/types";

export default function ConfiguracoesPage() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [defaultRadius, setDefaultRadius] = useState("150");
  const [requireSelfie, setRequireSelfie] = useState(false);
  const [lateTolerance, setLateTolerance] = useState("15");
  const [useMarketplace, setUseMarketplace] = useState(true);
  const [allowDirectContact, setAllowDirectContact] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiFetch<Tenant>("/api/tenants/current").then((t) => {
      setTenant(t);
      const s = t.settings || {};
      setDefaultRadius(String(s.default_geofence_radius_meters ?? 150));
      setRequireSelfie(Boolean(s.require_selfie_on_punch ?? false));
      setLateTolerance(String(s.late_tolerance_minutes ?? 15));
      setUseMarketplace(Boolean(s.use_shared_marketplace ?? true));
      setAllowDirectContact(Boolean(s.allow_direct_contact_after_accept ?? false));
    });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    await apiFetch("/api/tenants/current", {
      method: "PATCH",
      body: JSON.stringify({
        settings: {
          default_geofence_radius_meters: parseInt(defaultRadius, 10),
          require_selfie_on_punch: requireSelfie,
          late_tolerance_minutes: parseInt(lateTolerance, 10),
          use_shared_marketplace: useMarketplace,
          allow_direct_contact_after_accept: allowDirectContact,
        },
      }),
    });
    setSaved(true);
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Configurações da Empresa</h1>
        <p className="text-sm text-slate-500">
          Regras padrão de ponto, tolerância e compartilhamento de profissionais para <strong>{tenant?.name}</strong>.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-sm">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Raio Padrão de Geofence (metros)
          </label>
          <input
            type="number"
            value={defaultRadius}
            onChange={(e) => setDefaultRadius(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Tolerância de Atraso (minutos)
          </label>
          <input
            type="number"
            value={lateTolerance}
            onChange={(e) => setLateTolerance(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={requireSelfie} onChange={(e) => setRequireSelfie(e.target.checked)} />
          Exigir selfie ao bater ponto por padrão
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={useMarketplace} onChange={(e) => setUseMarketplace(e.target.checked)} />
          Buscar também trabalhadores públicos do marketplace ao abrir vagas
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={allowDirectContact} onChange={(e) => setAllowDirectContact(e.target.checked)} />
          Liberar número direto do empregador após aceite (desmarcado = comunicação 100% mediada pelo sistema)
        </label>

        {saved && (
          <p className="text-sm font-semibold text-emerald-700">Configurações salvas com sucesso!</p>
        )}
        <button type="submit" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2.5 rounded-lg">
          Salvar Alterações
        </button>
      </form>
    </div>
  );
}
