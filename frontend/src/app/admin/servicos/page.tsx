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

  // Review modal
  const [reviewAssign, setReviewAssign] = useState<JobAssignment | null>(null);
  const [rating, setRating] = useState(5);
  const [punctualityRating, setPunctualityRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");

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
      await apiFetch("/api/job-orders", {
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
          auto_dispatch: false,
        }),
      });
      setShowForm(false);
      setTitle("");
      setDescription("");
      setFeedback({ ok: true, msg: "Serviço criado com sucesso! Clique em Disparar Onda para convidar trabalhadores." });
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
    setFeedback(null);
    try {
      await apiFetch("/api/reviews", {
        method: "POST",
        body: JSON.stringify({
          assignment_id: reviewAssign.id,
          rating,
          punctuality_rating: punctualityRating,
          comment: reviewComment || null,
        }),
      });
      setReviewAssign(null);
      setReviewComment("");
      setRating(5);
      setPunctualityRating(5);
      setFeedback({ ok: true, msg: "Avaliação registrada e ranking do trabalhador atualizado!" });
      await loadAll();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao avaliar" });
    }
  }

  const filteredJobs = jobs.filter((j) => {
    if (jobStatusFilter === "ALL") return true;
    if (jobStatusFilter === "OPEN") return j.status === "OPEN" || j.status === "DISPATCHING";
    return j.status === jobStatusFilter;
  });

  const reviewedAssignmentIds = new Set(reviews.map((r) => r.assignment_id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Serviços &amp; Matching via WhatsApp</h1>
          <p className="text-sm text-slate-500">
            Descreva o serviço, dispare convites por onda no WhatsApp e gerencie alocações.
          </p>
        </div>
        {!isSupervisor && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-2 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" /> Abrir Serviço
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-2.5 text-sm font-medium border ${
            feedback.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-amber-50 border-amber-200 text-amber-900"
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
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              jobStatusFilter === t.k ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600"
            }`}
          >
            {t.l}
          </button>
        ))}
      </div>

      {showForm && (
        <form onSubmit={handleCreateJob} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Obra</label>
              <select
                required
                value={workSiteId}
                onChange={(e) => setWorkSiteId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {sites.filter((s) => s.is_active).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.city ? ` (${s.city})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Especialidade</label>
              <select
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {["PEDREIRO", "SERVENTE", "AZULEJISTA", "ELETRICISTA", "ENCANADOR", "PINTOR", "CARPINTEIRO", "ARMADOR"].map((sp) => (
                  <option key={sp} value={sp}>{sp}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Qtd. Vagas</label>
              <input
                type="number"
                min={1}
                required
                value={vacancies}
                onChange={(e) => setVacancies(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Título do Serviço</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Levantar muro de 20m e chapiscar"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Descrição Detalhada</label>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Data Início</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Data Fim</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Entrada</label>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Saída</label>
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Modelo de Pagamento</label>
              <select value={payModel} onChange={(e) => setPayModel(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="DAILY">Diária</option>
                <option value="HOURLY">Por Hora</option>
                <option value="FIXED">Valor Fechado</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Valor (R$)</label>
              <input type="number" required value={payRate} onChange={(e) => setPayRate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Raio máx. Marketplace (km)</label>
              <input
                type="number"
                min={0}
                max={5000}
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(e.target.value)}
                placeholder="0 = sem limite"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <p className="text-[10px] text-slate-500 mt-1">0 = sem limite • Equipe própria sempre elegível</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={includeMarketplace} onChange={(e) => setIncludeMarketplace(e.target.checked)} />
              Incluir profissionais públicos do marketplace
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={providesLunch} onChange={(e) => setProvidesLunch(e.target.checked)} />
              Fornece almoço
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={providesTransport} onChange={(e) => setProvidesTransport(e.target.checked)} />
              Fornece vale-transporte
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-600">Cancelar</button>
            <button type="submit" disabled={saving} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg">
              {saving ? "Criando..." : "Criar Serviço"}
            </button>
          </div>
        </form>
      )}

      {/* Jobs list */}
      <div className="grid md:grid-cols-2 gap-4">
        {filteredJobs.map((job) => (
          <div key={job.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded">
                  {job.specialty}
                </span>
                <h3 className="font-bold text-slate-900 mt-1">{job.title}</h3>
                <p className="text-xs text-slate-500">{job.work_site_name}</p>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${
                  job.status === "CANCELLED"
                    ? "bg-rose-100 text-rose-700"
                    : job.status === "FILLED"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {job.vacancies_filled}/{job.vacancies_total} • {job.status}
              </span>
            </div>
            <p className="text-sm text-slate-600">{job.description}</p>
            <div className="text-xs text-slate-500 flex flex-wrap gap-3">
              <span>{job.start_date} a {job.end_date}</span>
              <span>{job.start_time.slice(0, 5)} - {job.end_time.slice(0, 5)}</span>
              <span className="font-bold text-slate-800">R$ {job.pay_rate.toFixed(2)} ({job.pay_model})</span>
              <span>{job.max_distance_km > 0 ? `Raio mkt: ${job.max_distance_km} km` : "Sem limite km"}</span>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => openMatching(job)}
                className="flex-1 text-xs font-semibold border border-slate-300 hover:bg-slate-50 py-2 rounded-lg flex items-center justify-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" /> Candidatos &amp; Ofertas
              </button>
              {!isSupervisor && job.status !== "CANCELLED" && job.status !== "FILLED" && (
                <>
                  <button
                    onClick={() => dispatchWave(job.id)}
                    className="flex-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-lg flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> Disparar Onda
                  </button>
                  <button
                    onClick={() => cancelJob(job.id)}
                    className="text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-2 rounded-lg"
                    title="Cancelar serviço"
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Matching Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg text-slate-900">{selectedJob.title}</h2>
                <p className="text-xs text-slate-500">Candidatos elegíveis &amp; ofertas enviadas (Onda {selectedJob.current_wave})</p>
              </div>
              <button onClick={() => setSelectedJob(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {!isSupervisor && selectedJob.status !== "CANCELLED" && selectedJob.status !== "FILLED" && (candidates.length > 0 || (diagnostics && diagnostics.too_far > 0)) && (
              <div className="flex flex-wrap gap-2">
                {candidates.length > 0 && (
                  <button
                    onClick={() => dispatchWave(selectedJob.id)}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 px-3 rounded-lg flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" /> Disparar Próxima Onda WhatsApp
                  </button>
                )}
                {diagnostics && diagnostics.too_far > 0 && (
                  <button
                    onClick={() => dispatchWave(selectedJob.id, true)}
                    className="flex-1 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold py-2.5 px-3 rounded-lg flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" /> Disparar ignorando distância ({diagnostics.too_far})
                  </button>
                )}
              </div>
            )}

            <div>
              <h3 className="text-xs font-bold uppercase text-slate-400 mb-2">
                Elegíveis para próxima onda ({candidates.length})
              </h3>
              {candidates.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 space-y-1.5">
                  <p className="font-semibold">Nenhum candidato elegível encontrado para os critérios atuais.</p>
                  {diagnostics && (
                    <ul className="text-xs space-y-0.5 list-disc pl-4">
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
                <div className="space-y-2">
                  {candidates.map((c) => (
                    <div key={c.worker_id} className="flex items-center justify-between border border-slate-200 rounded-lg p-3 text-sm">
                      <div>
                        <p className="font-semibold text-slate-900">{c.full_name}</p>
                        <p className="text-xs text-slate-500">
                          {c.phone} • Score {c.match_score} • {c.is_internal_team ? "Equipe Própria" : "Marketplace"} •{" "}
                          {c.distance_km != null ? `${c.distance_km} km` : "Sem GPS"}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-amber-700">R$ {c.expected_daily_rate}/dia</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase text-slate-400 mb-2">Ofertas Enviadas ({offers.length})</h3>
              {offers.length === 0 ? (
                <p className="text-sm text-slate-500">Nenhuma oferta enviada ainda.</p>
              ) : (
                <div className="space-y-2">
                  {offers.map((o) => (
                    <div key={o.id} className="flex items-center justify-between border border-slate-100 rounded-lg p-3 text-sm">
                      <div>
                        <p className="font-semibold">{o.worker_name}</p>
                        <p className="text-xs text-slate-500">Onda {o.wave_number} • {o.worker_phone}</p>
                      </div>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100">{o.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Alocações + Chat Mediado + Concluir / Avaliar / Cancelar */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900">Trabalhadores Escalados &amp; Contato Mediado</h2>
        {assignments.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma alocação confirmada.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {assignments.map((a) => {
              const alreadyReviewed = reviewedAssignmentIds.has(a.id);
              return (
                <div key={a.id} className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">
                      {a.worker_name} — <span className="text-slate-600">{a.job_title}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {a.work_site_name} •{" "}
                      <span className="font-bold">{a.status}</span> • R$ {a.agreed_rate.toFixed(2)}
                      {a.day_before_confirmed_at && (
                        <span className="ml-2 text-emerald-700 font-semibold">• Presença confirmada ✓</span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => openChat(a)}
                      className="text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg flex items-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                    {(a.status === "CONFIRMED" || a.status === "IN_PROGRESS") && (
                      <>
                        <button
                          onClick={() => completeAssignment(a.id)}
                          className="text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-3 py-1.5 rounded-lg flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Concluir
                        </button>
                        <button
                          onClick={() => cancelAssignment(a.id)}
                          className="text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-1.5 rounded-lg flex items-center gap-1"
                        >
                          <Ban className="w-3.5 h-3.5" /> Cancelar
                        </button>
                      </>
                    )}
                    {!alreadyReviewed && a.status !== "CANCELLED" && (
                      <button
                        onClick={() => setReviewAssign(a)}
                        className="text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 px-3 py-1.5 rounded-lg flex items-center gap-1"
                      >
                        <Star className="w-3.5 h-3.5" /> Avaliar
                      </button>
                    )}
                    {alreadyReviewed && (
                      <span className="text-[11px] font-semibold bg-amber-100 text-amber-900 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" /> Avaliado
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Chat Modal */}
      {chatAssignment && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900">{chatAssignment.worker_name}</h3>
                <p className="text-xs text-slate-500">{chatAssignment.job_title}</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={refreshChat} className="p-1.5 hover:bg-slate-100 rounded-lg" title="Atualizar mensagens">
                  <RefreshCw className="w-4 h-4 text-slate-500" />
                </button>
                <button onClick={() => setChatAssignment(null)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="h-64 overflow-y-auto space-y-2 bg-slate-50 p-3 rounded-lg">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-center text-slate-400 mt-10">Nenhuma mensagem ainda.</p>
              ) : (
                chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-lg text-xs max-w-[85%] ${
                      m.sender_role === "EMPLOYER"
                        ? "ml-auto bg-amber-500 text-slate-950 font-medium"
                        : m.sender_role === "WORKER"
                        ? "bg-white border border-slate-200 text-slate-800"
                        : "mx-auto bg-slate-200 text-slate-700"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    <p className="text-[10px] opacity-60 mt-1">
                      {m.sender_role} • {new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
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
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="bg-emerald-600 text-white px-4 py-2 rounded-lg text-sm font-semibold">
                Enviar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Review Modal */}
      {reviewAssign && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitReview} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-bold text-slate-900">Avaliar {reviewAssign.worker_name}</h3>
                <p className="text-xs text-slate-500">{reviewAssign.job_title}</p>
              </div>
              <button type="button" onClick={() => setReviewAssign(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Qualidade do Serviço (1 a 5)</label>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={`w-9 h-9 rounded-lg font-bold text-sm border ${
                      rating >= n ? "bg-amber-400 border-amber-500 text-slate-950" : "bg-white border-slate-200 text-slate-400"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Pontualidade (1 a 5)</label>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPunctualityRating(n)}
                    className={`w-9 h-9 rounded-lg font-bold text-sm border ${
                      punctualityRating >= n ? "bg-emerald-500 border-emerald-600 text-white" : "bg-white border-slate-200 text-slate-400"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Comentário (opcional)</label>
              <textarea
                rows={2}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewAssign(null)} className="px-4 py-2 text-sm text-slate-600">
                Cancelar
              </button>
              <button type="submit" className="bg-amber-500 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg">
                Salvar Avaliação
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
