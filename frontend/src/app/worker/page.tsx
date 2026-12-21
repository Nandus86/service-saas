"use client";

import { useEffect, useState } from "react";
import {
  MapPin,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Fingerprint,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { JobAssignment, TimeEntry } from "@/types";

const ENTRY_LABELS: Record<string, string> = {
  CHECK_IN: "Entrada",
  BREAK_START: "Saída Almoço",
  BREAK_END: "Volta Almoço",
  CHECK_OUT: "Saída",
};

const VALIDATION_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  VALIDATED: { label: "Validado", cls: "bg-success-container text-on-success-container" },
  APPROVED: { label: "Aprovado", cls: "bg-success-container text-on-success-container" },
  PENDING_APPROVAL: { label: "Pendente", cls: "bg-warning-container text-on-warning-container" },
  REJECTED: { label: "Recusado", cls: "bg-error-container text-on-error-container" },
};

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
    isDone: boolean;
  } {
    if (!activeAssign) return { type: "CHECK_IN", label: "Bater Entrada", isDone: false };
    const todayTypes = assignEntries.map((e) => e.entry_type);
    if (!todayTypes.includes("CHECK_IN")) {
      return { type: "CHECK_IN", label: "Bater Entrada", isDone: false };
    }
    if (!todayTypes.includes("BREAK_START")) {
      return { type: "BREAK_START", label: "Saída para Almoço", isDone: false };
    }
    if (!todayTypes.includes("BREAK_END")) {
      return { type: "BREAK_END", label: "Volta do Almoço", isDone: false };
    }
    if (!todayTypes.includes("CHECK_OUT")) {
      return { type: "CHECK_OUT", label: "Bater Saída", isDone: false };
    }
    return { type: "DONE", label: "Expediente Concluído", isDone: true };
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
            ? `GPS dentro do raio da obra (${Math.round(entry.distance_meters ?? 0)}m${
                activeAssign.geofence_radius_meters
                  ? ` / máx ${activeAssign.geofence_radius_meters}m`
                  : ""
              })`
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
    <div className="flex flex-col gap-3">
      {!activeAssign ? (
        <section className="bg-surface-container-low rounded-[20px] border border-outline-variant p-6 text-center flex flex-col items-center gap-2">
          <Clock className="w-9 h-9 text-on-surface-variant" />
          <h2 className="text-[18px] font-semibold text-on-surface">Nenhuma obra ativa agora</h2>
          <p className="text-[14px] text-on-surface-variant">
            Confira a aba <strong>Vagas</strong> para aceitar serviços disponíveis.
          </p>
        </section>
      ) : (
        <>
          {assignments.length > 1 && (
            <select
              value={activeAssign.id}
              onChange={(e) => setSelectedAssignId(e.target.value)}
              className="w-full rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-2.5 text-[13px] font-medium text-on-surface focus:border-primary focus:outline-none"
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.work_site_name} — {a.job_title}
                </option>
              ))}
            </select>
          )}

          {/* Obra de Hoje Soft Card */}
          <section className="bg-surface-container-low border border-outline-variant rounded-2xl p-5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded bg-surface-container text-on-surface text-[12px] font-medium">
                Obra de Hoje
              </span>
              {activeAssign.start_time && activeAssign.end_time && (
                <span className="inline-flex items-center gap-1 text-on-surface-variant text-[12px] font-medium tabular-nums">
                  <Clock className="w-4 h-4" />
                  {activeAssign.start_time.slice(0, 5)} – {activeAssign.end_time.slice(0, 5)}
                </span>
              )}
            </div>
            <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
              {activeAssign.work_site_name}
            </h1>
            {activeAssign.work_site_address && (
              <p className="text-[14px] text-on-surface-variant flex items-center gap-1.5">
                <MapPin className="w-4 h-4 shrink-0" />
                {activeAssign.work_site_address}
              </p>
            )}
            <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
              {activeAssign.job_title} • R${" "}
              {activeAssign.agreed_rate.toLocaleString("pt-BR", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </p>
          </section>

          {/* Primary Punch Card */}
          <section className="bg-surface-container-low border border-outline-variant rounded-[20px] p-5 flex flex-col gap-4">
            <label className="flex items-center justify-center gap-2 border border-dashed border-outline rounded-xl py-3 px-4 bg-surface cursor-pointer hover:bg-surface-container transition-colors">
              <Camera className="w-5 h-5 text-on-surface-variant" />
              <span className="text-[13px] font-medium text-on-surface">
                {photoBase64 ? "Selfie anexada (trocar)" : "Tirar Selfie na Obra (Opcional)"}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="user"
                onChange={handleSelfieChange}
                className="hidden"
              />
            </label>

            <label className="flex items-center justify-between gap-2 bg-surface-container border border-outline-variant rounded-xl px-3.5 py-2.5 cursor-pointer">
              <span className="text-[12px] font-medium text-on-surface-variant">
                Simular GPS na obra (teste remoto)
              </span>
              <input
                type="checkbox"
                checked={useSiteGpsDemo}
                onChange={(e) => setUseSiteGpsDemo(e.target.checked)}
                className="rounded border-outline accent-primary w-4 h-4"
              />
            </label>

            <button
              type="button"
              onClick={handlePunch}
              disabled={loadingPunch || next.isDone}
              className={`w-full py-5 px-5 rounded-xl flex items-center justify-center gap-2.5 text-[18px] font-semibold transition-transform active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed ${
                next.isDone
                  ? "bg-surface-container-high text-on-surface-variant border border-outline-variant"
                  : "bg-primary text-on-primary hover:opacity-95 disabled:opacity-60"
              }`}
            >
              <Fingerprint className="w-[22px] h-[22px]" />
              <span>{loadingPunch ? "Registrando GPS..." : next.label}</span>
            </button>

            {feedback && (
              <div
                className={`rounded-xl border border-outline-variant p-3 flex items-center gap-2 text-[12px] font-medium tabular-nums ${
                  feedback.ok
                    ? "bg-success-container text-on-success-container"
                    : "bg-warning-container text-on-warning-container"
                }`}
              >
                {feedback.ok ? (
                  <CheckCircle2 className="w-[18px] h-[18px] shrink-0" />
                ) : (
                  <AlertTriangle className="w-[18px] h-[18px] shrink-0" />
                )}
                <span>{feedback.msg}</span>
              </div>
            )}
          </section>

          {/* Marcações de Hoje */}
          <section className="bg-surface-container-low border border-outline-variant rounded-[20px] p-5 flex flex-col gap-2">
            <h2 className="text-[13px] font-medium text-on-surface-variant">Marcações de Hoje</h2>
            {assignEntries.length === 0 ? (
              <p className="text-[13px] text-on-surface-variant py-1">
                Nenhuma marcação registrada hoje.
              </p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {assignEntries.map((e) => {
                  const st = VALIDATION_STATUS_MAP[e.validation_status] ?? {
                    label: e.validation_status,
                    cls: "bg-surface-container text-on-surface-variant",
                  };
                  return (
                    <div
                      key={e.id}
                      className="flex items-center justify-between py-2.5 first:pt-1 last:pb-1"
                    >
                      <div>
                        <p className="text-[14px] font-semibold text-on-surface">
                          {ENTRY_LABELS[e.entry_type] || e.entry_type}
                        </p>
                        <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
                          {new Date(e.recorded_at).toLocaleTimeString("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {e.distance_meters != null
                            ? ` • ${Math.round(e.distance_meters)}m da obra`
                            : ""}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[12px] font-medium ${st.cls}`}
                      >
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
