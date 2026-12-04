import React, { useState } from 'react';
import {
  Bell,
  Camera,
  Crosshair,
  History,
  LogOut,
  Map as MapIcon,
  MessageSquarePlus,
  Moon,
  Sun,
} from 'lucide-react';
import type { City, Complaint, Dustbin, NotificationItem, User } from '../types.ts';
import { apiFetch, fileToCompressedDataUrl, formatRelativeTime } from '../lib/api.ts';
import { LiveMap } from './LiveMap.tsx';
import { PWAInstallButton } from './PWAControls.tsx';

interface CitizenPortalProps {
  token: string;
  user: User;
  cities: City[];
  dustbins: Dustbin[];
  complaints: Complaint[];
  notifications: NotificationItem[];
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenNotifications: () => void;
  onRefreshData: () => Promise<void>;
  onLogout: () => void;
}

export const CitizenPortal: React.FC<CitizenPortalProps> = ({
  token,
  user,
  cities,
  dustbins,
  complaints,
  notifications,
  darkMode,
  onToggleDark,
  onOpenNotifications,
  onRefreshData,
  onLogout,
}) => {
  const [tab, setTab] = useState<'map' | 'report' | 'history'>('map');
  const [mapCityId, setMapCityId] = useState<number | null>(null);
  const [selectedBinId, setSelectedBinId] = useState<string>(dustbins[0]?.id ? String(dustbins[0].id) : '');
  const [locationText, setLocationText] = useState(dustbins[0]?.address || '');
  const [lat, setLat] = useState<number | null>(dustbins[0]?.lat ?? null);
  const [lng, setLng] = useState<number | null>(dustbins[0]?.lng ?? null);
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const handleSelectBinFromMap = (bin: Dustbin) => {
    setSelectedBinId(String(bin.id));
    setLocationText(`${bin.name} (${bin.address})`);
    setLat(bin.lat);
    setLng(bin.lng);
    setTab('report');
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      showMsg('err', 'Geolocation unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        setLocationText(`GPS Pin (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)})`);
        showMsg('ok', 'Current GPS coordinates attached to report.');
      },
      () => showMsg('err', 'Location permission denied.')
    );
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      setPhoto(dataUrl);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/api/complaints', token, {
        method: 'POST',
        body: JSON.stringify({
          dustbin_id: selectedBinId ? Number(selectedBinId) : null,
          location_text: locationText,
          lat,
          lng,
          description,
          photo,
        }),
      });
      setDescription('');
      setPhoto(null);
      await onRefreshData();
      setTab('history');
      showMsg('ok', 'Complaint submitted! Municipal operations has been notified.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Failed to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
              Ecotechbharat Citizen Portal
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {user.name} · {user.phone}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative rounded-lg border border-slate-200 dark:border-slate-700 p-2 cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleDark}
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 cursor-pointer"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        <div className="hidden md:inline-flex items-center rounded-xl bg-slate-200/70 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('map')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'map' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            India Live Map
          </button>
          <button
            type="button"
            onClick={() => setTab('report')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'report' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Report Overflowing Bin
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
              tab === 'history' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            My Complaints ({complaints.length})
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {tab === 'map' && (
          <LiveMap
            dustbins={dustbins}
            cities={cities}
            selectedCityId={mapCityId}
            onSelectCity={setMapCityId}
            onSelectBinAction={handleSelectBinFromMap}
            actionLabel="Report Overflow at This Bin"
            heightClass="h-[540px]"
          />
        )}

        {tab === 'report' && (
          <form
            onSubmit={handleSubmitComplaint}
            className="max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Report Overflowing or Damaged Dustbin
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Attach a photo and location so city crews can prioritize cleanup.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Nearest Dustbin Station</label>
              <select
                value={selectedBinId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedBinId(id);
                  const found = dustbins.find((b) => String(b.id) === id);
                  if (found) {
                    setLocationText(`${found.name} (${found.address})`);
                    setLat(found.lat);
                    setLng(found.lng);
                  }
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm"
              >
                <option value="">Other / Unlisted Street Location</option>
                {dustbins.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.name} ({b.fill_level}%)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium">Location Address / Landmark</label>
                <button
                  type="button"
                  onClick={handleDetectGps}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <Crosshair className="h-3.5 w-3.5" /> Use My GPS
                </button>
              </div>
              <input
                type="text"
                required
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="Street corner or landmark"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Issue Description</label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe overflow, litter around bin, or sensor damage..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">Upload Photo Evidence</label>
              <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer">
                <Camera className="h-4 w-4 text-emerald-600" />
                <span>{photo ? 'Change selected photo' : 'Take photo or choose image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </label>
              {photo && (
                <img src={photo} alt="Complaint preview" className="mt-3 h-40 w-full rounded-lg object-cover border border-slate-200 dark:border-slate-800" />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Submitting Report...' : 'Submit Complaint'}
            </button>
          </form>
        )}

        {tab === 'history' && (
          <div className="space-y-4">
            {complaints.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                You have not submitted any complaints yet.
              </div>
            ) : (
              complaints.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row gap-4"
                >
                  {c.photo_url && (
                    <img
                      src={c.photo_url}
                      alt={c.complaint_code}
                      referrerPolicy="no-referrer"
                      className="h-32 w-full sm:w-44 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                    />
                  )}
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">{c.complaint_code}</span>
                        {' · '}
                        {formatRelativeTime(c.created_at)}
                      </p>
                      <span
                        className={`text-xs font-bold uppercase ${
                          c.status === 'resolved'
                            ? 'text-emerald-600'
                            : c.status === 'pending'
                            ? 'text-red-600'
                            : 'text-amber-600'
                        }`}
                      >
                        {c.status.replace('_', ' ')}
                      </span>
                    </div>
                    <h4 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
                      {c.location_text}
                    </h4>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{c.description}</p>
                    {c.admin_notes && (
                      <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
                        Update: {c.admin_notes}
                      </p>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-3 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-safe md:hidden">
        <button
          type="button"
          onClick={() => setTab('map')}
          className={`flex flex-col items-center justify-center h-14 text-[11px] font-medium ${
            tab === 'map' ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <MapIcon className="h-5 w-5" />
          Nearby Bins
        </button>
        <button
          type="button"
          onClick={() => setTab('report')}
          className={`flex flex-col items-center justify-center h-14 text-[11px] font-medium ${
            tab === 'report' ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <MessageSquarePlus className="h-5 w-5" />
          Report Bin
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`flex flex-col items-center justify-center h-14 text-[11px] font-medium ${
            tab === 'history' ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <History className="h-5 w-5" />
          My Reports
        </button>
      </nav>
    </div>
  );
};
