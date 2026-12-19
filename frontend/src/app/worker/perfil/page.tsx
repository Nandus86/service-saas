"use client";

import { useEffect, useState } from "react";
import { Lock, Globe } from "lucide-react";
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

const WEEK_DAYS = [
  { key: "MON", label: "SEG" },
  { key: "TUE", label: "TER" },
  { key: "WED", label: "QUA" },
  { key: "THU", label: "QUI" },
  { key: "FRI", label: "SEX" },
  { key: "SAT", label: "SÁB" },
  { key: "SUN", label: "DOM" },
];

export default function WorkerPerfilPage() {
  const [worker, setWorker] = useState<Worker | null>(null);
  const [fullName, setFullName] = useState("");
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [experienceYears, setExperienceYears] = useState("1");
  const [hasOwnTools, setHasOwnTools] = useState(false);
  const [city, setCity] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [maxDistanceKm, setMaxDistanceKm] = useState("25");
  const [dailyRate, setDailyRate] = useState("150");
  const [pixKey, setPixKey] = useState("");
  const [availabilityDays, setAvailabilityDays] = useState<string[]>(["MON", "TUE", "WED", "THU", "FRI", "SAT"]);
  const [isAvailable, setIsAvailable] = useState(true);
  const [isMarketplaceVisible, setIsMarketplaceVisible] = useState(true);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Worker>("/api/workers/me").then((w) => {
      setWorker(w);
      setFullName(w.full_name);
      setSpecialties(w.specialties || []);
      setExperienceYears(String(w.experience_years || 1));
      setHasOwnTools(Boolean(w.has_own_tools));
      setCity(w.city || "");
      setNeighborhood(w.neighborhood || "");
      setMaxDistanceKm(String(w.max_distance_km || 25));
      setDailyRate(String(w.expected_daily_rate));
      setPixKey(w.pix_key || "");
      setAvailabilityDays(w.availability_days || ["MON", "TUE", "WED", "THU", "FRI", "SAT"]);
      setIsAvailable(w.is_available);
      setIsMarketplaceVisible(w.is_marketplace_visible);
    });
  }, []);

  function toggleSpec(sp: string) {
    setSpecialties((prev) => (prev.includes(sp) ? prev.filter((x) => x !== sp) : [...prev, sp]));
  }

  function toggleDay(day: string) {
    setAvailabilityDays((prev) =>
      prev.includes(day) ? prev.filter((x) => x !== day) : [...prev, day]
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setError(null);
    try {
      await apiFetch("/api/workers/me", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: fullName,
          specialties: specialties.length > 0 ? specialties : ["SERVENTE"],
          experience_years: parseInt(experienceYears, 10) || 1,
          has_own_tools: hasOwnTools,
          city,
          neighborhood: neighborhood || null,
          max_distance_km: parseFloat(maxDistanceKm) || 25,
          expected_daily_rate: parseFloat(dailyRate),
          pix_key: pixKey || null,
          availability_days: availabilityDays,
          is_available: isAvailable,
          is_marketplace_visible: isMarketplaceVisible,
        }),
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar perfil");
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-4 bg-white rounded-2xl border border-slate-200 p-4">
      <div>
        <h2 className="font-bold text-slate-900">Meu Cadastro Profissional</h2>
        <p className="text-xs text-slate-500">WhatsApp: {worker?.phone}</p>
      </div>

      {error && <p className="text-xs text-red-600 font-semibold">{error}</p>}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo</label>
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Minhas Funções</label>
        <div className="flex flex-wrap gap-1.5">
          {SPECIALTIES.map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => toggleSpec(sp)}
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                specialties.includes(sp)
                  ? "bg-amber-500 border-amber-500 text-slate-950"
                  : "bg-white border-slate-300 text-slate-600"
              }`}
            >
              {sp}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Cidade</label>
          <input value={city} onChange={(e) => setCity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Bairro</label>
          <input value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Diária (R$)</label>
          <input type="number" value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Experiência (anos)</label>
          <input type="number" value={experienceYears} onChange={(e) => setExperienceYears(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Raio máx. (km)</label>
          <input type="number" value={maxDistanceKm} onChange={(e) => setMaxDistanceKm(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Chave PIX</label>
          <input value={pixKey} onChange={(e) => setPixKey(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Dias Disponíveis</label>
        <div className="grid grid-cols-7 gap-1">
          {WEEK_DAYS.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => toggleDay(d.key)}
              className={`py-1.5 rounded-lg text-[10px] font-bold border ${
                availabilityDays.includes(d.key)
                  ? "bg-slate-900 border-slate-900 text-white"
                  : "bg-white border-slate-300 text-slate-500"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={hasOwnTools} onChange={(e) => setHasOwnTools(e.target.checked)} />
        Possuo ferramentas próprias
      </label>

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

      {saved && <p className="text-xs font-bold text-emerald-700">Perfil atualizado com sucesso!</p>}
      <button type="submit" className="w-full bg-amber-500 text-slate-950 font-bold py-2.5 rounded-xl text-sm">
        Salvar Perfil
      </button>
    </form>
  );
}
