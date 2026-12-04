import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  Database,
  HardHat,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquareWarning,
  Moon,
  Plus,
  SlidersHorizontal,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AnalyticsData,
  City,
  CollectionTask,
  Complaint,
  ComplaintStatus,
  DashboardStats,
  Dustbin,
  NotificationItem,
  User,
} from '../types.ts';
import { apiFetch, formatRelativeTime } from '../lib/api.ts';
import { LiveMap } from './LiveMap.tsx';
import { MapLocationPicker } from './MapLocationPicker.tsx';
import { AnalyticsCharts } from './AnalyticsCharts.tsx';
import { PWAInstallButton } from './PWAControls.tsx';
import { FirebaseConfigModal } from './FirebaseConfigModal.tsx';
import { initFirebaseRealtime } from '../lib/firebase.ts';
import { ref, onValue, off } from 'firebase/database';

type AdminTab =
  | 'overview'
  | 'map'
  | 'dustbins'
  | 'tasks'
  | 'staff'
  | 'citizens'
  | 'complaints'
  | 'reports';

interface CitizenRow extends User {
  complaint_count?: number;
}

interface AdminDashboardProps {
  token: string;
  user: User;
  cities: City[];
  selectedCityId: number | null;
  onSelectCity: (cityId: number | null) => void;
  stats: DashboardStats;
  analytics: AnalyticsData;
  dustbins: Dustbin[];
  staffList: User[];
  citizens: CitizenRow[];
  tasks: CollectionTask[];
  complaints: Complaint[];
  notifications: NotificationItem[];
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenNotifications: () => void;
  onEnablePush: () => void;
  onRefreshData: () => Promise<void>;
  onLogout: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  token,
  user,
  cities,
  selectedCityId,
  onSelectCity,
  stats,
  analytics,
  dustbins,
  staffList,
  citizens,
  tasks,
  complaints,
  notifications,
  darkMode,
  onToggleDark,
  onOpenNotifications,
  onEnablePush,
  onRefreshData,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Dustbin filter & modals
  const [focusedBinId, setFocusedBinId] = useState<number | null>(null);
  const [binSearch, setBinSearch] = useState('');
  const [binStatusFilter, setBinStatusFilter] = useState<'all' | 'normal' | 'warning' | 'full'>('all');
  const [showAddBinModal, setShowAddBinModal] = useState(false);
  const [editingLocationBin, setEditingLocationBin] = useState<Dustbin | null>(null);
  const [editLat, setEditLat] = useState<number>(28.6139);
  const [editLng, setEditLng] = useState<number>(77.209);
  const [manualBin, setManualBin] = useState<Dustbin | null>(null);
  const [manualFill, setManualFill] = useState<number>(0);
  const [manualBattery, setManualBattery] = useState<number>(100);
  const [manualSensorStatus, setManualSensorStatus] = useState<'online' | 'offline' | 'maintenance'>('online');

  // New Dustbin form (India defaults)
  const [newBinCode, setNewBinCode] = useState('');
  const [newBinName, setNewBinName] = useState('');
  const [newBinCity, setNewBinCity] = useState<number>(cities[0]?.id || 1);
  const [newBinZone, setNewBinZone] = useState('');
  const [newBinAddress, setNewBinAddress] = useState('');
  const [newBinLat, setNewBinLat] = useState('28.6139');
  const [newBinLng, setNewBinLng] = useState('77.2090');
  const [newBinCap, setNewBinCap] = useState('240');

  // Task Assignment modal
  const [assignModalBin, setAssignModalBin] = useState<Dustbin | null>(null);
  const [assignStaffId, setAssignStaffId] = useState<string>('');
  const [assignPriority, setAssignPriority] = useState<'normal' | 'high' | 'critical'>('high');
  const [assignNotes, setAssignNotes] = useState('');
  const [inspectTask, setInspectTask] = useState<CollectionTask | null>(null);

  // Firebase Config Modal & Live ESP32 /dustbins/bin1 state
  const [showFirebaseModal, setShowFirebaseModal] = useState(false);
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [esp32LiveStatus, setEsp32LiveStatus] = useState<{
    fillLevel: number;
    distanceCm: number;
    gasLevel: string | number;
    battery: number;
    lastUpdated: string;
  } | null>(null);

  useEffect(() => {
    const fb = initFirebaseRealtime();
    if (!fb) {
      setFirebaseConnected(false);
      return;
    }
    const bin1Ref = ref(fb.db, 'dustbins/bin1');
    const unsubscribe = onValue(bin1Ref, (snapshot) => {
      const val = snapshot.val();
      if (val) {
        setFirebaseConnected(true);
        const fill = Number(val.fillLevel ?? 0);
        const bat = Number(val.battery ?? 100);
        setEsp32LiveStatus({
          fillLevel: fill,
          distanceCm: Number(val.distanceCm ?? 0),
          gasLevel: val.gasLevel ?? 'Normal',
          battery: bat,
          lastUpdated: String(val.lastUpdated || 'Just now'),
        });
      } else {
        setFirebaseConnected(true);
      }
    }, (err) => {
      console.error('Firebase read error:', err);
      setFirebaseConnected(false);
    });

    return () => {
      off(bin1Ref);
    };
  }, []);

  // Add & Delete Staff modals
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [newStaffEmployeeId, setNewStaffEmployeeId] = useState('');
  const [newStaffCityId, setNewStaffCityId] = useState<number>(cities[0]?.id || 1);
  const [newStaffZone, setNewStaffZone] = useState('');
  const [newStaffStatus, setNewStaffStatus] = useState<'approved' | 'pending'>('approved');
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffToDelete, setStaffToDelete] = useState<User | null>(null);
  const [staffDeleting, setStaffDeleting] = useState(false);

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const approvedStaff = useMemo(
    () => staffList.filter((s) => s.status === 'approved' || s.status === 'active'),
    [staffList]
  );
  const pendingStaff = useMemo(
    () => staffList.filter((s) => s.status === 'pending'),
    [staffList]
  );

  const filteredBins = useMemo(() => {
    const q = binSearch.trim().toLowerCase();
    return dustbins.filter((b) => {
      if (binStatusFilter !== 'all' && b.status !== binStatusFilter) return false;
      if (!q) return true;
      return (
        b.code.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.zone.toLowerCase().includes(q) ||
        b.address.toLowerCase().includes(q)
      );
    });
  }, [dustbins, binSearch, binStatusFilter]);

  const activeCityName = selectedCityId
    ? cities.find((c) => c.id === selectedCityId)?.name || 'Selected City'
    : 'All India Cities';

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const handleAddDustbin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/dustbins', token, {
        method: 'POST',
        body: JSON.stringify({
          code: newBinCode,
          name: newBinName,
          city_id: newBinCity,
          zone: newBinZone,
          address: newBinAddress,
          lat: Number(newBinLat),
          lng: Number(newBinLng),
          capacity_liters: Number(newBinCap),
          fill_level: 0,
        }),
      });
      setShowAddBinModal(false);
      setNewBinCode('');
      setNewBinName('');
      setNewBinZone('');
      setNewBinAddress('');
      await onRefreshData();
      notify('ok', 'Smart dustbin registered and placed on the India Live Map.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to create dustbin.');
    }
  };

  const handleDeleteBin = async (bin: Dustbin) => {
    try {
      await apiFetch(`/api/dustbins/${bin.id}`, token, { method: 'DELETE' });
      await onRefreshData();
      notify('ok', `Removed dustbin ${bin.code}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleSaveBinLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLocationBin) return;
    try {
      await apiFetch(`/api/dustbins/${editingLocationBin.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ lat: editLat, lng: editLng }),
      });
      setFocusedBinId(editingLocationBin.id);
      setEditingLocationBin(null);
      await onRefreshData();
      notify('ok', `Updated map coordinates for ${editingLocationBin.code}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to update location.');
    }
  };

  const jumpToBinOnMap = (bin: Dustbin) => {
    setFocusedBinId(bin.id);
    setActiveTab('map');
  };

  const handleManualUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBin) return;
    try {
      await apiFetch(`/api/dustbins/${manualBin.id}/manual-update`, token, {
        method: 'POST',
        body: JSON.stringify({
          fillLevel: manualFill,
          batteryLevel: manualBattery,
          sensorStatus: manualSensorStatus,
        }),
      });
      setManualBin(null);
      await onRefreshData();
      notify('ok', `Updated ${manualBin.code} fill level to ${manualFill}%.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to update dustbin.');
    }
  };

  const openAssignModal = (bin: Dustbin) => {
    setAssignModalBin(bin);
    setAssignStaffId(approvedStaff[0]?.id ? String(approvedStaff[0].id) : '');
    setAssignPriority(bin.status === 'full' ? 'critical' : bin.status === 'warning' ? 'high' : 'normal');
    setAssignNotes(`Collection required at ${bin.name} (${bin.fill_level}% full).`);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalBin) return;
    try {
      await apiFetch('/api/tasks', token, {
        method: 'POST',
        body: JSON.stringify({
          dustbin_id: assignModalBin.id,
          assigned_staff_id: assignStaffId ? Number(assignStaffId) : null,
          priority: assignPriority,
          notes: assignNotes,
        }),
      });
      setAssignModalBin(null);
      await onRefreshData();
      notify('ok', `Collection task assigned for ${assignModalBin.code}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to assign task.');
    }
  };

  const handleStaffApproval = async (staffId: number, decision: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/staff/${staffId}/approval`, token, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      await onRefreshData();
      notify('ok', `Staff registration ${decision}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Approval update failed.');
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffSaving(true);
    try {
      await apiFetch('/api/staff', token, {
        method: 'POST',
        body: JSON.stringify({
          name: newStaffName,
          email: newStaffEmail,
          phone: newStaffPhone,
          password: newStaffPassword,
          employeeId: newStaffEmployeeId,
          cityId: newStaffCityId,
          assignedZone: newStaffZone,
          status: newStaffStatus,
        }),
      });
      setShowAddStaffModal(false);
      setNewStaffName('');
      setNewStaffEmail('');
      setNewStaffPhone('');
      setNewStaffPassword('');
      setNewStaffEmployeeId('');
      setNewStaffZone('');
      setNewStaffStatus('approved');
      await onRefreshData();
      notify('ok', `Staff member ${newStaffName} added successfully.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to add staff member.');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleConfirmDeleteStaff = async () => {
    if (!staffToDelete) return;
    setStaffDeleting(true);
    try {
      await apiFetch(`/api/staff/${staffToDelete.id}`, token, {
        method: 'DELETE',
      });
      const removedName = staffToDelete.name;
      setStaffToDelete(null);
      await onRefreshData();
      notify('ok', `Removed staff member ${removedName}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to delete staff member.');
    } finally {
      setStaffDeleting(false);
    }
  };

  const handleComplaintStatus = async (complaint: Complaint, status: ComplaintStatus) => {
    try {
      await apiFetch(`/api/complaints/${complaint.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          admin_notes: `Status updated to ${status.replace('_', ' ')} by ${user.name}.`,
        }),
      });
      await onRefreshData();
      notify('ok', `Complaint ${complaint.complaint_code} marked ${status.replace('_', ' ')}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to update complaint.');
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'map', label: 'India Live Map', icon: <MapIcon className="h-4 w-4" /> },
    { id: 'dustbins', label: 'Dustbins & IoT', icon: <Trash2 className="h-4 w-4" /> },
    { id: 'tasks', label: 'Collections', icon: <ClipboardList className="h-4 w-4" />, count: stats.activeTasks },
    { id: 'staff', label: 'Staff & Approvals', icon: <HardHat className="h-4 w-4" />, count: pendingStaff.length },
    { id: 'complaints', label: 'Complaints', icon: <MessageSquareWarning className="h-4 w-4" />, count: stats.pendingComplaints },
    { id: 'citizens', label: 'Citizens', icon: <Users className="h-4 w-4" /> },
    { id: 'reports', label: 'Reports & Analytics', icon: <BarChart3 className="h-4 w-4" /> },
  ];

  const kpiCards = [
    { label: 'Total Dustbins', value: stats.totalDustbins, tone: 'text-slate-900 dark:text-white', sub: 'Registered smart bins' },
    { label: 'Normal Dustbins', value: stats.normalDustbins, tone: 'text-emerald-600', sub: '0–79% fill range' },
    { label: 'Warning Dustbins', value: stats.warningDustbins, tone: 'text-amber-600', sub: '80–99% threshold' },
    { label: 'Full Dustbins', value: stats.fullDustbins, tone: 'text-red-600', sub: '100% critical alert' },
    { label: 'Total Staff', value: stats.totalStaff, tone: 'text-slate-900 dark:text-white', sub: `${stats.pendingStaff} pending approval` },
    { label: 'Active Tasks', value: stats.activeTasks, tone: 'text-emerald-600', sub: 'Assigned or in progress' },
    { label: 'Pending Complaints', value: stats.pendingComplaints, tone: 'text-amber-600', sub: 'Awaiting dispatch/review' },
    { label: 'Completed Collections', value: stats.completedCollections, tone: 'text-emerald-600', sub: 'Verified with reports' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <p className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Ecotechbharat
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Admin Full Access Console
          </p>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === item.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                {item.icon}
                {item.label}
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    activeTab === item.id ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 dark:text-white truncate">{user.name}</p>
            <p className="text-slate-500 dark:text-slate-400 truncate">{user.email || 'Administrator'}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-slate-950/50 backdrop-blur-xs">
          <div className="w-72 bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
              <span className="font-display text-lg font-bold">Ecotechbharat</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium ${
                    activeTab === item.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2.5">{item.icon}{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="font-mono text-xs tabular-nums">{item.count}</span>
                  )}
                </button>
              ))}
            </nav>
            <div className="border-t border-slate-200 dark:border-slate-800 p-4">
              <button
                type="button"
                onClick={onLogout}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-4 sm:px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeCityName} · Full Administrator Controls
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <select
                value={selectedCityId ?? ''}
                onChange={(e) => onSelectCity(e.target.value ? Number(e.target.value) : null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:border-emerald-600 focus:outline-none"
                aria-label="Filter by Indian city"
              >
                <option value="">All India Cities</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>

              <PWAInstallButton />

              <button
                type="button"
                onClick={() => setShowFirebaseModal(true)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  firebaseConnected
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 animate-pulse'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Database className="h-3.5 w-3.5 text-emerald-600" />
                Firebase Config {firebaseConnected ? '· Live ESP32 Connected' : ''}
              </button>

              <button
                type="button"
                onClick={onEnablePush}
                className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Enable Push
              </button>

              <button
                type="button"
                onClick={onOpenNotifications}
                className="relative inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Open notifications"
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
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Toggle theme"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-[1440px] w-full mx-auto">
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

          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <>
              {esp32LiveStatus && (
                <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white font-bold animate-pulse">
                      IoT
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                        Live Firebase ESP32 Sensor Node (/dustbins/bin1)
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Distance: {esp32LiveStatus.distanceCm}cm · Gas: {esp32LiveStatus.gasLevel} · Battery: {esp32LiveStatus.battery}% · Updated: {esp32LiveStatus.lastUpdated}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <span className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {esp32LiveStatus.fillLevel}%
                      </span>
                      <p className="text-[10px] uppercase font-semibold text-slate-500">
                        {esp32LiveStatus.fillLevel >= 100 ? 'Full / Critical' : esp32LiveStatus.fillLevel >= 80 ? 'Warning' : 'Normal'}
                      </p>
                    </div>
                    <div className="w-28 h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          esp32LiveStatus.fillLevel >= 100 ? 'bg-red-600' : esp32LiveStatus.fillLevel >= 80 ? 'bg-amber-500' : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.min(100, esp32LiveStatus.fillLevel)}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {kpiCards.map((k) => (
                  <div
                    key={k.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
                  >
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {k.label}
                    </p>
                    <p className={`mt-2 font-mono text-2xl sm:text-3xl font-bold tabular-nums ${k.tone}`}>
                      {k.value}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{k.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <div className="xl:col-span-8">
                  <LiveMap
                    dustbins={dustbins}
                    cities={cities}
                    selectedCityId={selectedCityId}
                    focusedBinId={focusedBinId}
                    onSelectCity={onSelectCity}
                    onSelectBinAction={openAssignModal}
                    actionLabel="Assign Collection Task"
                    heightClass="h-[420px]"
                  />
                </div>

                <div className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Priority Bins & Alerts
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('dustbins')}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>

                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                    {dustbins.slice(0, 5).map((bin) => (
                      <div key={bin.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {bin.code} · {bin.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {bin.city_name} · Battery {bin.battery_level}%
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono text-xs font-bold tabular-nums ${
                              bin.status === 'full'
                                ? 'text-red-600'
                                : bin.status === 'warning'
                                ? 'text-amber-600'
                                : 'text-emerald-600'
                            }`}
                          >
                            {bin.fill_level}%
                          </span>
                          <button
                            type="button"
                            onClick={() => openAssignModal(bin)}
                            className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Assign
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* INDIA LIVE MAP TAB */}
          {activeTab === 'map' && (
            <LiveMap
              dustbins={dustbins}
              cities={cities}
              selectedCityId={selectedCityId}
              focusedBinId={focusedBinId}
              onSelectCity={onSelectCity}
              onSelectBinAction={openAssignModal}
              actionLabel="Assign Collection Staff"
              heightClass="h-[600px]"
            />
          )}

          {/* DUSTBINS & IOT MANAGEMENT */}
          {activeTab === 'dustbins' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="flex flex-wrap items-center gap-3 flex-1">
                  <input
                    type="text"
                    value={binSearch}
                    onChange={(e) => setBinSearch(e.target.value)}
                    placeholder="Filter by code, station, or address..."
                    className="w-full sm:w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                  <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                    {(['all', 'normal', 'warning', 'full'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setBinStatusFilter(s)}
                        className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                          binStatusFilter === s
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddBinModal(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  Add Smart Dustbin
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Bin</th>
                      <th className="px-4 py-3">City / Zone</th>
                      <th className="px-4 py-3">Fill Level</th>
                      <th className="px-4 py-3">Sensor & Battery</th>
                      <th className="px-4 py-3">Last Updated</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredBins.map((bin) => (
                      <tr key={bin.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <p className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {bin.code} {bin.is_sample ? '· Sample' : ''}
                          </p>
                          <p className="font-medium text-slate-900 dark:text-white">{bin.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{bin.address}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          <p className="font-medium text-slate-900 dark:text-white">{bin.city_name}</p>
                          <p>{bin.zone}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="w-32">
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  bin.status === 'full'
                                    ? 'text-red-600'
                                    : bin.status === 'warning'
                                    ? 'text-amber-600'
                                    : 'text-emerald-600'
                                }`}
                              >
                                {bin.fill_level}%
                              </span>
                              <span className="capitalize text-slate-500">{bin.status}</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full ${
                                  bin.status === 'full'
                                    ? 'bg-red-600'
                                    : bin.status === 'warning'
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-600'
                                }`}
                                style={{ width: `${bin.fill_level}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums">
                          <p className="capitalize font-medium text-slate-900 dark:text-white">
                            {bin.sensor_status} · {bin.temperature_c.toFixed(1)}°C
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">
                            Battery {bin.battery_level}%
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatRelativeTime(bin.last_updated)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => jumpToBinOnMap(bin)}
                              className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              View on Map
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLocationBin(bin);
                                setEditLat(bin.lat);
                                setEditLng(bin.lng);
                              }}
                              className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Set Pin
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setManualBin(bin);
                                setManualFill(bin.fill_level);
                                setManualBattery(bin.battery_level);
                                setManualSensorStatus(bin.sensor_status);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              Manual
                            </button>
                            <button
                              type="button"
                              onClick={() => openAssignModal(bin)}
                              className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Dispatch
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBin(bin)}
                              className="rounded-md p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label={`Delete ${bin.code}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  IoT Hardware Telemetry Webhook
                </h4>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Connect ESP32 / LoRaWAN ultrasonic sensors directly via HTTPS POST to ingest real fill readings and trigger 80% / 100% alerts:
                </p>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-emerald-300">
{`POST /api/iot/readings
Content-Type: application/json
{ "dustbinCode": "DEL-103", "fillLevel": 85, "batteryLevel": 78, "temperatureC": 29.4 }`}
                </pre>
              </div>
            </div>
          )}

          {/* COLLECTION TASKS */}
          {activeTab === 'tasks' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Garbage Collection Dispatch & History
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Track staff acceptance, active tasks, before/after cleaning photos, and completion reports.
                  </p>
                </div>
                {dustbins[0] && (
                  <button
                    type="button"
                    onClick={() => openAssignModal(dustbins[0])}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" /> Assign New Task
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Task</th>
                      <th className="px-4 py-3">Dustbin</th>
                      <th className="px-4 py-3">Assigned Staff</th>
                      <th className="px-4 py-3">Priority / Status</th>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tasks.map((task) => (
                      <tr key={task.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                          {task.task_code}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {task.dustbin_code} · {task.dustbin_name}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">{task.dustbin_address}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-900 dark:text-white">
                          {task.staff_name || 'Unassigned'}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={`font-semibold uppercase ${
                              task.priority === 'critical'
                                ? 'text-red-600'
                                : task.priority === 'high'
                                ? 'text-amber-600'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {task.priority}
                          </span>
                          {' · '}
                          <span className="capitalize font-medium text-emerald-700 dark:text-emerald-400">
                            {task.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatRelativeTime(task.completed_at || task.started_at || task.created_at)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setInspectTask(task)}
                            className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STAFF & APPROVALS */}
          {activeTab === 'staff' && (
            <div className="space-y-6">
              {pendingStaff.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Pending Staff Registration Approvals ({pendingStaff.length})
                  </h3>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {pendingStaff.map((s) => (
                      <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {s.name} · <span className="font-mono text-xs">{s.employee_id}</span>
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {s.email} · {s.phone} · Zone: {s.assigned_zone} ({s.city_name})
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleStaffApproval(s.id, 'rejected')}
                            className="rounded-lg border border-red-200 dark:border-red-900 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStaffApproval(s.id, 'approved')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve Account
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Staff Directory & Performance ({staffList.length})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Add field staff directly, approve registrations, or remove inactive staff accounts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewStaffCityId(selectedCityId || cities[0]?.id || 1);
                      setShowAddStaffModal(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" />
                    Add Staff Member
                  </button>
                </div>
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Staff Member</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3">Assigned Area</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Completed</th>
                      <th className="px-4 py-3 text-right">Attendance</th>
                      <th className="px-4 py-3 text-right">Rating</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {staffList.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">
                          No staff members found for this filter. Click &ldquo;Add Staff Member&rdquo; to create one.
                        </td>
                      </tr>
                    ) : (
                      staffList.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900 dark:text-white">{s.name}</p>
                            <p className="font-mono text-xs text-slate-500">{s.employee_id}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            <p>{s.email}</p>
                            <p>{s.phone}</p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="font-medium text-slate-900 dark:text-white">{s.assigned_zone}</p>
                            <p className="text-slate-500">{s.city_name}</p>
                          </td>
                          <td className="px-4 py-3 text-xs capitalize font-semibold">
                            <span
                              className={
                                s.status === 'approved' || s.status === 'active'
                                  ? 'text-emerald-600'
                                  : s.status === 'pending'
                                  ? 'text-amber-600'
                                  : 'text-red-600'
                              }
                            >
                              {s.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{s.tasks_completed}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{s.attendance_rate.toFixed(1)}%</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{s.rating.toFixed(1)}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setStaffToDelete(s)}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                              aria-label={`Delete staff ${s.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* COMPLAINTS */}
          {activeTab === 'complaints' && (
            <div className="space-y-4">
              {complaints.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row gap-5"
                >
                  {c.photo_url && (
                    <img
                      src={c.photo_url}
                      alt={`Complaint ${c.complaint_code}`}
                      referrerPolicy="no-referrer"
                      className="h-36 w-full md:w-52 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                    />
                  )}
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {c.complaint_code}
                          </span>
                          {' · '}
                          {c.citizen_name} ({c.citizen_phone})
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
                      <h4 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                        {c.location_text}
                      </h4>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                        {c.description}
                      </p>
                      {c.admin_notes && (
                        <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
                          Resolution Note: {c.admin_notes}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      {(['pending', 'in_review', 'dispatched', 'resolved'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleComplaintStatus(c, st)}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                            c.status === st
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                              : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {st.replace('_', ' ')}
                        </button>
                      ))}
                      {c.dustbin_id && (
                        <button
                          type="button"
                          onClick={() => {
                            const bin = dustbins.find((b) => b.id === c.dustbin_id);
                            if (bin) openAssignModal(bin);
                          }}
                          className="ml-auto rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          Dispatch Staff to Bin
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* CITIZENS DIRECTORY */}
          {activeTab === 'citizens' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
              <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Registered Citizens ({citizens.length})
                </h3>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Citizen Name</th>
                    <th className="px-4 py-3">Verified Mobile</th>
                    <th className="px-4 py-3">City</th>
                    <th className="px-4 py-3 text-right">Reports Submitted</th>
                    <th className="px-4 py-3 text-right">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {citizens.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{c.name}</td>
                      <td className="px-4 py-3 font-mono text-xs">{c.phone}</td>
                      <td className="px-4 py-3 text-xs">{c.city_name}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{c.complaint_count ?? 0}</td>
                      <td className="px-4 py-3 text-right text-xs text-slate-500">
                        {formatRelativeTime(c.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* REPORTS & ANALYTICS */}
          {activeTab === 'reports' && (
            <AnalyticsCharts
              cityName={activeCityName}
              stats={stats}
              analytics={analytics}
              dustbins={dustbins}
              tasks={tasks}
              staff={staffList}
              complaints={complaints}
            />
          )}
        </main>
      </div>

      {/* ADD DUSTBIN MODAL WITH MAP PICKER */}
      {showAddBinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAddDustbin}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Register New Smart Dustbin
              </h3>
              <button type="button" onClick={() => setShowAddBinModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Sensor Code</label>
                <input required value={newBinCode} onChange={(e) => setNewBinCode(e.target.value)} placeholder="DEL-109" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Indian City</label>
                <select
                  value={newBinCity}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setNewBinCity(id);
                    const c = cities.find((city) => city.id === id);
                    if (c) {
                      setNewBinLat(String(c.center_lat));
                      setNewBinLng(String(c.center_lng));
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Station Name</label>
              <input required value={newBinName} onChange={(e) => setNewBinName(e.target.value)} placeholder="Saket Select Citywalk Gate" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Zone</label>
                <input required value={newBinZone} onChange={(e) => setNewBinZone(e.target.value)} placeholder="South Delhi" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Capacity (Liters)</label>
                <input type="number" required value={newBinCap} onChange={(e) => setNewBinCap(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Street Address</label>
              <input required value={newBinAddress} onChange={(e) => setNewBinAddress(e.target.value)} placeholder="District Centre, Saket, New Delhi" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <MapLocationPicker
              lat={Number(newBinLat) || 28.6139}
              lng={Number(newBinLng) || 77.209}
              onChange={(pickedLat, pickedLng) => {
                setNewBinLat(String(pickedLat));
                setNewBinLng(String(pickedLng));
              }}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Latitude</label>
                <input required value={newBinLat} onChange={(e) => setNewBinLat(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Longitude</label>
                <input required value={newBinLng} onChange={(e) => setNewBinLng(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddBinModal(false)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Save Dustbin</button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT DUSTBIN MAP LOCATION MODAL */}
      {editingLocationBin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveBinLocation}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                Update Map Location · {editingLocationBin.code}
              </h3>
              <button type="button" onClick={() => setEditingLocationBin(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {editingLocationBin.name} ({editingLocationBin.address})
            </p>
            <MapLocationPicker
              lat={editLat}
              lng={editLng}
              onChange={(pickedLat, pickedLng) => {
                setEditLat(pickedLat);
                setEditLng(pickedLng);
              }}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Latitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={editLat}
                  onChange={(e) => setEditLat(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Longitude</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={editLng}
                  onChange={(e) => setEditLng(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingLocationBin(null)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Save Pin Location</button>
            </div>
          </form>
        </div>
      )}

      {/* MANUAL FILL-LEVEL UPDATE MODAL */}
      {manualBin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleManualUpdate}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Manual Sensor Override · {manualBin.code}</h3>
              <button type="button" onClick={() => setManualBin(null)} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-slate-500">
              Use manual updates when IoT hardware is offline or undergoing calibration. Crossing 80% or 100% triggers automated alerts.
            </p>
            <div>
              <div className="flex justify-between text-xs font-medium mb-1">
                <span>Fill Level (%)</span>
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Battery (%)</label>
                <input type="number" min={0} max={100} value={manualBattery} onChange={(e) => setManualBattery(Number(e.target.value))} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Sensor Status</label>
                <select value={manualSensorStatus} onChange={(e) => setManualSensorStatus(e.target.value as 'online' | 'offline' | 'maintenance')} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                  <option value="maintenance">Maintenance</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setManualBin(null)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Apply Reading</button>
            </div>
          </form>
        </div>
      )}

      {/* ASSIGN COLLECTION TASK MODAL */}
      {assignModalBin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Assign Collection Task · {assignModalBin.code}</h3>
              <button type="button" onClick={() => setAssignModalBin(null)} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-slate-500">
              {assignModalBin.name} ({assignModalBin.fill_level}% full)
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Assign Staff Crew</label>
                <select value={assignStaffId} onChange={(e) => setAssignStaffId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm">
                  {approvedStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.assigned_zone})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Priority</label>
                <select value={assignPriority} onChange={(e) => setAssignPriority(e.target.value as 'normal' | 'high' | 'critical')} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Dispatch Instructions</label>
              <textarea rows={2} value={assignNotes} onChange={(e) => setAssignNotes(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAssignModalBin(null)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Dispatch Task</button>
            </div>
          </form>
        </div>
      )}

      {/* INSPECT TASK BEFORE/AFTER MODAL */}
      {inspectTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {inspectTask.task_code} · {inspectTask.dustbin_code}
              </h3>
              <button type="button" onClick={() => setInspectTask(null)} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-slate-500">
              {inspectTask.dustbin_name} · Staff: {inspectTask.staff_name || 'Unassigned'} · Status: {inspectTask.status.replace('_', ' ')}
            </p>
            {inspectTask.notes && <p className="text-sm text-slate-700 dark:text-slate-300">{inspectTask.notes}</p>}
            {inspectTask.completion_report && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 text-sm">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Completion Report</p>
                {inspectTask.completion_report}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold mb-1.5">Before Cleaning</p>
                {inspectTask.before_photo_url ? (
                  <img src={inspectTask.before_photo_url} alt="Before cleaning" referrerPolicy="no-referrer" className="h-44 w-full rounded-lg object-cover border border-slate-200 dark:border-slate-800" />
                ) : (
                  <div className="h-44 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                    No before photo uploaded yet
                  </div>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold mb-1.5">After Cleaning</p>
                {inspectTask.after_photo_url ? (
                  <img src={inspectTask.after_photo_url} alt="After cleaning" referrerPolicy="no-referrer" className="h-44 w-full rounded-lg object-cover border border-slate-200 dark:border-slate-800" />
                ) : (
                  <div className="h-44 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                    No after photo uploaded yet
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD STAFF MODAL */}
      {showAddStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAddStaff}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Add New Staff Member
              </h3>
              <button
                type="button"
                onClick={() => setShowAddStaffModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Full Name</label>
                <input
                  required
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  placeholder="Ramesh Yadav"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Employee ID (Optional)</label>
                <input
                  value={newStaffEmployeeId}
                  onChange={(e) => setNewStaffEmployeeId(e.target.value)}
                  placeholder="EMP-DEL-210"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Work Email</label>
                <input
                  type="email"
                  required
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  placeholder="ramesh.yadav@ecotechbharat.in"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Mobile Number</label>
                <input
                  type="tel"
                  required
                  value={newStaffPhone}
                  onChange={(e) => setNewStaffPhone(e.target.value)}
                  placeholder="+91 98110 09900"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Indian City</label>
                <select
                  value={newStaffCityId}
                  onChange={(e) => setNewStaffCityId(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Assigned Zone</label>
                <input
                  required
                  value={newStaffZone}
                  onChange={(e) => setNewStaffZone(e.target.value)}
                  placeholder="Connaught Place"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Login Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newStaffPassword}
                  onChange={(e) => setNewStaffPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Account Status</label>
                <select
                  value={newStaffStatus}
                  onChange={(e) => setNewStaffStatus(e.target.value as 'approved' | 'pending')}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="approved">Approved (Active Immediately)</option>
                  <option value="pending">Pending Approval</option>
                </select>
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Staff members sign in through the Staff Portal using their work email and password.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddStaffModal(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={staffSaving}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {staffSaving ? 'Adding...' : 'Add Staff Member'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE STAFF CONFIRMATION MODAL */}
      {staffToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Delete Staff Account?
              </h3>
              <button
                type="button"
                onClick={() => setStaffToDelete(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Are you sure you want to remove{' '}
              <span className="font-semibold text-slate-900 dark:text-white">{staffToDelete.name}</span>{' '}
              ({staffToDelete.employee_id || staffToDelete.email})? Their login access will be revoked immediately, while historical collection reports stay preserved.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStaffToDelete(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={staffDeleting}
                onClick={handleConfirmDeleteStaff}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {staffDeleting ? 'Deleting...' : 'Delete Staff'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* FIREBASE CONFIG MODAL */}
      <FirebaseConfigModal
        open={showFirebaseModal}
        onClose={() => setShowFirebaseModal(false)}
        onConfigSaved={() => {
          window.location.reload();
        }}
        dustbins={dustbins}
      />
    </div>
  );
};
