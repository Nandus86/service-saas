"use client";

import { useEffect, useState } from "react";
import { UserPlus, Power } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Tenant, User } from "@/types";

export default function ConfiguracoesPage() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [document, setDocument] = useState("");
  const [defaultRadius, setDefaultRadius] = useState("150");
  const [requireSelfie, setRequireSelfie] = useState(false);
  const [lateTolerance, setLateTolerance] = useState("15");
  const [waveSize, setWaveSize] = useState("5");
  const [offerTtl, setOfferTtl] = useState("60");
  const [useMarketplace, setUseMarketplace] = useState(true);
  const [allowDirectContact, setAllowDirectContact] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Team staff users
  const [staff, setStaff] = useState<User[]>([]);
  const [showNewStaff, setShowNewStaff] = useState(false);
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRole, setStaffRole] = useState("SUPERVISOR");

  async function loadStaff() {
    const users = await apiFetch<User[]>("/api/tenants/current/users");
    setStaff(users);
  }

  useEffect(() => {
    Promise.all([
      apiFetch<Tenant>("/api/tenants/current"),
      apiFetch<User[]>("/api/tenants/current/users"),
    ]).then(([t, users]) => {
      setTenant(t);
      setCompanyName(t.name);
      setDocument(t.document || "");
      const s = t.settings || {};
      setDefaultRadius(String(s.default_geofence_radius_meters ?? 150));
      setRequireSelfie(Boolean(s.require_selfie_on_punch ?? false));
      setLateTolerance(String(s.late_tolerance_minutes ?? 15));
      setWaveSize(String(s.wave_size ?? 5));
      setOfferTtl(String(s.offer_ttl_minutes ?? 60));
      setUseMarketplace(Boolean(s.use_shared_marketplace ?? true));
      setAllowDirectContact(Boolean(s.allow_direct_contact_after_accept ?? false));
      setStaff(users);
    });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch("/api/tenants/current", {
        method: "PATCH",
        body: JSON.stringify({
          name: companyName,
          document: document || null,
          settings: {
            default_geofence_radius_meters: parseInt(defaultRadius, 10),
            require_selfie_on_punch: requireSelfie,
            late_tolerance_minutes: parseInt(lateTolerance, 10),
            wave_size: parseInt(waveSize, 10),
            offer_ttl_minutes: parseInt(offerTtl, 10),
            use_shared_marketplace: useMarketplace,
            allow_direct_contact_after_accept: allowDirectContact,
          },
        }),
      });
      setFeedback({ ok: true, msg: "Configurações da empresa salvas com sucesso!" });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao salvar" });
    }
  }

  async function handleCreateStaff(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch("/api/tenants/current/users", {
        method: "POST",
        body: JSON.stringify({
          full_name: staffName,
          email: staffEmail,
          phone: staffPhone || null,
          password: staffPassword,
          role: staffRole,
        }),
      });
      setShowNewStaff(false);
      setStaffName("");
      setStaffEmail("");
      setStaffPhone("");
      setStaffPassword("");
      setFeedback({ ok: true, msg: "Usuário adicionado à equipe!" });
      await loadStaff();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao criar usuário" });
    }
  }

  async function toggleStaffActive(u: User) {
    await apiFetch(`/api/tenants/current/users/${u.id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: !u.is_active }),
    });
    await loadStaff();
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Configurações da Empresa</h1>
        <p className="text-sm text-slate-500">
          Regras de ponto,matching e gestão de equipe para <strong>{tenant?.name}</strong>.
        </p>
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

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-sm">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nome da Empresa</label>
            <input required value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">CNPJ / CPF</label>
            <input value={document} onChange={(e) => setDocument(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Raio Padrão de Geofence (m)</label>
            <input type="number" value={defaultRadius} onChange={(e) => setDefaultRadius(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tolerância de Atraso (min)</label>
            <input type="number" value={lateTolerance} onChange={(e) => setLateTolerance(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tamanho da Onda de Disparo</label>
            <input type="number" min={1} max={50} value={waveSize} onChange={(e) => setWaveSize(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Validade do Convite (min)</label>
            <input type="number" min={5} value={offerTtl} onChange={(e) => setOfferTtl(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={requireSelfie} onChange={(e) => setRequireSelfie(e.target.checked)} />
          Exigir selfie ao bater ponto por padrão
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={useMarketplace} onChange={(e) => setUseMarketplace(e.target.checked)} />
          Buscar também trabalhadores públicos do marketplace ao abrir vagas
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={allowDirectContact} onChange={(e) => setAllowDirectContact(e.target.checked)} />
          Liberar número direto do empregador após aceite
        </label>

        <button type="submit" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2.5 rounded-lg">
          Salvar Alterações
        </button>
      </form>

      {/* Equipe Gestora & Mestres de Obras */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-slate-900">Equipe Gestora &amp; Mestres de Obras</h2>
            <p className="text-xs text-slate-500">Cadastre mestres de obras (SUPERVISOR) ou novos gestores.</p>
          </div>
          <button
            onClick={() => setShowNewStaff(!showNewStaff)}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3.5 py-2 rounded-lg flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" /> Adicionar Membro
          </button>
        </div>

        {showNewStaff && (
          <form onSubmit={handleCreateStaff} className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid sm:grid-cols-2 gap-3">
            <input required placeholder="Nome completo" value={staffName} onChange={(e) => setStaffName(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            <input required type="email" placeholder="E-mail de acesso" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            <input placeholder="WhatsApp (opcional)" value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            <input required type="password" minLength={6} placeholder="Senha (mín. 6)" value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            <select value={staffRole} onChange={(e) => setStaffRole(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="SUPERVISOR">Mestre de Obras (SUPERVISOR)</option>
              <option value="EMPLOYER">Empregador (EMPLOYER)</option>
              <option value="TENANT_ADMIN">Administrador (TENANT_ADMIN)</option>
            </select>
            <button type="submit" className="bg-amber-500 text-slate-950 font-semibold text-sm rounded-lg py-2">
              Criar Acesso
            </button>
          </form>
        )}

        <div className="divide-y divide-slate-100">
          {staff.map((u) => (
            <div key={u.id} className="py-3 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-sm text-slate-900">{u.full_name}</p>
                <p className="text-xs text-slate-500">
                  {u.email} • <strong>{u.role}</strong>
                </p>
              </div>
              <button
                onClick={() => toggleStaffActive(u)}
                className={`text-xs font-semibold px-3 py-1.5 rounded-lg inline-flex items-center gap-1 ${
                  u.is_active ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-slate-200 text-slate-600"
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {u.is_active ? "Ativo" : "Inativo"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
