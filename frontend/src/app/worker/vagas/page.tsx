"use client";

import { useEffect, useState } from "react";
import { Check, X, MessageCircle, CheckCircle2, Ban } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { ChatMessage, JobAssignment, JobOffer } from "@/types";

const ASSIGNMENT_BADGE: Record<string, { label: string; cls: string }> = {
  IN_PROGRESS: { label: "Em Obra", cls: "bg-success-container text-on-success-container" },
  CONFIRMED: { label: "Confirmado", cls: "bg-surface-container text-on-surface" },
  COMPLETED: { label: "Concluído", cls: "bg-surface-container-high text-on-surface" },
  CANCELLED: { label: "Cancelado", cls: "bg-error-container text-on-error-container" },
  WAITLIST: { label: "Lista Espera", cls: "bg-warning-container text-on-warning-container" },
};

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
    <div className="flex flex-col gap-4">
      {feedback && (
        <div
          className={`rounded-xl border border-outline-variant px-3.5 py-2.5 text-[13px] font-medium ${
            feedback.ok
              ? "bg-success-container text-on-success-container"
              : "bg-warning-container text-on-warning-container"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-medium text-on-surface-variant px-1">
          Novos Convites ({pendingOffers.length})
        </h2>
        {pendingOffers.length === 0 ? (
          <p className="text-[13px] text-on-surface-variant bg-surface-container-low rounded-[20px] border border-outline-variant p-4">
            Nenhum convite pendente no momento.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {pendingOffers.map((o) => (
              <article
                key={o.id}
                className="bg-surface-container-low rounded-[20px] border border-outline-variant p-4 flex flex-col gap-2.5"
              >
                <div>
                  <p className="font-semibold text-[15px] text-on-surface">{o.job_title}</p>
                  <p className="text-[13px] text-on-surface-variant tabular-nums mt-0.5">
                    {o.work_site_name} • Início: {o.start_date} •{" "}
                    <strong className="text-on-surface">R$ {o.pay_rate?.toFixed(2)}</strong>
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={() => respondOffer(o.id, true)}
                    className="bg-primary hover:opacity-95 text-on-primary font-medium text-[13px] py-2.5 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer transition"
                  >
                    <Check className="w-4 h-4" /> Aceitar
                  </button>
                  <button
                    onClick={() => respondOffer(o.id, false)}
                    className="bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface font-medium text-[13px] py-2.5 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" /> Recusar
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-medium text-on-surface-variant px-1">
          Meus Serviços Escalados ({assignments.length})
        </h2>
        <div className="flex flex-col gap-2.5">
          {assignments.map((a) => {
            const st = ASSIGNMENT_BADGE[a.status] ?? {
              label: a.status,
              cls: "bg-surface-container text-on-surface-variant",
            };
            return (
              <article
                key={a.id}
                className="bg-surface-container-low rounded-[20px] border border-outline-variant p-4 flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[14px] text-on-surface">{a.job_title}</p>
                    <p className="text-[12px] text-on-surface-variant">{a.work_site_name}</p>
                  </div>
                  <span className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full shrink-0 ${st.cls}`}>
                    {st.label}
                  </span>
                </div>
                <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
                  {a.start_date} a {a.end_date} • R$ {a.agreed_rate.toFixed(2)}
                  {a.day_before_confirmed_at && (
                    <span className="ml-2 text-success font-semibold">• Presença confirmada</span>
                  )}
                </p>

                {(a.status === "CONFIRMED" || a.status === "IN_PROGRESS") && (
                  <div className="flex gap-2">
                    {!a.day_before_confirmed_at && (
                      <button
                        onClick={() => confirmPresence(a.id)}
                        className="flex-1 text-[12px] font-medium bg-success-container text-on-success-container py-2 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirmar Presença
                      </button>
                    )}
                    <button
                      onClick={() => cancelPresence(a.id)}
                      className="flex-1 text-[12px] font-medium bg-error-container text-on-error-container py-2 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" /> Imprevisto
                    </button>
                  </div>
                )}

                <button
                  onClick={() => openChat(a)}
                  className="w-full text-[13px] font-medium bg-primary hover:opacity-95 text-on-primary py-2.5 rounded-[10px] flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <MessageCircle className="w-4 h-4" /> Falar com Empregador
                </button>
              </article>
            );
          })}
        </div>
      </section>

      {pastOffers.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[12px] font-medium text-on-surface-variant px-1">
            Histórico de Convites
          </h2>
          <div className="bg-surface-container-low rounded-[20px] border border-outline-variant divide-y divide-outline-variant px-4">
            {pastOffers.map((o) => (
              <div key={o.id} className="py-2.5 flex items-center justify-between text-[13px]">
                <span className="truncate pr-2 text-on-surface">{o.job_title}</span>
                <span className="text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant shrink-0">
                  {o.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {chatAssign && (
        <div className="fixed inset-0 z-50 bg-on-surface/35 flex items-end sm:items-center justify-center">
          <div className="bg-surface-container-low border border-outline-variant w-full max-w-md rounded-t-[20px] sm:rounded-[20px] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-outline-variant pb-2.5">
              <p className="font-semibold text-[14px] text-on-surface">{chatAssign.work_site_name}</p>
              <button
                onClick={() => setChatAssign(null)}
                className="text-[12px] font-medium text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                Fechar
              </button>
            </div>
            <div className="h-56 overflow-y-auto space-y-2 bg-surface border border-outline-variant p-3 rounded-xl">
              {messages.length === 0 ? (
                <p className="text-[13px] text-center text-on-surface-variant mt-10">
                  Nenhuma mensagem ainda.
                </p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl text-[13px] max-w-[85%] ${
                      m.sender_role === "WORKER"
                        ? "ml-auto bg-primary text-on-primary"
                        : "bg-surface-container-low border border-outline-variant text-on-surface"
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
                className="flex-1 rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                className="bg-primary hover:opacity-95 text-on-primary font-medium px-4 py-2 rounded-[10px] text-[13px] cursor-pointer"
              >
                Enviar
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
