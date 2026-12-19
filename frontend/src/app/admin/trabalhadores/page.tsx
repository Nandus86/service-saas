"use client";

import { useEffect, useState } from "react";
import { Plus, Lock, Globe, Star, Phone, Search, Pencil, Ban, RotateCcw, X } from "lucide-react";
import { apiFetch, getStoredUser } from "@/lib/api";
import type { Worker } from "@/types";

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
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [isSupervisor, setIsSupervisor] = useState(false);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Trabalhadores</h1>
          <p className="text-sm text-slate-500">
            Gerencie sua equipe própria (inclusive cadastros privados) ou busque profissionais no marketplace.
          </p>
        </div>
        {!isSupervisor && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-2 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" /> Cadastrar Trabalhador
          </button>
        )}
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
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                scope === t.key
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome ou telefone..."
              className="pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs w-52"
            />
          </div>
          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
          >
            <option value="">Todas funções</option>
            {SPECIALTIES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp</label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="11999990000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Função Principal</label>
              <select
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {SPECIALTIES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cidade</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Diária Base (R$)</label>
              <input
                type="number"
                required
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Chave PIX</label>
              <input
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
            <span>
              <strong>Cadastro privado</strong> — não aparecer para outras empresas do SaaS
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg"
            >
              {saving ? "Salvando..." : "Salvar Trabalhador"}
            </button>
          </div>
        </form>
      )}

      {workers.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Nenhum trabalhador encontrado para os filtros selecionados.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {workers.map((w) => (
            <div key={w.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900">{w.full_name}</h3>
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3" /> {w.phone}
                  </p>
                </div>
                {w.is_marketplace_visible ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
                    <Globe className="w-3 h-3" /> Público
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                    <Lock className="w-3 h-3" /> Privado
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {w.specialties.map((s) => (
                  <span key={s} className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded">
                    {s}
                  </span>
                ))}
                {w.has_own_tools && (
                  <span className="text-[11px] font-medium bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                    Ferramentas próprias
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600 pt-2 border-t border-slate-100">
                <span className="flex items-center gap-1 font-semibold">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  {w.rating_avg.toFixed(1)} • {w.punctuality_score.toFixed(0)}% pontual
                </span>
                <span className="font-bold text-slate-900">R$ {w.expected_daily_rate.toFixed(0)}/dia</span>
              </div>

              {!isSupervisor && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {!w.tenant_status ? (
                    <button
                      onClick={() => updateTenantStatus(w.id, { status: "APPROVED" }, `${w.full_name} adicionado à equipe!`)}
                      className="w-full text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white py-2 rounded-lg"
                    >
                      Adicionar à Minha Equipe
                    </button>
                  ) : w.tenant_status === "BLOCKED" ? (
                    <button
                      onClick={() => updateTenantStatus(w.id, { status: "APPROVED" }, `${w.full_name} reativado na equipe!`)}
                      className="w-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-lg flex items-center justify-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Desbloquear / Reativar
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => openEdit(w)}
                        className="flex-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 py-1.5 rounded-lg flex items-center justify-center gap-1"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Editar
                      </button>
                      <button
                        onClick={() =>
                          updateTenantStatus(
                            w.id,
                            { status: "APPROVED", is_exclusive_private: w.is_marketplace_visible },
                            w.is_marketplace_visible ? "Marcado como privado!" : "Liberado para marketplace!"
                          )
                        }
                        className="flex-1 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 py-1.5 rounded-lg flex items-center justify-center gap-1"
                      >
                        {w.is_marketplace_visible ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                        {w.is_marketplace_visible ? "Privar" : "Publicar"}
                      </button>
                      <button
                        onClick={() =>
                          updateTenantStatus(w.id, { status: "BLOCKED" }, `${w.full_name} bloqueado nesta empresa.`)
                        }
                        className="text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1.5 rounded-lg"
                        title="Bloquear trabalhador"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEdit} className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="font-bold text-slate-900">Editar Trabalhador</h2>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo</label>
              <input required value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Especialidades</label>
              <div className="flex flex-wrap gap-1.5">
                {SPECIALTIES.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => toggleEditSpec(sp)}
                    className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                      editSpecs.includes(sp)
                        ? "bg-amber-500 border-amber-500 text-slate-950"
                        : "bg-white border-slate-300 text-slate-600"
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cidade</label>
                <input value={editCity} onChange={(e) => setEditCity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Bairro</label>
                <input value={editNeighborhood} onChange={(e) => setEditNeighborhood(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Diária (R$)</label>
                <input type="number" value={editRate} onChange={(e) => setEditRate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Experiência (anos)</label>
                <input type="number" value={editExp} onChange={(e) => setEditExp(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Chave PIX</label>
              <input value={editPix} onChange={(e) => setEditPix(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={editTools} onChange={(e) => setEditTools(e.target.checked)} />
                Possui ferramentas próprias
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={editAvailable} onChange={(e) => setEditAvailable(e.target.checked)} />
                Disponível para novas vagas
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={editVisible} onChange={(e) => setEditVisible(e.target.checked)} />
                Visível no marketplace para outras empresas
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-slate-600">
                Cancelar
              </button>
              <button type="submit" disabled={saving} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg">
                {saving ? "Salvando..." : "Salvar Alterações"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
