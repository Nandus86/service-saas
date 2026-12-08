"use client";

import { useEffect, useState } from "react";
import { Download, CheckCircle2 } from "lucide-react";
import { apiFetch, downloadFile } from "@/lib/api";
import type { WorkdaySummary } from "@/types";

export default function FinanceiroPage() {
  const [summaries, setSummaries] = useState<WorkdaySummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  async function load() {
    const data = await apiFetch<WorkdaySummary[]>("/api/finance/summaries");
    setSummaries(data);
  }

  useEffect(() => {
    apiFetch<WorkdaySummary[]>("/api/finance/summaries").then(setSummaries);
  }, []);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function markSelectedPaid() {
    if (selectedIds.length === 0) return;
    await apiFetch("/api/finance/mark-paid", {
      method: "POST",
      body: JSON.stringify({ summary_ids: selectedIds, notify_whatsapp: true }),
    });
    setSelectedIds([]);
    await load();
  }

  const totalOpen = summaries
    .filter((s) => s.payment_status !== "PAID")
    .reduce((acc, s) => acc + s.total_amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Fechamento Financeiro &amp; Espelho de Ponto</h1>
          <p className="text-sm text-slate-500">
            Total em aberto: <strong className="text-slate-900">R$ {totalOpen.toFixed(2)}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => downloadFile("/api/finance/export/pdf", "espelho_ponto_servicesaas.pdf")}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold px-3 py-2 rounded-lg flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Exportar PDF
          </button>
          <button
            onClick={() => downloadFile("/api/finance/export/csv", "fechamento_ponto.csv")}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold px-3 py-2 rounded-lg flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Exportar CSV
          </button>
          <button
            onClick={markSelectedPaid}
            disabled={selectedIds.length === 0}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold px-4 py-2 rounded-lg flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" /> Marcar Pago ({selectedIds.length})
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Sel.</th>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Trabalhador / PIX</th>
              <th className="px-4 py-3">Obra</th>
              <th className="px-4 py-3">Horas</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {summaries.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  {s.payment_status !== "PAID" && (
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(s.id)}
                      onChange={() => toggleSelect(s.id)}
                    />
                  )}
                </td>
                <td className="px-4 py-3 font-medium">{s.work_date}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-900">{s.worker_name}</p>
                  <p className="text-xs text-slate-500">PIX: {s.worker_pix || "Não informado"}</p>
                </td>
                <td className="px-4 py-3 text-slate-600">{s.work_site_name}</td>
                <td className="px-4 py-3 text-slate-600">
                  {Math.floor(s.worked_minutes / 60)}h{String(s.worked_minutes % 60).padStart(2, "0")}
                </td>
                <td className="px-4 py-3 font-bold text-slate-900">R$ {s.total_amount.toFixed(2)}</td>
                <td className="px-4 py-3">
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                      s.payment_status === "PAID"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {s.payment_status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
