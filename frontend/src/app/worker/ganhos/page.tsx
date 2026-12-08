"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { WorkdaySummary } from "@/types";

export default function WorkerGanhosPage() {
  const [summaries, setSummaries] = useState<WorkdaySummary[]>([]);

  useEffect(() => {
    apiFetch<WorkdaySummary[]>("/api/finance/summaries").then(setSummaries);
  }, []);

  const totalOpen = summaries
    .filter((s) => s.payment_status !== "PAID")
    .reduce((acc, s) => acc + s.total_amount, 0);
  const totalPaid = summaries
    .filter((s) => s.payment_status === "PAID")
    .reduce((acc, s) => acc + s.total_amount, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <p className="text-xs text-amber-800 font-semibold">A Receber</p>
          <p className="text-xl font-black text-slate-900 mt-1">R$ {totalOpen.toFixed(2)}</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
          <p className="text-xs text-emerald-800 font-semibold">Já Recebido</p>
          <p className="text-xl font-black text-slate-900 mt-1">R$ {totalPaid.toFixed(2)}</p>
        </div>
      </div>

      <h2 className="font-bold text-slate-900 text-sm">Histórico de Diárias</h2>
      {summaries.length === 0 ? (
        <p className="text-xs text-slate-500 bg-white rounded-xl border border-slate-200 p-4">
          Nenhum dia trabalhado registrado ainda.
        </p>
      ) : (
        <div className="space-y-2.5">
          {summaries.map((s) => (
            <div key={s.id} className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
              <div>
                <p className="font-bold text-sm text-slate-900">{s.work_site_name}</p>
                <p className="text-xs text-slate-500">
                  {s.work_date} • {Math.floor(s.worked_minutes / 60)}h{String(s.worked_minutes % 60).padStart(2, "0")} trabalhadas
                </p>
              </div>
              <div className="text-right">
                <p className="font-bold text-slate-900">R$ {s.total_amount.toFixed(2)}</p>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    s.payment_status === "PAID" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {s.payment_status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
