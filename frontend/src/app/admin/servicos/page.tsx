"use client";

import { useEffect, useState } from "react";
import {
  Plus,
  Send,
  Users,
  MessageCircle,
  X,
  CheckCircle2,
  Ban,
  Star,
  RefreshCw,
} from "lucide-react";
import { apiFetch, getStoredUser } from "@/lib/api";
import type { ChatMessage, JobAssignment, JobOffer, JobOrder, Review, WorkSite } from "@/types";

interface CandidatePreview {
  worker_id: string;
  full_name: string;
  phone: string;
  specialties: string[];
  rating_avg: number;
  punctuality_score: number;
  distance_km: number | null;
  match_score: number;
  is_internal_team: boolean;
  expected_daily_rate: number;
}

interface MatchingDiagnostics {
  eligible: number;
  already_offered: number;
  busy_dates: number;
  wrong_specialty: number;
  too_far: number;
  unavailable: number;
  site_city: string | null;
  max_distance_km: number;
}

const JOB_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  OPEN: { label: "Aberto", cls: "bg-surface-container text-on-surface" },
  DISPATCHING: { label: "Disparando", cls: "bg-warning-container text-on-warning-container" },
  FILLED: { label: "Preenchido", cls: "bg-success-container text-on-success-container" },
  IN_PROGRESS: { label: "Em Obra", cls: "bg-success-container text-on-success-container" },
  COMPLETED: { label: "Concluído", cls: "bg-surface-container-high text-on-surface" },
  CANCELLED: { label: "Cancelado", cls: "bg-error-container text-on-error-container" },
};

const ASSIGNMENT_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  IN_PROGRESS: { label: "Em Obra", cls: "text-success" },
  CONFIRMED: { label: "Confirmado", cls: "text-on-surface" },
  COMPLETED: { label: "Concluído", cls: "text-on-surface-variant" },
  CANCELLED: { label: "Cancelado", cls: "text-error" },
  WAITLIST: { label: "Lista Espera", cls: "text-warning" },
};

export default function ServicosPage() {
  const [jobs, setJobs] = useState<JobOrder[]>([]);
  const [sites, setSites] = useState<WorkSite[]>([]);
  const [assignments, setAssignments] = useState<JobAssignment[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [jobStatusFilter, setJobStatusFilter] = useState<string>("ALL");
  const [showForm, setShowForm] = useState(false);
  const [isSupervisor, setIsSupervisor] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Create form
  const [workSiteId, setWorkSiteId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [specialty, setSpecialty] = useState("PEDREIRO");
  const [vacancies, setVacancies] = useState("1");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState("07:00");
  const [endTime, setEndTime] = useState("17:00");
  const [payModel, setPayModel] = useState("DAILY");
  const [payRate, setPayRate] = useState("200");
  const [maxDistanceKm, setMaxDistanceKm] = useState("30");
  const [includeMarketplace, setIncludeMarketplace] = useState(true);
  const [autoDispatch, setAutoDispatch] = useState(true);
  const [providesLunch, setProvidesLunch] = useState(true);
  const [providesTransport, setProvidesTransport] = useState(true);
  const [saving, setSaving] = useState(false);

  // Matching modal state
  const [selectedJob, setSelectedJob] = useState<JobOrder | null>(null);
  const [candidates, setCandidates] = useState<CandidatePreview[]>([]);
  const [offers, setOffers] = useState<JobOffer[]>([]);
  const [diagnostics, setDiagnostics] = useState<MatchingDiagnostics | null>(null);

  // Mediated chat modal
  const [chatAssignment, setChatAssignment] = useState<JobAssignment | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");

  // Review modal (Uber-style)
  const [reviewAssign, setReviewAssign] = useState<JobAssignment | null>(null);
  const [rating, setRating] = useState(5);
  const [behaviorRating, setBehaviorRating] = useState(5);
  const [punctualityRating, setPunctualityRating] = useState(5);
  const [reviewTags, setReviewTags] = useState<string[]>([]);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);

  async function loadAll() {
    const [j, s, a, r] = await Promise.all([
      apiFetch<JobOrder[]>("/api/job-orders"),
      apiFetch<WorkSite[]>("/api/work-sites"),
      apiFetch<JobAssignment[]>("/api/assignments"),
      apiFetch<Review[]>("/api/reviews"),
    ]);
    setJobs(j);
    setSites(s);
    setAssignments(a);
    setReviews(r);
    setWorkSiteId((prev) => prev || (s[0]?.id ?? ""));
  }

  useEffect(() => {
    const user = getStoredUser();
    queueMicrotask(() => setIsSupervisor(user?.role === "SUPERVISOR"));
    Promise.all([
      apiFetch<JobOrder[]>("/api/job-orders"),
      apiFetch<WorkSite[]>("/api/work-sites"),
      apiFetch<JobAssignment[]>("/api/assignments"),
      apiFetch<Review[]>("/api/reviews"),
    ]).then(([j, s, a, r]) => {
      setJobs(j);
      setSites(s);
      setAssignments(a);
      setReviews(r);
      setWorkSiteId((prev) => prev || (s[0]?.id ?? ""));
    });
  }, []);

  async function handleCreateJob(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const created = await apiFetch<JobOrder>("/api/job-orders", {
        method: "POST",
        body: JSON.stringify({
          work_site_id: workSiteId,
          title,
          description,
          specialty,
          vacancies_total: parseInt(vacancies, 10),
          start_date: startDate,
          end_date: endDate,
          start_time: `${startTime}:00`,
          end_time: `${endTime}:00`,
          pay_model: payModel,
          pay_rate: parseFloat(payRate),
          max_distance_km: parseFloat(maxDistanceKm) || 0,
          include_marketplace: includeMarketplace,
          provides_lunch: providesLunch,
          provides_transport: providesTransport,
          auto_dispatch: autoDispatch,
        }),
      });
      setShowForm(false);
      setTitle("");
      setDescription("");
      if (autoDispatch) {
        if (created.current_wave > 0) {
          setFeedback({
            ok: true,
            msg: "Serviço criado e convite enviado automaticamente aos melhores trabalhadores no WhatsApp!",
          });
        } else {
          setFeedback({
            ok: false,
            msg: "Serviço criado, mas nenhum trabalhador elegível foi encontrado para disparo automático. Clique em Candidatos & Ofertas para ver o diagnóstico.",
          });
        }
      } else {
        setFeedback({ ok: true, msg: "Serviço criado com sucesso! Clique em Disparar Onda para convidar trabalhadores." });
      }
      await loadAll();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao criar serviço" });
    } finally {
      setSaving(false);
    }
  }

  async function openMatching(job: JobOrder) {
    setSelectedJob(job);
    const [c, o, d] = await Promise.all([
      apiFetch<CandidatePreview[]>(`/api/job-orders/${job.id}/candidates`),
      apiFetch<JobOffer[]>(`/api/job-orders/${job.id}/offers`),
      apiFetch<MatchingDiagnostics>(`/api/job-orders/${job.id}/diagnostics`),
    ]);
    setCandidates(c);
    setOffers(o);
    setDiagnostics(d);
  }

  async function dispatchWave(jobId: string, ignoreDistance = false) {
    setFeedback(null);
    try {
      const qs = ignoreDistance ? "?ignore_distance=true" : "";
      const sent = await apiFetch<JobOffer[]>(`/api/job-orders/${jobId}/dispatch${qs}`, { method: "POST" });
      await loadAll();
      if (sent.length === 0) {
        setFeedback({
          ok: false,
          msg: "Nenhum candidato elegível encontrado para nova onda (verifique especialidade, disponibilidade ou ofertas já enviadas).",
        });
      } else {
        setFeedback({ ok: true, msg: `Onda disparada no WhatsApp para ${sent.length} trabalhador(es)!` });
      }
      if (selectedJob && selectedJob.id === jobId) {
        const refreshed = await apiFetch<JobOrder[]>("/api/job-orders");
        const updated = refreshed.find((x) => x.id === jobId);
        if (updated) await openMatching(updated);
      }
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao disparar onda" });
    }
  }

  async function cancelJob(jobId: string) {
    setFeedback(null);
    try {
      await apiFetch(`/api/job-orders/${jobId}/cancel`, { method: "PATCH" });
      setFeedback({ ok: true, msg: "Serviço cancelado." });
      await loadAll();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao cancelar serviço" });
    }
  }

  async function completeAssignment(assignId: string) {
    setFeedback(null);
    try {
      await apiFetch(`/api/assignments/${assignId}/complete`, { method: "POST" });
      setFeedback({ ok: true, msg: "Alocação marcada como concluída!" });
      await loadAll();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao concluir" });
    }
  }

  async function cancelAssignment(assignId: string) {
    setFeedback(null);
    try {
      const res = await apiFetch<{ status: string; promoted_assignment_id: string | null }>(
        `/api/assignments/${assignId}/cancel?reason=Cancelado+pelo+painel`,
        { method: "POST" }
      );
      setFeedback({
        ok: true,
        msg: res.promoted_assignment_id
          ? "Alocação cancelada e próximo trabalhador da lista de espera promovido automaticamente!"
          : "Alocação cancelada e vaga reaberta.",
      });
      await loadAll();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao cancelar alocação" });
    }
  }

  async function openChat(assign: JobAssignment) {
    setChatAssignment(assign);
    const msgs = await apiFetch<ChatMessage[]>(`/api/assignments/${assign.id}/messages`);
    setChatMessages(msgs);
  }

  async function refreshChat() {
    if (!chatAssignment) return;
    const msgs = await apiFetch<ChatMessage[]>(`/api/assignments/${chatAssignment.id}/messages`);
    setChatMessages(msgs);
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatAssignment || !chatInput.trim()) return;
    await apiFetch(`/api/assignments/${chatAssignment.id}/messages`, {
      method: "POST",
      body: JSON.stringify({ content: chatInput }),
    });
    setChatInput("");
    await refreshChat();
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewAssign) return;
    const isLow = rating <= 3 || behaviorRating <= 3 || punctualityRating <= 3;
    if (isLow && reviewComment.trim().length < 5) {
      setReviewError("Para notas baixas (1 a 3 estrelas), é obrigatório explicar o motivo (mínimo 5 caracteres).");
      return;
    }
    setReviewError(null);
    setFeedback(null);
    try {
      await apiFetch("/api/reviews", {
        method: "POST",
        body: JSON.stringify({
          assignment_id: reviewAssign.id,
          rating,
          behavior_rating: behaviorRating,
          punctuality_rating: punctualityRating,
          tags: reviewTags,
          comment: reviewComment.trim() || null,
        }),
      });
      setReviewAssign(null);
      setReviewComment("");
      setReviewTags([]);
      setRating(5);
      setBehaviorRating(5);
      setPunctualityRating(5);
      setFeedback({ ok: true, msg: "Avaliação registrada e ranking do trabalhador atualizado!" });
      await loadAll();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Erro ao avaliar");
    }
  }

  const filteredJobs = jobs.filter((j) => {
    if (jobStatusFilter === "ALL") return true;
    if (jobStatusFilter === "OPEN") return j.status === "OPEN" || j.status === "DISPATCHING";
    return j.status === jobStatusFilter;
  });

  const reviewedAssignmentIds = new Set(reviews.map((r) => r.assignment_id));
  const inputCls =
    "w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
            Serviços &amp; Matching via WhatsApp
          </h1>
          <p className="text-[14px] text-on-surface-variant">
            Descreva o serviço, dispare convites por onda no WhatsApp e gerencie alocações.
          </p>
        </div>
        {!isSupervisor && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 active:scale-[0.99] text-[13px] font-medium self-start sm:self-auto cursor-pointer transition"
          >
            <Plus className="w-[18px] h-[18px]" /> Abrir Serviço
          </button>
        )}
      </header>

      {feedback && (
        <div
          className={`rounded-xl border border-outline-variant px-4 py-2.5 text-[14px] font-medium ${
            feedback.ok
              ? "bg-success-container text-on-success-container"
              : "bg-warning-container text-on-warning-container"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Status filters */}
      <div className="flex flex-wrap gap-2">
        {[
          { k: "ALL", l: "Todos" },
          { k: "OPEN", l: "Abertos / Disparando" },
          { k: "FILLED", l: "Preenchidos" },
          { k: "CANCELLED", l: "Cancelados" },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setJobStatusFilter(t.k)}
            className={`px-3.5 py-2 rounded-[10px] text-[13px] font-medium transition-colors cursor-pointer ${
              jobStatusFilter === t.k
                ? "bg-primary text-on-primary"
                : "bg-surface-container-low border border-outline-variant text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
            }`}
          >
            {t.l}
          </button>
        ))}
      </div>

      {showForm && (
        <form
          onSubmit={handleCreateJob}
          className="bg-surface-container-low rounded-[20px] border border-outline-variant p-5 flex flex-col gap-4"
        >
          <div className="grid sm:grid-cols-3 gap-3.5">
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Obra</span>
              <select
                required
                value={workSiteId}
                onChange={(e) => setWorkSiteId(e.target.value)}
                className={inputCls}
              >
                {sites.filter((s) => s.is_active).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.city ? ` (${s.city})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Especialidade</span>
              <select
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className={inputCls}
              >
                {["PEDREIRO", "SERVENTE", "AZULEJISTA", "ELETRICISTA", "ENCANADOR", "PINTOR", "CARPINTEIRO", "ARMADOR"].map((sp) => (
                  <option key={sp} value={sp}>{sp}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Qtd. Vagas</span>
              <input
                type="number"
                min={1}
                required
                value={vacancies}
                onChange={(e) => setVacancies(e.target.value)}
                className={`${inputCls} tabular-nums`}
              />
            </label>
            <label className="sm:col-span-3 flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Título do Serviço</span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Levantar muro de 20m e chapiscar"
                className={inputCls}
              />
            </label>
            <label className="sm:col-span-3 flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Descrição Detalhada</span>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Data Início</span>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={`${inputCls} tabular-nums`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Data Fim</span>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={`${inputCls} tabular-nums`} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Entrada</span>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={`${inputCls} px-2 tabular-nums`} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Saída</span>
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={`${inputCls} px-2 tabular-nums`} />
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Modelo de Pagamento</span>
              <select value={payModel} onChange={(e) => setPayModel(e.target.value)} className={inputCls}>
                <option value="DAILY">Diária</option>
                <option value="HOURLY">Por Hora</option>
                <option value="FIXED">Valor Fechado</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Valor (R$)</span>
              <input type="number" required value={payRate} onChange={(e) => setPayRate(e.target.value)} className={`${inputCls} tabular-nums`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Raio máx. Marketplace (km)</span>
              <input
                type="number"
                min={0}
                max={5000}
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(e.target.value)}
                placeholder="0 = sem limite"
                className={`${inputCls} tabular-nums`}
              />
              <span className="text-[11px] text-on-surface-variant">
                0 = sem limite • Equipe própria sempre elegível
              </span>
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-[13px] text-on-surface bg-surface-container border border-outline-variant rounded-xl px-4 py-3">
            <label className="flex items-center gap-2 cursor-pointer font-medium">
              <input type="checkbox" checked={autoDispatch} onChange={(e) => setAutoDispatch(e.target.checked)} className="accent-primary w-4 h-4" />
              Disparar convite automático no WhatsApp para os melhores trabalhadores
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={includeMarketplace} onChange={(e) => setIncludeMarketplace(e.target.checked)} className="accent-primary w-4 h-4" />
              Incluir profissionais públicos do marketplace
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={providesLunch} onChange={(e) => setProvidesLunch(e.target.checked)} className="accent-primary w-4 h-4" />
              Fornece almoço
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={providesTransport} onChange={(e) => setProvidesTransport(e.target.checked)} className="accent-primary w-4 h-4" />
              Fornece vale-transporte
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Criando..." : "Criar Serviço"}
            </button>
          </div>
        </form>
      )}

      {/* Jobs list */}
      <div className="grid md:grid-cols-2 gap-4">
        {filteredJobs.map((job) => {
          const st = JOB_STATUS_MAP[job.status] ?? {
            label: job.status,
            cls: "bg-surface-container text-on-surface-variant",
          };
          return (
            <article
              key={job.id}
              className="bg-surface-container-low rounded-[20px] border border-outline-variant p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-medium bg-surface-container border border-outline-variant text-on-surface px-2 py-0.5 rounded-md">
                      {job.specialty}
                    </span>
                    <h3 className="text-[16px] font-semibold text-on-surface mt-1.5">{job.title}</h3>
                    <p className="text-[12px] font-medium text-on-surface-variant">{job.work_site_name}</p>
                  </div>
                  <span className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full shrink-0 tabular-nums ${st.cls}`}>
                    {job.vacancies_filled}/{job.vacancies_total} • {st.label}
                  </span>
                </div>
                <p className="text-[14px] text-on-surface-variant">{job.description}</p>
                <div className="text-[12px] font-medium text-on-surface-variant flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                  <span>{job.start_date} a {job.end_date}</span>
                  <span>{job.start_time.slice(0, 5)} – {job.end_time.slice(0, 5)}</span>
                  <span className="font-semibold text-on-surface">R$ {job.pay_rate.toFixed(2)} ({job.pay_model})</span>
                  <span>{job.max_distance_km > 0 ? `Raio mkt: ${job.max_distance_km} km` : "Sem limite km"}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-3 border-t border-outline-variant">
                <button
                  onClick={() => openMatching(job)}
                  className="flex-1 text-[12px] font-medium bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface py-2 px-3 rounded-[10px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Users className="w-3.5 h-3.5" /> Candidatos &amp; Ofertas
                </button>
                {!isSupervisor && job.status !== "CANCELLED" && job.status !== "FILLED" && (
                  <>
                    <button
                      onClick={() => dispatchWave(job.id)}
                      className="flex-1 text-[12px] font-medium bg-primary hover:opacity-95 text-on-primary py-2 px-3 rounded-[10px] flex items-center justify-center gap-1.5 cursor-pointer transition"
                    >
                      <Send className="w-3.5 h-3.5" /> Disparar Onda
                    </button>
                    <button
                      onClick={() => cancelJob(job.id)}
                      className="text-[12px] font-medium bg-error-container hover:opacity-90 text-on-error-container px-3 py-2 rounded-[10px] cursor-pointer"
                      title="Cancelar serviço"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Matching Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-50 bg-on-surface/35 flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant rounded-[20px] max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <div>
                <h2 className="text-[18px] font-semibold text-on-surface">{selectedJob.title}</h2>
                <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
                  Candidatos elegíveis &amp; ofertas enviadas (Onda {selectedJob.current_wave})
                </p>
              </div>
              <button
                onClick={() => setSelectedJob(null)}
                className="p-1 rounded-md text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isSupervisor && selectedJob.status !== "CANCELLED" && selectedJob.status !== "FILLED" && (candidates.length > 0 || (diagnostics && diagnostics.too_far > 0)) && (
              <div className="flex flex-wrap gap-2">
                {candidates.length > 0 && (
                  <button
                    onClick={() => dispatchWave(selectedJob.id)}
                    className="flex-1 bg-primary hover:opacity-95 text-on-primary text-[13px] font-medium py-2.5 px-3 rounded-[10px] flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <Send className="w-4 h-4" /> Disparar Próxima Onda WhatsApp
                  </button>
                )}
                {diagnostics && diagnostics.too_far > 0 && (
                  <button
                    onClick={() => dispatchWave(selectedJob.id, true)}
                    className="flex-1 bg-warning-container hover:opacity-90 text-on-warning-container border border-outline-variant text-[13px] font-medium py-2.5 px-3 rounded-[10px] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Send className="w-4 h-4" /> Disparar ignorando distância ({diagnostics.too_far})
                  </button>
                )}
              </div>
            )}

            <div>
              <h3 className="text-[12px] font-medium text-on-surface-variant mb-2">
                Elegíveis para próxima onda ({candidates.length})
              </h3>
              {candidates.length === 0 ? (
                <div className="rounded-xl border border-outline-variant bg-warning-container p-3.5 text-[13px] text-on-warning-container flex flex-col gap-1.5">
                  <p className="font-semibold">Nenhum candidato elegível encontrado para os critérios atuais.</p>
                  {diagnostics && (
                    <ul className="text-[12px] space-y-0.5 list-disc pl-4">
                      {diagnostics.too_far > 0 && (
                        <li>
                          {diagnostics.too_far} profissional(is) do marketplace fora do raio de {diagnostics.max_distance_km} km
                          {diagnostics.site_city ? ` da obra em ${diagnostics.site_city}` : ""}.
                        </li>
                      )}
                      {diagnostics.wrong_specialty > 0 && (
                        <li>{diagnostics.wrong_specialty} profissional(is) com outra especialidade.</li>
                      )}
                      {diagnostics.unavailable > 0 && (
                        <li>{diagnostics.unavailable} profissional(is) marcado(s) como indisponível.</li>
                      )}
                      {diagnostics.busy_dates > 0 && (
                        <li>{diagnostics.busy_dates} profissional(is) já alocado(s) nessas datas.</li>
                      )}
                      {diagnostics.already_offered > 0 && (
                        <li>{diagnostics.already_offered} profissional(is) já recebeu oferta para este serviço.</li>
                      )}
                      {diagnostics.too_far === 0 &&
                        diagnostics.wrong_specialty === 0 &&
                        diagnostics.unavailable === 0 &&
                        diagnostics.busy_dates === 0 &&
                        diagnostics.already_offered === 0 && (
                          <li>Nenhum trabalhador ativo visível para esta empresa.</li>
                        )}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {candidates.map((c) => (
                    <div
                      key={c.worker_id}
                      className="flex items-center justify-between border border-outline-variant bg-surface rounded-xl p-3 text-[14px]"
                    >
                      <div>
                        <p className="font-semibold text-on-surface">{c.full_name}</p>
                        <p className="text-[12px] text-on-surface-variant tabular-nums">
                          {c.phone} • Score {c.match_score} • {c.is_internal_team ? "Equipe Própria" : "Marketplace"} •{" "}
                          {c.distance_km != null ? `${c.distance_km} km` : "Sem GPS"}
                        </p>
                      </div>
                      <span className="text-[13px] font-semibold text-on-surface tabular-nums">
                        R$ {c.expected_daily_rate}/dia
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-[12px] font-medium text-on-surface-variant mb-2">
                Ofertas Enviadas ({offers.length})
              </h3>
              {offers.length === 0 ? (
                <p className="text-[13px] text-on-surface-variant">Nenhuma oferta enviada ainda.</p>
              ) : (
                <div className="flex flex-col divide-y divide-outline-variant border border-outline-variant rounded-xl px-3">
                  {offers.map((o) => (
                    <div key={o.id} className="flex items-center justify-between py-2.5 text-[14px]">
                      <div>
                        <p className="font-semibold text-on-surface">{o.worker_name}</p>
                        <p className="text-[12px] text-on-surface-variant tabular-nums">
                          Onda {o.wave_number} • {o.worker_phone}
                        </p>
                      </div>
                      <span className="text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                        {o.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Alocações + Chat Mediado + Concluir / Avaliar / Cancelar */}
      <section className="bg-surface-container-low rounded-[20px] border border-outline-variant p-5 flex flex-col gap-3">
        <h2 className="text-[18px] font-semibold text-on-surface">
          Trabalhadores Escalados &amp; Contato Mediado
        </h2>
        {assignments.length === 0 ? (
          <p className="text-[14px] text-on-surface-variant">Nenhuma alocação confirmada.</p>
        ) : (
          <div className="divide-y divide-outline-variant">
            {assignments.map((a) => {
              const alreadyReviewed = reviewedAssignmentIds.has(a.id);
              const ast = ASSIGNMENT_STATUS_MAP[a.status] ?? {
                label: a.status,
                cls: "text-on-surface-variant",
              };
              return (
                <div
                  key={a.id}
                  className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 first:pt-1 last:pb-1"
                >
                  <div>
                    <p className="font-semibold text-[14px] text-on-surface">
                      {a.worker_name} — <span className="text-on-surface-variant font-normal">{a.job_title}</span>
                    </p>
                    <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
                      {a.work_site_name} • <span className={`font-semibold ${ast.cls}`}>{ast.label}</span> • R${" "}
                      {a.agreed_rate.toFixed(2)}
                      {a.day_before_confirmed_at && (
                        <span className="ml-2 text-success font-semibold">• Presença confirmada</span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => openChat(a)}
                      className="text-[12px] font-medium bg-primary hover:opacity-95 text-on-primary px-3 py-1.5 rounded-[10px] flex items-center gap-1 cursor-pointer transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                    {(a.status === "CONFIRMED" || a.status === "IN_PROGRESS") && (
                      <>
                        <button
                          onClick={() => completeAssignment(a.id)}
                          className="text-[12px] font-medium bg-success-container hover:opacity-90 text-on-success-container px-3 py-1.5 rounded-[10px] flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Concluir
                        </button>
                        <button
                          onClick={() => cancelAssignment(a.id)}
                          className="text-[12px] font-medium bg-error-container hover:opacity-90 text-on-error-container px-3 py-1.5 rounded-[10px] flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" /> Cancelar
                        </button>
                      </>
                    )}
                    {!alreadyReviewed && a.status !== "CANCELLED" && (
                      <button
                        onClick={() => setReviewAssign(a)}
                        className="text-[12px] font-medium bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface px-3 py-1.5 rounded-[10px] flex items-center gap-1 cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5" /> Avaliar
                      </button>
                    )}
                    {alreadyReviewed && (
                      <span className="text-[12px] font-medium bg-warning-container text-on-warning-container px-2.5 py-1.5 rounded-[10px] inline-flex items-center gap-1">
                        <Star className="w-3 h-3 fill-warning text-warning" /> Avaliado
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Chat Modal */}
      {chatAssignment && (
        <div className="fixed inset-0 z-50 bg-on-surface/35 flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant rounded-[20px] max-w-lg w-full p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <div>
                <h3 className="text-[16px] font-semibold text-on-surface">{chatAssignment.worker_name}</h3>
                <p className="text-[12px] text-on-surface-variant">{chatAssignment.job_title}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={refreshChat}
                  className="p-1.5 hover:bg-surface-container rounded-md text-on-surface-variant cursor-pointer"
                  title="Atualizar mensagens"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setChatAssignment(null)}
                  className="p-1.5 hover:bg-surface-container rounded-md text-on-surface-variant cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="h-64 overflow-y-auto space-y-2 bg-surface border border-outline-variant p-3 rounded-xl">
              {chatMessages.length === 0 ? (
                <p className="text-[13px] text-center text-on-surface-variant mt-10">Nenhuma mensagem ainda.</p>
              ) : (
                chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl text-[13px] max-w-[85%] ${
                      m.sender_role === "EMPLOYER"
                        ? "ml-auto bg-primary text-on-primary"
                        : m.sender_role === "WORKER"
                        ? "bg-surface-container-low border border-outline-variant text-on-surface"
                        : "mx-auto bg-surface-container text-on-surface-variant"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    <p className="text-[10px] opacity-70 mt-1 tabular-nums">
                      {m.sender_role} •{" "}
                      {new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={sendChat} className="flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Enviar recado no WhatsApp do trabalhador..."
                className={inputCls}
              />
              <button
                type="submit"
                className="bg-primary hover:opacity-95 text-on-primary px-4 py-2 rounded-[10px] text-[13px] font-medium cursor-pointer shrink-0"
              >
                Enviar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Review Modal (Uber-style with mandatory explanation for low ratings) */}
      {reviewAssign && (() => {
        const isLow = rating <= 3 || behaviorRating <= 3 || punctualityRating <= 3;
        const suggestedTags = isLow
          ? ["Atraso", "Baixa qualidade", "Postura inadequada", "Falta de cuidado", "Não seguiu orientação"]
          : ["Caprichoso", "Pontual", "Ótima postura", "Trabalho rápido", "Proativo"];
        const toggleTag = (t: string) =>
          setReviewTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
        return (
          <div className="fixed inset-0 z-50 bg-on-surface/35 flex items-center justify-center p-4">
            <form
              onSubmit={submitReview}
              className="bg-surface-container-low border border-outline-variant rounded-[20px] max-w-md w-full p-5 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-outline-variant pb-3">
                <div>
                  <h3 className="text-[16px] font-semibold text-on-surface">Avaliar {reviewAssign.worker_name}</h3>
                  <p className="text-[12px] text-on-surface-variant">{reviewAssign.job_title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setReviewAssign(null); setReviewError(null); }}
                  className="p-1 rounded-md text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {reviewError && (
                <div className="rounded-xl bg-error-container text-on-error-container border border-outline-variant px-3 py-2 text-[12px] font-medium">
                  {reviewError}
                </div>
              )}

              <div>
                <label className="block text-[13px] font-medium text-on-surface mb-1.5">
                  Qualidade do Serviço (1 a 5)
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => { setRating(n); setReviewError(null); }}
                      className={`w-9 h-9 rounded-[10px] font-semibold text-[14px] border cursor-pointer transition-colors ${
                        rating >= n
                          ? "bg-primary border-primary text-on-primary"
                          : "bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-on-surface mb-1.5">
                  Comportamento / Postura (1 a 5)
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => { setBehaviorRating(n); setReviewError(null); }}
                      className={`w-9 h-9 rounded-[10px] font-semibold text-[14px] border cursor-pointer transition-colors ${
                        behaviorRating >= n
                          ? "bg-primary border-primary text-on-primary"
                          : "bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-on-surface mb-1.5">
                  Pontualidade (1 a 5)
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => { setPunctualityRating(n); setReviewError(null); }}
                      className={`w-9 h-9 rounded-[10px] font-semibold text-[14px] border cursor-pointer transition-colors ${
                        punctualityRating >= n
                          ? "bg-success-container border-outline-variant text-on-success-container"
                          : "bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-medium text-on-surface-variant">
                  {isLow ? "O que aconteceu? (selecione tags)" : "Destaques (opcional)"}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedTags.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleTag(t)}
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                        reviewTags.includes(t)
                          ? isLow
                            ? "bg-warning-container border-outline-variant text-on-warning-container"
                            : "bg-primary border-primary text-on-primary"
                          : "bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {isLow && (
                <div className="rounded-xl bg-warning-container border border-outline-variant px-3 py-2 text-[12px] font-medium text-on-warning-container">
                  Explicação obrigatória para notas baixas (1 a 3 estrelas) — ajuda a melhorar o ranking.
                </div>
              )}

              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">
                  {isLow ? "Motivo / Explicação (obrigatório)" : "Comentário (opcional)"}
                </span>
                <textarea
                  rows={2}
                  required={isLow}
                  minLength={isLow ? 5 : undefined}
                  value={reviewComment}
                  onChange={(e) => { setReviewComment(e.target.value); setReviewError(null); }}
                  placeholder={isLow ? "Explique o motivo da nota baixa (mín. 5 caracteres)..." : "Comentário sobre o trabalho realizado..."}
                  className={inputCls}
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setReviewAssign(null); setReviewError(null); }}
                  className="px-4 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium cursor-pointer"
                >
                  Salvar Avaliação
                </button>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
}
