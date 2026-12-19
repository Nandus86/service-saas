"use client";

import { useEffect, useState } from "react";
import { Download, CheckCircle2, SlidersHorizontal, X } from "lucide-react";
import { apiFetch, downloadFile } from "@/lib/api";
import type { WorkSite, WorkdaySummary } from "@/types";

export default function FinanceiroPage() {
  const [summaries, setSummaries] = useState<WorkdaySummary[]>([]);
  const [sites, setSites] = useState<WorkSite[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [siteFilter, setSiteFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Adjustment modal
  const [adjusting, setAdjusting] = useState<WorkdaySummary | null>(null);
  const [bonusAmount, setBonusAmount] = useState("0");
  const [deductionAmount, setDeductionAmount] = useState("0");
  const [adjustNotes, setAdjustNotes] = useState("");

  function buildQuery() {
    const params = new URLSearchParams();
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);
    if (siteFilter) params.set("work_site_id", siteFilter);
    if (statusFilter) params.set("payment_status", statusFilter);
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }

  async function load() {
    const [data, s] = await Promise.all([
      apiFetch<WorkdaySummary[]>(`/api/finance/summaries${buildQuery()}`),
      apiFetch<WorkSite[]>("/api/work-sites"),
    ]);
    setSummaries(data);
    setSites(s);
  }

  useEffect(() => {
    const params = new URLSearchParams();
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);
    if (siteFilter) params.set("work_site_id", siteFilter);
    if (statusFilter) params.set("payment_status", statusFilter);
    const qs = params.toString();
    Promise.all([
      apiFetch<WorkdaySummary[]>(`/api/finance/summaries${qs ? `?${qs}` : ""}`),
      apiFetch<WorkSite[]>("/api/work-sites"),
    ]).then(([data, s]) => {
      setSummaries(data);
      setSites(s);
    });
  }, [startDate, endDate, siteFilter, statusFilter]);

  const openItems = summaries.filter((s) => s.payment_status !== "PAID");
  const allOpenSelected = openItems.length > 0 && openItems.every((i) => selectedIds.includes(i.id));

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAll() {
    if (allOpenSelected) setSelectedIds([]);
    else setSelectedIds(openItems.map((i) => i.id));
  }

  async function markSelectedPaid() {
    if (selectedIds.length === 0) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ updated_count: number }>("/api/finance/mark-paid", {
        method: "POST",
        body: JSON.stringify({ summary_ids: selectedIds, notify_whatsapp: true }),
      });
      setSelectedIds([]);
      setFeedback({
        ok: true,
        msg: `${res.updated_count} diária(s) marcada(s) como PAGA e comprovante enviado no WhatsApp!`,
      });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao dar baixa" });
    }
  }

  function openAdjust(s: WorkdaySummary) {
    setAdjusting(s);
    setBonusAmount(String(s.bonus_amount || 0));
    setDeductionAmount(String(s.deduction_amount || 0));
    setAdjustNotes(s.notes || "");
  }

  async function handleSaveAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjusting) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/finance/summaries/${adjusting.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          bonus_amount: parseFloat(bonusAmount) || 0,
          deduction_amount: parseFloat(deductionAmount) || 0,
          notes: adjustNotes || null,
        }),
      });
      setAdjusting(null);
      setFeedback({ ok: true, msg: "Ajuste salvo e total recalculado!" });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao ajustar valor" });
    }
  }

  async function handleExport(kind: "pdf" | "csv") {
    const params = new URLSearchParams();
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);
    const qs = params.toString() ? `?${params.toString()}` : "";
    try {
      await downloadFile(
        `/api/finance/export/${kind}${qs}`,
        kind === "pdf" ? "espelho_ponto_servicesaas.pdf" : "fechamento_ponto.csv"
      );
      setFeedback({ ok: true, msg: `Relatório ${kind.toUpperCase()} gerado e baixado!` });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao exportar" });
    }
  }

  const totalOpen = openItems.reduce((acc, s) => acc + s.total_amount, 0);
  const totalPaid = summaries
    .filter((s) => s.payment_status === "PAID")
    .reduce((acc, s) => acc + s.total_amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Fechamento Financeiro &amp; Espelho de Ponto</h1>
          <p className="text-sm text-slate-500">
            Em aberto: <strong className="text-amber-700">R$ {totalOpen.toFixed(2)}</strong> • Pago:{" "}
            <strong className="text-emerald-700">R$ {totalPaid.toFixed(2)}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleExport("pdf")}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold px-3 py-2 rounded-lg flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Exportar PDF
          </button>
          <button
            onClick={() => handleExport("csv")}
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
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Data Início</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Data Fim</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Obra</label>
          <select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="">Todas obras</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs">
            <option value="">Todos</option>
            <option value="OPEN">Em aberto</option>
            <option value="PAID">Pago</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">
                <input
                  type="checkbox"
                  checked={allOpenSelected}
                  onChange={toggleSelectAll}
                  title="Selecionar todos em aberto"
                />
              </th>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Trabalhador / PIX</th>
              <th className="px-4 py-3">Obra</th>
              <th className="px-4 py-3">Horas</th>
              <th className="px-4 py-3">Ajustes</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {summaries.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-500">
                  Nenhum fechamento encontrado.
                </td>
              </tr>
            ) : (
              summaries.map((s) => (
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
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {s.bonus_amount > 0 && <span className="text-emerald-700 font-semibold">+R$ {s.bonus_amount.toFixed(2)} </span>}
                    {s.deduction_amount > 0 && <span className="text-rose-700 font-semibold">-R$ {s.deduction_amount.toFixed(2)}</span>}
                    {s.bonus_amount === 0 && s.deduction_amount === 0 && "—"}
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
                  <td className="px-4 py-3 text-right">
                    {s.payment_status !== "PAID" && (
                      <button
                        onClick={() => openAdjust(s)}
                        className="text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" /> Ajustar
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Adjust Modal */}
      {adjusting && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveAdjust} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900">Ajustar Fechamento</h3>
                <p className="text-xs text-slate-500">
                  {adjusting.worker_name} • {adjusting.work_date}
                </p>
              </div>
              <button type="button" onClick={() => setAdjusting(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Bônus / Adicional (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={bonusAmount}
                  onChange={(e) => setBonusAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Desconto / Vale (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={deductionAmount}
                  onChange={(e) => setDeductionAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Observações</label>
              <input
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                placeholder="Ex: Vale-refeição ou bônus produtividade"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg">
              Novo Total Estimado:{" "}
              <strong>
                R${" "}
                {(
                  adjusting.base_amount +
                  adjusting.overtime_amount +
                  (parseFloat(bonusAmount) || 0) -
                  (parseFloat(deductionAmount) || 0)
                ).toFixed(2)}
              </strong>
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjusting(null)} className="px-4 py-2 text-sm text-slate-600">
                Cancelar
              </button>
              <button type="submit" className="bg-amber-500 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg">
                Salvar Ajuste
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
