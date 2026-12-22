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
  const [otHoursAdjust, setOtHoursAdjust] = useState("0");
  const [otMultAdjust, setOtMultAdjust] = useState("1.5");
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
    setOtHoursAdjust(String(((s.overtime_minutes || 0) / 60).toFixed(2).replace(/\.00$/, "")));
    setOtMultAdjust("1.5");
    setAdjustNotes(s.notes || "");
  }

  async function handleSaveAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjusting) return;
    setFeedback(null);
    const overtimeMinutes = Math.max(0, Math.round((parseFloat(otHoursAdjust.replace(",", ".")) || 0) * 60));
    try {
      await apiFetch(`/api/finance/summaries/${adjusting.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          bonus_amount: parseFloat(bonusAmount) || 0,
          deduction_amount: parseFloat(deductionAmount) || 0,
          overtime_minutes: overtimeMinutes,
          overtime_multiplier: parseFloat(otMultAdjust) || 1.5,
          notes: adjustNotes || null,
        }),
      });
      setAdjusting(null);
      setFeedback({ ok: true, msg: "Ajuste e horas extras salvos e total recalculado!" });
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
  const totalOtMin = summaries.reduce((acc, s) => acc + (s.overtime_minutes || 0), 0);
  const totalOtAmount = summaries.reduce((acc, s) => acc + (s.overtime_amount || 0), 0);

  const inputCls =
    "w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
            Fechamento Financeiro &amp; Espelho de Ponto
          </h1>
          <p className="text-[14px] text-on-surface-variant tabular-nums">
            Em aberto: <strong className="text-on-surface">R$ {totalOpen.toFixed(2)}</strong> • Pago:{" "}
            <strong className="text-success">R$ {totalPaid.toFixed(2)}</strong>
            {totalOtMin > 0 && (
              <>
                {" "}• Extras:{" "}
                <strong className="text-on-surface">
                  {Math.floor(totalOtMin / 60)}h{String(totalOtMin % 60).padStart(2, "0")} (R$ {totalOtAmount.toFixed(2)})
                </strong>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleExport("pdf")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-surface-container-low border border-outline-variant hover:bg-surface-container text-on-surface text-[13px] font-medium cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" /> Exportar PDF
          </button>
          <button
            onClick={() => handleExport("csv")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-surface-container-low border border-outline-variant hover:bg-surface-container text-on-surface text-[13px] font-medium cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" /> Exportar CSV
          </button>
          <button
            onClick={markSelectedPaid}
            disabled={selectedIds.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary hover:opacity-95 disabled:opacity-40 text-on-primary text-[13px] font-medium cursor-pointer disabled:cursor-not-allowed transition tabular-nums"
          >
            <CheckCircle2 className="w-4 h-4" /> Marcar Pago ({selectedIds.length})
          </button>
        </div>
      </header>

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
      <div className="bg-surface-container-low rounded-[20px] border border-outline-variant p-4 flex flex-wrap gap-3 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium text-on-surface-variant">Data Início</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-[10px] border border-outline-variant bg-surface px-3 py-1.5 text-[13px] text-on-surface tabular-nums focus:border-primary focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium text-on-surface-variant">Data Fim</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-[10px] border border-outline-variant bg-surface px-3 py-1.5 text-[13px] text-on-surface tabular-nums focus:border-primary focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium text-on-surface-variant">Obra</span>
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="rounded-[10px] border border-outline-variant bg-surface px-3 py-1.5 text-[13px] text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="">Todas obras</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium text-on-surface-variant">Status</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-[10px] border border-outline-variant bg-surface px-3 py-1.5 text-[13px] text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="">Todos</option>
            <option value="OPEN">Em aberto</option>
            <option value="PAID">Pago</option>
          </select>
        </label>
      </div>

      <div className="bg-surface-container-low rounded-[20px] border border-outline-variant overflow-x-auto">
        <table className="w-full text-[14px] text-left">
          <thead className="bg-surface-container text-[12px] font-medium text-on-surface-variant border-b border-outline-variant">
            <tr>
              <th className="px-4 py-3">
                <input
                  type="checkbox"
                  checked={allOpenSelected}
                  onChange={toggleSelectAll}
                  title="Selecionar todos em aberto"
                  className="accent-primary w-4 h-4"
                />
              </th>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Trabalhador / PIX</th>
              <th className="px-4 py-3">Obra</th>
              <th className="px-4 py-3">Horas</th>
              <th className="px-4 py-3">Horas Extras</th>
              <th className="px-4 py-3">Ajustes</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {summaries.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-[14px] text-on-surface-variant">
                  Nenhum fechamento encontrado.
                </td>
              </tr>
            ) : (
              summaries.map((s) => (
                <tr key={s.id} className="hover:bg-surface/60 transition-colors">
                  <td className="px-4 py-3">
                    {s.payment_status !== "PAID" && (
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(s.id)}
                        onChange={() => toggleSelect(s.id)}
                        className="accent-primary w-4 h-4"
                      />
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium text-on-surface tabular-nums">{s.work_date}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-on-surface">{s.worker_name}</p>
                    <p className="text-[12px] text-on-surface-variant">PIX: {s.worker_pix || "Não informado"}</p>
                  </td>
                  <td className="px-4 py-3 text-on-surface-variant">{s.work_site_name}</td>
                  <td className="px-4 py-3 text-on-surface-variant tabular-nums">
                    {Math.floor(s.worked_minutes / 60)}h{String(s.worked_minutes % 60).padStart(2, "0")}
                  </td>
                  <td className="px-4 py-3 text-[12px] text-on-surface-variant tabular-nums">
                    {(s.overtime_minutes || 0) > 0 ? (
                      <span className="font-medium text-on-surface">
                        {Math.floor(s.overtime_minutes / 60)}h{String(s.overtime_minutes % 60).padStart(2, "0")}{" "}
                        <span className="text-success">(+R$ {s.overtime_amount.toFixed(2)})</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-[12px] text-on-surface-variant tabular-nums">
                    {s.bonus_amount > 0 && (
                      <span className="text-success font-medium">+R$ {s.bonus_amount.toFixed(2)} </span>
                    )}
                    {s.deduction_amount > 0 && (
                      <span className="text-error font-medium">-R$ {s.deduction_amount.toFixed(2)}</span>
                    )}
                    {s.bonus_amount === 0 && s.deduction_amount === 0 && "—"}
                  </td>
                  <td className="px-4 py-3 font-semibold text-on-surface tabular-nums">
                    R$ {s.total_amount.toFixed(2)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full ${
                        s.payment_status === "PAID"
                          ? "bg-success-container text-on-success-container"
                          : "bg-warning-container text-on-warning-container"
                      }`}
                    >
                      {s.payment_status === "PAID" ? "Pago" : "Em aberto"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {s.payment_status !== "PAID" && (
                      <button
                        onClick={() => openAdjust(s)}
                        className="text-[12px] font-medium bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface px-2.5 py-1.5 rounded-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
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
        <div className="fixed inset-0 z-50 bg-on-surface/35 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAdjust}
            className="bg-surface-container-low border border-outline-variant rounded-[20px] max-w-md w-full p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <div>
                <h3 className="text-[16px] font-semibold text-on-surface">Ajustar Fechamento</h3>
                <p className="text-[12px] text-on-surface-variant tabular-nums">
                  {adjusting.worker_name} • {adjusting.work_date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjusting(null)}
                className="p-1 rounded-md text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Bônus / Adicional (R$)</span>
                <input
                  type="number"
                  step="0.01"
                  value={bonusAmount}
                  onChange={(e) => setBonusAmount(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Desconto / Vale (R$)</span>
                <input
                  type="number"
                  step="0.01"
                  value={deductionAmount}
                  onChange={(e) => setDeductionAmount(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Horas Extras (h)</span>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  max="12"
                  value={otHoursAdjust}
                  onChange={(e) => setOtHoursAdjust(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Adicional HE</span>
                <select value={otMultAdjust} onChange={(e) => setOtMultAdjust(e.target.value)} className={inputCls}>
                  <option value="1.5">1.5x (+50%)</option>
                  <option value="2.0">2.0x (+100%)</option>
                  <option value="1.0">1.0x (simples)</option>
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Observações</span>
              <input
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                placeholder="Ex: Vale-refeição ou bônus produtividade"
                className={inputCls}
              />
            </label>
            <p className="text-[13px] text-on-surface-variant bg-surface-container border border-outline-variant p-3 rounded-xl tabular-nums">
              Novo Total Estimado:{" "}
              <strong className="text-on-surface">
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
              <button
                type="button"
                onClick={() => setAdjusting(null)}
                className="px-4 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium cursor-pointer"
              >
                Salvar Ajuste
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
