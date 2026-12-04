import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  CollectionTask,
  Complaint,
  DashboardStats,
  Dustbin,
  User,
} from '../types.ts';

interface ExportPayload {
  cityName: string;
  stats: DashboardStats;
  dustbins: Dustbin[];
  tasks: CollectionTask[];
  staff: User[];
  complaints: Complaint[];
}

export function exportReportPDF(payload: ExportPayload): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const timestamp = new Date().toLocaleString();

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('Ecotechbharat India Smart City Waste Operations Report', 40, 48);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Region: ${payload.cityName}  |  Generated: ${timestamp}`, 40, 66);

  autoTable(doc, {
    startY: 84,
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      ['Total Dustbins', String(payload.stats.totalDustbins), 'Normal (0-79%)', String(payload.stats.normalDustbins)],
      ['Warning (80-99%)', String(payload.stats.warningDustbins), 'Full (100%)', String(payload.stats.fullDustbins)],
      ['Approved Staff', String(payload.stats.totalStaff), 'Active Tasks', String(payload.stats.activeTasks)],
      ['Pending Complaints', String(payload.stats.pendingComplaints), 'Completed Collections', String(payload.stats.completedCollections)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [22, 163, 74] },
  });

  const afterStatsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 200;

  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('Smart Dustbin Sensor Status', 40, afterStatsY + 26);

  autoTable(doc, {
    startY: afterStatsY + 34,
    head: [['Code', 'Station Name', 'Zone', 'Fill %', 'Status', 'Sensor', 'Battery']],
    body: payload.dustbins.map((b) => [
      b.code,
      b.name,
      b.zone,
      `${b.fill_level}%`,
      b.status.toUpperCase(),
      b.sensor_status,
      `${b.battery_level}%`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 8.5 },
  });

  const afterBinsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 400;

  doc.setFontSize(13);
  doc.text('Collection Tasks & Staff Performance', 40, afterBinsY + 26);

  autoTable(doc, {
    startY: afterBinsY + 34,
    head: [['Task', 'Bin', 'Staff', 'Priority', 'Status']],
    body: payload.tasks.slice(0, 20).map((t) => [
      t.task_code,
      t.dustbin_code || String(t.dustbin_id),
      t.staff_name || 'Unassigned',
      t.priority,
      t.status,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [22, 163, 74] },
    styles: { fontSize: 8.5 },
  });

  doc.save(`ecotechbharat-india-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportReportExcel(payload: ExportPayload): void {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    { Metric: 'Region', Value: payload.cityName },
    { Metric: 'Generated At', Value: new Date().toISOString() },
    { Metric: 'Total Dustbins', Value: payload.stats.totalDustbins },
    { Metric: 'Normal Dustbins (0-79%)', Value: payload.stats.normalDustbins },
    { Metric: 'Warning Dustbins (80-99%)', Value: payload.stats.warningDustbins },
    { Metric: 'Full Dustbins (100%)', Value: payload.stats.fullDustbins },
    { Metric: 'Approved Staff', Value: payload.stats.totalStaff },
    { Metric: 'Active Tasks', Value: payload.stats.activeTasks },
    { Metric: 'Pending Complaints', Value: payload.stats.pendingComplaints },
    { Metric: 'Completed Collections', Value: payload.stats.completedCollections },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

  const binRows = payload.dustbins.map((b) => ({
    Code: b.code,
    Name: b.name,
    City: b.city_name || '',
    Zone: b.zone,
    Address: b.address,
    FillPercent: b.fill_level,
    Status: b.status,
    SensorStatus: b.sensor_status,
    BatteryPercent: b.battery_level,
    TemperatureC: b.temperature_c,
    LastUpdated: b.last_updated,
    SampleData: b.is_sample ? 'Yes' : 'No',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(binRows), 'Dustbins');

  const taskRows = payload.tasks.map((t) => ({
    TaskCode: t.task_code,
    BinCode: t.dustbin_code || t.dustbin_id,
    Staff: t.staff_name || '',
    Priority: t.priority,
    Status: t.status,
    CreatedAt: t.created_at,
    CompletedAt: t.completed_at || '',
    Report: t.completion_report || '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(taskRows), 'CollectionTasks');

  const staffRows = payload.staff.map((s) => ({
    EmployeeID: s.employee_id || '',
    Name: s.name,
    Email: s.email || '',
    Phone: s.phone || '',
    Zone: s.assigned_zone || '',
    Status: s.status,
    TasksCompleted: s.tasks_completed,
    AttendanceRate: s.attendance_rate,
    Rating: s.rating,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(staffRows), 'StaffPerformance');

  const complaintRows = payload.complaints.map((c) => ({
    Code: c.complaint_code,
    Citizen: c.citizen_name,
    Phone: c.citizen_phone,
    Location: c.location_text,
    Status: c.status,
    Description: c.description,
    CreatedAt: c.created_at,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(complaintRows), 'Complaints');

  XLSX.writeFile(wb, `ecotechbharat-india-analytics-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
