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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Obras &amp; Cercas Virtuais (Geofence)</h1>
          <p className="text-sm text-slate-500">
            Defina a localização exata e o raio permitido para validação automática do ponto.
          </p>
        </div>
        {!isSupervisor && (
          <button
            onClick={startCreate}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-2 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" /> Nova Obra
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

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <h2 className="font-bold text-slate-900">
            {editingSite ? `Editar Obra: ${editingSite.name}` : "Cadastrar Nova Obra"}
          </h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome da Obra</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Condomínio Bela Vista"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Endereço</label>
              <input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua das Palmeiras, 400"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bairro</label>
              <input
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cidade</label>
              <input
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Latitude</label>
              <input
                required
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Longitude</label>
              <div className="flex gap-2">
                <input
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={useCurrentGps}
                  title="Usar GPS atual"
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700"
                >
                  <Crosshair className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Raio Permitido (metros): <strong>{radius}m</strong>
              </label>
              <input
                type="range"
                min={30}
                max={1000}
                step={10}
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
                className="w-full accent-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ponto de Referência</label>
              <input
                value={referencePoint}
                onChange={(e) => setReferencePoint(e.target.value)}
                placeholder="Ex: Portão de serviço"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={requireSelfie}
              onChange={(e) => setRequireSelfie(e.target.checked)}
            />
            Exigir selfie ao bater ponto nesta obra
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setShowForm(false); resetForm(); }}
              className="px-4 py-2 text-sm text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg disabled:opacity-50"
            >
              {saving ? "Salvando..." : editingSite ? "Atualizar Obra" : "Salvar Obra"}
            </button>
          </div>
        </form>
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sites.map((site) => (
          <div
            key={site.id}
            className={`bg-white rounded-xl border p-5 shadow-sm space-y-3 ${
              site.is_active ? "border-slate-200" : "border-slate-200 opacity-65"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-amber-500 shrink-0" />
                <h3 className="font-bold text-slate-900">{site.name}</h3>
              </div>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                  site.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600"
                }`}
              >
                {site.is_active ? `Raio ${site.geofence_radius_meters}m` : "Inativa"}
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {site.address} {site.neighborhood ? `— ${site.neighborhood}` : ""}, {site.city}
            </p>
            <p className="text-xs text-slate-400">
              GPS: {site.latitude.toFixed(4)}, {site.longitude.toFixed(4)}
              {site.require_selfie ? " • Selfie obrigatória" : ""}
            </p>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              <a
                href={`https://www.google.com/maps?q=${site.latitude},${site.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Mapa
              </a>
              <button
                type="button"
                onClick={() => startEdit(site)}
                className="text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1"
              >
                <Pencil className="w-3.5 h-3.5" /> Editar
              </button>
              {!isSupervisor && (
                <button
                  type="button"
                  onClick={() => toggleActive(site)}
                  className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 ${
                    site.is_active
                      ? "text-rose-700 bg-rose-50 hover:bg-rose-100"
                      : "text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {site.is_active ? "Desativar" : "Reativar"}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
