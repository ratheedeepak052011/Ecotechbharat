export type UserRole = 'admin' | 'staff' | 'citizen';

export type DustbinStatus = 'normal' | 'warning' | 'full';
export type SensorStatus = 'online' | 'offline' | 'maintenance';
export type TaskStatus = 'assigned' | 'accepted' | 'rejected' | 'in_progress' | 'completed';
export type ComplaintStatus = 'pending' | 'in_review' | 'dispatched' | 'resolved';

export interface City {
  id: number;
  name: string;
  code: string;
  center_lat: number;
  center_lng: number;
  timezone: string;
}

export interface User {
  id: number;
  role: UserRole;
  name: string;
  email: string | null;
  phone: string | null;
  employee_id: string | null;
  assigned_zone: string | null;
  city_id: number;
  city_name?: string;
  status: 'active' | 'approved' | 'pending' | 'rejected';
  attendance_rate: number;
  tasks_completed: number;
  rating: number;
  lat?: number | null;
  lng?: number | null;
  created_at: string;
  is_sample: number;
}

export interface Dustbin {
  id: number;
  code: string;
  name: string;
  city_id: number;
  city_name?: string;
  zone: string;
  address: string;
  lat: number;
  lng: number;
  fill_level: number;
  status: DustbinStatus;
  sensor_status: SensorStatus;
  battery_level: number;
  temperature_c: number;
  capacity_liters: number;
  last_updated: string;
  last_emptied: string;
  is_sample: number;
}

export interface SensorReading {
  id: number;
  dustbin_id: number;
  fill_level: number;
  battery_level: number;
  temperature_c: number;
  source: 'iot' | 'manual';
  recorded_at: string;
  is_sample: number;
}

export interface CollectionTask {
  id: number;
  task_code: string;
  dustbin_id: number;
  dustbin_code?: string;
  dustbin_name?: string;
  dustbin_address?: string;
  dustbin_fill_level?: number;
  dustbin_lat?: number;
  dustbin_lng?: number;
  city_id: number;
  assigned_staff_id: number | null;
  staff_name?: string;
  priority: 'normal' | 'high' | 'critical';
  status: TaskStatus;
  notes: string | null;
  before_photo_url: string | null;
  after_photo_url: string | null;
  completion_report: string | null;
  rejection_reason: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  is_sample: number;
}

export interface Complaint {
  id: number;
  complaint_code: string;
  citizen_id: number;
  citizen_name: string;
  citizen_phone: string;
  dustbin_id: number | null;
  dustbin_code?: string | null;
  dustbin_name?: string | null;
  city_id: number;
  location_text: string;
  lat: number | null;
  lng: number | null;
  description: string;
  photo_url: string | null;
  status: ComplaintStatus;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
  is_sample: number;
}

export interface NotificationItem {
  id: number;
  target_role: UserRole | 'all';
  target_user_id: number | null;
  type: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  message: string;
  entity_type: string | null;
  entity_id: number | null;
  is_read: number;
  created_at: string;
  is_sample: number;
}

export interface DashboardStats {
  totalDustbins: number;
  normalDustbins: number;
  warningDustbins: number;
  fullDustbins: number;
  totalStaff: number;
  pendingStaff: number;
  pendingComplaints: number;
  completedCollections: number;
  activeTasks: number;
}

export interface AnalyticsData {
  dailyCollections: Array<{ day: string; completed: number; pending: number; volumeKg: number }>;
  weeklyTrend: Array<{ week: string; collections: number; alerts: number; avgFill: number }>;
  monthlySummary: Array<{ month: string; collections: number; complaints: number }>;
  staffPerformance: Array<{ name: string; completed: number; attendance: number; rating: number }>;
  complaintBreakdown: Array<{ status: string; count: number }>;
  fillHistorySample: Array<{ time: string; fillLevel: number; binCode: string }>;
}

export interface AuthSession {
  token: string;
  user: User;
}
