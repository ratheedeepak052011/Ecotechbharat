import React, { useState } from 'react';
import {
  Bell,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Crosshair,
  LogOut,
  Map as MapIcon,
  MapPin,
  Moon,
  Play,
  SlidersHorizontal,
  Sun,
  XCircle,
} from 'lucide-react';
import type { City, CollectionTask, Dustbin, NotificationItem, User } from '../types.ts';
import { apiFetch, fileToCompressedDataUrl, formatRelativeTime } from '../lib/api.ts';
import { LiveMap } from './LiveMap.tsx';
import { PWAInstallButton } from './PWAControls.tsx';

interface StaffDashboardProps {
  token: string;
  user: User;
  cities: City[];
  dustbins: Dustbin[];
  tasks: CollectionTask[];
  notifications: NotificationItem[];
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenNotifications: () => void;
  onRefreshData: () => Promise<void>;
  onLogout: () => void;
}

export const StaffDashboard: React.FC<StaffDashboardProps> = ({
  token,
  user,
  cities,
  dustbins,
  tasks,
  notifications,
  darkMode,
  onToggleDark,
  onOpenNotifications,
  onRefreshData,
  onLogout,
}) => {
  const [tab, setTab] = useState<'tasks' | 'map' | 'manual'>('tasks');
  const [mapCityId, setMapCityId] = useState<number | null>(null);
  const [focusedBinId, setFocusedBinId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [activeCompletionTask, setActiveCompletionTask] = useState<CollectionTask | null>(null);
  const [beforePhoto, setBeforePhoto] = useState<string | null>(null);
  const [afterPhoto, setAfterPhoto] = useState<string | null>(null);
  const [completionReport, setCompletionReport] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [selectedBinId, setSelectedBinId] = useState<number>(dustbins[0]?.id || 1);
  const [manualFill, setManualFill] = useState<number>(0);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4500);
  };

  const handleShareGps = () => {
    if (!navigator.geolocation) {
      showMsg('err', 'GPS geolocation unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await apiFetch('/api/staff/me/location', token, {
            method: 'PATCH',
            body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          });
          showMsg('ok', 'Live field GPS location synced with dispatch.');
        } catch (err) {
          showMsg('err', err instanceof Error ? err.message : 'GPS update failed.');
        }
      },
      () => showMsg('err', 'Location permission denied.')
    );
  };

  const handleRespond = async (taskId: number, action: 'accept' | 'reject') => {
    try {
      await apiFetch(`/api/tasks/${taskId}/respond`, token, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      await onRefreshData();
      showMsg('ok', action === 'accept' ? 'Task accepted.' : 'Task rejected.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleStart = async (taskId: number) => {
    try {
      await apiFetch(`/api/tasks/${taskId}/start`, token, {
        method: 'PATCH',
        body: JSON.stringify({}),
      });
      await onRefreshData();
      showMsg('ok', 'Collection started. Upload before & after photos upon completion.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Unable to start task.');
    }
  };

  const handlePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<string | null>>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      setter(dataUrl);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Photo processing failed.');
    }
  };

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompletionTask) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/tasks/${activeCompletionTask.id}/complete`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          beforePhoto,
          afterPhoto,
          completionReport,
        }),
      });
      setActiveCompletionTask(null);
      setBeforePhoto(null);
      setAfterPhoto(null);
      setCompletionReport('');
      await onRefreshData();
      showMsg('ok', 'Collection completed! Dustbin reset to 0% and report sent to Admin.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Failed to complete task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualBinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/dustbins/${selectedBinId}/manual-update`, token, {
        method: 'POST',
        body: JSON.stringify({ fillLevel: manualFill }),
      });
      await onRefreshData();
      showMsg('ok', `Updated bin fill level to ${manualFill}%.`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Manual update failed.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
              Ecotechbharat Field Staff
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {user.name} · {user.assigned_zone || 'Assigned Zone'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleShareGps}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5 text-emerald-600" />
              Sync GPS
            </button>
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
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="hidden md:inline-flex items-center rounded-xl bg-slate-200/70 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTab('tasks')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                tab === 'tasks' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Assigned Tasks ({tasks.filter((t) => t.status !== 'completed' && t.status !== 'rejected').length})
            </button>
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
              onClick={() => setTab('manual')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                tab === 'manual' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Manual Fill Update
            </button>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            <span>Completed: <strong className="font-mono text-slate-900 dark:text-white">{user.tasks_completed}</strong></span>
            <span>·</span>
            <span>Attendance: <strong className="font-mono text-emerald-600">{user.attendance_rate.toFixed(0)}%</strong></span>
            <span>·</span>
            <span>Rating: <strong className="font-mono text-slate-900 dark:text-white">{user.rating.toFixed(1)}</strong></span>
          </div>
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

        {tab === 'tasks' && (
          <div className="space-y-4">
            {tasks.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                No collection tasks assigned to your account yet.
              </div>
            ) : (
              tasks.map((task) => (
                <div
                  key={task.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {task.task_code}
                        </span>
                        {' · '}
                        <span className="uppercase font-semibold">{task.priority} priority</span>
                        {' · '}
                        <span>{formatRelativeTime(task.created_at)}</span>
                      </p>
                      <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
                        {task.dustbin_code} · {task.dustbin_name}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {task.dustbin_address}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                      {task.status.replace('_', ' ')}
                    </span>
                  </div>

                  {task.notes && (
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{task.notes}</p>
                  )}

                  {task.completion_report && (
                    <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
                      Report: {task.completion_report}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {task.status === 'assigned' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRespond(task.id, 'accept')}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <CheckCircle2 className="h-4 w-4" /> Accept Task
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespond(task.id, 'reject')}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900 px-4 py-2 text-xs font-semibold text-red-600 cursor-pointer"
                        >
                          <XCircle className="h-4 w-4" /> Reject
                        </button>
                      </>
                    )}

                    {task.status === 'accepted' && (
                      <button
                        type="button"
                        onClick={() => handleStart(task.id)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <Play className="h-4 w-4" /> Start Collection
                      </button>
                    )}

                    {task.status === 'in_progress' && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCompletionTask(task);
                          setBeforePhoto(task.before_photo_url);
                          setAfterPhoto(null);
                          setCompletionReport('');
                        }}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <Camera className="h-4 w-4" /> Upload Photos & Complete
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setFocusedBinId(task.dustbin_id);
                        setTab('map');
                      }}
                      className="min-h-[44px] ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <MapPin className="h-4 w-4 text-emerald-600" /> Locate on Map
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'map' && (
          <LiveMap
            dustbins={dustbins}
            cities={cities}
            selectedCityId={mapCityId}
            focusedBinId={focusedBinId}
            onSelectCity={setMapCityId}
            heightClass="h-[520px]"
          />
        )}

        {tab === 'manual' && (
          <form
            onSubmit={handleManualBinSubmit}
            className="max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Manual Dustbin Fill-Level Update
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Update field fill levels directly when an ultrasonic IoT sensor is offline.
            </p>
            <div>
              <label className="block text-xs font-medium mb-1.5">Select Dustbin</label>
              <select
                value={selectedBinId}
                onChange={(e) => setSelectedBinId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm"
              >
                {dustbins.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.name} (Currently {b.fill_level}%)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex justify-between text-xs font-medium mb-1">
                <span>Observed Fill Level</span>
                <span className="font-mono font-bold">{manualFill}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={manualFill}
                onChange={(e) => setManualFill(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              Submit Field Reading
            </button>
          </form>
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-3 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-safe md:hidden">
        <button
          type="button"
          onClick={() => setTab('tasks')}
          className={`flex flex-col items-center justify-center h-14 text-[11px] font-medium ${
            tab === 'tasks' ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <ClipboardCheck className="h-5 w-5" />
          Tasks
        </button>
        <button
          type="button"
          onClick={() => setTab('map')}
          className={`flex flex-col items-center justify-center h-14 text-[11px] font-medium ${
            tab === 'map' ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <MapIcon className="h-5 w-5" />
          India Map
        </button>
        <button
          type="button"
          onClick={() => setTab('manual')}
          className={`flex flex-col items-center justify-center h-14 text-[11px] font-medium ${
            tab === 'manual' ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <SlidersHorizontal className="h-5 w-5" />
          Update
        </button>
      </nav>

      {activeCompletionTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCompleteSubmit}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-semibold">
              Complete Collection · {activeCompletionTask.task_code}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1.5">Before-Cleaning Photo</label>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handlePhotoUpload(e, setBeforePhoto)}
                  className="block w-full text-xs text-slate-500 file:mr-2 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold"
                />
                {beforePhoto && (
                  <img src={beforePhoto} alt="Before preview" className="mt-2 h-28 w-full rounded-lg object-cover" />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5">After-Cleaning Photo</label>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handlePhotoUpload(e, setAfterPhoto)}
                  className="block w-full text-xs text-slate-500 file:mr-2 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-700"
                />
                {afterPhoto && (
                  <img src={afterPhoto} alt="After preview" className="mt-2 h-28 w-full rounded-lg object-cover" />
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Completion Report</label>
              <textarea
                required
                rows={3}
                value={completionReport}
                onChange={(e) => setCompletionReport(e.target.value)}
                placeholder="Describe waste volume cleared, bin sanitization, and sensor status..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveCompletionTask(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Mark Task Completed'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
