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
  const [allowOvertime, setAllowOvertime] = useState(true);
  const [overtimeMultiplier, setOvertimeMultiplier] = useState("1.5");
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
      setAllowOvertime(Boolean(s.allow_overtime ?? true));
      setOvertimeMultiplier(String(s.overtime_multiplier ?? 1.5));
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
            allow_overtime: allowOvertime,
            overtime_multiplier: parseFloat(overtimeMultiplier) || 1.5,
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

  const inputCls =
    "w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none";

  return (
    <div className="max-w-3xl flex flex-col gap-5">
      <header>
        <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
          Configurações da Empresa
        </h1>
        <p className="text-[14px] text-on-surface-variant">
          Regras de ponto, matching e gestão de equipe para <strong>{tenant?.name}</strong>.
        </p>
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

      <form
        onSubmit={handleSave}
        className="bg-surface-container-low rounded-[20px] border border-outline-variant p-6 flex flex-col gap-4"
      >
        <div className="grid sm:grid-cols-2 gap-3.5">
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Nome da Empresa</span>
            <input required value={companyName} onChange={(e) => setCompanyName(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">CNPJ / CPF</span>
            <input value={document} onChange={(e) => setDocument(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Raio Padrão de Geofence (m)</span>
            <input type="number" value={defaultRadius} onChange={(e) => setDefaultRadius(e.target.value)} className={`${inputCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Tolerância de Atraso (min)</span>
            <input type="number" value={lateTolerance} onChange={(e) => setLateTolerance(e.target.value)} className={`${inputCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Tamanho da Onda de Disparo</span>
            <input type="number" min={1} max={50} value={waveSize} onChange={(e) => setWaveSize(e.target.value)} className={`${inputCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Validade do Convite (min)</span>
            <input type="number" min={5} value={offerTtl} onChange={(e) => setOfferTtl(e.target.value)} className={`${inputCls} tabular-nums`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-on-surface">Multiplicador de Hora Extra</span>
            <select value={overtimeMultiplier} onChange={(e) => setOvertimeMultiplier(e.target.value)} className={inputCls}>
              <option value="1.5">1.5x (+50% padrão)</option>
              <option value="2.0">2.0x (+100% domingos/feriados)</option>
              <option value="1.0">1.0x (hora simples)</option>
            </select>
          </label>
        </div>

        <div className="flex flex-col gap-2.5 bg-surface-container border border-outline-variant rounded-xl p-4 text-[13px] text-on-surface">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={allowOvertime} onChange={(e) => setAllowOvertime(e.target.checked)} className="accent-primary w-4 h-4" />
            Permitir contabilização e pagamento automático de horas extras
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={requireSelfie} onChange={(e) => setRequireSelfie(e.target.checked)} className="accent-primary w-4 h-4" />
            Exigir selfie ao bater ponto por padrão
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={useMarketplace} onChange={(e) => setUseMarketplace(e.target.checked)} className="accent-primary w-4 h-4" />
            Buscar também trabalhadores públicos do marketplace ao abrir vagas
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={allowDirectContact} onChange={(e) => setAllowDirectContact(e.target.checked)} className="accent-primary w-4 h-4" />
            Liberar número direto do empregador após aceite
          </label>
        </div>

        <div>
          <button
            type="submit"
            className="bg-primary hover:opacity-95 text-on-primary font-medium text-[13px] px-5 py-2.5 rounded-[10px] cursor-pointer transition"
          >
            Salvar Alterações
          </button>
        </div>
      </form>

      {/* Equipe Gestora & Mestres de Obras */}
      <section className="bg-surface-container-low rounded-[20px] border border-outline-variant p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-on-surface">Equipe Gestora &amp; Mestres de Obras</h2>
            <p className="text-[12px] text-on-surface-variant">
              Cadastre mestres de obras (SUPERVISOR) ou novos gestores.
            </p>
          </div>
          <button
            onClick={() => setShowNewStaff(!showNewStaff)}
            className="bg-primary hover:opacity-95 text-on-primary text-[13px] font-medium px-3.5 py-2 rounded-[10px] flex items-center gap-1.5 cursor-pointer transition"
          >
            <UserPlus className="w-4 h-4" /> Adicionar Membro
          </button>
        </div>

        {showNewStaff && (
          <form
            onSubmit={handleCreateStaff}
            className="bg-surface-container border border-outline-variant rounded-xl p-4 grid sm:grid-cols-2 gap-3"
          >
            <input required placeholder="Nome completo" value={staffName} onChange={(e) => setStaffName(e.target.value)} className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-2 text-[14px] text-on-surface focus:border-primary focus:outline-none" />
            <input required type="email" placeholder="E-mail de acesso" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-2 text-[14px] text-on-surface focus:border-primary focus:outline-none" />
            <input placeholder="WhatsApp (opcional)" value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-2 text-[14px] text-on-surface tabular-nums focus:border-primary focus:outline-none" />
            <input required type="password" minLength={6} placeholder="Senha (mín. 6)" value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-2 text-[14px] text-on-surface focus:border-primary focus:outline-none" />
            <select value={staffRole} onChange={(e) => setStaffRole(e.target.value)} className="rounded-[10px] border border-outline-variant bg-surface-container-low px-3 py-2 text-[14px] text-on-surface focus:border-primary focus:outline-none">
              <option value="SUPERVISOR">Mestre de Obras (SUPERVISOR)</option>
              <option value="EMPLOYER">Empregador (EMPLOYER)</option>
              <option value="TENANT_ADMIN">Administrador (TENANT_ADMIN)</option>
            </select>
            <button
              type="submit"
              className="bg-primary hover:opacity-95 text-on-primary font-medium text-[13px] rounded-[10px] py-2 cursor-pointer transition"
            >
              Criar Acesso
            </button>
          </form>
        )}

        <div className="divide-y divide-outline-variant">
          {staff.map((u) => (
            <div key={u.id} className="py-3 flex items-center justify-between gap-2 first:pt-1 last:pb-1">
              <div>
                <p className="font-semibold text-[14px] text-on-surface">{u.full_name}</p>
                <p className="text-[12px] text-on-surface-variant">
                  {u.email} • <strong className="text-on-surface">{u.role}</strong>
                </p>
              </div>
              <button
                onClick={() => toggleStaffActive(u)}
                className={`text-[12px] font-medium px-3 py-1 rounded-full inline-flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-90 ${
                  u.is_active
                    ? "bg-success-container text-on-success-container"
                    : "bg-surface-container text-on-surface-variant"
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {u.is_active ? "Ativo" : "Inativo"}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
