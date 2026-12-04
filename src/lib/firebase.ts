import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getDatabase, ref, onValue, off, type Database } from 'firebase/database';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

const STORAGE_KEY = 'ecotechbharat_firebase_config_v1';

export function getStoredFirebaseConfig(): FirebaseConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FirebaseConfig;
    if (parsed && parsed.databaseURL) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function saveStoredFirebaseConfig(config: FirebaseConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Database | null = null;

export function initFirebaseRealtime(): { app: FirebaseApp; db: Database } | null {
  const config = getStoredFirebaseConfig();
  if (!config || !config.databaseURL) return null;

  try {
    if (cachedApp && cachedDb) {
      return { app: cachedApp, db: cachedDb };
    }
    const apps = getApps();
    const app = apps.length > 0 ? apps[0] : initializeApp(config);
    const database = getDatabase(app);
    cachedApp = app;
    cachedDb = database;
    return { app, db: database };
  } catch (err) {
    console.error('Failed to initialize Firebase Realtime Database:', err);
    return null;
  }
}
