"use client";

import { useEffect, useState } from "react";
import { Check, X, MessageCircle, CheckCircle2, Ban } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { ChatMessage, JobAssignment, JobOffer } from "@/types";

export default function WorkerVagasPage() {
  const [offers, setOffers] = useState<JobOffer[]>([]);
  const [assignments, setAssignments] = useState<JobAssignment[]>([]);
  const [chatAssign, setChatAssign] = useState<JobAssignment | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [msgText, setMsgText] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  async function load() {
    const [o, a] = await Promise.all([
      apiFetch<JobOffer[]>("/api/job-orders/worker/offers"),
      apiFetch<JobAssignment[]>("/api/assignments"),
    ]);
    setOffers(o);
    setAssignments(a);
  }

  useEffect(() => {
    Promise.all([
      apiFetch<JobOffer[]>("/api/job-orders/worker/offers"),
      apiFetch<JobAssignment[]>("/api/assignments"),
    ]).then(([o, a]) => {
      setOffers(o);
      setAssignments(a);
    });
  }, []);

  async function respondOffer(offerId: string, accept: boolean) {
    setFeedback(null);
    try {
      const res = await apiFetch<{ status: string; message?: string }>(
        `/api/job-orders/worker/offers/${offerId}/${accept ? "accept" : "decline"}`,
        { method: "POST" }
      );
      setFeedback({
        ok: accept && res.status === "ACCEPTED",
        msg: res.message || (accept ? `Status: ${res.status}` : "Convite recusado."),
      });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao responder oferta" });
    }
  }

  async function confirmPresence(assignId: string) {
    setFeedback(null);
    try {
      await apiFetch(`/api/assignments/${assignId}/confirm-presence`, { method: "POST" });
      setFeedback({ ok: true, msg: "Presença confirmada! Bom trabalho." });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao confirmar presença" });
    }
  }

  async function cancelPresence(assignId: string) {
    setFeedback(null);
    try {
      await apiFetch(`/api/assignments/${assignId}/cancel?reason=Imprevisto+reportado+pelo+App`, {
        method: "POST",
      });
      setFeedback({ ok: true, msg: "Cancelamento registrado e gestor avisado." });
      await load();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao cancelar" });
    }
  }

  async function openChat(a: JobAssignment) {
    setChatAssign(a);
    const msgs = await apiFetch<ChatMessage[]>(`/api/assignments/${a.id}/messages`);
    setMessages(msgs);
  }

  async function sendMsg(e: React.FormEvent) {
    e.preventDefault();
    if (!chatAssign || !msgText.trim()) return;
    await apiFetch(`/api/assignments/${chatAssign.id}/messages`, {
      method: "POST",
      body: JSON.stringify({ content: msgText }),
    });
    setMsgText("");
    const msgs = await apiFetch<ChatMessage[]>(`/api/assignments/${chatAssign.id}/messages`);
    setMessages(msgs);
  }

  const pendingOffers = offers.filter((o) => o.status === "SENT");
  const pastOffers = offers.filter((o) => o.status !== "SENT");

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
            feedback.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-amber-50 border-amber-200 text-amber-900"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div>
        <h2 className="font-bold text-slate-900 mb-2">Novos Convites ({pendingOffers.length})</h2>
        {pendingOffers.length === 0 ? (
          <p className="text-xs text-slate-500 bg-white rounded-xl border border-slate-200 p-4">
            Nenhum convite pendente no momento.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingOffers.map((o) => (
              <div key={o.id} className="bg-white rounded-xl border border-amber-300 p-4 space-y-2 shadow-sm">
                <p className="font-bold text-slate-900">{o.job_title}</p>
                <p className="text-xs text-slate-600">
                  {o.work_site_name} • Início: {o.start_date} • <strong>R$ {o.pay_rate?.toFixed(2)}</strong>
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={() => respondOffer(o.id, true)}
                    className="bg-emerald-600 text-white font-bold text-xs py-2.5 rounded-lg flex items-center justify-center gap-1"
                  >
                    <Check className="w-4 h-4" /> Aceitar
                  </button>
                  <button
                    onClick={() => respondOffer(o.id, false)}
                    className="bg-slate-200 text-slate-800 font-bold text-xs py-2.5 rounded-lg flex items-center justify-center gap-1"
                  >
                    <X className="w-4 h-4" /> Recusar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="font-bold text-slate-900 mb-2">Meus Serviços Escalados ({assignments.length})</h2>
        <div className="space-y-3">
          {assignments.map((a) => (
            <div key={a.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-bold text-sm text-slate-900">{a.job_title}</p>
                  <p className="text-xs text-slate-500">{a.work_site_name}</p>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100">{a.status}</span>
              </div>
              <p className="text-xs text-slate-600">
                {a.start_date} a {a.end_date} • R$ {a.agreed_rate.toFixed(2)}
                {a.day_before_confirmed_at && (
                  <span className="ml-2 text-emerald-700 font-bold">• Presença confirmada ✓</span>
                )}
              </p>

              {(a.status === "CONFIRMED" || a.status === "IN_PROGRESS") && (
                <div className="flex gap-2">
                  {!a.day_before_confirmed_at && (
                    <button
                      onClick={() => confirmPresence(a.id)}
                      className="flex-1 text-xs font-bold bg-emerald-50 border border-emerald-200 text-emerald-700 py-2 rounded-lg flex items-center justify-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirmar Presença
                    </button>
                  )}
                  <button
                    onClick={() => cancelPresence(a.id)}
                    className="flex-1 text-xs font-bold bg-rose-50 border border-rose-200 text-rose-700 py-2 rounded-lg flex items-center justify-center gap-1"
                  >
                    <Ban className="w-3.5 h-3.5" /> Imprevisto
                  </button>
                </div>
              )}

              <button
                onClick={() => openChat(a)}
                className="w-full text-xs font-semibold bg-slate-900 text-white py-2 rounded-lg flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" /> Falar com Empregador pelo Sistema
              </button>
            </div>
          ))}
        </div>
      </div>

      {pastOffers.length > 0 && (
        <div>
          <h2 className="font-bold text-slate-700 text-xs uppercase mb-2">Histórico de Convites</h2>
          <div className="space-y-1.5">
            {pastOffers.map((o) => (
              <div key={o.id} className="bg-white rounded-lg border border-slate-200 px-3 py-2 flex items-center justify-between text-xs">
                <span className="truncate pr-2 text-slate-700">{o.job_title}</span>
                <span className="font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">{o.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {chatAssign && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center">
          <div className="bg-white w-full max-w-md rounded-t-2xl sm:rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <p className="font-bold text-sm">{chatAssign.work_site_name}</p>
              <button onClick={() => setChatAssign(null)} className="text-xs font-semibold text-slate-500">
                Fechar
              </button>
            </div>
            <div className="h-56 overflow-y-auto space-y-2 bg-slate-50 p-2.5 rounded-lg">
              {messages.length === 0 ? (
                <p className="text-xs text-center text-slate-400 mt-10">Nenhuma mensagem ainda.</p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2 rounded-lg text-xs max-w-[85%] ${
                      m.sender_role === "WORKER"
                        ? "ml-auto bg-emerald-600 text-white"
                        : "bg-white border border-slate-200 text-slate-800"
                    }`}
                  >
                    {m.content}
                  </div>
                ))
              )}
            </div>
            <form onSubmit={sendMsg} className="flex gap-2">
              <input
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="Escreva sua mensagem..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="bg-amber-500 text-slate-950 font-bold px-4 py-2 rounded-lg text-xs">
                Enviar
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
