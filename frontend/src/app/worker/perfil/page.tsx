"use client";

import { useEffect, useState } from "react";
import { Lock, Globe } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Worker } from "@/types";

export default function WorkerPerfilPage() {
  const [worker, setWorker] = useState<Worker | null>(null);
  const [fullName, setFullName] = useState("");
  const [city, setCity] = useState("");
  const [dailyRate, setDailyRate] = useState("150");
  const [pixKey, setPixKey] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);
  const [isMarketplaceVisible, setIsMarketplaceVisible] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiFetch<Worker>("/api/workers/me").then((w) => {
      setWorker(w);
      setFullName(w.full_name);
      setCity(w.city || "");
      setDailyRate(String(w.expected_daily_rate));
      setPixKey(w.pix_key || "");
      setIsAvailable(w.is_available);
      setIsMarketplaceVisible(w.is_marketplace_visible);
    });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    await apiFetch("/api/workers/me", {
      method: "PATCH",
      body: JSON.stringify({
        full_name: fullName,
        city,
        expected_daily_rate: parseFloat(dailyRate),
        pix_key: pixKey || null,
        is_available: isAvailable,
        is_marketplace_visible: isMarketplaceVisible,
      }),
    });
    setSaved(true);
  }

  return (
    <form onSubmit={handleSave} className="space-y-4 bg-white rounded-2xl border border-slate-200 p-4">
      <div>
        <h2 className="font-bold text-slate-900">Meu Cadastro Profissional</h2>
        <p className="text-xs text-slate-500">WhatsApp: {worker?.phone}</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo</label>
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Cidade</label>
        <input value={city} onChange={(e) => setCity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Valor da Diária (R$)</label>
        <input type="number" value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Chave PIX</label>
        <input value={pixKey} onChange={(e) => setPixKey(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} />
        Estou disponível para novos serviços
      </label>

      <label className="flex items-start gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
        <input
          type="checkbox"
          checked={isMarketplaceVisible}
          onChange={(e) => setIsMarketplaceVisible(e.target.checked)}
          className="mt-0.5"
        />
        <div>
          <span className="font-bold text-slate-900 flex items-center gap-1">
            {isMarketplaceVisible ? <Globe className="w-3.5 h-3.5 text-emerald-600" /> : <Lock className="w-3.5 h-3.5 text-slate-600" />}
            Aparecer para outras empresas do SaaS
          </span>
          <p className="text-slate-500 mt-0.5">
            Se desmarcar, seu perfil fica privado e visível apenas para as empresas onde você já trabalha.
          </p>
        </div>
      </label>

      {saved && <p className="text-xs font-bold text-emerald-700">Perfil atualizado!</p>}
      <button type="submit" className="w-full bg-amber-500 text-slate-950 font-bold py-2.5 rounded-xl text-sm">
        Salvar Perfil
      </button>
    </form>
  );
}
