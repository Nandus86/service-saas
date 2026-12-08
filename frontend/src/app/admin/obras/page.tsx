"use client";

import { useEffect, useState } from "react";
import { MapPin, Plus, Crosshair } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { WorkSite } from "@/types";

export default function ObrasPage() {
  const [sites, setSites] = useState<WorkSite[]>([]);
  const [showForm, setShowForm] = useState(false);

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

  async function loadSites() {
    const data = await apiFetch<WorkSite[]>("/api/work-sites");
    setSites(data);
  }

  useEffect(() => {
    apiFetch<WorkSite[]>("/api/work-sites").then(setSites);
  }, []);

  function useCurrentGps() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setLatitude(pos.coords.latitude.toFixed(6));
      setLongitude(pos.coords.longitude.toFixed(6));
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/work-sites", {
        method: "POST",
        body: JSON.stringify({
          name,
          address,
          neighborhood: neighborhood || null,
          city,
          reference_point: referencePoint || null,
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          geofence_radius_meters: parseInt(radius, 10),
          require_selfie: requireSelfie,
        }),
      });
      setShowForm(false);
      setName("");
      setAddress("");
      await loadSites();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Obras &amp; Cercas Virtuais (Geofence)</h1>
          <p className="text-sm text-slate-500">
            Defina a localização exata e o raio permitido para validação automática do ponto.
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-4 py-2 rounded-lg flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Nova Obra
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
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
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm px-5 py-2 rounded-lg"
            >
              {saving ? "Salvando..." : "Salvar Obra"}
            </button>
          </div>
        </form>
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sites.map((site) => (
          <div key={site.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-2">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-amber-500 shrink-0" />
                <h3 className="font-bold text-slate-900">{site.name}</h3>
              </div>
              <span className="text-[11px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                Raio {site.geofence_radius_meters}m
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {site.address} {site.neighborhood ? `— ${site.neighborhood}` : ""}, {site.city}
            </p>
            <p className="text-xs text-slate-400">
              GPS: {site.latitude.toFixed(4)}, {site.longitude.toFixed(4)}
              {site.require_selfie ? " • Selfie obrigatória" : ""}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
