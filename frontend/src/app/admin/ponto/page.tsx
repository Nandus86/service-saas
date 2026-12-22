"use client";

import { useEffect, useState } from "react";
import { Check, X as XIcon, MapPin, Clock, RefreshCw, Image as ImageIcon } from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import type { JobAssignment, TimeEntry, WorkSite } from "@/types";

const ENTRY_TYPE_LABEL: Record<string, string> = {
  CHECK_IN: "Entrada",
  BREAK_START: "Saída Almoço",
  BREAK_END: "Volta Almoço",
  CHECK_OUT: "Saída",
};

const VALIDATION_BADGE: Record<string, { label: string; cls: string }> = {
  VALIDATED: { label: "Validado GPS", cls: "bg-success-container text-on-success-container" },
  APPROVED: { label: "Aprovado", cls: "bg-success-container text-on-success-container" },
  PENDING_APPROVAL: { label: "Pendente", cls: "bg-warning-container text-on-warning-container" },
  REJECTED: { label: "Rejeitado", cls: "bg-error-container text-on-error-container" },
};

export default function PontoAdminPage() {
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [assignments, setAssignments] = useState<JobAssignment[]>([]);
  const [sites, setSites] = useState<WorkSite[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [siteFilter, setSiteFilter] = useState<string>("");
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  // Manual punch modal
  const [showManual, setShowManual] = useState(false);
  const [manualAssignId, setManualAssignId] = useState("");
  const [manualType, setManualType] = useState("CHECK_IN");
  const [manualTime, setManualTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [manualNotes, setManualNotes] = useState("");

  // Overtime modal
  const [showOvertime, setShowOvertime] = useState(false);
  const [otAssignId, setOtAssignId] = useState("");
  const [otDate, setOtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [otHours, setOtHours] = useState("1.5");
  const [otMultiplier, setOtMultiplier] = useState("1.5");
  const [otNotes, setOtNotes] = useState("");

  function buildUrl(st = statusFilter, dt = dateFilter, si = siteFilter) {
    const params = new URLSearchParams();
    if (st) params.set("validation_status", st);
    if (dt) params.set("work_date", dt);
    if (si) params.set("work_site_id", si);
    const qs = params.toString();
    return `/api/timekeeping/entries${qs ? `?${qs}` : ""}`;
  }

  async function load(st = statusFilter, dt = dateFilter, si = siteFilter) {
    const [e, a, s] = await Promise.all([
      apiFetch<TimeEntry[]>(buildUrl(st, dt, si)),
      apiFetch<JobAssignment[]>("/api/assignments"),
      apiFetch<WorkSite[]>("/api/work-sites"),
    ]);
    setEntries(e);
    setAssignments(a);
    setSites(s);
    setManualAssignId((prev) => prev || (a[0]?.id ?? ""));
    setOtAssignId((prev) => prev || (a[0]?.id ?? ""));
  }

  useEffect(() => {
    const params = new URLSearchParams();
    if (statusFilter) params.set("validation_status", statusFilter);
    if (dateFilter) params.set("work_date", dateFilter);
    if (siteFilter) params.set("work_site_id", siteFilter);
    const qs = params.toString();
    Promise.all([
      apiFetch<TimeEntry[]>(`/api/timekeeping/entries${qs ? `?${qs}` : ""}`),
      apiFetch<JobAssignment[]>("/api/assignments"),
      apiFetch<WorkSite[]>("/api/work-sites"),
    ]).then(([e, a, s]) => {
      setEntries(e);
      setAssignments(a);
      setSites(s);
      setManualAssignId((prev) => prev || (a[0]?.id ?? ""));
      setOtAssignId((prev) => prev || (a[0]?.id ?? ""));
    });
  }, [statusFilter, dateFilter, siteFilter]);

  async function reviewEntry(entryId: string, approved: boolean) {
    setFeedback(null);
    const note = approved ? "Aprovado pelo gestor/mestre" : "Rejeitado pelo gestor/mestre";
    try {
      await apiFetch(`/api/timekeeping/entries/${entryId}/review`, {
        method: "PATCH",
        body: JSON.stringify({ approved, notes: note }),
      });
      setFeedback({
        ok: true,
        msg: approved
          ? "Batida de ponto aprovada e fechamento recalculado!"
          : "Batida rejeitada e fechamento recalculado.",
      });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao revisar ponto" });
    }
  }

  async function handleManual(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch("/api/timekeeping/manual", {
        method: "POST",
        body: JSON.stringify({
          assignment_id: manualAssignId,
          entry_type: manualType,
          recorded_at: manualTime,
          notes: manualNotes || "Ajuste manual",
        }),
      });
      setShowManual(false);
      setManualNotes("");
      setFeedback({ ok: true, msg: "Lançamento manual registrado com sucesso!" });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao registrar ponto" });
    }
  }

  async function handleOvertime(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const mins = Math.round((parseFloat(otHours.replace(",", ".")) || 0) * 60);
    if (mins < 1 || mins > 720) {
      setFeedback({ ok: false, msg: "Informe entre 0.1 e 12 horas extras." });
      return;
    }
    try {
      const res = await apiFetch<{ overtime_minutes: number; overtime_amount: number; total_amount: number }>(
        "/api/timekeeping/overtime",
        {
          method: "POST",
          body: JSON.stringify({
            assignment_id: otAssignId,
            work_date: otDate,
            overtime_minutes: mins,
            overtime_multiplier: parseFloat(otMultiplier) || 1.5,
            notes: otNotes || null,
          }),
        }
      );
      setShowOvertime(false);
      setOtNotes("");
      setFeedback({
        ok: true,
        msg: `Hora extra contabilizada! (${Math.floor(res.overtime_minutes / 60)}h${String(res.overtime_minutes % 60).padStart(2, "0")} • +R$ ${res.overtime_amount.toFixed(2)} • Total do dia R$ ${res.total_amount.toFixed(2)})`,
      });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao registrar hora extra" });
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayEntries = entries.filter((e) => e.work_date === todayStr);
  const countPending = entries.filter((e) => e.validation_status === "PENDING_APPROVAL").length;
  const countCheckIn = todayEntries.filter((e) => e.entry_type === "CHECK_IN").length;
  const countBreak = todayEntries.filter((e) => e.entry_type === "BREAK_START").length;
  const countOut = todayEntries.filter((e) => e.entry_type === "CHECK_OUT").length;

  const inputCls =
    "w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
            Ponto Eletrônico &amp; Geofence
          </h1>
          <p className="text-[14px] text-on-surface-variant">
            Confira registros de entrada, almoço e saída enviados via WhatsApp ou App PWA.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => load()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-surface-container-low border border-outline-variant hover:bg-surface-container text-on-surface text-[13px] font-medium cursor-pointer transition-colors"
          >
            <RefreshCw className="w-4 h-4" /> Atualizar
          </button>
          <button
            onClick={() => { setShowOvertime(!showOvertime); setShowManual(false); }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-surface-container-low border border-outline-variant hover:bg-surface-container text-on-surface text-[13px] font-medium cursor-pointer transition-colors"
          >
            + Hora Extra
          </button>
          <button
            onClick={() => { setShowManual(!showManual); setShowOvertime(false); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary hover:opacity-95 text-on-primary text-[13px] font-medium cursor-pointer transition"
          >
            + Lançamento Manual
          </button>
        </div>
      </header>

      {/* Live summary bar */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <article className="bg-surface-container-low rounded-2xl border border-outline-variant p-4">
          <p className="text-[12px] font-medium text-on-surface-variant">Entradas Hoje</p>
          <p className="text-[24px] font-semibold text-on-surface mt-0.5 tabular-nums">{countCheckIn}</p>
        </article>
        <article className="bg-surface-container-low rounded-2xl border border-outline-variant p-4">
          <p className="text-[12px] font-medium text-on-surface-variant">Em Almoço Hoje</p>
          <p className="text-[24px] font-semibold text-on-surface mt-0.5 tabular-nums">{countBreak}</p>
        </article>
        <article className="bg-surface-container-low rounded-2xl border border-outline-variant p-4">
          <p className="text-[12px] font-medium text-on-surface-variant">Saídas Hoje</p>
          <p className="text-[24px] font-semibold text-on-surface mt-0.5 tabular-nums">{countOut}</p>
        </article>
        <article
          className={`rounded-2xl border border-outline-variant p-4 ${
            countPending > 0 ? "bg-warning-container text-on-warning-container" : "bg-surface-container-low"
          }`}
        >
          <p className={`text-[12px] font-medium ${countPending > 0 ? "" : "text-on-surface-variant"}`}>
            Pendentes Aprovação
          </p>
          <p className={`text-[24px] font-semibold mt-0.5 tabular-nums ${countPending > 0 ? "" : "text-on-surface"}`}>
            {countPending}
          </p>
        </article>
      </section>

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

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { k: "", l: "Todos" },
            { k: "PENDING_APPROVAL", l: "Pendentes" },
            { k: "VALIDATED", l: "Validados GPS" },
            { k: "APPROVED", l: "Aprovados Manual" },
            { k: "REJECTED", l: "Rejeitados" },
          ].map((f) => (
            <button
              key={f.k}
              onClick={() => setStatusFilter(f.k)}
              className={`px-3 py-1.5 rounded-[10px] text-[13px] font-medium cursor-pointer transition-colors ${
                statusFilter === f.k
                  ? "bg-primary text-on-primary"
                  : "bg-surface-container-low border border-outline-variant text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
              }`}
            >
              {f.l}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-1.5 text-[13px] text-on-surface tabular-nums focus:border-primary focus:outline-none"
          />
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-1.5 text-[13px] text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="">Todas obras</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {(dateFilter || siteFilter || statusFilter) && (
            <button
              onClick={() => {
                setDateFilter("");
                setSiteFilter("");
                setStatusFilter("");
              }}
              className="text-[12px] font-medium text-on-surface-variant hover:text-on-surface px-2 cursor-pointer"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {showOvertime && (
        <form
          onSubmit={handleOvertime}
          className="bg-surface-container-low rounded-[20px] border border-outline-variant p-5 grid sm:grid-cols-5 gap-3 items-end"
        >
          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Alocação / Trabalhador</span>
            <select value={otAssignId} onChange={(e) => setOtAssignId(e.target.value)} className={inputCls}>
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.worker_name} ({a.work_site_name})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Data</span>
            <input type="date" value={otDate} onChange={(e) => setOtDate(e.target.value)} className={`${inputCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Horas Extras</span>
            <input
              type="number"
              step="0.25"
              min="0.25"
              max="12"
              value={otHours}
              onChange={(e) => setOtHours(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Adicional</span>
            <select value={otMultiplier} onChange={(e) => setOtMultiplier(e.target.value)} className={inputCls}>
              <option value="1.5">1.5x (+50%)</option>
              <option value="2.0">2.0x (+100%)</option>
              <option value="1.0">1.0x (simples)</option>
            </select>
          </label>
          <label className="sm:col-span-4 flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Motivo / Observação</span>
            <input
              value={otNotes}
              onChange={(e) => setOtNotes(e.target.value)}
              placeholder="Ex: Finalização da concretagem"
              className={inputCls}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowOvertime(false)}
              className="px-3.5 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface text-[13px] font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-[10px] bg-primary text-on-primary text-[13px] font-medium cursor-pointer"
            >
              Salvar
            </button>
          </div>
        </form>
      )}

      {showManual && (
        <form
          onSubmit={handleManual}
          className="bg-surface-container-low rounded-[20px] border border-outline-variant p-5 grid sm:grid-cols-5 gap-3 items-end"
        >
          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Alocação / Trabalhador</span>
            <select value={manualAssignId} onChange={(e) => setManualAssignId(e.target.value)} className={inputCls}>
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.worker_name} ({a.work_site_name})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Tipo</span>
            <select value={manualType} onChange={(e) => setManualType(e.target.value)} className={inputCls}>
              <option value="CHECK_IN">Entrada</option>
              <option value="BREAK_START">Saída Almoço</option>
              <option value="BREAK_END">Volta Almoço</option>
              <option value="CHECK_OUT">Saída</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Data e Hora</span>
            <input type="datetime-local" value={manualTime} onChange={(e) => setManualTime(e.target.value)} className={`${inputCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Observação</span>
            <input
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Motivo do ajuste"
              className={inputCls}
            />
          </label>
          <div className="sm:col-span-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowManual(false)}
              className="px-4 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium cursor-pointer"
            >
              Registrar Batida Manual
            </button>
          </div>
        </form>
      )}

      <div className="bg-surface-container-low rounded-[20px] border border-outline-variant overflow-x-auto">
        <table className="w-full text-[14px] text-left">
          <thead className="bg-surface-container text-[12px] font-medium text-on-surface-variant border-b border-outline-variant">
            <tr>
              <th className="px-4 py-3">Trabalhador</th>
              <th className="px-4 py-3">Obra</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Horário</th>
              <th className="px-4 py-3">Canal / Distância</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-[14px] text-on-surface-variant">
                  Nenhum registro de ponto encontrado.
                </td>
              </tr>
            ) : (
              entries.map((e) => {
                const st = VALIDATION_BADGE[e.validation_status] ?? {
                  label: e.validation_status,
                  cls: "bg-surface-container text-on-surface-variant",
                };
                return (
                  <tr key={e.id} className="hover:bg-surface/60 transition-colors">
                    <td className="px-4 py-3 font-semibold text-on-surface">{e.worker_name}</td>
                    <td className="px-4 py-3 text-on-surface-variant">{e.work_site_name}</td>
                    <td className="px-4 py-3 font-medium text-on-surface">
                      {ENTRY_TYPE_LABEL[e.entry_type] || e.entry_type}
                    </td>
                    <td className="px-4 py-3 text-on-surface-variant tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(e.recorded_at).toLocaleString("pt-BR")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-on-surface-variant tabular-nums">
                      <span className="font-medium text-on-surface">{e.source}</span>
                      {e.distance_meters !== null && (
                        <span className="ml-2 inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3" /> {Math.round(e.distance_meters)}m
                        </span>
                      )}
                      {e.validation_reason && (
                        <p className="text-[11px] text-on-surface-variant mt-0.5">{e.validation_reason}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full whitespace-nowrap ${st.cls}`}>
                        {st.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5 items-center">
                        {e.photo_url && (
                          <button
                            onClick={() =>
                              setPreviewPhoto(
                                e.photo_url!.startsWith("http") ? e.photo_url! : `${API_BASE}${e.photo_url}`
                              )
                            }
                            className="p-1.5 bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface rounded-[10px] cursor-pointer"
                            title="Ver selfie"
                          >
                            <ImageIcon className="w-4 h-4" />
                          </button>
                        )}
                        {e.validation_status === "PENDING_APPROVAL" && (
                          <>
                            <button
                              onClick={() => reviewEntry(e.id, true)}
                              className="p-1.5 bg-success-container hover:opacity-90 text-on-success-container rounded-[10px] cursor-pointer"
                              title="Aprovar"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => reviewEntry(e.id, false)}
                              className="p-1.5 bg-error-container hover:opacity-90 text-on-error-container rounded-[10px] cursor-pointer"
                              title="Rejeitar"
                            >
                              <XIcon className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Selfie Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/50 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-surface-container-low border border-outline-variant rounded-[20px] p-3.5 max-w-sm w-full flex flex-col gap-3"
            onClick={(ev) => ev.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewPhoto} alt="Selfie do ponto" className="w-full rounded-xl object-cover" />
            <button
              onClick={() => setPreviewPhoto(null)}
              className="w-full bg-primary text-on-primary py-2 rounded-[10px] text-[13px] font-medium cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
