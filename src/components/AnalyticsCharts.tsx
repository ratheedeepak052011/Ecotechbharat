import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileSpreadsheet, FileText } from 'lucide-react';
import type {
  AnalyticsData,
  CollectionTask,
  Complaint,
  DashboardStats,
  Dustbin,
  User,
} from '../types.ts';
import { exportReportExcel, exportReportPDF } from '../lib/exportReports.ts';

interface AnalyticsChartsProps {
  cityName: string;
  stats: DashboardStats;
  analytics: AnalyticsData;
  dustbins: Dustbin[];
  tasks: CollectionTask[];
  staff: User[];
  complaints: Complaint[];
}

const COMPLAINT_COLORS: Record<string, string> = {
  pending: '#DC2626',
  in_review: '#D97706',
  dispatched: '#0284C7',
  resolved: '#16A34A',
};

export const AnalyticsCharts: React.FC<AnalyticsChartsProps> = ({
  cityName,
  stats,
  analytics,
  dustbins,
  tasks,
  staff,
  complaints,
}) => {
  const handlePdf = () =>
    exportReportPDF({ cityName, stats, dustbins, tasks, staff, complaints });
  const handleExcel = () =>
    exportReportExcel({ cityName, stats, dustbins, tasks, staff, complaints });

  return (
    <div className="space-y-6">
      {/* Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Operational Analytics & Municipal Reports
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Region: {cityName} · Daily, weekly, and monthly collection throughput & sensor telemetry
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handlePdf}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileText className="h-4 w-4 text-red-600" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={handleExcel}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Garbage Collection */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Daily Garbage Collection Tasks
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Completed vs pending pickups across the current 7-day cycle
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.dailyCollections}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="day" tick={{ fontSize: 12 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 12 }} stroke="#64748b" />
                <Tooltip />
                <Legend />
                <Bar dataKey="completed" name="Completed" fill="#16A34A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" name="Pending" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Weekly & Monthly Collection Trend */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Monthly Collections & Citizen Complaints
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            6-month municipal volume and overflow incident trend
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.monthlySummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 12 }} stroke="#64748b" />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="collections"
                  name="Collections"
                  stroke="#16A34A"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="complaints"
                  name="Complaints"
                  stroke="#DC2626"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Dustbin Fill-Level History */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Dustbin Fill-Level History
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Recent IoT ultrasonic telemetry readings (%)
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.fillHistorySample}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="time" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} stroke="#64748b" />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="fillLevel"
                  name="Fill %"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Staff Performance & Complaint Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              Staff Performance
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Completed collections per crew member
            </p>
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.staffPerformance} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 11 }} stroke="#64748b" />
                  <YAxis dataKey="name" type="category" width={88} tick={{ fontSize: 11 }} stroke="#64748b" />
                  <Tooltip />
                  <Bar dataKey="completed" name="Tasks" fill="#0F172A" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              Citizen Complaints
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Status distribution across reported incidents
            </p>
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.complaintBreakdown}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={42}
                    outerRadius={70}
                    paddingAngle={3}
                  >
                    {analytics.complaintBreakdown.map((entry) => (
                      <Cell
                        key={entry.status}
                        fill={COMPLAINT_COLORS[entry.status] || '#64748B'}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
