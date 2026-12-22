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
  const [availabilityDays, setAvailabilityDays] = useState<string[]>([
    "MON",
    "TUE",
    "WED",
    "THU",
    "FRI",
    "SAT",
  ]);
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

  const inputCls =
    "w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none";

  return (
    <form
      onSubmit={handleSave}
      className="flex flex-col gap-4 bg-surface-container-low rounded-[20px] border border-outline-variant p-5"
    >
      <div>
        <h2 className="text-[18px] font-semibold text-on-surface">Meu Cadastro Profissional</h2>
        <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
          WhatsApp: {worker?.phone}
        </p>
      </div>

      {error && (
        <p className="rounded-xl bg-error-container text-on-error-container border border-outline-variant px-3 py-2 text-[12px] font-medium">
          {error}
        </p>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-[13px] font-medium text-on-surface">Nome Completo</span>
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputCls} />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-on-surface">Minhas Funções</span>
        <div className="flex flex-wrap gap-1.5">
          {SPECIALTIES.map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => toggleSpec(sp)}
              className={`text-[11px] font-medium px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                specialties.includes(sp)
                  ? "bg-primary border-primary text-on-primary"
                  : "bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container"
              }`}
            >
              {sp}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-on-surface">Cidade</span>
          <input value={city} onChange={(e) => setCity(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-on-surface">Bairro</span>
          <input value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-on-surface">Diária (R$)</span>
          <input type="number" value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} className={`${inputCls} tabular-nums`} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-on-surface">Experiência (anos)</span>
          <input type="number" value={experienceYears} onChange={(e) => setExperienceYears(e.target.value)} className={`${inputCls} tabular-nums`} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-on-surface">Raio máx. (km)</span>
          <input type="number" value={maxDistanceKm} onChange={(e) => setMaxDistanceKm(e.target.value)} className={`${inputCls} tabular-nums`} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-on-surface">Chave PIX</span>
          <input value={pixKey} onChange={(e) => setPixKey(e.target.value)} className={inputCls} />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-on-surface">Dias Disponíveis</span>
        <div className="grid grid-cols-7 gap-1">
          {WEEK_DAYS.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => toggleDay(d.key)}
              className={`py-2 rounded-[10px] text-[10px] font-semibold border cursor-pointer transition-colors ${
                availabilityDays.includes(d.key)
                  ? "bg-primary border-primary text-on-primary"
                  : "bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 text-[13px] text-on-surface">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={hasOwnTools}
            onChange={(e) => setHasOwnTools(e.target.checked)}
            className="accent-primary w-4 h-4"
          />
          Possuo ferramentas próprias
        </label>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={isAvailable}
            onChange={(e) => setIsAvailable(e.target.checked)}
            className="accent-primary w-4 h-4"
          />
          Estou disponível para novos serviços
        </label>
      </div>

      <label className="flex items-start gap-2.5 bg-surface-container border border-outline-variant rounded-xl p-3.5 text-[12px] cursor-pointer">
        <input
          type="checkbox"
          checked={isMarketplaceVisible}
          onChange={(e) => setIsMarketplaceVisible(e.target.checked)}
          className="mt-0.5 accent-primary w-4 h-4"
        />
        <div>
          <span className="font-semibold text-on-surface flex items-center gap-1.5">
            {isMarketplaceVisible ? (
              <Globe className="w-3.5 h-3.5 text-success" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-on-surface-variant" />
            )}
            Aparecer para outras empresas do SaaS
          </span>
          <p className="text-on-surface-variant mt-0.5">
            Se desmarcar, seu perfil fica privado e visível apenas para as empresas onde você já trabalha.
          </p>
        </div>
      </label>

      {saved && (
        <p className="rounded-xl bg-success-container text-on-success-container border border-outline-variant px-3 py-2 text-[12px] font-medium">
          Perfil atualizado com sucesso!
        </p>
      )}
      <button
        type="submit"
        className="w-full bg-primary hover:opacity-95 text-on-primary font-medium py-3 rounded-[10px] text-[13px] cursor-pointer transition"
      >
        Salvar Perfil
      </button>
    </form>
  );
}
