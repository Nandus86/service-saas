"use client";

import { useEffect, useState } from "react";
import { MapPin, Plus, Crosshair, Pencil, ExternalLink, Power } from "lucide-react";
import { apiFetch, getStoredUser } from "@/lib/api";
import type { WorkSite } from "@/types";

export default function ObrasPage() {
  const [sites, setSites] = useState<WorkSite[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingSite, setEditingSite] = useState<WorkSite | null>(null);
  const [isSupervisor, setIsSupervisor] = useState(false);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState("São Paulo");
  const [referencePoint, setReferencePoint] = useState("");
  const [latitude, setLatitude] = useState("-23.5675");
  const [longitude, setLongitude] = useState("-46.6789");
  const [radius, setRadius] = useState("150");
  const [requireSelfie, setRequireSelfie] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  async function loadSites() {
    const data = await apiFetch<WorkSite[]>("/api/work-sites");
    setSites(data);
  }

  useEffect(() => {
    const user = getStoredUser();
    queueMicrotask(() => setIsSupervisor(user?.role === "SUPERVISOR"));
    apiFetch<WorkSite[]>("/api/work-sites").then(setSites);
  }, []);

  function resetForm() {
    setEditingSite(null);
    setName("");
    setAddress("");
    setNeighborhood("");
    setCity("São Paulo");
    setReferencePoint("");
    setLatitude("-23.5675");
    setLongitude("-46.6789");
    setRadius("150");
    setRequireSelfie(false);
  }

  function startCreate() {
    resetForm();
    setShowForm(true);
    setFeedback(null);
  }

  function startEdit(site: WorkSite) {
    setEditingSite(site);
    setName(site.name);
    setAddress(site.address);
    setNeighborhood(site.neighborhood || "");
    setCity(site.city);
    setReferencePoint(site.reference_point || "");
    setLatitude(String(site.latitude));
    setLongitude(String(site.longitude));
    setRadius(String(site.geofence_radius_meters));
    setRequireSelfie(Boolean(site.require_selfie));
    setShowForm(true);
    setFeedback(null);
  }

  function useCurrentGps() {
    if (!navigator.geolocation) {
      setFeedback({ ok: false, msg: "Geolocalização não suportada neste navegador." });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setFeedback({ ok: true, msg: "Coordenadas GPS capturadas com sucesso!" });
      },
      () => setFeedback({ ok: false, msg: "Não foi possível obter a localização GPS." })
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        name,
        address,
        neighborhood: neighborhood || null,
        city,
        reference_point: referencePoint || null,
        latitude: parseFloat(latitude),
        longitude: parseFloat(longitude),
        geofence_radius_meters: parseInt(radius, 10),
        require_selfie: requireSelfie,
      };
      if (editingSite) {
        await apiFetch(`/api/work-sites/${editingSite.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setFeedback({ ok: true, msg: `Obra "${name}" atualizada com sucesso!` });
      } else {
        await apiFetch("/api/work-sites", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setFeedback({ ok: true, msg: `Obra "${name}" cadastrada com sucesso!` });
      }
      setShowForm(false);
      resetForm();
      await loadSites();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao salvar obra" });
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(site: WorkSite) {
    setFeedback(null);
    try {
      await apiFetch(`/api/work-sites/${site.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !site.is_active }),
      });
      setFeedback({
        ok: true,
        msg: site.is_active ? `Obra "${site.name}" desativada.` : `Obra "${site.name}" reativada!`,
      });
      await loadSites();
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "Erro ao alterar status" });
    }
  }

  const inputCls =
    "w-full rounded-[10px] border border-outline-variant bg-surface px-3 py-2 text-[14px] text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold leading-[30px] tracking-[-0.4px] text-on-surface">
            Obras &amp; Cercas Virtuais (Geofence)
          </h1>
          <p className="text-[14px] text-on-surface-variant">
            Defina a localização exata e o raio permitido para validação automática do ponto.
          </p>
        </div>
        {!isSupervisor && (
          <button
            onClick={startCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 active:scale-[0.99] text-[13px] font-medium self-start sm:self-auto cursor-pointer transition"
          >
            <Plus className="w-[18px] h-[18px]" /> Nova Obra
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

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-surface-container-low rounded-[20px] border border-outline-variant p-5 flex flex-col gap-4"
        >
          <h2 className="text-[18px] font-semibold text-on-surface">
            {editingSite ? `Editar Obra: ${editingSite.name}` : "Cadastrar Nova Obra"}
          </h2>
          <div className="grid sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Nome da Obra</span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Condomínio Bela Vista"
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Endereço</span>
              <input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua das Palmeiras, 400"
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Bairro</span>
              <input
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Cidade</span>
              <input
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Latitude</span>
              <input
                required
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className={`${inputCls} tabular-nums`}
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Longitude</span>
              <div className="flex gap-2">
                <input
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
                <button
                  type="button"
                  onClick={useCurrentGps}
                  title="Usar GPS atual"
                  className="px-3 py-2 bg-surface-container border border-outline-variant hover:bg-surface-container-high rounded-[10px] text-on-surface cursor-pointer transition-colors"
                >
                  <Crosshair className="w-4 h-4" />
                </button>
              </div>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface tabular-nums">
                Raio Permitido: <strong>{radius}m</strong>
              </span>
              <input
                type="range"
                min={30}
                max={1000}
                step={10}
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
                className="w-full accent-primary mt-2"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-on-surface">Ponto de Referência</span>
              <input
                value={referencePoint}
                onChange={(e) => setReferencePoint(e.target.value)}
                placeholder="Ex: Portão de serviço"
                className={inputCls}
              />
            </label>
          </div>
          <label className="flex items-center gap-2.5 bg-surface-container border border-outline-variant rounded-xl px-3.5 py-2.5 text-[13px] text-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={requireSelfie}
              onChange={(e) => setRequireSelfie(e.target.checked)}
              className="accent-primary w-4 h-4"
            />
            Exigir selfie ao bater ponto nesta obra
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-[10px] bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high text-[13px] font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-[10px] bg-primary text-on-primary hover:opacity-95 text-[13px] font-medium disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Salvando..." : editingSite ? "Atualizar Obra" : "Salvar Obra"}
            </button>
          </div>
        </form>
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sites.map((site) => (
          <article
            key={site.id}
            className={`bg-surface-container-low rounded-[20px] border border-outline-variant p-5 flex flex-col justify-between gap-3 ${
              site.is_active ? "" : "opacity-65"
            }`}
          >
            <div className="flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-surface-container text-on-surface-variant flex items-center justify-center shrink-0">
                    <MapPin className="w-[18px] h-[18px]" />
                  </div>
                  <h3 className="text-[14px] font-semibold text-on-surface truncate">
                    {site.name}
                  </h3>
                </div>
                <span
                  className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full shrink-0 tabular-nums ${
                    site.is_active
                      ? "bg-success-container text-on-success-container"
                      : "bg-surface-container text-on-surface-variant"
                  }`}
                >
                  {site.is_active ? `Raio ${site.geofence_radius_meters}m` : "Inativa"}
                </span>
              </div>
              <p className="text-[14px] text-on-surface-variant">
                {site.address}
                {site.neighborhood ? ` — ${site.neighborhood}` : ""}, {site.city}
              </p>
              <p className="text-[12px] font-medium text-on-surface-variant tabular-nums">
                GPS: {site.latitude.toFixed(4)}, {site.longitude.toFixed(4)}
                {site.require_selfie ? " • Selfie obrigatória" : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 pt-3 border-t border-outline-variant">
              <a
                href={`https://www.google.com/maps?q=${site.latitude},${site.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[12px] font-medium text-on-surface bg-surface-container border border-outline-variant hover:bg-surface-container-high px-2.5 py-1.5 rounded-[10px] inline-flex items-center gap-1 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Mapa
              </a>
              <button
                type="button"
                onClick={() => startEdit(site)}
                className="text-[12px] font-medium text-on-surface bg-surface-container border border-outline-variant hover:bg-surface-container-high px-2.5 py-1.5 rounded-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" /> Editar
              </button>
              {!isSupervisor && (
                <button
                  type="button"
                  onClick={() => toggleActive(site)}
                  className={`text-[12px] font-medium px-2.5 py-1.5 rounded-[10px] inline-flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-90 ${
                    site.is_active
                      ? "bg-error-container text-on-error-container"
                      : "bg-success-container text-on-success-container"
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {site.is_active ? "Desativar" : "Reativar"}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
