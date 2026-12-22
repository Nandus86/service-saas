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
    <div className="flex flex-col gap-4">
      <section className="grid grid-cols-2 gap-3">
        <article className="bg-surface-container-low border border-outline-variant rounded-2xl p-4">
          <p className="text-[12px] font-medium text-on-surface-variant">A Receber</p>
          <p className="text-[22px] font-semibold text-on-surface mt-1 tabular-nums">
            R$ {totalOpen.toFixed(2)}
          </p>
        </article>
        <article className="bg-success-container border border-outline-variant rounded-2xl p-4">
          <p className="text-[12px] font-medium text-on-success-container">Já Recebido</p>
          <p className="text-[22px] font-semibold text-on-success-container mt-1 tabular-nums">
            R$ {totalPaid.toFixed(2)}
          </p>
        </article>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-medium text-on-surface-variant px-1">
          Histórico de Diárias
        </h2>
        {summaries.length === 0 ? (
          <p className="text-[13px] text-on-surface-variant bg-surface-container-low rounded-[20px] border border-outline-variant p-4">
            Nenhum dia trabalhado registrado ainda.
          </p>
        ) : (
          <div className="bg-surface-container-low rounded-[20px] border border-outline-variant divide-y divide-outline-variant">
            {summaries.map((s) => (
              <div key={s.id} className="p-4 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[14px] text-on-surface">{s.work_site_name}</p>
                  <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
                    {s.work_date} • {Math.floor(s.worked_minutes / 60)}h
                    {String(s.worked_minutes % 60).padStart(2, "0")} trabalhadas
                  </p>
                  {s.overtime_minutes > 0 && (
                    <span className="inline-block mt-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant text-on-surface tabular-nums">
                      +{Math.floor(s.overtime_minutes / 60)}h{String(s.overtime_minutes % 60).padStart(2, "0")} extras • R$ {s.overtime_amount.toFixed(2)}
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <p className="font-semibold text-[14px] text-on-surface tabular-nums">
                    R$ {s.total_amount.toFixed(2)}
                  </p>
                  <span
                    className={`inline-block mt-0.5 text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      s.payment_status === "PAID"
                        ? "bg-success-container text-on-success-container"
                        : "bg-warning-container text-on-warning-container"
                    }`}
                  >
                    {s.payment_status === "PAID" ? "Pago" : "Em aberto"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
