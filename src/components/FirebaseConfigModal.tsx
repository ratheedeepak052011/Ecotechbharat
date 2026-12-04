import React, { useEffect, useState } from 'react';
import { Database, Eye, EyeOff, Radio, ShieldAlert, Sparkles, X } from 'lucide-react';
import {
  getStoredFirebaseConfig,
  initFirebaseRealtime,
  saveStoredFirebaseConfig,
  type FirebaseConfig,
} from '../lib/firebase.ts';
import { ref, onValue, off, set } from 'firebase/database';
import type { Dustbin } from '../types.ts';

interface FirebaseConfigModalProps {
  open: boolean;
  onClose: () => void;
  onConfigSaved: () => void;
  dustbins: Dustbin[];
}

export const FirebaseConfigModal: React.FC<FirebaseConfigModalProps> = ({
  open,
  onClose,
  onConfigSaved,
  dustbins,
}) => {
  const [apiKey, setApiKey] = useState('');
  const [authDomain, setAuthDomain] = useState('');
  const [databaseURL, setDatabaseURL] = useState('');
  const [projectId, setProjectId] = useState('');
  const [storageBucket, setStorageBucket] = useState('');
  const [messagingSenderId, setMessagingSenderId] = useState('');
  const [appId, setAppId] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const current = getStoredFirebaseConfig();
      if (current) {
        setApiKey(current.apiKey || '');
        setAuthDomain(current.authDomain || '');
        setDatabaseURL(current.databaseURL || '');
        setProjectId(current.projectId || '');
        setStorageBucket(current.storageBucket || '');
        setMessagingSenderId(current.messagingSenderId || '');
        setAppId(current.appId || '');
      }
    }
  }, [open]);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const config: FirebaseConfig = {
      apiKey: apiKey.trim(),
      authDomain: authDomain.trim(),
      databaseURL: databaseURL.trim(),
      projectId: projectId.trim(),
      storageBucket: storageBucket.trim(),
      messagingSenderId: messagingSenderId.trim(),
      appId: appId.trim(),
    };
    saveStoredFirebaseConfig(config);
    setSuccessMsg('Firebase Config saved successfully! Connecting to Realtime Database...');
    setTimeout(() => {
      setSuccessMsg(null);
      onConfigSaved();
      onClose();
    }, 1200);
  };

  const handleClear = () => {
    localStorage.removeItem('ecotechbharat_firebase_config_v1');
    setApiKey('');
    setAuthDomain('');
    setDatabaseURL('');
    setProjectId('');
    setStorageBucket('');
    setMessagingSenderId('');
    setAppId('');
    setSuccessMsg('Firebase configuration cleared. Switched to Demo Mode.');
    setTimeout(() => {
      setSuccessMsg(null);
      onConfigSaved();
      onClose();
    }, 1000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-emerald-600 animate-pulse" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Firebase Realtime Database & ESP32 Config
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Paste your Firebase web config credentials below to listen in real-time to <code className="font-mono text-emerald-600">/dustbins/bin1</code> (ESP32 telemetry: fillLevel, distanceCm, gasLevel, battery, lastUpdated).
        </p>

        {successMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Database URL (Required for RTDB)</label>
            <input
              type="url"
              required
              value={databaseURL}
              onChange={(e) => setDatabaseURL(e.target.value)}
              placeholder="https://your-project-default-rtdb.firebaseio.com"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Project ID</label>
              <input
                required
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                placeholder="ecotechbharat-iot"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">API Key</label>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  required
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-3 pr-8 py-2 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Auth Domain</label>
              <input
                value={authDomain}
                onChange={(e) => setAuthDomain(e.target.value)}
                placeholder="project.firebaseapp.com"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Storage Bucket</label>
              <input
                value={storageBucket}
                onChange={(e) => setStorageBucket(e.target.value)}
                placeholder="project.appspot.com"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Messaging Sender ID</label>
              <input
                value={messagingSenderId}
                onChange={(e) => setMessagingSenderId(e.target.value)}
                placeholder="123456789"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">App ID</label>
              <input
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                placeholder="1:123:web:abc"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
              ESP32 JSON Structure Expected at <code className="font-mono text-emerald-600">/dustbins/bin1</code>:
            </p>
            <pre className="overflow-x-auto font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
{`{
  "fillLevel": 85,
  "distanceCm": 12.5,
  "gasLevel": "Normal",
  "battery": 92,
  "lastUpdated": "Just now"
}`}
            </pre>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleClear}
              className="rounded-lg border border-red-200 dark:border-red-900 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
            >
              Disconnect / Demo Mode
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Save & Connect
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
