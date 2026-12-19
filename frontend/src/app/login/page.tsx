"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  HardHat,
  Building2,
  Smartphone,
  KeyRound,
  ArrowRight,
  ShieldCheck,
  ClipboardCheck,
} from "lucide-react";
import { apiFetch, homeRouteForRole, saveAuth } from "@/lib/api";
import type { AuthResponse } from "@/types";

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"employer" | "worker" | "signup">("employer");

  // Employer login
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Tenant signup
  const [companyName, setCompanyName] = useState("");
  const [document, setDocument] = useState("");
  const [adminName, setAdminName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPhone, setSignupPhone] = useState("");
  const [signupPassword, setSignupPassword] = useState("");

  // Worker OTP
  const [workerPhone, setWorkerPhone] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function performLogin(loginEmail: string, loginPass: string, demoKey?: string) {
    setError(null);
    if (demoKey) setDemoLoading(demoKey);
    else setLoading(true);
    try {
      const res = await apiFetch<AuthResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      saveAuth(res.access_token, res.user);
      router.push(homeRouteForRole(res.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao entrar");
    } finally {
      setLoading(false);
      setDemoLoading(null);
    }
  }

  async function handleEmployerLogin(e: React.FormEvent) {
    e.preventDefault();
    await performLogin(email, password);
  }

  async function handleSignupTenant(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<AuthResponse>("/api/auth/signup-tenant", {
        method: "POST",
        body: JSON.stringify({
          company_name: companyName,
          document: document || null,
          admin_name: adminName,
          email: signupEmail,
          phone: signupPhone || null,
          password: signupPassword,
        }),
      });
      saveAuth(res.access_token, res.user);
      router.push("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cadastrar empresa");
    } finally {
      setLoading(false);
    }
  }

  async function requestOtpForPhone(phone: string, isDemo = false) {
    setError(null);
    if (isDemo) setDemoLoading("worker");
    else setLoading(true);
    try {
      const res = await apiFetch<{ status: string; dev_code?: string }>("/api/auth/otp/request", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      setWorkerPhone(phone);
      setTab("worker");
      setOtpSent(true);
      if (res.dev_code) {
        setDevOtpHint(res.dev_code);
        setOtpCode(res.dev_code);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar código");
    } finally {
      setLoading(false);
      setDemoLoading(null);
    }
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    await requestOtpForPhone(workerPhone);
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<AuthResponse>("/api/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({ phone: workerPhone, code: otpCode }),
      });
      saveAuth(res.access_token, res.user);
      router.push("/worker");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Código inválido");
    } finally {
      setLoading(false);
    }
  }

  const busy = loading || demoLoading !== null;

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
        <div className="bg-slate-900 px-6 py-6 text-white flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shadow">
            <HardHat className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">ServiceSAAS</h1>
            <p className="text-xs text-slate-300">
              Obras, Pedreiros &amp; Serventes via WhatsApp + Ponto GPS
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold">
          <button
            type="button"
            onClick={() => { setTab("employer"); setError(null); }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition ${
              tab === "employer"
                ? "border-amber-500 text-slate-900 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Building2 className="w-4 h-4" />
            Empregador
          </button>
          <button
            type="button"
            onClick={() => { setTab("worker"); setError(null); }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition ${
              tab === "worker"
                ? "border-amber-500 text-slate-900 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Smartphone className="w-4 h-4" />
            Trabalhador
          </button>
          <button
            type="button"
            onClick={() => { setTab("signup"); setError(null); }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition ${
              tab === "signup"
                ? "border-amber-500 text-slate-900 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <KeyRound className="w-4 h-4" />
            Nova Empresa
          </button>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {tab === "employer" && (
            <form onSubmit={handleEmployerLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  E-mail Corporativo
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="gestor@horizonte.com.br"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Senha
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold py-2.5 rounded-lg flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                {loading ? "Entrando..." : "Acessar Painel"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {tab === "worker" && (
            <div className="space-y-4">
              {!otpSent ? (
                <form onSubmit={handleRequestOtp} className="space-y-4">
                  <p className="text-xs text-slate-600">
                    Entre sem senha! Enviamos um código de 6 dígitos diretamente no seu WhatsApp.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Seu WhatsApp (com DDD)
                    </label>
                    <input
                      type="tel"
                      required
                      value={workerPhone}
                      onChange={(e) => setWorkerPhone(e.target.value)}
                      placeholder="11999990001"
                      className="w-full rounded-lg border border-slate-300 px-3 py-3 text-base font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-lg transition disabled:opacity-50"
                  >
                    {loading ? "Enviando..." : "Receber Código no WhatsApp"}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  {devOtpHint && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                      Modo Simulador ativo — código enviado: <strong>{devOtpHint}</strong>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Código de 6 dígitos
                    </label>
                    <input
                      type="text"
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="000000"
                      className="w-full rounded-lg border border-slate-300 px-3 py-3 text-center text-xl tracking-widest font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold py-3 rounded-lg transition disabled:opacity-50"
                  >
                    {loading ? "Validando..." : "Entrar no App do Trabalhador"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOtpSent(false)}
                    className="w-full text-xs text-slate-500 hover:text-slate-800"
                  >
                    Trocar número
                  </button>
                </form>
              )}
            </div>
          )}

          {tab === "signup" && (
            <form onSubmit={handleSignupTenant} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome da Construtora / Empreiteira
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex: Construtora Alvorada"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">CNPJ/CPF</label>
                  <input
                    type="text"
                    value={document}
                    onChange={(e) => setDocument(e.target.value)}
                    placeholder="Opcional"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp</label>
                  <input
                    type="tel"
                    value={signupPhone}
                    onChange={(e) => setSignupPhone(e.target.value)}
                    placeholder="11999990000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Seu Nome</label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Nome do responsável"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  placeholder="contato@empresa.com.br"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Senha</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold py-2.5 rounded-lg transition disabled:opacity-50"
              >
                {loading ? "Criando empresa..." : "Criar Conta Multi-Tenant"}
              </button>
            </form>
          )}

          {/* Quick demo shortcuts (1-click instant login) */}
          <div className="mt-6 pt-4 border-t border-slate-200">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              Acesso Rápido Demo (1 clique)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => performLogin("gestor@horizonte.com.br", "gestor123", "gestor")}
                className="text-xs border border-amber-200 bg-amber-50/70 hover:bg-amber-100 rounded-lg py-2.5 px-2 text-slate-900 font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
              >
                <Building2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                {demoLoading === "gestor" ? "Entrando..." : "Gestor Horizonte"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => performLogin("mestre@horizonte.com.br", "mestre123", "mestre")}
                className="text-xs border border-blue-200 bg-blue-50/70 hover:bg-blue-100 rounded-lg py-2.5 px-2 text-slate-900 font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                {demoLoading === "mestre" ? "Entrando..." : "Mestre de Obras"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => requestOtpForPhone("5511999990001", true)}
                className="text-xs border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 rounded-lg py-2.5 px-2 text-slate-900 font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
              >
                <Smartphone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                {demoLoading === "worker" ? "Gerando OTP..." : "João Pedreiro"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => performLogin("superadmin@servicesaas.com.br", "admin123", "superadmin")}
                className="text-xs border border-slate-300 bg-slate-100 hover:bg-slate-200 rounded-lg py-2.5 px-2 text-slate-900 font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                {demoLoading === "superadmin" ? "Entrando..." : "SuperAdmin SaaS"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
