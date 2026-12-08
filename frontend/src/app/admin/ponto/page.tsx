"use client";

import { useEffect, useState } from "react";
import { Check, X as XIcon, MapPin, Clock } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { JobAssignment, TimeEntry } from "@/types";

export default function PontoAdminPage() {
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [assignments, setAssignments] = useState<JobAssignment[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");

  // Manual punch modal
  const [showManual, setShowManual] = useState(false);
  const [manualAssignId, setManualAssignId] = useState("");
  const [manualType, setManualType] = useState("CHECK_IN");
  const [manualTime, setManualTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [manualNotes] = useState("");

  async function load(filter = statusFilter) {
    const qs = filter ? `?validation_status=${filter}` : "";
    const [e, a] = await Promise.all([
      apiFetch<TimeEntry[]>(`/api/timekeeping/entries${qs}`),
      apiFetch<JobAssignment[]>("/api/assignments"),
    ]);
    setEntries(e);
    setAssignments(a);
    if (!manualAssignId && a.length > 0) setManualAssignId(a[0].id);
  }

  useEffect(() => {
    const qs = statusFilter ? `?validation_status=${statusFilter}` : "";
    Promise.all([
      apiFetch<TimeEntry[]>(`/api/timekeeping/entries${qs}`),
      apiFetch<JobAssignment[]>("/api/assignments"),
    ]).then(([e, a]) => {
      setEntries(e);
      setAssignments(a);
      setManualAssignId((prev) => prev || (a[0]?.id ?? ""));
    });
  }, [statusFilter]);

  async function reviewEntry(entryId: string, approved: boolean) {
    await apiFetch(`/api/timekeeping/entries/${entryId}/review`, {
      method: "PATCH",
      body: JSON.stringify({
        approved,
        notes: approved ? "Aprovado pelo gestor" : "Rejeitado pelo gestor",
      }),
    });
    await load(statusFilter);
  }

  async function handleManual(e: React.FormEvent) {
    e.preventDefault();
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
    await load(statusFilter);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Ponto Eletrônico &amp; Geofence</h1>
          <p className="text-sm text-slate-500">
            Confira registros de entrada, almoço e saída enviados via WhatsApp ou App PWA.
          </p>
        </div>
        <button
          onClick={() => setShowManual(!showManual)}
          className="bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold px-4 py-2 rounded-lg"
        >
          + Lançamento Manual
        </button>
      </div>

      <div className="flex gap-2">
        {[
          { k: "", l: "Todos" },
          { k: "PENDING_APPROVAL", l: "Pendentes de Aprovação" },
          { k: "VALIDATED", l: "Validados por GPS" },
          { k: "APPROVED", l: "Aprovados Manualmente" },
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

      {showManual && (
        <form onSubmit={handleManual} className="bg-white rounded-xl border border-slate-200 p-5 grid sm:grid-cols-4 gap-3 items-end">
          <div>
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
          <button type="submit" className="bg-amber-500 text-slate-950 font-semibold text-sm py-2 rounded-lg">
            Registrar
          </button>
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
            {entries.map((e) => (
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
                  {e.validation_status === "PENDING_APPROVAL" && (
                    <div className="inline-flex gap-1.5">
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
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
