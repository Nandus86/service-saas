"use client";

import { useEffect, useState } from "react";
import { Check, X as XIcon, MapPin, Clock, RefreshCw, Image as ImageIcon } from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import type { JobAssignment, TimeEntry, WorkSite } from "@/types";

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
        msg: approved ? "Batida de ponto aprovada e fechamento recalculado!" : "Batida rejeitada e fechamento recalculado.",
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

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayEntries = entries.filter((e) => e.work_date === todayStr);
  const countPending = entries.filter((e) => e.validation_status === "PENDING_APPROVAL").length;
  const countCheckIn = todayEntries.filter((e) => e.entry_type === "CHECK_IN").length;
  const countBreak = todayEntries.filter((e) => e.entry_type === "BREAK_START").length;
  const countOut = todayEntries.filter((e) => e.entry_type === "CHECK_OUT").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Ponto Eletrônico &amp; Geofence</h1>
          <p className="text-sm text-slate-500">
            Confira registros de entrada, almoço e saída enviados via WhatsApp ou App PWA.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => load()}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold px-3 py-2 rounded-lg flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" /> Atualizar
          </button>
          <button
            onClick={() => setShowManual(!showManual)}
            className="bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold px-4 py-2 rounded-lg"
          >
            + Lançamento Manual
          </button>
        </div>
      </div>

      {/* Live summary bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-semibold uppercase text-slate-400">Entradas Hoje</p>
          <p className="text-xl font-bold text-emerald-700 mt-0.5">{countCheckIn}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-semibold uppercase text-slate-400">Em Almoço Hoje</p>
          <p className="text-xl font-bold text-blue-700 mt-0.5">{countBreak}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-semibold uppercase text-slate-400">Saídas Hoje</p>
          <p className="text-xl font-bold text-slate-800 mt-0.5">{countOut}</p>
        </div>
        <div className="bg-amber-50 rounded-xl border border-amber-200 p-3.5">
          <p className="text-[11px] font-semibold uppercase text-amber-800">Pendentes Aprovação</p>
          <p className="text-xl font-bold text-amber-900 mt-0.5">{countPending}</p>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-2.5 text-sm font-medium border ${
            feedback.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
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
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                statusFilter === f.k ? "bg-amber-500 text-slate-950" : "bg-white border border-slate-200 text-slate-600"
              }`}
            >
              {f.l}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">Todas obras</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          {(dateFilter || siteFilter || statusFilter) && (
            <button
              onClick={() => { setDateFilter(""); setSiteFilter(""); setStatusFilter(""); }}
              className="text-xs text-slate-500 hover:text-slate-800 px-2"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {showManual && (
        <form onSubmit={handleManual} className="bg-white rounded-xl border border-slate-200 p-5 grid sm:grid-cols-5 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Alocação / Trabalhador</label>
            <select value={manualAssignId} onChange={(e) => setManualAssignId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.worker_name} ({a.work_site_name})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Tipo</label>
            <select value={manualType} onChange={(e) => setManualType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="CHECK_IN">Entrada</option>
              <option value="BREAK_START">Saída Almoço</option>
              <option value="BREAK_END">Volta Almoço</option>
              <option value="CHECK_OUT">Saída</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Data e Hora</label>
            <input type="datetime-local" value={manualTime} onChange={(e) => setManualTime(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Observação</label>
            <input
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Motivo do ajuste"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-5 flex justify-end gap-2">
            <button type="button" onClick={() => setShowManual(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancelar
            </button>
            <button type="submit" className="bg-amber-500 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg">
              Registrar Batida Manual
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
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
          <tbody className="divide-y divide-slate-100">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                  Nenhum registro de ponto encontrado.
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-900">{e.worker_name}</td>
                  <td className="px-4 py-3 text-slate-600">{e.work_site_name}</td>
                  <td className="px-4 py-3 font-medium">{e.entry_type}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(e.recorded_at).toLocaleString("pt-BR")}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <span className="font-semibold">{e.source}</span>
                    {e.distance_meters !== null && (
                      <span className="ml-2 inline-flex items-center gap-0.5 text-slate-500">
                        <MapPin className="w-3 h-3" /> {Math.round(e.distance_meters)}m
                      </span>
                    )}
                    {e.validation_reason && (
                      <p className="text-[11px] text-slate-400 mt-0.5">{e.validation_reason}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                        e.validation_status === "VALIDATED" || e.validation_status === "APPROVED"
                          ? "bg-emerald-100 text-emerald-700"
                          : e.validation_status === "PENDING_APPROVAL"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {e.validation_status}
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
                          className="p-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg"
                          title="Ver selfie"
                        >
                          <ImageIcon className="w-4 h-4" />
                        </button>
                      )}
                      {e.validation_status === "PENDING_APPROVAL" && (
                        <>
                          <button
                            onClick={() => reviewEntry(e.id, true)}
                            className="p-1.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-700 rounded-lg"
                            title="Aprovar"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => reviewEntry(e.id, false)}
                            className="p-1.5 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg"
                            title="Rejeitar"
                          >
                            <XIcon className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Selfie Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div className="bg-white rounded-2xl p-3 max-w-sm w-full space-y-2" onClick={(ev) => ev.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewPhoto} alt="Selfie do ponto" className="w-full rounded-xl object-cover" />
            <button
              onClick={() => setPreviewPhoto(null)}
              className="w-full bg-slate-900 text-white py-2 rounded-lg text-xs font-semibold"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
