"use client";

import { useEffect, useState } from "react";
import { Plus, Lock, Globe, Star, Phone, Search, Pencil, Ban, RotateCcw, X } from "lucide-react";
import { apiFetch, getStoredUser } from "@/lib/api";
import type { Review, Worker } from "@/types";

const SPECIALTIES = [
  "PEDREIRO",
  "SERVENTE",
  "AZULEJISTA",
  "ELETRICISTA",
  "ENCANADOR",
  "PINTOR",
  "CARPINTEIRO",
  "ARMADOR",
];

export default function TrabalhadoresPage() {
  const [scope, setScope] = useState<"all" | "team" | "marketplace" | "blocked">("all");
  const [specialtyFilter, setSpecialtyFilter] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"score" | "recent" | "rate">("score");
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [isSupervisor, setIsSupervisor] = useState(false);
  const [reviewsWorker, setReviewsWorker] = useState<Worker | null>(null);
  const [workerReviews, setWorkerReviews] = useState<Review[]>([]);

  // Create form
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [specialty, setSpecialty] = useState("PEDREIRO");
  const [city, setCity] = useState("São Paulo");
  const [dailyRate, setDailyRate] = useState("200");
  const [pixKey, setPixKey] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Edit modal
  const [editing, setEditing] = useState<Worker | null>(null);
  const [editName, setEditName] = useState("");
  const [editSpecs, setEditSpecs] = useState<string[]>([]);
  const [editCity, setEditCity] = useState("");
  const [editNeighborhood, setEditNeighborhood] = useState("");
  const [editRate, setEditRate] = useState("200");
  const [editPix, setEditPix] = useState("");
  const [editExp, setEditExp] = useState("1");
  const [editTools, setEditTools] = useState(false);
  const [editAvailable, setEditAvailable] = useState(true);
  const [editVisible, setEditVisible] = useState(true);

  function buildQuery(s = scope, spec = specialtyFilter, q = search) {
    const params = new URLSearchParams({ scope: s });
    if (spec) params.set("specialty", spec);
    if (q.trim()) params.set("search", q.trim());
    return `/api/workers?${params.toString()}`;
  }

  async function loadWorkers(s = scope, spec = specialtyFilter, q = search) {
    const data = await apiFetch<Worker[]>(buildQuery(s, spec, q));
    setWorkers(data);
  }

  useEffect(() => {
    const user = getStoredUser();
    queueMicrotask(() => setIsSupervisor(user?.role === "SUPERVISOR"));
    const params = new URLSearchParams({ scope });
    if (specialtyFilter) params.set("specialty", specialtyFilter);
    if (search.trim()) params.set("search", search.trim());
    apiFetch<Worker[]>(`/api/workers?${params.toString()}`).then(setWorkers);
  }, [scope, specialtyFilter, search]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      await apiFetch("/api/workers", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          phone,
          specialties: [specialty],
          city,
          expected_daily_rate: parseFloat(dailyRate),
          pix_key: pixKey || null,
          is_marketplace_visible: !isPrivate,
          is_exclusive_private: isPrivate,
        }),
      });
      setShowForm(false);
      setFullName("");
      setPhone("");
      setPixKey("");
      setIsPrivate(false);
      setFeedback({ ok: true, msg: "Trabalhador cadastrado com sucesso!" });
      await loadWorkers();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao cadastrar" });
    } finally {
      setSaving(false);
    }
  }

  function openEdit(w: Worker) {
    setEditing(w);
    setEditName(w.full_name);
    setEditSpecs(w.specialties || []);
    setEditCity(w.city || "");
    setEditNeighborhood(w.neighborhood || "");
    setEditRate(String(w.expected_daily_rate));
    setEditPix(w.pix_key || "");
    setEditExp(String(w.experience_years || 1));
    setEditTools(Boolean(w.has_own_tools));
    setEditAvailable(Boolean(w.is_available));
    setEditVisible(Boolean(w.is_marketplace_visible));
  }

  function toggleEditSpec(spec: string) {
    setEditSpecs((prev) =>
      prev.includes(spec) ? prev.filter((x) => x !== spec) : [...prev, spec]
    );
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/workers/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editName,
          specialties: editSpecs.length > 0 ? editSpecs : ["SERVENTE"],
          city: editCity || null,
          neighborhood: editNeighborhood || null,
          expected_daily_rate: parseFloat(editRate),
          pix_key: editPix || null,
          experience_years: parseInt(editExp, 10) || 1,
          has_own_tools: editTools,
          is_available: editAvailable,
          is_marketplace_visible: editVisible,
        }),
      });
      setEditing(null);
      setFeedback({ ok: true, msg: "Cadastro do trabalhador atualizado!" });
      await loadWorkers();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao atualizar" });
    } finally {
      setSaving(false);
    }
  }

  async function updateTenantStatus(workerId: string, body: Record<string, unknown>, msg: string) {
    setFeedback(null);
    try {
      await apiFetch(`/api/workers/${workerId}/tenant-status`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setFeedback({ ok: true, msg });
      await loadWorkers();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao atualizar status" });
    }
  }

  async function openReviews(w: Worker) {
    setReviewsWorker(w);
    const list = await apiFetch<Review[]>(`/api/reviews?worker_id=${w.id}`);
    setWorkerReviews(list);
  }

  function performanceScore(w: Worker): number {
    const base = (w.rating_avg / 5.0) * 65 + (w.punctuality_score / 100.0) * 35;
    const bonus = Math.min(5, (w.rating_count || 0) * 1);
    const penalty = (w.rating_count || 0) >= 1 && w.rating_avg < 3.0 ? 20 : 0;
    return Math.max(0, Math.min(100, Math.round(base + bonus - penalty)));
  }

  const sortedWorkers = [...workers].sort((a, b) => {
    if (sortBy === "score") return performanceScore(b) - performanceScore(a);
    if (sortBy === "rate") return a.expected_daily_rate - b.expected_daily_rate;
    return 0;
  });

  const inputCls =
    "w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
            Banco de Trabalhadores Esporádicos
          </h1>
          <p className="text-[14px] text-on-surface-variant">
            Diaristas ranqueados por histórico de avaliação, postura e pontualidade — os melhores são chamados primeiro automaticamente.
          </p>
        </div>
        {!isSupervisor && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 active:scale-[0.99] text-[13px] font-medium self-start sm:self-auto cursor-pointer transition"
          >
            <Plus className="w-[18px] h-[18px]" /> Cadastrar Trabalhador
          </button>
        )}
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

      {/* Filter tabs + search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { key: "all", label: "Todos Disponíveis" },
            { key: "team", label: "Minha Equipe" },
            { key: "marketplace", label: "Marketplace Público" },
            { key: "blocked", label: "Bloqueados" },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setScope(t.key as typeof scope)}
              className={`px-3.5 py-2 rounded-[10px] text-[13px] font-medium transition-colors cursor-pointer ${
                scope === t.key
                  ? "bg-primary text-on-primary"
                  : "bg-surface-container-low border border-outline-variant text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-2.5 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome ou telefone..."
              className="pl-9 pr-3 py-2 rounded-[10px] border border-outline-variant bg-surface-container-low text-[13px] text-on-surface placeholder:text-on-surface-variant/70 w-52 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
          </div>
          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="">Todas funções</option>
            {SPECIALTIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
          >
            <option value="score">Melhor Pontuação</option>
            <option value="recent">Mais Recentes</option>
            <option value="rate">Menor Diária</option>
          </select>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-surface-container-low rounded-[20px] border border-outline-variant p-5 flex flex-col gap-4"
        >
          <div className="grid sm:grid-cols-3 gap-3.5">
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Nome Completo</span>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">WhatsApp</span>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="11999990000"
                className={`${inputCls} tabular-nums`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Função Principal</span>
              <select
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className={inputCls}
              >
                {SPECIALTIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Cidade</span>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Diária Base (R$)</span>
              <input
                type="number"
                required
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                className={`${inputCls} tabular-nums`}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Chave PIX</span>
              <input
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="Opcional"
                className={inputCls}
              />
            </label>
          </div>

          <label className="flex items-center gap-2.5 bg-surface-container border border-outline-variant rounded-xl p-3 text-[13px] text-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="w-4 h-4 accent-primary"
            />
            <span>
              <strong>Cadastro privado</strong> — não aparecer para outras empresas do SaaS
            </span>
          </label>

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
              {saving ? "Salvando..." : "Salvar Trabalhador"}
            </button>
          </div>
        </form>
      )}

      {workers.length === 0 ? (
        <div className="bg-surface-container-low rounded-[20px] border border-outline-variant p-8 text-center text-[14px] text-on-surface-variant">
          Nenhum trabalhador encontrado para os filtros selecionados.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedWorkers.map((w) => {
            const score = performanceScore(w);
            return (
            <article
              key={w.id}
              className="bg-surface-container-low rounded-[20px] border border-outline-variant p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[14px] font-semibold text-on-surface truncate">
                      {w.full_name}
                    </h3>
                    <p className="text-[12px] font-medium text-on-surface-variant flex items-center gap-1 mt-0.5 tabular-nums">
                      <Phone className="w-3 h-3 shrink-0" /> {w.phone}
                    </p>
                  </div>
                  {w.is_marketplace_visible ? (
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium bg-success-container text-on-success-container px-2.5 py-0.5 rounded-full shrink-0">
                      <Globe className="w-3 h-3" /> Público
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium bg-surface-container text-on-surface-variant px-2.5 py-0.5 rounded-full shrink-0">
                      <Lock className="w-3 h-3" /> Privado
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {w.specialties.map((s) => (
                    <span
                      key={s}
                      className="text-[11px] font-medium bg-surface-container border border-outline-variant text-on-surface px-2 py-0.5 rounded-md"
                    >
                      {s}
                    </span>
                  ))}
                  {w.has_own_tools && (
                    <span className="text-[11px] font-medium bg-secondary-container text-on-secondary-container px-2 py-0.5 rounded-md">
                      Ferramentas próprias
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2.5 pt-3 border-t border-outline-variant">
                <div className="flex items-center justify-between text-[12px] text-on-surface-variant tabular-nums">
                  <span className="flex items-center gap-1 font-medium text-on-surface">
                    <Star className="w-3.5 h-3.5 text-warning fill-warning" />
                    {w.rating_avg.toFixed(1)} ({w.rating_count || 0}) • {w.punctuality_score.toFixed(0)}%
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      score >= 80
                        ? "bg-success-container text-on-success-container"
                        : score >= 60
                        ? "bg-warning-container text-on-warning-container"
                        : "bg-error-container text-on-error-container"
                    }`}
                  >
                    Score {score}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-on-surface tabular-nums">
                    R$ {w.expected_daily_rate.toFixed(0)}/dia
                  </span>
                  <button
                    type="button"
                    onClick={() => openReviews(w)}
                    className="text-[12px] font-medium text-on-surface-variant hover:text-on-surface underline-offset-2 hover:underline cursor-pointer"
                  >
                    Ver avaliações
                  </button>
                </div>

                {!isSupervisor && (
                  <div className="flex flex-wrap gap-1.5">
                    {!w.tenant_status ? (
                      <button
                        onClick={() =>
                          updateTenantStatus(
                            w.id,
                            { status: "APPROVED" },
                            `${w.full_name} adicionado à equipe!`
                          )
                        }
                        className="w-full text-[12px] font-medium bg-primary text-on-primary hover:opacity-95 py-2 rounded-[10px] cursor-pointer transition"
                      >
                        Adicionar à Minha Equipe
                      </button>
                    ) : w.tenant_status === "BLOCKED" ? (
                      <button
                        onClick={() =>
                          updateTenantStatus(
                            w.id,
                            { status: "APPROVED" },
                            `${w.full_name} reativado na equipe!`
                          )
                        }
                        className="w-full text-[12px] font-medium bg-success-container text-on-success-container hover:opacity-90 py-2 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Desbloquear / Reativar
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => openEdit(w)}
                          className="flex-1 text-[12px] font-medium bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface py-1.5 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Editar
                        </button>
                        <button
                          onClick={() =>
                            updateTenantStatus(
                              w.id,
                              {
                                status: "APPROVED",
                                is_exclusive_private: w.is_marketplace_visible,
                              },
                              w.is_marketplace_visible
                                ? "Marcado como privado!"
                                : "Liberado para marketplace!"
                            )
                          }
                          className="flex-1 text-[12px] font-medium bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface py-1.5 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                        >
                          {w.is_marketplace_visible ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Globe className="w-3.5 h-3.5" />
                          )}
                          {w.is_marketplace_visible ? "Privar" : "Publicar"}
                        </button>
                        <button
                          onClick={() =>
                            updateTenantStatus(
                              w.id,
                              { status: "BLOCKED" },
                              `${w.full_name} bloqueado nesta empresa.`
                            )
                          }
                          className="text-[12px] font-medium bg-error-container text-on-error-container hover:opacity-90 px-2.5 py-1.5 rounded-[10px] cursor-pointer"
                          title="Bloquear trabalhador"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </article>
            );
          })}
        </div>
      )}

      {/* Worker Reviews History Modal */}
      {reviewsWorker && (
        <div className="fixed inset-0 z-50 bg-on-surface/35 flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant rounded-[20px] max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <div>
                <h2 className="text-[18px] font-semibold text-on-surface">{reviewsWorker.full_name}</h2>
                <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
                  Média {reviewsWorker.rating_avg.toFixed(1)}★ ({reviewsWorker.rating_count || 0} avaliações) • Pontualidade {reviewsWorker.punctuality_score.toFixed(0)}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewsWorker(null)}
                className="p-1 rounded-md text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {workerReviews.length === 0 ? (
              <p className="text-[14px] text-on-surface-variant py-4 text-center">
                Nenhuma avaliação registrada ainda para este trabalhador.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-outline-variant">
                {workerReviews.map((r) => (
                  <div key={r.id} className="py-3 flex flex-col gap-1.5 first:pt-1 last:pb-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-on-surface">
                        Qualidade {r.rating}★ • Postura {r.behavior_rating ?? r.rating}★ • Pontualidade {r.punctuality_rating}★
                      </span>
                      <span className="text-on-surface-variant tabular-nums">
                        {new Date(r.created_at).toLocaleDateString("pt-BR")}
                      </span>
                    </div>
                    {r.tags && r.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {r.tags.map((t) => (
                          <span key={t} className="text-[11px] bg-surface-container border border-outline-variant px-2 py-0.5 rounded-full text-on-surface">
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    {r.comment && (
                      <p className="text-[13px] text-on-surface bg-surface border border-outline-variant rounded-lg p-2.5">
                        {r.comment}
                      </p>
                    )}
                    <p className="text-[11px] text-on-surface-variant">
                      Por {r.reviewer_name || r.reviewer_role} {r.work_site_name ? `• ${r.work_site_name}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-on-surface/35 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-surface-container-low border border-outline-variant rounded-[20px] max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h2 className="text-[18px] font-semibold text-on-surface">Editar Trabalhador</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded-md text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Nome Completo</span>
              <input
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={inputCls}
              />
            </label>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-on-surface">Especialidades</span>
              <div className="flex flex-wrap gap-1.5">
                {SPECIALTIES.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => toggleEditSpec(sp)}
                    className={`text-[12px] font-medium px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                      editSpecs.includes(sp)
                        ? "bg-primary border-primary text-on-primary"
                        : "bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container"
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Cidade</span>
                <input
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Bairro</span>
                <input
                  value={editNeighborhood}
                  onChange={(e) => setEditNeighborhood(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Diária (R$)</span>
                <input
                  type="number"
                  value={editRate}
                  onChange={(e) => setEditRate(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-on-surface">Experiência (anos)</span>
                <input
                  type="number"
                  value={editExp}
                  onChange={(e) => setEditExp(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Chave PIX</span>
              <input
                value={editPix}
                onChange={(e) => setEditPix(e.target.value)}
                className={inputCls}
              />
            </label>
            <div className="flex flex-col gap-2 text-[13px] text-on-surface">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editTools}
                  onChange={(e) => setEditTools(e.target.checked)}
                  className="accent-primary w-4 h-4"
                />
                Possui ferramentas próprias
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editAvailable}
                  onChange={(e) => setEditAvailable(e.target.checked)}
                  className="accent-primary w-4 h-4"
                />
                Disponível para novas vagas
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editVisible}
                  onChange={(e) => setEditVisible(e.target.checked)}
                  className="accent-primary w-4 h-4"
                />
                Visível no marketplace para outras empresas
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Salvando..." : "Salvar Alterações"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
