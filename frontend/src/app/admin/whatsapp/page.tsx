"use client";

import { useEffect, useState } from "react";
import { Send, MapPin, Plus, Smartphone } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { ChatMessage, WhatsAppInstance } from "@/types";

export default function WhatsAppAdminPage() {
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [showNew, setShowNew] = useState(false);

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
  const [simLat] = useState("-23.5675");
  const [simLon] = useState("-46.6789");

  async function load() {
    const [inst, msgs] = await Promise.all([
      apiFetch<WhatsAppInstance[]>("/api/whatsapp/instances"),
      apiFetch<ChatMessage[]>(`/api/whatsapp/messages?phone=${encodeURIComponent(simPhone)}`),
    ]);
    setInstances(inst);
    setMessages(msgs);
  }

  useEffect(() => {
    Promise.all([
      apiFetch<WhatsAppInstance[]>("/api/whatsapp/instances"),
      apiFetch<ChatMessage[]>(`/api/whatsapp/messages?phone=${encodeURIComponent("5511999990001")}`),
    ]).then(([inst, msgs]) => {
      setInstances(inst);
      setMessages(msgs);
    });
  }, []);

  async function handleCreateInstance(e: React.FormEvent) {
    e.preventDefault();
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
    await load();
  }

  async function simulateText(textToSend: string) {
    await apiFetch("/api/whatsapp/simulate-inbound", {
      method: "POST",
      body: JSON.stringify({ phone: simPhone, message_type: "text", text: textToSend }),
    });
    setSimText("");
    const msgs = await apiFetch<ChatMessage[]>(`/api/whatsapp/messages?phone=${encodeURIComponent(simPhone)}`);
    setMessages(msgs);
  }

  async function simulateLocation() {
    await apiFetch("/api/whatsapp/simulate-inbound", {
      method: "POST",
      body: JSON.stringify({
        phone: simPhone,
        message_type: "location",
        text: "Localização atual",
        latitude: parseFloat(simLat),
        longitude: parseFloat(simLon),
      }),
    });
    const msgs = await apiFetch<ChatMessage[]>(`/api/whatsapp/messages?phone=${encodeURIComponent(simPhone)}`);
    setMessages(msgs);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Conexão WhatsApp &amp; Simulador</h1>
          <p className="text-sm text-slate-500">
            Conecte sua instância do <strong>whatsmeow-basileia</strong> (ou Meta Cloud API) e teste o fluxo completo no simulador.
          </p>
        </div>
        <button
          onClick={() => setShowNew(!showNew)}
          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Nova Instância
        </button>
      </div>

      {showNew && (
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
      <div className="grid md:grid-cols-2 gap-4">
        {instances.map((inst) => (
          <div key={inst.id} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
            <div>
              <p className="font-bold text-slate-900 text-sm">{inst.name}</p>
              <p className="text-xs text-slate-500">
                {inst.provider} • key: <code>{inst.instance_key}</code>
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Webhook: <code>/api/webhooks/whatsapp/whatsmeow/{inst.instance_key}</code>
              </p>
            </div>
            <span className="text-xs font-bold bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full">
              {inst.status}
            </span>
          </div>
        ))}
      </div>

      {/* Interactive WhatsApp Simulator */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-emerald-700 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5" />
            <span className="font-bold text-sm">Simulador Interativo de WhatsApp do Trabalhador</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-emerald-100">Telefone:</span>
            <input
              value={simPhone}
              onChange={(e) => setSimPhone(e.target.value)}
              className="rounded px-2 py-1 text-xs text-slate-900 bg-white font-semibold w-36"
            />
            <button onClick={load} className="text-xs bg-emerald-900 px-2.5 py-1 rounded font-semibold">
              Carregar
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

        <div className="p-3 bg-slate-50 border-t border-slate-200 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {["Oi", "MENU", "1", "2", "PONTO", "VAGAS", "GANHOS"].map((cmd) => (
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
              onClick={simulateLocation}
              className="text-xs bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 px-2.5 py-1 rounded-full font-semibold flex items-center gap-1"
            >
              <MapPin className="w-3 h-3" /> Enviar GPS ({simLat}, {simLon})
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
