import { useCallback, useEffect, useState } from 'react';
import type {
  AnalyticsData,
  AuthSession,
  City,
  CollectionTask,
  Complaint,
  DashboardStats,
  Dustbin,
  NotificationItem,
  User,
} from './types.ts';
import { apiFetch, requestBrowserNotifications, triggerBrowserPush } from './lib/api.ts';
import { AuthPortal } from './components/AuthPortal.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { StaffDashboard } from './components/StaffDashboard.tsx';
import { CitizenPortal } from './components/CitizenPortal.tsx';
import { NotificationDrawer } from './components/NotificationDrawer.tsx';
import { OfflineIndicator } from './components/PWAControls.tsx';

const EMPTY_STATS: DashboardStats = {
  totalDustbins: 0,
  normalDustbins: 0,
  warningDustbins: 0,
  fullDustbins: 0,
  totalStaff: 0,
  pendingStaff: 0,
  pendingComplaints: 0,
  completedCollections: 0,
  activeTasks: 0,
};

const EMPTY_ANALYTICS: AnalyticsData = {
  dailyCollections: [],
  weeklyTrend: [],
  monthlySummary: [],
  staffPerformance: [],
  complaintBreakdown: [],
  fillHistorySample: [],
};

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [cities, setCities] = useState<City[]>([]);
  const [selectedCityId, setSelectedCityId] = useState<number | null>(null);

  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [analytics, setAnalytics] = useState<AnalyticsData>(EMPTY_ANALYTICS);
  const [dustbins, setDustbins] = useState<Dustbin[]>([]);
  const [staffList, setStaffList] = useState<User[]>([]);
  const [citizens, setCitizens] = useState<Array<User & { complaint_count?: number }>>([]);
  const [tasks, setTasks] = useState<CollectionTask[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    apiFetch<{ cities: City[] }>('/api/cities', null)
      .then((res) => setCities(res.cities))
      .catch(() => setCities([]));
  }, []);

  const refreshData = useCallback(async () => {
    if (!session) return;
    const { token, user } = session;
    const cityQuery = selectedCityId ? `?cityId=${selectedCityId}` : '';

    const requests: Promise<void>[] = [
      apiFetch<{ dustbins: Dustbin[] }>(`/api/dustbins${cityQuery}`, token).then((r) =>
        setDustbins(r.dustbins)
      ),
      apiFetch<{ notifications: NotificationItem[] }>('/api/notifications', token).then((r) =>
        setNotifications(r.notifications)
      ),
    ];

    if (user.role === 'admin') {
      requests.push(
        apiFetch<{ stats: DashboardStats; analytics: AnalyticsData }>(
          `/api/dashboard${cityQuery}`,
          token
        ).then((r) => {
          setStats(r.stats);
          setAnalytics(r.analytics);
        }),
        apiFetch<{ staff: User[] }>(`/api/staff${cityQuery}`, token).then((r) =>
          setStaffList(r.staff)
        ),
        apiFetch<{ citizens: Array<User & { complaint_count?: number }> }>(
          '/api/citizens',
          token
        ).then((r) => setCitizens(r.citizens)),
        apiFetch<{ tasks: CollectionTask[] }>(`/api/tasks${cityQuery}`, token).then((r) =>
          setTasks(r.tasks)
        ),
        apiFetch<{ complaints: Complaint[] }>(`/api/complaints${cityQuery}`, token).then((r) =>
          setComplaints(r.complaints)
        )
      );
    } else if (user.role === 'staff') {
      requests.push(
        apiFetch<{ tasks: CollectionTask[] }>('/api/tasks', token).then((r) => setTasks(r.tasks))
      );
    } else if (user.role === 'citizen') {
      requests.push(
        apiFetch<{ complaints: Complaint[] }>('/api/complaints', token).then((r) =>
          setComplaints(r.complaints)
        )
      );
    }

    await Promise.all(requests).catch(() => {});
  }, [session, selectedCityId]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  useEffect(() => {
    if (!session) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(session.token)}`;
    const ws = new WebSocket(wsUrl);

    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as { event: string; data: unknown };
        if (parsed.event === 'notification:created') {
          const item = parsed.data as NotificationItem;
          setNotifications((prev) => {
            if (prev.some((n) => n.id === item.id)) return prev;
            return [item, ...prev];
          });
          triggerBrowserPush(item.title, item.message);
        } else if (
          parsed.event === 'dustbin:updated' ||
          parsed.event === 'dustbin:deleted' ||
          parsed.event === 'task:updated' ||
          parsed.event === 'complaint:updated' ||
          parsed.event === 'staff:updated' ||
          parsed.event === 'staff:deleted'
        ) {
          refreshData();
        }
      } catch {
        // Ignore malformed frame
      }
    };

    return () => {
      ws.close();
    };
  }, [session, refreshData]);

  const handleMarkRead = async (id: number) => {
    if (!session) return;
    await apiFetch(`/api/notifications/${id}/read`, session.token, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
  };

  const handleMarkAllRead = async () => {
    if (!session) return;
    await apiFetch('/api/notifications/read-all', session.token, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  };

  const handleLogout = () => {
    setSession(null);
    setNotifDrawerOpen(false);
    setDustbins([]);
    setTasks([]);
    setComplaints([]);
    setNotifications([]);
  };

  return (
    <>
      {!session ? (
        <AuthPortal
          cities={cities}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onAuthenticated={(auth) => setSession(auth)}
        />
      ) : session.user.role === 'admin' ? (
        <AdminDashboard
          token={session.token}
          user={session.user}
          cities={cities}
          selectedCityId={selectedCityId}
          onSelectCity={setSelectedCityId}
          stats={stats}
          analytics={analytics}
          dustbins={dustbins}
          staffList={staffList}
          citizens={citizens}
          tasks={tasks}
          complaints={complaints}
          notifications={notifications}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onOpenNotifications={() => setNotifDrawerOpen(true)}
          onEnablePush={() => {
            requestBrowserNotifications();
          }}
          onRefreshData={refreshData}
          onLogout={handleLogout}
        />
      ) : session.user.role === 'staff' ? (
        <StaffDashboard
          token={session.token}
          user={session.user}
          cities={cities}
          dustbins={dustbins}
          tasks={tasks}
          notifications={notifications}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onOpenNotifications={() => setNotifDrawerOpen(true)}
          onRefreshData={refreshData}
          onLogout={handleLogout}
        />
      ) : (
        <CitizenPortal
          token={session.token}
          user={session.user}
          cities={cities}
          dustbins={dustbins}
          complaints={complaints}
          notifications={notifications}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onOpenNotifications={() => setNotifDrawerOpen(true)}
          onRefreshData={refreshData}
          onLogout={handleLogout}
        />
      )}

      <NotificationDrawer
        open={notifDrawerOpen}
        notifications={notifications}
        onClose={() => setNotifDrawerOpen(false)}
        onMarkRead={handleMarkRead}
        onMarkAllRead={handleMarkAllRead}
      />

      <OfflineIndicator />
    </>
  );
}
