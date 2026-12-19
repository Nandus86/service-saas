"use client";

import { useEffect, useState } from "react";
import { MapPin, Camera, CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { JobAssignment, TimeEntry } from "@/types";

export default function WorkerPunchPage() {
  const [assignments, setAssignments] = useState<JobAssignment[]>([]);
  const [selectedAssignId, setSelectedAssignId] = useState<string>("");
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [useSiteGpsDemo, setUseSiteGpsDemo] = useState(false);
  const [loadingPunch, setLoadingPunch] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  async function load() {
    const today = new Date().toISOString().slice(0, 10);
    const [a, e] = await Promise.all([
      apiFetch<JobAssignment[]>("/api/assignments"),
      apiFetch<TimeEntry[]>(`/api/timekeeping/entries?work_date=${today}`),
    ]);
    const active = a.filter((x) => x.status === "CONFIRMED" || x.status === "IN_PROGRESS");
    setAssignments(active);
    setSelectedAssignId((prev) =>
      prev && active.some((x) => x.id === prev) ? prev : (active[0]?.id ?? "")
    );
    setEntries(e);
  }

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    Promise.all([
      apiFetch<JobAssignment[]>("/api/assignments"),
      apiFetch<TimeEntry[]>(`/api/timekeeping/entries?work_date=${today}`),
    ]).then(([a, e]) => {
      const active = a.filter((x) => x.status === "CONFIRMED" || x.status === "IN_PROGRESS");
      setAssignments(active);
      setSelectedAssignId(active[0]?.id ?? "");
      setEntries(e);
    });
  }, []);

  const activeAssign = assignments.find((x) => x.id === selectedAssignId) ?? assignments[0] ?? null;
  const assignEntries = activeAssign ? entries.filter((e) => e.assignment_id === activeAssign.id) : [];

  function determineNextPunch(): {
    type: TimeEntry["entry_type"] | "DONE";
    label: string;
    color: string;
  } {
    if (!activeAssign) return { type: "CHECK_IN", label: "BATER ENTRADA", color: "bg-emerald-600" };
    const todayTypes = assignEntries.map((e) => e.entry_type);
    if (!todayTypes.includes("CHECK_IN")) {
      return { type: "CHECK_IN", label: "BATER ENTRADA", color: "bg-emerald-600 hover:bg-emerald-700" };
    }
    if (!todayTypes.includes("BREAK_START")) {
      return {
        type: "BREAK_START",
        label: "SAÍDA PARA ALMOÇO",
        color: "bg-amber-500 hover:bg-amber-600 text-slate-950",
      };
    }
    if (!todayTypes.includes("BREAK_END")) {
      return { type: "BREAK_END", label: "VOLTA DO ALMOÇO", color: "bg-blue-600 hover:bg-blue-700" };
    }
    if (!todayTypes.includes("CHECK_OUT")) {
      return { type: "CHECK_OUT", label: "BATER SAÍDA", color: "bg-rose-600 hover:bg-rose-700" };
    }
    return { type: "DONE", label: "EXPEDIENTE CONCLUÍDO ✓", color: "bg-slate-400" };
  }

  function handleSelfieChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoBase64(String(reader.result));
    reader.readAsDataURL(file);
  }

  async function handlePunch() {
    if (!activeAssign) return;
    const next = determineNextPunch();
    if (next.type === "DONE") return;

    setLoadingPunch(true);
    setFeedback(null);

    const getCoords = (): Promise<{ lat: number | null; lon: number | null }> => {
      if (useSiteGpsDemo && activeAssign.work_site_latitude && activeAssign.work_site_longitude) {
        return Promise.resolve({
          lat: activeAssign.work_site_latitude,
          lon: activeAssign.work_site_longitude,
        });
      }
      return new Promise((resolve) => {
        if (!navigator.geolocation) return resolve({ lat: null, lon: null });
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
          () => resolve({ lat: null, lon: null }),
          { enableHighAccuracy: true, timeout: 6000 }
        );
      });
    };

    try {
      const coords = await getCoords();
      const entry = await apiFetch<TimeEntry>("/api/timekeeping/punch", {
        method: "POST",
        body: JSON.stringify({
          assignment_id: activeAssign.id,
          entry_type: next.type,
          latitude: coords.lat,
          longitude: coords.lon,
          photo_base64: photoBase64,
        }),
      });
      setPhotoBase64(null);
      setFeedback({
        ok: entry.validation_status === "VALIDATED",
        msg:
          entry.validation_status === "VALIDATED"
            ? `Ponto registrado e validado! (${Math.round(entry.distance_meters ?? 0)}m da obra)`
            : `Ponto registrado (${entry.validation_reason || "em análise pelo mestre"}).`,
      });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao bater ponto" });
    } finally {
      setLoadingPunch(false);
    }
  }

  const next = determineNextPunch();

  return (
    <div className="space-y-4">
      {!activeAssign ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
          <Clock className="w-10 h-10 text-slate-400 mx-auto" />
          <h2 className="font-bold text-slate-900">Nenhuma obra ativa agora</h2>
          <p className="text-xs text-slate-500">
            Confira a aba <strong>Vagas</strong> para aceitar serviços disponíveis.
          </p>
        </div>
      ) : (
        <>
          {assignments.length > 1 && (
            <select
              value={activeAssign.id}
              onChange={(e) => setSelectedAssignId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.work_site_name} — {a.job_title}
                </option>
              ))}
            </select>
          )}

          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1.5 shadow">
            <span className="text-[11px] font-bold uppercase bg-amber-500 text-slate-950 px-2 py-0.5 rounded">
              Obra de Hoje
            </span>
            <h2 className="font-bold text-lg">{activeAssign.work_site_name}</h2>
            <p className="text-xs text-slate-300 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              {activeAssign.work_site_address}
            </p>
            <p className="text-xs text-slate-300">
              {activeAssign.job_title} • {activeAssign.start_time?.slice(0, 5)} às {activeAssign.end_time?.slice(0, 5)}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-sm">
            <label className="flex items-center justify-center gap-2 border border-dashed border-slate-300 rounded-xl py-3 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50">
              <Camera className="w-4 h-4 text-amber-600" />
              {photoBase64 ? "Selfie anexada ✓ (trocar)" : "Tirar Selfie na Obra (Opcional)"}
              <input
                type="file"
                accept="image/*"
                capture="user"
                onChange={handleSelfieChange}
                className="hidden"
              />
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useSiteGpsDemo}
                onChange={(e) => setUseSiteGpsDemo(e.target.checked)}
              />
              <span>Simular GPS na obra (para teste remoto/desktop)</span>
            </label>

            <button
              onClick={handlePunch}
              disabled={loadingPunch || next.type === "DONE"}
              className={`w-full py-6 rounded-2xl font-black text-lg text-white shadow-lg transition active:scale-[0.98] disabled:opacity-60 ${next.color}`}
            >
              {loadingPunch ? "REGISTRANDO GPS..." : next.label}
            </button>

            {feedback && (
              <div
                className={`rounded-xl p-3 text-xs font-semibold flex items-center gap-2 ${
                  feedback.ok
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-amber-50 text-amber-900 border border-amber-200"
                }`}
              >
                {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                {feedback.msg}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-400">Marcações de Hoje</h3>
            {assignEntries.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhuma marcação registrada hoje.</p>
            ) : (
              assignEntries.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0">
                  <div>
                    <span className="font-bold text-slate-900">{e.entry_type}</span>
                    <span className="ml-2 text-slate-500">
                      {new Date(e.recorded_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <span
                    className={`font-semibold ${
                      e.validation_status === "VALIDATED" || e.validation_status === "APPROVED"
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {e.validation_status}
                  </span>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
