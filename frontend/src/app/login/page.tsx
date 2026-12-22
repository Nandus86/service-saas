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
  Mail,
  Lock,
  Phone,
  MapPin,
  MessageSquare,
  FileText,
} from "lucide-react";
import { apiFetch, homeRouteForRole, saveAuth } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";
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
    <div className="min-h-screen text-on-surface flex items-center justify-center p-5 sm:p-7">
      <ThemeToggle variant="floating" />
      <main className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Minimalist Brand Column */}
        <section className="lg:col-span-5 bg-surface-container/75 backdrop-blur-xl border border-outline-variant rounded-[20px] p-7 flex flex-col justify-between gap-7">
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                <HardHat className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-[18px] font-semibold leading-6 tracking-[-0.2px] text-on-surface">
                  ServiceSAAS
                </h1>
                <p className="text-[12px] font-medium text-on-surface-variant">
                  Obras &amp; Ponto GPS
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h2 className="text-[28px] sm:text-[36px] font-semibold leading-[1.16] tracking-[-0.75px] text-on-surface text-balance">
                Gestão simples para o seu canteiro.
              </h2>
              <p className="text-[14px] leading-[21px] text-on-surface-variant text-pretty">
                Conecte construtoras, mestres de obra e trabalhadores via WhatsApp com ponto por
                GPS e fechamento semanal.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-outline-variant pt-5">
            <div className="flex items-center gap-2.5 text-on-surface-variant text-[14px]">
              <MapPin className="w-[18px] h-[18px] shrink-0" />
              <span>Geofence automático por raio da obra</span>
            </div>
            <div className="flex items-center gap-2.5 text-on-surface-variant text-[14px]">
              <MessageSquare className="w-[18px] h-[18px] shrink-0" />
              <span>Login sem senha via código no WhatsApp</span>
            </div>
            <div className="flex items-center gap-2.5 text-on-surface-variant text-[14px]">
              <FileText className="w-[18px] h-[18px] shrink-0" />
              <span>Folha semanal e recibos em PDF</span>
            </div>
          </div>
        </section>

        {/* Right Auth Card */}
        <section className="lg:col-span-7 glass-card border border-outline-variant rounded-[20px] p-7 flex flex-col justify-between gap-5">
          <div className="flex flex-col gap-5">
            {/* Segmented Horizontal Tabs */}
            <div
              role="tablist"
              aria-label="Tipo de acesso"
              className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant"
            >
              <button
                role="tab"
                type="button"
                aria-selected={tab === "employer"}
                onClick={() => {
                  setTab("employer");
                  setError(null);
                }}
                className={`py-2 px-2 rounded-md text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  tab === "employer"
                    ? "bg-surface-container-low text-on-surface border border-outline-variant"
                    : "text-on-surface-variant hover:text-on-surface border border-transparent"
                }`}
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="truncate">Empregador</span>
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={tab === "worker"}
                onClick={() => {
                  setTab("worker");
                  setError(null);
                }}
                className={`py-2 px-2 rounded-md text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  tab === "worker"
                    ? "bg-surface-container-low text-on-surface border border-outline-variant"
                    : "text-on-surface-variant hover:text-on-surface border border-transparent"
                }`}
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span className="truncate">Trabalhador</span>
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={tab === "signup"}
                onClick={() => {
                  setTab("signup");
                  setError(null);
                }}
                className={`py-2 px-2 rounded-md text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  tab === "signup"
                    ? "bg-surface-container-low text-on-surface border border-outline-variant"
                    : "text-on-surface-variant hover:text-on-surface border border-transparent"
                }`}
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                <span className="truncate">Nova Empresa</span>
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-error-container border border-outline-variant px-3.5 py-2.5 text-sm text-on-error-container">
                {error}
              </div>
            )}

            {tab === "employer" && (
              <form onSubmit={handleEmployerLogin} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[13px] font-medium text-on-surface">
                    E-mail Corporativo
                  </span>
                  <div className="relative flex items-center">
                    <Mail className="w-[18px] h-[18px] text-on-surface-variant absolute left-3 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="gestor@horizonte.com.br"
                      className="w-full rounded-[10px] border border-outline-variant bg-surface pl-10 pr-3 py-3 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[13px] font-medium text-on-surface">Senha</span>
                  <div className="relative flex items-center">
                    <Lock className="w-[18px] h-[18px] text-on-surface-variant absolute left-3 pointer-events-none" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-[10px] border border-outline-variant bg-surface pl-10 pr-3 py-3 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full mt-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[10px] bg-primary text-on-primary text-[13px] font-medium hover:opacity-95 active:scale-[0.99] transition cursor-pointer disabled:opacity-50"
                >
                  <span>{loading ? "Entrando..." : "Acessar Painel"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {tab === "worker" && (
              <div className="flex flex-col gap-3">
                {!otpSent ? (
                  <form onSubmit={handleRequestOtp} className="flex flex-col gap-3">
                    <p className="text-[14px] leading-[21px] text-on-surface-variant">
                      Entre sem senha. Enviamos um código de 6 dígitos diretamente no seu WhatsApp.
                    </p>
                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] font-medium text-on-surface">
                        Seu WhatsApp (com DDD)
                      </span>
                      <div className="relative flex items-center">
                        <Phone className="w-[18px] h-[18px] text-on-surface-variant absolute left-3 pointer-events-none" />
                        <input
                          type="tel"
                          required
                          inputMode="numeric"
                          value={workerPhone}
                          onChange={(e) => setWorkerPhone(e.target.value)}
                          placeholder="11999990001"
                          className="w-full rounded-[10px] border border-outline-variant bg-surface pl-10 pr-3 py-3 text-[14px] tabular-nums text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                        />
                      </div>
                    </label>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[10px] bg-primary text-on-primary text-[13px] font-medium hover:opacity-95 active:scale-[0.99] transition cursor-pointer disabled:opacity-50"
                    >
                      {loading ? "Enviando..." : "Receber Código no WhatsApp"}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="flex flex-col gap-3">
                    {devOtpHint && (
                      <div className="rounded-xl bg-warning-container border border-outline-variant px-3.5 py-2.5 text-[12px] text-on-warning-container">
                        Modo Simulador ativo — código enviado:{" "}
                        <strong className="tabular-nums font-semibold">{devOtpHint}</strong>
                      </div>
                    )}
                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] font-medium text-on-surface">
                        Código de 6 dígitos
                      </span>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="000000"
                        className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-3 text-center text-xl tracking-[0.25em] font-semibold tabular-nums text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[10px] bg-primary text-on-primary text-[13px] font-medium hover:opacity-95 active:scale-[0.99] transition cursor-pointer disabled:opacity-50"
                    >
                      {loading ? "Validando..." : "Entrar no App do Trabalhador"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOtpSent(false)}
                      className="w-full text-[12px] font-medium text-on-surface-variant hover:text-on-surface cursor-pointer py-1"
                    >
                      Trocar número
                    </button>
                  </form>
                )}
              </div>
            )}

            {tab === "signup" && (
              <form onSubmit={handleSignupTenant} className="flex flex-col gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[13px] font-medium text-on-surface">
                    Nome da Construtora / Empreiteira
                  </span>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Ex: Construtora Alvorada"
                    className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[13px] font-medium text-on-surface">CNPJ/CPF</span>
                    <input
                      type="text"
                      value={document}
                      onChange={(e) => setDocument(e.target.value)}
                      placeholder="Opcional"
                      className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[13px] font-medium text-on-surface">WhatsApp</span>
                    <input
                      type="tel"
                      value={signupPhone}
                      onChange={(e) => setSignupPhone(e.target.value)}
                      placeholder="11999990000"
                      className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] tabular-nums text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-[13px] font-medium text-on-surface">Seu Nome</span>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Nome do responsável"
                    className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[13px] font-medium text-on-surface">E-mail</span>
                    <input
                      type="email"
                      required
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder="contato@empresa.com.br"
                      className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[13px] font-medium text-on-surface">Senha</span>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full mt-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[10px] bg-primary text-on-primary text-[13px] font-medium hover:opacity-95 active:scale-[0.99] transition cursor-pointer disabled:opacity-50"
                >
                  {loading ? "Criando empresa..." : "Criar Conta Multi-Tenant"}
                </button>
              </form>
            )}
          </div>

          {/* Quick Demo Shortcuts */}
          <div className="pt-4 border-t border-outline-variant flex flex-col gap-2.5">
            <p className="text-[12px] font-medium text-on-surface-variant">
              Acesso Rápido Demo (1 clique)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => performLogin("gestor@horizonte.com.br", "gestor123", "gestor")}
                className="flex items-center justify-start gap-2 px-3 py-2.5 rounded-[10px] bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface text-[13px] font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                <Building2 className="w-[18px] h-[18px] text-on-surface-variant shrink-0" />
                <span className="truncate">
                  {demoLoading === "gestor" ? "Entrando..." : "Gestor Horizonte"}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => performLogin("mestre@horizonte.com.br", "mestre123", "mestre")}
                className="flex items-center justify-start gap-2 px-3 py-2.5 rounded-[10px] bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface text-[13px] font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                <ClipboardCheck className="w-[18px] h-[18px] text-on-surface-variant shrink-0" />
                <span className="truncate">
                  {demoLoading === "mestre" ? "Entrando..." : "Mestre de Obras"}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => requestOtpForPhone("5511999990001", true)}
                className="flex items-center justify-start gap-2 px-3 py-2.5 rounded-[10px] bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface text-[13px] font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                <Smartphone className="w-[18px] h-[18px] text-on-surface-variant shrink-0" />
                <span className="truncate">
                  {demoLoading === "worker" ? "Gerando OTP..." : "João Pedreiro"}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => performLogin("superadmin@servicesaas.com.br", "admin123", "superadmin")}
                className="flex items-center justify-start gap-2 px-3 py-2.5 rounded-[10px] bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface text-[13px] font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-[18px] h-[18px] text-on-surface-variant shrink-0" />
                <span className="truncate">
                  {demoLoading === "superadmin" ? "Entrando..." : "SuperAdmin SaaS"}
                </span>
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
