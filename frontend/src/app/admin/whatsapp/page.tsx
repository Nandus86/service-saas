"use client";

import { useEffect, useState } from "react";
import {
  Send,
  MapPin,
  Plus,
  Smartphone,
  Trash2,
  PlugZap,
  RotateCcw,
  Camera,
  QrCode,
  Webhook,
  Unplug,
  RefreshCw,
  X,
} from "lucide-react";
import { apiFetch, getStoredUser } from "@/lib/api";
import type { ChatMessage, WhatsAppInstance, WorkSite } from "@/types";

export default function WhatsAppAdminPage() {
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sites, setSites] = useState<WorkSite[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [isSupervisor, setIsSupervisor] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // New instance form
  const [name, setName] = useState("");
  const [provider, setProvider] = useState("WHATSMEOW");
  const [baseUrl, setBaseUrl] = useState("https://proposta-apiwm.yhlnt1.easypanel.host");
  const [instanceKey, setInstanceKey] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");

  // QR / Pairing modal
  const [pairingInst, setPairingInst] = useState<WhatsAppInstance | null>(null);
  const [pairingQr, setPairingQr] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [pairingStatus, setPairingStatus] = useState<string>("DISCONNECTED");
  const [pairingDetail, setPairingDetail] = useState<string>("");
  const [pairingPhone, setPairingPhone] = useState<string>("");
  const [pairingBusy, setPairingBusy] = useState<boolean>(false);

  // Simulator
  const [simPhone, setSimPhone] = useState("5511999990001");
  const [simText, setSimText] = useState("");
  const [simLat, setSimLat] = useState("-23.5675");
  const [simLon, setSimLon] = useState("-46.6789");

  async function loadMessages(phone = simPhone) {
    const msgs = await apiFetch<ChatMessage[]>(
      `/api/whatsapp/messages?phone=${encodeURIComponent(phone)}`
    );
    setMessages(msgs);
  }

  async function loadInstances() {
    const inst = await apiFetch<WhatsAppInstance[]>("/api/whatsapp/instances");
    setInstances(inst);
  }

  useEffect(() => {
    const user = getStoredUser();
    const sup = user?.role === "SUPERVISOR";
    queueMicrotask(() => setIsSupervisor(sup));
    Promise.all([
      sup ? Promise.resolve([] as WhatsAppInstance[]) : apiFetch<WhatsAppInstance[]>("/api/whatsapp/instances"),
      apiFetch<ChatMessage[]>(`/api/whatsapp/messages?phone=${encodeURIComponent("5511999990001")}`),
      apiFetch<WorkSite[]>("/api/work-sites"),
    ]).then(([inst, msgs, s]) => {
      setInstances(inst);
      setMessages(msgs);
      setSites(s);
      if (s[0]) {
        setSimLat(String(s[0].latitude));
        setSimLon(String(s[0].longitude));
      }
    });
  }, []);

  async function handleCreateInstance(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch("/api/whatsapp/instances", {
        method: "POST",
        body: JSON.stringify({
          name,
          provider,
          base_url: baseUrl || null,
          instance_key: instanceKey,
          api_token: apiToken || null,
          webhook_secret: webhookSecret || null,
          is_default: true,
        }),
      });
      setShowNew(false);
      setName("");
      setInstanceKey("");
      setApiToken("");
      setWebhookSecret("");
      setFeedback({ ok: true, msg: "Instância WhatsApp cadastrada com sucesso!" });
      await loadInstances();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao criar instância" });
    }
  }

  async function handleTestInstance(id: string) {
    setFeedback(null);
    try {
      const res = await apiFetch<{
        status: string;
        detail: string;
        qrcode?: string | null;
        paircode?: string | null;
      }>(`/api/whatsapp/instances/${id}/test`, { method: "POST" });
      setFeedback({ ok: res.status === "CONNECTED", msg: `${res.status}: ${res.detail}` });
      await loadInstances();
      return res;
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao testar conexão" });
      return null;
    }
  }

  async function handleConnectInstance(inst: WhatsAppInstance, phone?: string) {
    setPairingInst(inst);
    setPairingBusy(true);
    setPairingDetail("Solicitando sessão no WhatsMeow Basileia...");
    try {
      const res = await apiFetch<{
        status: string;
        detail: string;
        qrcode?: string | null;
        paircode?: string | null;
      }>(`/api/whatsapp/instances/${inst.id}/connect`, {
        method: "POST",
        body: JSON.stringify({ phone: phone?.trim() || null }),
      });
      setPairingStatus(res.status);
      setPairingDetail(res.detail);
      setPairingQr(res.qrcode ?? null);
      setPairingCode(res.paircode ?? null);
      await loadInstances();
    } catch (err) {
      setPairingDetail(err instanceof Error ? err.message : "Falha ao solicitar pareamento");
    } finally {
      setPairingBusy(false);
    }
  }

  async function handleRefreshPairingStatus() {
    if (!pairingInst) return;
    setPairingBusy(true);
    const res = await handleTestInstance(pairingInst.id);
    if (res) {
      setPairingStatus(res.status);
      setPairingDetail(res.detail);
      if (res.qrcode) setPairingQr(res.qrcode);
      if (res.paircode) setPairingCode(res.paircode);
      if (res.status === "CONNECTED") {
        setPairingQr(null);
        setPairingCode(null);
      }
    }
    setPairingBusy(false);
  }

  async function handleDisconnectInstance(id: string) {
    setFeedback(null);
    try {
      const res = await apiFetch<{ status: string; detail: string }>(
        `/api/whatsapp/instances/${id}/disconnect`,
        { method: "POST" }
      );
      setFeedback({ ok: true, msg: res.detail });
      await loadInstances();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao desconectar" });
    }
  }

  async function handleSyncWebhook(id: string) {
    setFeedback(null);
    try {
      const res = await apiFetch<{ status: string; webhook_url: string }>(
        `/api/whatsapp/instances/${id}/sync-webhook`,
        { method: "POST" }
      );
      setFeedback({ ok: true, msg: `Webhook sincronizado: ${res.webhook_url}` });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao sincronizar webhook" });
    }
  }

  async function handleDeleteInstance(id: string) {
    setFeedback(null);
    try {
      await apiFetch(`/api/whatsapp/instances/${id}`, { method: "DELETE" });
      setFeedback({ ok: true, msg: "Instância removida." });
      await loadInstances();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao excluir instância" });
    }
  }

  async function simulateText(textToSend: string) {
    await apiFetch("/api/whatsapp/simulate-inbound", {
      method: "POST",
      body: JSON.stringify({ phone: simPhone, message_type: "text", text: textToSend }),
    });
    setSimText("");
    await loadMessages(simPhone);
  }

  async function simulateLocation(lat = simLat, lon = simLon) {
    await apiFetch("/api/whatsapp/simulate-inbound", {
      method: "POST",
      body: JSON.stringify({
        phone: simPhone,
        message_type: "location",
        text: `Localização GPS (${lat}, ${lon})`,
        latitude: parseFloat(lat),
        longitude: parseFloat(lon),
      }),
    });
    await loadMessages(simPhone);
  }

  async function simulateSelfie() {
    await apiFetch("/api/whatsapp/simulate-inbound", {
      method: "POST",
      body: JSON.stringify({
        phone: simPhone,
        message_type: "image",
        text: "Selfie na obra",
        media_url: "/icon.svg",
      }),
    });
    await loadMessages(simPhone);
  }

  async function resetSimulator() {
    await apiFetch("/api/whatsapp/simulator/reset", {
      method: "POST",
      body: JSON.stringify({ phone: simPhone }),
    });
    setFeedback({ ok: true, msg: `Fluxo de conversa resetado para ${simPhone}!` });
  }

  function applySiteGps(farAway: boolean) {
    const s = sites[0];
    if (!s) return;
    const lat = farAway ? s.latitude + 0.012 : s.latitude;
    const lon = farAway ? s.longitude + 0.012 : s.longitude;
    setSimLat(lat.toFixed(6));
    setSimLon(lon.toFixed(6));
    setFeedback({
      ok: true,
      msg: farAway
        ? "GPS ajustado FORA do raio da obra (gera PENDING_APPROVAL)."
        : `GPS ajustado DENTRO do raio da obra ${s.name}.`,
    });
  }

  const inputCls =
    "rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
            Conexão WhatsApp &amp; Simulador
          </h1>
          <p className="text-[14px] text-on-surface-variant">
            Conecte sua instância do <strong>whatsmeow-basileia</strong> (ou Meta Cloud API) e teste o fluxo completo no simulador.
          </p>
        </div>
        {!isSupervisor && (
          <button
            onClick={() => setShowNew(!showNew)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium self-start sm:self-auto cursor-pointer transition"
          >
            <Plus className="w-[18px] h-[18px]" /> Nova Instância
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

      {showNew && !isSupervisor && (
        <form
          onSubmit={handleCreateInstance}
          className="glass-card rounded-[20px] border border-outline-variant p-5 grid sm:grid-cols-3 gap-3"
        >
          <input required placeholder="Nome (ex: WhatsApp Principal)" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          <select value={provider} onChange={(e) => setProvider(e.target.value)} className={inputCls}>
            <option value="WHATSMEOW">WhatsMeow Basileia (UAZAPI)</option>
            <option value="META_CLOUD">Meta Cloud API (Oficial)</option>
            <option value="MOCK">Simulador Local (MOCK)</option>
          </select>
          <input required placeholder="Instance Key / ID" value={instanceKey} onChange={(e) => setInstanceKey(e.target.value)} className={inputCls} />
          <input placeholder="Base URL (ex: https://proposta-apiwm.yhlnt1.easypanel.host)" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} className={inputCls} />
          <input placeholder="API Token" value={apiToken} onChange={(e) => setApiToken(e.target.value)} className={inputCls} />
          <input placeholder="Webhook Secret (HMAC)" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} className={inputCls} />
          <button
            type="submit"
            className="sm:col-span-3 bg-primary hover:opacity-95 text-on-primary font-medium py-2.5 rounded-[10px] text-[13px] cursor-pointer transition"
          >
            Salvar Conexão
          </button>
        </form>
      )}

      {/* Instances list */}
      {!isSupervisor && instances.length > 0 && (
        <div className="grid md:grid-cols-2 gap-4">
          {instances.map((inst) => (
            <article
              key={inst.id}
              className="glass-card rounded-[20px] border border-outline-variant p-5 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface text-[14px]">{inst.name}</p>
                  <p className="text-[12px] text-on-surface-variant">
                    {inst.provider} • key: <code className="text-on-surface">{inst.instance_key}</code>
                  </p>
                  <p className="text-[11px] text-on-surface-variant mt-1 break-all">
                    Webhook: <code>/api/webhooks/whatsapp/whatsmeow/{inst.instance_key}</code>
                  </p>
                </div>
                <span
                  className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full shrink-0 ${
                    inst.status === "CONNECTED"
                      ? "bg-success-container text-on-success-container"
                      : inst.status === "ERROR"
                        ? "bg-error-container text-on-error-container"
                        : "bg-warning-container text-on-warning-container"
                  }`}
                >
                  {inst.status}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 pt-3 border-t border-outline-variant">
                {inst.provider === "WHATSMEOW" && inst.status !== "CONNECTED" && (
                  <button
                    onClick={() => handleConnectInstance(inst)}
                    className="flex-1 min-w-[140px] text-[12px] font-medium bg-primary hover:opacity-95 text-on-primary py-1.5 px-3 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer transition-opacity"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Conectar / QR Code
                  </button>
                )}
                {inst.provider === "WHATSMEOW" && (
                  <button
                    onClick={() => handleSyncWebhook(inst.id)}
                    className="text-[12px] font-medium bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface py-1.5 px-3 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <Webhook className="w-3.5 h-3.5" /> Webhook
                  </button>
                )}
                <button
                  onClick={() => handleTestInstance(inst.id)}
                  className="text-[12px] font-medium bg-surface-container border border-outline-variant hover:bg-surface-container-high text-on-surface py-1.5 px-3 rounded-[10px] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <PlugZap className="w-3.5 h-3.5" /> Testar
                </button>
                {inst.provider === "WHATSMEOW" && inst.status === "CONNECTED" && (
                  <button
                    onClick={() => handleDisconnectInstance(inst.id)}
                    className="text-[12px] font-medium bg-warning-container hover:opacity-90 text-on-warning-container px-3 py-1.5 rounded-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    <Unplug className="w-3.5 h-3.5" /> Desconectar
                  </button>
                )}
                <button
                  onClick={() => handleDeleteInstance(inst.id)}
                  className="text-[12px] font-medium bg-error-container hover:opacity-90 text-on-error-container px-3 py-1.5 rounded-[10px] flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Excluir
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Interactive WhatsApp Simulator */}
      <section className="glass-card rounded-[20px] border border-outline-variant overflow-hidden">
        <div className="bg-surface-container border-b border-outline-variant px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <span className="font-semibold text-[14px] text-on-surface">
              Simulador Interativo de WhatsApp
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              onChange={(e) => {
                if (e.target.value) {
                  setSimPhone(e.target.value);
                  loadMessages(e.target.value);
                }
              }}
              value={simPhone}
              className="rounded-[10px] border border-outline-variant px-2.5 py-1.5 text-[12px] text-on-surface bg-surface-container-low font-medium focus:border-primary focus:outline-none"
            >
              <option value="5511988880002">Mestre Roberto — Encarregado (5511988880002)</option>
              <option value="5511988880001">Carlos Gestor (5511988880001)</option>
              <option value="5511999990001">João Pedreiro (5511999990001)</option>
              <option value="5511999990002">Lucas Servente (5511999990002)</option>
              <option value="5511988881234">Novo Cadastro (5511988881234)</option>
            </select>
            <input
              value={simPhone}
              onChange={(e) => setSimPhone(e.target.value)}
              className="rounded-[10px] border border-outline-variant px-2.5 py-1.5 text-[12px] text-on-surface bg-surface-container-low font-medium tabular-nums w-36 focus:border-primary focus:outline-none"
            />
            <button
              onClick={() => loadMessages(simPhone)}
              className="text-[12px] bg-primary text-on-primary hover:opacity-95 px-3 py-1.5 rounded-[10px] font-medium cursor-pointer"
            >
              Carregar
            </button>
            <button
              onClick={resetSimulator}
              className="text-[12px] bg-surface-container-low border border-outline-variant hover:bg-surface-container-high text-on-surface px-2.5 py-1.5 rounded-[10px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Resetar Fluxo
            </button>
          </div>
        </div>

        {/* Strictly monochromatic chat feed (Light Glass & Dark Glass) */}
        <div className="h-80 overflow-y-auto p-4 bg-surface space-y-2.5">
          {messages.length === 0 ? (
            <p className="text-[13px] text-center text-on-surface-variant mt-10">
              Envie &quot;Oi&quot; para iniciar o cadastro via WhatsApp ou teste &quot;MENU&quot; / &quot;PONTO&quot; / &quot;1&quot;.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[78%] rounded-xl px-3.5 py-2 text-[13px] ${
                  m.direction === "INBOUND"
                    ? "ml-auto bg-primary-container text-on-primary-container"
                    : "bg-surface-container-low border border-outline-variant text-on-surface"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>
                <p className="text-[10px] text-on-surface-variant text-right mt-1 tabular-nums">
                  {new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            ))
          )}
        </div>

        <div className="p-3.5 bg-surface-container border-t border-outline-variant flex flex-col gap-2.5">
          <div className="flex flex-wrap gap-1.5 items-center">
            {["Oi", "MENU", "1", "2", "3", "PONTO", "EQUIPE", "AVALIAR", "EXTRA", "VAGAS", "GANHOS", "CONFIRMAR", "CANCELAR"].map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => simulateText(cmd)}
                className="text-[12px] bg-surface-container-low border border-outline-variant hover:bg-surface-container-high text-on-surface px-2.5 py-1 rounded-full font-medium cursor-pointer transition-colors"
              >
                {cmd}
              </button>
            ))}
            <button
              type="button"
              onClick={simulateSelfie}
              className="text-[12px] bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container-high px-2.5 py-1 rounded-full font-medium flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Camera className="w-3.5 h-3.5" /> Selfie
            </button>
          </div>

          <div className="flex flex-wrap gap-2 items-center text-[12px] bg-surface-container-low border border-outline-variant rounded-xl p-2.5">
            <span className="font-semibold text-on-surface">GPS:</span>
            <input
              value={simLat}
              onChange={(e) => setSimLat(e.target.value)}
              className="border border-outline-variant bg-surface rounded-md px-2 py-1 w-24 text-on-surface tabular-nums"
            />
            <input
              value={simLon}
              onChange={(e) => setSimLon(e.target.value)}
              className="border border-outline-variant bg-surface rounded-md px-2 py-1 w-24 text-on-surface tabular-nums"
            />
            <button
              type="button"
              onClick={() => applySiteGps(false)}
              className="px-2.5 py-1 bg-success-container text-on-success-container rounded-md font-medium cursor-pointer"
            >
              Na Obra
            </button>
            <button
              type="button"
              onClick={() => applySiteGps(true)}
              className="px-2.5 py-1 bg-warning-container text-on-warning-container rounded-md font-medium cursor-pointer"
            >
              Longe (Fora do Raio)
            </button>
            <button
              type="button"
              onClick={() => simulateLocation(simLat, simLon)}
              className="px-3 py-1 bg-primary hover:opacity-95 text-on-primary rounded-md font-medium flex items-center gap-1 ml-auto cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" /> Enviar GPS
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (simText.trim()) simulateText(simText);
            }}
            className="flex gap-2"
          >
            <input
              value={simText}
              onChange={(e) => setSimText(e.target.value)}
              placeholder="Digite uma mensagem simulando o trabalhador..."
              className="flex-1 rounded-[10px] border border-outline-variant px-3 py-2 text-[14px] bg-surface-container-low text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
            />
            <button
              type="submit"
              className="bg-primary hover:opacity-95 text-on-primary px-4 py-2 rounded-[10px] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-4 h-4" /> Enviar
            </button>
          </form>
        </div>
      </section>

      {/* QR Code / Pairing Code Modal */}
      {pairingInst && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setPairingInst(null)}
        >
          <div
            className="glass-card w-full max-w-md rounded-[20px] border border-outline-variant p-6 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-on-surface">
                  Parear WhatsApp
                </h2>
                <p className="text-[12px] text-on-surface-variant">
                  {pairingInst.name} • key: <code>{pairingInst.instance_key}</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPairingInst(null)}
                className="p-1.5 rounded-lg bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface cursor-pointer"
                aria-label="Fechar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant bg-surface-container px-3.5 py-2.5">
              <span className="text-[12px] text-on-surface-variant">{pairingDetail}</span>
              <span
                className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full shrink-0 ${
                  pairingStatus === "CONNECTED"
                    ? "bg-success-container text-on-success-container"
                    : "bg-warning-container text-on-warning-container"
                }`}
              >
                {pairingStatus}
              </span>
            </div>

            {pairingQr ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-outline-variant bg-white p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pairingQr}
                  alt="QR Code para pareamento WhatsApp"
                  className="w-60 h-60 object-contain"
                />
                <p className="text-[11px] text-neutral-600 text-center">
                  Abra o WhatsApp &rarr; Aparelhos conectados &rarr; Conectar um aparelho.
                </p>
              </div>
            ) : pairingCode ? (
              <div className="flex flex-col items-center gap-1 rounded-xl border border-outline-variant bg-surface-container p-5">
                <span className="text-[12px] text-on-surface-variant">Código de pareamento</span>
                <span className="text-[28px] font-semibold tracking-[0.2em] text-on-surface tabular-nums">
                  {pairingCode}
                </span>
                <span className="text-[11px] text-on-surface-variant text-center mt-1">
                  No WhatsApp, escolha &quot;Conectar com número de telefone&quot; e digite este código.
                </span>
              </div>
            ) : pairingStatus === "CONNECTED" ? (
              <div className="rounded-xl border border-outline-variant bg-success-container text-on-success-container p-4 text-[13px] font-medium text-center">
                Aparelho conectado e pronto para enviar e receber mensagens reais!
              </div>
            ) : (
              <div className="rounded-xl border border-outline-variant bg-surface-container p-6 text-[13px] text-on-surface-variant text-center">
                {pairingBusy ? "Gerando QR Code..." : "Nenhum QR Code retornado ainda. Tente novamente ou informe o número para código de pareamento."}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
              <label className="text-[12px] font-medium text-on-surface-variant">
                Ou gerar código por telefone (com DDI, ex: 5547999999999)
              </label>
              <div className="flex gap-2">
                <input
                  value={pairingPhone}
                  onChange={(e) => setPairingPhone(e.target.value)}
                  placeholder="5547999999999"
                  className={`flex-1 tabular-nums ${inputCls}`}
                />
                <button
                  type="button"
                  disabled={pairingBusy || !pairingPhone.trim()}
                  onClick={() => handleConnectInstance(pairingInst, pairingPhone)}
                  className="px-3 py-2 rounded-[10px] bg-surface-container border border-outline-variant hover:bg-surface-container-high disabled:opacity-50 text-[12px] font-medium text-on-surface cursor-pointer"
                >
                  Gerar Código
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={pairingBusy}
                onClick={() => handleConnectInstance(pairingInst)}
                className="flex-1 py-2 rounded-[10px] bg-surface-container border border-outline-variant hover:bg-surface-container-high disabled:opacity-50 text-[12px] font-medium text-on-surface flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" /> Novo QR Code
              </button>
              <button
                type="button"
                disabled={pairingBusy}
                onClick={handleRefreshPairingStatus}
                className="flex-1 py-2 rounded-[10px] bg-primary hover:opacity-95 disabled:opacity-50 text-[12px] font-medium text-on-primary flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${pairingBusy ? "animate-spin" : ""}`} /> Atualizar Status
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
