"use client";

import { useEffect, useState } from "react";
import { Plus, Send, Users, MessageCircle, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { ChatMessage, JobAssignment, JobOffer, JobOrder, WorkSite } from "@/types";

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

export default function ServicosPage() {
  const [jobs, setJobs] = useState<JobOrder[]>([]);
  const [sites, setSites] = useState<WorkSite[]>([]);
  const [assignments, setAssignments] = useState<JobAssignment[]>([]);
  const [showForm, setShowForm] = useState(false);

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
  const [includeMarketplace, setIncludeMarketplace] = useState(true);
  const [providesLunch, setProvidesLunch] = useState(true);

  // Drawer / Modal state
  const [selectedJob, setSelectedJob] = useState<JobOrder | null>(null);
  const [candidates, setCandidates] = useState<CandidatePreview[]>([]);
  const [offers, setOffers] = useState<JobOffer[]>([]);

  // Mediated chat drawer
  const [chatAssignment, setChatAssignment] = useState<JobAssignment | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");

  async function loadAll() {
    const [j, s, a] = await Promise.all([
      apiFetch<JobOrder[]>("/api/job-orders"),
      apiFetch<WorkSite[]>("/api/work-sites"),
      apiFetch<JobAssignment[]>("/api/assignments"),
    ]);
    setJobs(j);
    setSites(s);
    setAssignments(a);
    if (!workSiteId && s.length > 0) setWorkSiteId(s[0].id);
  }

  useEffect(() => {
    Promise.all([
      apiFetch<JobOrder[]>("/api/job-orders"),
      apiFetch<WorkSite[]>("/api/work-sites"),
      apiFetch<JobAssignment[]>("/api/assignments"),
    ]).then(([j, s, a]) => {
      setJobs(j);
      setSites(s);
      setAssignments(a);
      setWorkSiteId((prev) => prev || (s[0]?.id ?? ""));
    });
  }, []);

  async function handleCreateJob(e: React.FormEvent) {
    e.preventDefault();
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
        include_marketplace: includeMarketplace,
        provides_lunch: providesLunch,
        auto_dispatch: false,
      }),
    });
    setShowForm(false);
    setTitle("");
    setDescription("");
    await loadAll();
  }

  async function openMatching(job: JobOrder) {
    setSelectedJob(job);
    const [c, o] = await Promise.all([
      apiFetch<CandidatePreview[]>(`/api/job-orders/${job.id}/candidates`),
      apiFetch<JobOffer[]>(`/api/job-orders/${job.id}/offers`),
    ]);
    setCandidates(c);
    setOffers(o);
  }

  async function dispatchWave(jobId: string) {
    await apiFetch(`/api/job-orders/${jobId}/dispatch`, { method: "POST" });
    await loadAll();
    if (selectedJob && selectedJob.id === jobId) {
      await openMatching(selectedJob);
    }
  }

  async function openChat(assign: JobAssignment) {
    setChatAssignment(assign);
    const msgs = await apiFetch<ChatMessage[]>(`/api/assignments/${assign.id}/messages`);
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
    const msgs = await apiFetch<ChatMessage[]>(`/api/assignments/${chatAssignment.id}/messages`);
    setChatMessages(msgs);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Serviços &amp; Matching via WhatsApp</h1>
          <p className="text-sm text-slate-500">
            Descreva o serviço, dispare convites por onda no WhatsApp e gerencie alocações.
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Abrir Serviço
        </button>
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
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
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
                {["PEDREIRO", "SERVENTE", "AZULEJISTA", "ELETRICISTA", "ENCANADOR", "PINTOR", "CARPINTEIRO"].map((sp) => (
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
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-600">Cancelar</button>
            <button type="submit" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg">
              Criar Serviço
            </button>
          </div>
        </form>
      )}

      {/* Jobs list */}
      <div className="grid md:grid-cols-2 gap-4">
        {jobs.map((job) => (
          <div key={job.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded">
                  {job.specialty}
                </span>
                <h3 className="font-bold text-slate-900 mt-1">{job.title}</h3>
                <p className="text-xs text-slate-500">{job.work_site_name}</p>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                {job.vacancies_filled}/{job.vacancies_total} vagas • {job.status}
              </span>
            </div>
            <p className="text-sm text-slate-600">{job.description}</p>
            <div className="text-xs text-slate-500 flex flex-wrap gap-3">
              <span>📅 {job.start_date} a {job.end_date}</span>
              <span>⏰ {job.start_time.slice(0, 5)} - {job.end_time.slice(0, 5)}</span>
              <span className="font-bold text-slate-800">R$ {job.pay_rate.toFixed(2)} ({job.pay_model})</span>
            </div>
            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => openMatching(job)}
                className="flex-1 text-xs font-semibold border border-slate-300 hover:bg-slate-50 py-2 rounded-lg flex items-center justify-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" /> Candidatos &amp; Ofertas
              </button>
              <button
                onClick={() => dispatchWave(job.id)}
                className="flex-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-lg flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" /> Disparar Onda WhatsApp
              </button>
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

            <div>
              <h3 className="text-xs font-bold uppercase text-slate-400 mb-2">
                Elegíveis para próxima onda ({candidates.length})
              </h3>
              {candidates.length === 0 ? (
                <p className="text-sm text-slate-500">Nenhum candidato elegível pendente.</p>
              ) : (
                <div className="space-y-2">
                  {candidates.map((c) => (
                    <div key={c.worker_id} className="flex items-center justify-between border border-slate-200 rounded-lg p-3 text-sm">
                      <div>
                        <p className="font-semibold text-slate-900">{c.full_name}</p>
                        <p className="text-xs text-slate-500">
                          {c.phone} • Score {c.match_score} • {c.is_internal_team ? "Equipe Própria" : "Marketplace"}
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
            </div>
          </div>
        </div>
      )}

      {/* Alocações + Chat Mediado */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900">Trabalhadores Escalados &amp; Contato Mediado</h2>
        {assignments.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma alocação confirmada.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {assignments.map((a) => (
              <div key={a.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    {a.worker_name} — <span className="text-slate-600">{a.job_title}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {a.work_site_name} • {a.status} • R$ {a.agreed_rate.toFixed(2)}
                  </p>
                </div>
                <button
                  onClick={() => openChat(a)}
                  className="text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white px-3 py-2 rounded-lg flex items-center gap-1.5 self-start sm:self-auto"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Mensagem via WhatsApp
                </button>
              </div>
            ))}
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
              <button onClick={() => setChatAssignment(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="h-64 overflow-y-auto space-y-2 bg-slate-50 p-3 rounded-lg">
              {chatMessages.map((m) => (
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
                </div>
              ))}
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
    </div>
  );
}
