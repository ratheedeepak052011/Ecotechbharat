import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Maximize2, Search, Battery, Thermometer, Clock, MapPin } from 'lucide-react';
import type { City, Dustbin, DustbinStatus } from '../types.ts';
import { formatRelativeTime } from '../lib/api.ts';

interface LiveMapProps {
  dustbins: Dustbin[];
  cities: City[];
  selectedCityId: number | null;
  focusedBinId?: number | null;
  onSelectCity?: (cityId: number | null) => void;
  onSelectBinAction?: (bin: Dustbin) => void;
  actionLabel?: string;
  heightClass?: string;
}

const INDIA_CENTER: [number, number] = [22.5937, 78.9629];

function createBinDivIcon(bin: Dustbin, isSelected: boolean): L.DivIcon {
  const color =
    bin.status === 'full' ? '#DC2626' : bin.status === 'warning' ? '#D97706' : '#16A34A';
  const ring = isSelected ? 'box-shadow: 0 0 0 4px rgba(15,23,42,0.35); transform: scale(1.15);' : '';
  return L.divIcon({
    className: 'civicbin-marker',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `
      <div style="width:34px;height:34px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;display:flex;align-items:center;justify-content:center;color:#ffffff;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;${ring}">
        ${bin.fill_level}%
      </div>
    `,
  });
}

export const LiveMap: React.FC<LiveMapProps> = ({
  dustbins,
  cities,
  selectedCityId,
  focusedBinId = null,
  onSelectCity,
  onSelectBinAction,
  actionLabel = 'Assign Collection',
  heightClass = 'h-[460px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DustbinStatus>('all');
  const [selectedBin, setSelectedBin] = useState<Dustbin | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  const filteredBins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dustbins.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.code.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.zone.toLowerCase().includes(q) ||
        b.address.toLowerCase().includes(q) ||
        (b.city_name || '').toLowerCase().includes(q)
      );
    });
  }, [dustbins, searchQuery, statusFilter]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: INDIA_CENTER,
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  const fitMapToBins = (binsToFit: Dustbin[]) => {
    const map = mapRef.current;
    if (!map) return;
    if (binsToFit.length === 1) {
      map.setView([binsToFit[0].lat, binsToFit[0].lng], 15, { animate: true });
      return;
    }
    if (binsToFit.length > 1) {
      const bounds = L.latLngBounds(binsToFit.map((b) => [b.lat, b.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15, animate: true });
      return;
    }
    if (selectedCityId) {
      const city = cities.find((c) => c.id === selectedCityId);
      if (city) {
        map.setView([city.center_lat, city.center_lng], 13, { animate: true });
        return;
      }
    }
    map.setView(INDIA_CENTER, 5, { animate: true });
  };

  // Focus specific bin when requested from tables/cards
  useEffect(() => {
    if (!focusedBinId) return;
    const found = dustbins.find((b) => b.id === focusedBinId);
    if (found) {
      setSelectedBin(found);
      mapRef.current?.setView([found.lat, found.lng], 16, { animate: true });
    }
  }, [focusedBinId, dustbins]);

  // Automatically frame all active dustbin locations whenever filter/city/bins list changes
  useEffect(() => {
    if (focusedBinId && dustbins.some((b) => b.id === focusedBinId)) return;
    fitMapToBins(filteredBins);
  }, [selectedCityId, statusFilter, searchQuery, dustbins.length]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const bin of filteredBins) {
      const marker = L.marker([bin.lat, bin.lng], {
        icon: createBinDivIcon(bin, selectedBin?.id === bin.id),
      });
      marker.on('click', () => {
        setSelectedBin(bin);
        mapRef.current?.setView([bin.lat, bin.lng], 16, { animate: true });
      });
      marker.bindTooltip(`${bin.code} · ${bin.name} (${bin.fill_level}%)`, {
        direction: 'top',
        offset: [0, -14],
      });
      marker.addTo(group);
    }
  }, [filteredBins, selectedBin]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoMessage('Geolocation is not supported by your browser.');
      return;
    }
    setGeoMessage('Locating GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        mapRef.current?.setView([latitude, longitude], 14, { animate: true });
        setGeoMessage(`Centered on your GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`);
      },
      () => {
        setGeoMessage('Location permission denied. Showing dustbin locations.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleFocusBin = (bin: Dustbin) => {
    setSelectedBin(bin);
    mapRef.current?.setView([bin.lat, bin.lng], 16, { animate: true });
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* India Live Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="relative flex-1 min-w-[210px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Delhi, Mumbai, Bengaluru, Jaipur or bin code..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSelectCity && (
            <select
              value={selectedCityId ?? ''}
              onChange={(e) => onSelectCity(e.target.value ? Number(e.target.value) : null)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100"
              aria-label="Jump to Indian city"
            >
              <option value="">All Dustbin Cities</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['all', 'normal', 'warning', 'full'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === status
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedBin(null);
              fitMapToBins(filteredBins);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Fit All Bins
          </button>

          <button
            type="button"
            onClick={handleUseMyLocation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crosshair className="h-3.5 w-3.5" />
            My GPS
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/40 px-4 py-2 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-slate-800 dark:text-slate-200">India Live Map</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
            Normal (0–79%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" aria-hidden="true" />
            Warning (80–99%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
            Full (100%)
          </span>
        </div>
        <span className="tabular-nums">
          {geoMessage || `Pinned ${filteredBins.length} dustbin locations on map`}
        </span>
      </div>

      {/* Map Canvas + Selected Bin Detail Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className={selectedBin ? 'lg:col-span-8' : 'lg:col-span-12'}>
          <div ref={containerRef} className={`w-full ${heightClass}`} />
        </div>

        {selectedBin && (
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between bg-white dark:bg-slate-900">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {selectedBin.code} · {selectedBin.city_name}
                  </p>
                  <h4 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
                    {selectedBin.name}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBin(null)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>

              <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{selectedBin.address}</span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                GPS: {selectedBin.lat.toFixed(5)}, {selectedBin.lng.toFixed(5)}
              </p>

              <div className="mt-5">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-slate-600 dark:text-slate-300">Fill Capacity</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      selectedBin.status === 'full'
                        ? 'text-red-600'
                        : selectedBin.status === 'warning'
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                    }`}
                  >
                    {selectedBin.fill_level}% · {selectedBin.status.toUpperCase()}
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      selectedBin.status === 'full'
                        ? 'bg-red-600'
                        : selectedBin.status === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                    }`}
                    style={{ width: `${selectedBin.fill_level}%` }}
                  />
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Battery className="h-3.5 w-3.5" /> Battery
                  </dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {selectedBin.battery_level}%
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Thermometer className="h-3.5 w-3.5" /> Temp
                  </dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {selectedBin.temperature_c.toFixed(1)}°C
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> Last Sync
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {formatRelativeTime(selectedBin.last_updated)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Sensor Link</dt>
                  <dd className="mt-0.5 font-medium capitalize text-slate-900 dark:text-white">
                    {selectedBin.sensor_status}
                  </dd>
                </div>
              </dl>
            </div>

            {onSelectBinAction && (
              <button
                type="button"
                onClick={() => onSelectBinAction(selectedBin)}
                className="mt-5 w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
              >
                {actionLabel}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quick-Jump Dustbin Locations Strip */}
      {filteredBins.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Dustbin Locations ({filteredBins.length}) — click any station to focus on map:
          </p>
          <div className="flex flex-wrap gap-2">
            {filteredBins.map((bin) => (
              <button
                key={bin.id}
                type="button"
                onClick={() => handleFocusBin(bin)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  selectedBin?.id === bin.id
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    bin.status === 'full'
                      ? 'bg-red-600'
                      : bin.status === 'warning'
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono font-semibold">{bin.code}</span>
                <span className="truncate max-w-[140px]">{bin.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
