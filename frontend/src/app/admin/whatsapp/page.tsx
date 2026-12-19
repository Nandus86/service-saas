"use client";

import { useEffect, useState } from "react";
import { Send, MapPin, Plus, Smartphone, Trash2, PlugZap, RotateCcw, Camera } from "lucide-react";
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
  const [baseUrl, setBaseUrl] = useState("http://localhost:8080");
  const [instanceKey, setInstanceKey] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");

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
      const res = await apiFetch<{ status: string; detail: string }>(
        `/api/whatsapp/instances/${id}/test`,
        { method: "POST" }
      );
      setFeedback({ ok: res.status === "CONNECTED", msg: `${res.status}: ${res.detail}` });
      await loadInstances();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao testar conexão" });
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Conexão WhatsApp &amp; Simulador</h1>
          <p className="text-sm text-slate-500">
            Conecte sua instância do <strong>whatsmeow-basileia</strong> (ou Meta Cloud API) e teste o fluxo completo no simulador.
          </p>
        </div>
        {!isSupervisor && (
          <button
            onClick={() => setShowNew(!showNew)}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-2 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" /> Nova Instância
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

      {showNew && !isSupervisor && (
        <form onSubmit={handleCreateInstance} className="bg-white rounded-xl border border-slate-200 p-5 grid sm:grid-cols-3 gap-3">
          <input required placeholder="Nome (ex: WhatsApp Principal)" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select value={provider} onChange={(e) => setProvider(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="WHATSMEOW">WhatsMeow Basileia (UAZAPI)</option>
            <option value="META_CLOUD">Meta Cloud API (Oficial)</option>
            <option value="MOCK">Simulador Local (MOCK)</option>
          </select>
          <input required placeholder="Instance Key / ID" value={instanceKey} onChange={(e) => setInstanceKey(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input placeholder="Base URL (ex: http://localhost:8080)" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input placeholder="API Token" value={apiToken} onChange={(e) => setApiToken(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input placeholder="Webhook Secret (HMAC)" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" className="sm:col-span-3 bg-slate-900 text-white font-semibold py-2 rounded-lg text-sm">
            Salvar Conexão
          </button>
        </form>
      )}

      {/* Instances list */}
      {!isSupervisor && (
        <div className="grid md:grid-cols-2 gap-4">
          {instances.map((inst) => (
            <div key={inst.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900 text-sm">{inst.name}</p>
                  <p className="text-xs text-slate-500">
                    {inst.provider} • key: <code>{inst.instance_key}</code>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 break-all">
                    Webhook: <code>/api/webhooks/whatsapp/whatsmeow/{inst.instance_key}</code>
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${
                    inst.status === "CONNECTED"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {inst.status}
                </span>
              </div>
              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => handleTestInstance(inst.id)}
                  className="flex-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 py-1.5 rounded-lg flex items-center justify-center gap-1"
                >
                  <PlugZap className="w-3.5 h-3.5" /> Testar Conexão
                </button>
                <button
                  onClick={() => handleDeleteInstance(inst.id)}
                  className="text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-1.5 rounded-lg flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Excluir
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Interactive WhatsApp Simulator */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-emerald-700 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5" />
            <span className="font-bold text-sm">Simulador Interativo de WhatsApp</span>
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
              className="rounded px-2 py-1 text-xs text-slate-900 bg-white font-semibold"
            >
              <option value="5511999990001">João Pedreiro (5511999990001)</option>
              <option value="5511999990002">Lucas Servente (5511999990002)</option>
              <option value="5511988881234">Novo Cadastro (5511988881234)</option>
            </select>
            <input
              value={simPhone}
              onChange={(e) => setSimPhone(e.target.value)}
              className="rounded px-2 py-1 text-xs text-slate-900 bg-white font-semibold w-36"
            />
            <button onClick={() => loadMessages(simPhone)} className="text-xs bg-emerald-900 px-2.5 py-1 rounded font-semibold">
              Carregar
            </button>
            <button onClick={resetSimulator} className="text-xs bg-amber-500 text-slate-950 px-2.5 py-1 rounded font-semibold flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> Resetar Fluxo
            </button>
          </div>
        </div>

        <div className="h-80 overflow-y-auto p-4 bg-[#efeae2] space-y-2.5">
          {messages.length === 0 ? (
            <p className="text-xs text-center text-slate-500 mt-10">
              Envie &quot;Oi&quot; para iniciar o cadastro via WhatsApp ou teste &quot;MENU&quot; / &quot;PONTO&quot; / &quot;1&quot;.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[78%] rounded-xl px-3.5 py-2 text-xs shadow-sm ${
                  m.direction === "INBOUND"
                    ? "ml-auto bg-[#d9fdd3] text-slate-900"
                    : "bg-white text-slate-900"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>
                <p className="text-[10px] text-slate-400 text-right mt-1">
                  {new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            ))
          )}
        </div>

        <div className="p-3 bg-slate-50 border-t border-slate-200 space-y-2.5">
          <div className="flex flex-wrap gap-1.5 items-center">
            {["Oi", "MENU", "1", "2", "3", "PONTO", "VAGAS", "GANHOS", "CONFIRMAR", "CANCELAR"].map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => simulateText(cmd)}
                className="text-xs bg-white border border-slate-300 hover:bg-slate-100 px-2.5 py-1 rounded-full font-medium"
              >
                {cmd}
              </button>
            ))}
            <button
              type="button"
              onClick={simulateSelfie}
              className="text-xs bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200 px-2.5 py-1 rounded-full font-semibold flex items-center gap-1"
            >
              <Camera className="w-3 h-3" /> Selfie
            </button>
          </div>

          <div className="flex flex-wrap gap-2 items-center text-xs bg-white border border-slate-200 rounded-lg p-2">
            <span className="font-semibold text-slate-600">GPS:</span>
            <input value={simLat} onChange={(e) => setSimLat(e.target.value)} className="border border-slate-300 rounded px-2 py-1 w-24" />
            <input value={simLon} onChange={(e) => setSimLon(e.target.value)} className="border border-slate-300 rounded px-2 py-1 w-24" />
            <button type="button" onClick={() => applySiteGps(false)} className="px-2 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded font-semibold">
              Na Obra
            </button>
            <button type="button" onClick={() => applySiteGps(true)} className="px-2 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded font-semibold">
              Longe (Fora do Raio)
            </button>
            <button
              type="button"
              onClick={() => simulateLocation(simLat, simLon)}
              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold flex items-center gap-1 ml-auto"
            >
              <MapPin className="w-3 h-3" /> Enviar GPS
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
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            />
            <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5">
              <Send className="w-4 h-4" /> Enviar
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
