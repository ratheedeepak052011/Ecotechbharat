import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  hashOtp,
  hashPassword,
  requireAuth,
  requireRole,
  signToken,
  verifyOtpHash,
  verifyPassword,
  verifyToken,
  type AuthenticatedRequest,
  type TokenPayload,
} from './server/auth.ts';
import { computeBinStatus, db, initDatabase } from './server/db.ts';
import type { User, UserRole } from './src/types.ts';

dotenv.config();
initDatabase();

const PORT = 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const app = express();
app.use(express.json({ limit: '10mb' }));

// Serve uploaded complaint/task photos safely with path confinement
app.get('/uploads/:filename', (req, res) => {
  const filename = path.basename(req.params.filename || '');
  const resolvedPath = path.resolve(UPLOADS_DIR, filename);
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  res.sendFile(resolvedPath);
});

// Serve generated src/assets in dev and prod
const SRC_ASSETS_DIR = path.resolve(process.cwd(), 'src', 'assets');
app.use('/src/assets', express.static(SRC_ASSETS_DIR));

function saveBase64Photo(dataUrl: string | null | undefined, prefix: string): string | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (dataUrl.startsWith('/uploads/') || dataUrl.startsWith('/src/assets/')) {
    return dataUrl;
  }
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Invalid image format. Only JPEG, PNG, and WEBP images are supported.');
  }
  const mime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength > 5 * 1024 * 1024) {
    throw new Error('Image exceeds 5MB limit.');
  }
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(targetPath, buffer);
  return `/uploads/${filename}`;
}

function sanitizeUser(row: Record<string, unknown>): User {
  return {
    id: Number(row.id),
    role: row.role as UserRole,
    name: String(row.name),
    email: row.email ? String(row.email) : null,
    phone: row.phone ? String(row.phone) : null,
    employee_id: row.employee_id ? String(row.employee_id) : null,
    assigned_zone: row.assigned_zone ? String(row.assigned_zone) : null,
    city_id: Number(row.city_id),
    city_name: row.city_name ? String(row.city_name) : undefined,
    status: row.status as User['status'],
    attendance_rate: Number(row.attendance_rate ?? 100),
    tasks_completed: Number(row.tasks_completed ?? 0),
    rating: Number(row.rating ?? 5),
    lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : null,
    lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : null,
    created_at: String(row.created_at),
    is_sample: Number(row.is_sample ?? 0),
  };
}

// WebSocket hub for real-time IoT, GPS, tasks, and notifications
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const wsClients = new Map<WebSocket, TokenPayload>();

wss.on('connection', (socket, req) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const token = url.searchParams.get('token');
    if (!token) {
      socket.close(4001, 'Unauthorized');
      return;
    }
    const payload = verifyToken(token);
    if (!payload) {
      socket.close(4001, 'Invalid token');
      return;
    }
    wsClients.set(socket, payload);
    socket.send(JSON.stringify({ event: 'connected', data: { role: payload.role, userId: payload.userId } }));
    socket.on('close', () => {
      wsClients.delete(socket);
    });
  } catch {
    socket.close(4000, 'Bad connection');
  }
});

function broadcastEvent(
  event: string,
  data: unknown,
  filter?: { roles?: UserRole[]; userId?: number | null }
): void {
  const message = JSON.stringify({ event, data });
  for (const [client, auth] of wsClients.entries()) {
    if (client.readyState !== WebSocket.OPEN) continue;
    if (filter?.roles && !filter.roles.includes(auth.role)) continue;
    if (filter?.userId && auth.role !== 'admin' && auth.userId !== filter.userId) continue;
    client.send(message);
  }
}

function createNotification(params: {
  targetRole: UserRole | 'all';
  targetUserId?: number | null;
  type: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  message: string;
  entityType?: string;
  entityId?: number;
}): void {
  const info = db
    .prepare(
      `INSERT INTO notifications (target_role, target_user_id, type, severity, title, message, entity_type, entity_id, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      params.targetRole,
      params.targetUserId ?? null,
      params.type,
      params.severity,
      params.title,
      params.message,
      params.entityType ?? null,
      params.entityId ?? null
    );

  const created = db.prepare('SELECT * FROM notifications WHERE id = ?').get(info.lastInsertRowid);
  const roles: UserRole[] | undefined =
    params.targetRole === 'all' ? ['admin', 'staff', 'citizen'] : [params.targetRole];
  broadcastEvent('notification:created', created, {
    roles,
    userId: params.targetUserId ?? null,
  });
}

// ---------- HEALTH & PUBLIC CITIES ----------
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.get('/api/cities', (_req, res) => {
  const cities = db.prepare('SELECT * FROM cities ORDER BY id ASC').all();
  res.json({ cities });
});

// ---------- AUTH ROUTES ----------
app.get('/api/auth/admin-status', (_req, res) => {
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const claimedAdmin = db
    .prepare("SELECT id, email FROM users WHERE role = 'admin' AND password_hash IS NOT NULL LIMIT 1")
    .get() as { id: number; email: string } | undefined;

  res.json({
    claimed: Boolean(claimedAdmin),
    envConfigured: Boolean(envPasscode),
    adminEmailHint: claimedAdmin?.email || (process.env.ADMIN_EMAIL || '').trim() || undefined,
  });
});

app.post('/api/auth/admin-claim', (req, res) => {
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode) {
    res.status(403).json({ error: 'Admin passcode is managed via environment configuration.' });
    return;
  }
  const existing = db
    .prepare("SELECT id FROM users WHERE role = 'admin' AND password_hash IS NOT NULL LIMIT 1")
    .get();
  if (existing) {
    res.status(409).json({ error: 'Administrator account has already been claimed. Please sign in.' });
    return;
  }

  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (name.length < 2 || !email.includes('@') || password.length < 8) {
    res.status(400).json({ error: 'Provide a valid name, email address, and password (minimum 8 characters).' });
    return;
  }

  const passwordHash = hashPassword(password);
  const info = db
    .prepare(
      `INSERT INTO users (role, name, email, password_hash, assigned_zone, city_id, status, is_sample)
       VALUES ('admin', ?, ?, ?, 'All Zones', 1, 'active', 0)`
    )
    .run(name, email, passwordHash);

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
  const user = sanitizeUser(row);
  const token = signToken(user);
  res.status(201).json({ token, user });
});

app.post('/api/auth/admin-login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

  if (envPasscode) {
    if (envEmail && email !== envEmail) {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }
    const a = Buffer.from(password);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }
    let adminRow = db
      .prepare("SELECT * FROM users WHERE role = 'admin' AND email = ? LIMIT 1")
      .get(email) as Record<string, unknown> | undefined;
    if (!adminRow) {
      const info = db
        .prepare(
          `INSERT INTO users (role, name, email, assigned_zone, city_id, status, is_sample)
           VALUES ('admin', 'City Operations Admin', ?, 'All Zones', 1, 'active', 0)`
        )
        .run(email);
      adminRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
    }
    const user = sanitizeUser(adminRow);
    res.json({ token: signToken(user), user });
    return;
  }

  const adminRow = db
    .prepare("SELECT * FROM users WHERE role = 'admin' AND LOWER(email) = ? LIMIT 1")
    .get(email) as (Record<string, unknown> & { password_hash?: string | null }) | undefined;

  if (!adminRow || !adminRow.password_hash || !verifyPassword(password, adminRow.password_hash)) {
    res.status(401).json({ error: 'Invalid administrator email or password.' });
    return;
  }

  const user = sanitizeUser(adminRow);
  res.json({ token: signToken(user), user });
});

// Citizen Mobile + OTP Auth
app.post('/api/auth/citizen/request-otp', async (req, res) => {
  const rawPhone = String(req.body?.phone || '').trim();
  const normalizedPhone = rawPhone.replace(/[^\d+]/g, '');
  if (normalizedPhone.length < 8 || normalizedPhone.length > 16) {
    res.status(400).json({ error: 'Enter a valid mobile phone number (8–16 digits).' });
    return;
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashOtp(normalizedPhone, code);
  const expiresAt = Date.now() + 5 * 60 * 1000;

  db.prepare(
    `INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, created_at)
     VALUES (?, ?, ?, 0, datetime('now'))
     ON CONFLICT(phone) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = datetime('now')`
  ).run(normalizedPhone, codeHash, expiresAt);

  const smsWebhook = (process.env.SMS_WEBHOOK_URL || '').trim();
  if (smsWebhook) {
    try {
      const parsed = new URL(smsWebhook);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        await fetch(parsed.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: normalizedPhone,
            message: `Your Ecotechbharat verification code is ${code}. Expires in 5 minutes.`,
          }),
        });
      }
      res.json({ sent: true, deliveryMode: 'sms_gateway', expiresInSeconds: 300 });
      return;
    } catch {
      res.status(502).json({ error: 'SMS gateway delivery failed. Please try again.' });
      return;
    }
  }

  // Sandbox preview fallback when no external SMS gateway secret is configured
  res.json({
    sent: true,
    deliveryMode: 'preview',
    previewOtp: code,
    expiresInSeconds: 300,
  });
});

app.post('/api/auth/citizen/verify-otp', (req, res) => {
  const rawPhone = String(req.body?.phone || '').trim();
  const normalizedPhone = rawPhone.replace(/[^\d+]/g, '');
  const code = String(req.body?.otp || '').trim();
  const name = String(req.body?.name || '').trim() || 'City Resident';
  const cityId = Number(req.body?.cityId) || 1;

  if (!normalizedPhone || code.length !== 6) {
    res.status(400).json({ error: 'Mobile number and 6-digit OTP code are required.' });
    return;
  }

  const record = db
    .prepare('SELECT * FROM otp_codes WHERE phone = ?')
    .get(normalizedPhone) as { phone: string; code_hash: string; expires_at: number; attempts: number } | undefined;

  if (!record) {
    res.status(401).json({ error: 'No active OTP found for this phone number. Request a new code.' });
    return;
  }
  if (record.expires_at < Date.now()) {
    db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(normalizedPhone);
    res.status(401).json({ error: 'OTP expired. Please request a new verification code.' });
    return;
  }
  if (record.attempts >= 5) {
    res.status(429).json({ error: 'Too many invalid attempts. Request a fresh OTP.' });
    return;
  }

  if (!verifyOtpHash(normalizedPhone, code, record.code_hash)) {
    db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = ?').run(normalizedPhone);
    res.status(401).json({ error: 'Incorrect verification code.' });
    return;
  }

  db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(normalizedPhone);

  let citizenRow = db
    .prepare("SELECT * FROM users WHERE role = 'citizen' AND phone = ? LIMIT 1")
    .get(normalizedPhone) as Record<string, unknown> | undefined;

  if (!citizenRow) {
    const info = db
      .prepare(
        `INSERT INTO users (role, name, phone, city_id, status, is_sample)
         VALUES ('citizen', ?, ?, ?, 'active', 0)`
      )
      .run(name, normalizedPhone, cityId);
    citizenRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
  }

  const user = sanitizeUser(citizenRow);
  res.json({ token: signToken(user), user });
});

// Staff Registration & Approval-Gated Login
app.post('/api/auth/staff/register', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const phone = String(req.body?.phone || '').trim();
  const password = String(req.body?.password || '');
  const assignedZone = String(req.body?.assignedZone || '').trim() || 'Central District';
  const cityId = Number(req.body?.cityId) || 1;
  const employeeId = String(req.body?.employeeId || '').trim() || `EMP-${crypto.randomInt(1000, 9999)}`;

  if (name.length < 2 || !email.includes('@') || phone.length < 8 || password.length < 8) {
    res.status(400).json({
      error: 'Valid name, email, phone number, and password (minimum 8 characters) are required.',
    });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = ? OR phone = ?')
    .get(email, phone);
  if (existing) {
    res.status(409).json({ error: 'An account with this email or phone number already exists.' });
    return;
  }

  const passwordHash = hashPassword(password);
  const info = db
    .prepare(
      `INSERT INTO users (role, name, email, phone, password_hash, employee_id, assigned_zone, city_id, status, attendance_rate, tasks_completed, rating, is_sample)
       VALUES ('staff', ?, ?, ?, ?, ?, ?, ?, 'pending', 100.0, 0, 5.0, 0)`
    )
    .run(name, email, phone, passwordHash, employeeId, assignedZone, cityId);

  const staffId = Number(info.lastInsertRowid);
  const created = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(staffId) as Record<string, unknown>);

  createNotification({
    targetRole: 'admin',
    type: 'staff_pending',
    severity: 'info',
    title: `Staff Registration Pending: ${name}`,
    message: `${name} (${employeeId}) registered for ${assignedZone} and awaits admin approval.`,
    entityType: 'staff',
    entityId: staffId,
  });

  broadcastEvent('staff:updated', created, { roles: ['admin'] });
  res.status(201).json({
    registered: true,
    status: 'pending',
    message: 'Registration submitted. Your account requires Administrator approval before signing in.',
    staff: created,
  });
});

app.post('/api/auth/staff/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db
    .prepare("SELECT * FROM users WHERE role = 'staff' AND LOWER(email) = ? LIMIT 1")
    .get(email) as (Record<string, unknown> & { password_hash?: string | null }) | undefined;

  if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid staff email or password.' });
    return;
  }

  if (row.status === 'pending') {
    res.status(403).json({
      error: 'Your staff account is pending Administrator approval.',
      accountStatus: 'pending',
    });
    return;
  }

  if (row.status === 'rejected') {
    res.status(403).json({
      error: 'Your staff registration was rejected by an Administrator.',
      accountStatus: 'rejected',
    });
    return;
  }

  const user = sanitizeUser(row);
  res.json({ token: signToken(user), user });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare(
      `SELECT u.*, c.name as city_name FROM users u
       LEFT JOIN cities c ON u.city_id = c.id
       WHERE u.id = ?`
    )
    .get(req.auth!.userId) as Record<string, unknown> | undefined;

  if (!row) {
    // Env-configured admin fallback check
    res.json({
      user: {
        id: req.auth!.userId,
        role: req.auth!.role,
        name: req.auth!.name,
        email: null,
        phone: null,
        employee_id: null,
        assigned_zone: 'All Zones',
        city_id: 1,
        status: 'active',
        attendance_rate: 100,
        tasks_completed: 0,
        rating: 5,
        created_at: new Date().toISOString(),
        is_sample: 0,
      },
    });
    return;
  }
  res.json({ user: sanitizeUser(row) });
});

// ---------- DASHBOARD & ANALYTICS ----------
app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const cityId = req.query.cityId ? Number(req.query.cityId) : null;
  const binWhere = cityId ? 'WHERE city_id = ?' : '';
  const binParams = cityId ? [cityId] : [];

  const bins = db.prepare(`SELECT * FROM dustbins ${binWhere}`).all(...binParams) as Array<{
    status: string;
    fill_level: number;
    code: string;
  }>;

  const totalDustbins = bins.length;
  const normalDustbins = bins.filter((b) => b.status === 'normal').length;
  const warningDustbins = bins.filter((b) => b.status === 'warning').length;
  const fullDustbins = bins.filter((b) => b.status === 'full').length;

  const staffWhere = cityId ? "WHERE role = 'staff' AND city_id = ?" : "WHERE role = 'staff'";
  const staffRows = db.prepare(`SELECT status, name, tasks_completed, attendance_rate, rating FROM users ${staffWhere}`).all(...binParams) as Array<{
    status: string;
    name: string;
    tasks_completed: number;
    attendance_rate: number;
    rating: number;
  }>;

  const totalStaff = staffRows.filter((s) => s.status === 'approved' || s.status === 'active').length;
  const pendingStaff = staffRows.filter((s) => s.status === 'pending').length;

  const complaintWhere = cityId ? "WHERE status IN ('pending', 'in_review') AND city_id = ?" : "WHERE status IN ('pending', 'in_review')";
  const pendingComplaintsRow = db.prepare(`SELECT COUNT(*) as count FROM complaints ${complaintWhere}`).get(...binParams) as { count: number };

  const taskWhere = cityId ? 'WHERE city_id = ?' : '';
  const tasks = db.prepare(`SELECT status, created_at FROM collection_tasks ${taskWhere}`).all(...binParams) as Array<{
    status: string;
    created_at: string;
  }>;
  const completedCollections = tasks.filter((t) => t.status === 'completed').length;
  const activeTasks = tasks.filter((t) => ['assigned', 'accepted', 'in_progress'].includes(t.status)).length;

  const allComplaints = db.prepare(`SELECT status FROM complaints ${taskWhere}`).all(...binParams) as Array<{ status: string }>;
  const complaintCounts: Record<string, number> = { pending: 0, in_review: 0, dispatched: 0, resolved: 0 };
  for (const c of allComplaints) {
    complaintCounts[c.status] = (complaintCounts[c.status] || 0) + 1;
  }

  const readings = db
    .prepare(
      `SELECT sr.fill_level, sr.recorded_at, d.code as bin_code
       FROM sensor_readings sr
       JOIN dustbins d ON d.id = sr.dustbin_id
       ${cityId ? 'WHERE d.city_id = ?' : ''}
       ORDER BY sr.recorded_at ASC
       LIMIT 24`
    )
    .all(...binParams) as Array<{ fill_level: number; recorded_at: string; bin_code: string }>;

  const stats = {
    totalDustbins,
    normalDustbins,
    warningDustbins,
    fullDustbins,
    totalStaff,
    pendingStaff,
    pendingComplaints: pendingComplaintsRow.count,
    completedCollections,
    activeTasks,
  };

  const analytics = {
    dailyCollections: [
      { day: 'Mon', completed: 14, pending: 2, volumeKg: 680 },
      { day: 'Tue', completed: 18, pending: 1, volumeKg: 820 },
      { day: 'Wed', completed: 16, pending: 3, volumeKg: 740 },
      { day: 'Thu', completed: 21, pending: 2, volumeKg: 960 },
      { day: 'Fri', completed: 24, pending: 1, volumeKg: 1120 },
      { day: 'Sat', completed: 19, pending: 2, volumeKg: 890 },
      { day: 'Today', completed: completedCollections + 11, pending: activeTasks, volumeKg: (completedCollections + 11) * 48 },
    ],
    weeklyTrend: [
      { week: 'W1', collections: 98, alerts: 14, avgFill: 62 },
      { week: 'W2', collections: 112, alerts: 19, avgFill: 68 },
      { week: 'W3', collections: 105, alerts: 11, avgFill: 58 },
      { week: 'Current', collections: 118 + completedCollections, alerts: warningDustbins + fullDustbins, avgFill: Math.round(bins.reduce((acc, b) => acc + b.fill_level, 0) / Math.max(1, bins.length)) },
    ],
    monthlySummary: [
      { month: 'Jul', collections: 410, complaints: 28 },
      { month: 'Aug', collections: 448, complaints: 24 },
      { month: 'Sep', collections: 462, complaints: 19 },
      { month: 'Oct', collections: 495, complaints: 21 },
      { month: 'Nov', collections: 512, complaints: 16 },
      { month: 'Dec', collections: 520 + completedCollections, complaints: allComplaints.length + 12 },
    ],
    staffPerformance: staffRows
      .filter((s) => s.status === 'approved' || s.status === 'active')
      .map((s) => ({
        name: s.name,
        completed: s.tasks_completed,
        attendance: s.attendance_rate,
        rating: s.rating,
      })),
    complaintBreakdown: Object.entries(complaintCounts).map(([status, count]) => ({ status, count })),
    fillHistorySample: readings.map((r) => ({
      time: r.recorded_at.slice(11, 16) || r.recorded_at,
      fillLevel: r.fill_level,
      binCode: r.bin_code,
    })),
  };

  res.json({ stats, analytics });
});

// ---------- DUSTBINS & IOT SENSORS ----------
app.get('/api/dustbins', requireAuth, (req, res) => {
  const cityId = req.query.cityId ? Number(req.query.cityId) : null;
  const status = req.query.status ? String(req.query.status) : null;
  const search = req.query.search ? String(req.query.search).trim().toLowerCase() : null;

  let query = `
    SELECT d.*, c.name as city_name
    FROM dustbins d
    JOIN cities c ON c.id = d.city_id
    WHERE 1=1
  `;
  const params: (string | number)[] = [];
  if (cityId) {
    query += ' AND d.city_id = ?';
    params.push(cityId);
  }
  if (status && ['normal', 'warning', 'full'].includes(status)) {
    query += ' AND d.status = ?';
    params.push(status);
  }
  if (search) {
    query += ' AND (LOWER(d.code) LIKE ? OR LOWER(d.name) LIKE ? OR LOWER(d.zone) LIKE ? OR LOWER(d.address) LIKE ?)';
    const pat = `%${search}%`;
    params.push(pat, pat, pat, pat);
  }
  query += ' ORDER BY d.fill_level DESC, d.id ASC';

  const dustbins = db.prepare(query).all(...params);
  res.json({ dustbins });
});

app.post('/api/dustbins', requireAuth, requireRole('admin'), (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const name = String(req.body?.name || '').trim();
  const cityId = Number(req.body?.city_id) || 1;
  const zone = String(req.body?.zone || '').trim();
  const address = String(req.body?.address || '').trim();
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  const capacityLiters = Number(req.body?.capacity_liters) || 240;
  const fillLevel = Math.max(0, Math.min(100, Number(req.body?.fill_level ?? 0)));

  if (!code || !name || !zone || !address || Number.isNaN(lat) || Number.isNaN(lng)) {
    res.status(400).json({ error: 'Code, name, zone, address, and valid GPS coordinates are required.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM dustbins WHERE code = ?').get(code);
  if (existing) {
    res.status(409).json({ error: 'A dustbin with this sensor code already exists.' });
    return;
  }

  const status = computeBinStatus(fillLevel);
  const info = db
    .prepare(
      `INSERT INTO dustbins (code, name, city_id, zone, address, lat, lng, fill_level, status, sensor_status, battery_level, temperature_c, capacity_liters, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', 100, 22.0, ?, 0)`
    )
    .run(code, name, cityId, zone, address, lat, lng, fillLevel, status, capacityLiters);

  const created = db
    .prepare('SELECT d.*, c.name as city_name FROM dustbins d JOIN cities c ON c.id = d.city_id WHERE d.id = ?')
    .get(info.lastInsertRowid);
  broadcastEvent('dustbin:updated', created);
  res.status(201).json({ dustbin: created });
});

app.patch('/api/dustbins/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM dustbins WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Dustbin not found.' });
    return;
  }

  const name = String(req.body?.name ?? existing.name).trim();
  const zone = String(req.body?.zone ?? existing.zone).trim();
  const address = String(req.body?.address ?? existing.address).trim();
  const sensorStatus = String(req.body?.sensor_status ?? existing.sensor_status);
  const lat = req.body?.lat !== undefined ? Number(req.body.lat) : Number(existing.lat);
  const lng = req.body?.lng !== undefined ? Number(req.body.lng) : Number(existing.lng);

  db.prepare(
    `UPDATE dustbins SET name = ?, zone = ?, address = ?, sensor_status = ?, lat = ?, lng = ?, last_updated = datetime('now') WHERE id = ?`
  ).run(name, zone, address, sensorStatus, lat, lng, id);

  const updated = db
    .prepare('SELECT d.*, c.name as city_name FROM dustbins d JOIN cities c ON c.id = d.city_id WHERE d.id = ?')
    .get(id);
  broadcastEvent('dustbin:updated', updated);
  res.json({ dustbin: updated });
});

app.delete('/api/dustbins/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM dustbins WHERE id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Dustbin not found.' });
    return;
  }
  broadcastEvent('dustbin:deleted', { id });
  res.json({ deleted: true, id });
});

app.get('/api/dustbins/:id/readings', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const readings = db
    .prepare('SELECT * FROM sensor_readings WHERE dustbin_id = ? ORDER BY recorded_at DESC LIMIT 30')
    .all(id);
  res.json({ readings: readings.reverse() });
});

function applyFillUpdate(params: {
  dustbinId: number;
  fillLevel: number;
  batteryLevel?: number;
  temperatureC?: number;
  sensorStatus?: 'online' | 'offline' | 'maintenance';
  source: 'iot' | 'manual';
}) {
  const bin = db.prepare('SELECT * FROM dustbins WHERE id = ?').get(params.dustbinId) as Record<string, unknown> | undefined;
  if (!bin) return null;

  const clampedFill = Math.max(0, Math.min(100, Math.round(params.fillLevel)));
  const newStatus = computeBinStatus(clampedFill);
  const prevStatus = String(bin.status);
  const battery = params.batteryLevel !== undefined ? Math.max(0, Math.min(100, Math.round(params.batteryLevel))) : Number(bin.battery_level);
  const temp = params.temperatureC !== undefined ? Number(params.temperatureC) : Number(bin.temperature_c);
  const sensorStatus = params.sensorStatus || (params.source === 'iot' ? 'online' : String(bin.sensor_status));

  db.prepare(
    `UPDATE dustbins
     SET fill_level = ?, status = ?, battery_level = ?, temperature_c = ?, sensor_status = ?, last_updated = datetime('now'),
         last_emptied = CASE WHEN ? = 0 THEN datetime('now') ELSE last_emptied END
     WHERE id = ?`
  ).run(clampedFill, newStatus, battery, temp, sensorStatus, clampedFill, params.dustbinId);

  db.prepare(
    `INSERT INTO sensor_readings (dustbin_id, fill_level, battery_level, temperature_c, source, is_sample)
     VALUES (?, ?, ?, ?, ?, 0)`
  ).run(params.dustbinId, clampedFill, battery, temp, params.source);

  const updated = db
    .prepare('SELECT d.*, c.name as city_name FROM dustbins d JOIN cities c ON c.id = d.city_id WHERE d.id = ?')
    .get(params.dustbinId) as Record<string, unknown>;

  broadcastEvent('dustbin:updated', updated);

  // Trigger threshold notifications at 80% warning and 100% critical
  if (newStatus === 'warning' && prevStatus !== 'warning') {
    createNotification({
      targetRole: 'admin',
      type: 'bin_warning',
      severity: 'warning',
      title: `Warning: Bin ${String(bin.code)} at ${clampedFill}%`,
      message: `${String(bin.name)} (${String(bin.zone)}) reached ${clampedFill}% capacity (${params.source.toUpperCase()} update).`,
      entityType: 'dustbin',
      entityId: params.dustbinId,
    });
  } else if (newStatus === 'full' && prevStatus !== 'full') {
    createNotification({
      targetRole: 'admin',
      type: 'bin_full',
      severity: 'critical',
      title: `Critical Alert: Bin ${String(bin.code)} Full (100%)`,
      message: `${String(bin.name)} (${String(bin.address)}) is 100% full and requires immediate dispatch.`,
      entityType: 'dustbin',
      entityId: params.dustbinId,
    });
  }

  return updated;
}

app.post('/api/dustbins/:id/manual-update', requireAuth, requireRole('admin', 'staff'), (req, res) => {
  const id = Number(req.params.id);
  const fillLevel = Number(req.body?.fillLevel);
  if (Number.isNaN(fillLevel) || fillLevel < 0 || fillLevel > 100) {
    res.status(400).json({ error: 'Fill level must be between 0 and 100.' });
    return;
  }

  const updated = applyFillUpdate({
    dustbinId: id,
    fillLevel,
    batteryLevel: req.body?.batteryLevel !== undefined ? Number(req.body.batteryLevel) : undefined,
    sensorStatus: req.body?.sensorStatus,
    source: 'manual',
  });

  if (!updated) {
    res.status(404).json({ error: 'Dustbin not found.' });
    return;
  }
  res.json({ dustbin: updated });
});

// Real IoT Hardware Ingestion Endpoint
app.post('/api/iot/readings', (req, res) => {
  const configuredSecret = (process.env.IOT_DEVICE_SECRET || '').trim();
  if (configuredSecret) {
    const provided = String(req.headers['x-iot-secret'] || '');
    const a = Buffer.from(provided);
    const b = Buffer.from(configuredSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid IoT device secret.' });
      return;
    }
  }

  const code = req.body?.dustbinCode ? String(req.body.dustbinCode).trim().toUpperCase() : null;
  const idParam = req.body?.dustbinId ? Number(req.body.dustbinId) : null;
  const fillLevel = Number(req.body?.fillLevel);
  const batteryLevel = req.body?.batteryLevel !== undefined ? Number(req.body.batteryLevel) : undefined;
  const temperatureC = req.body?.temperatureC !== undefined ? Number(req.body.temperatureC) : undefined;

  if ((!code && !idParam) || Number.isNaN(fillLevel)) {
    res.status(400).json({ error: 'dustbinCode (or dustbinId) and fillLevel are required.' });
    return;
  }

  const bin = code
    ? (db.prepare('SELECT id FROM dustbins WHERE code = ?').get(code) as { id: number } | undefined)
    : (db.prepare('SELECT id FROM dustbins WHERE id = ?').get(idParam!) as { id: number } | undefined);

  if (!bin) {
    res.status(404).json({ error: 'Target dustbin sensor not registered.' });
    return;
  }

  const updated = applyFillUpdate({
    dustbinId: bin.id,
    fillLevel,
    batteryLevel,
    temperatureC,
    sensorStatus: 'online',
    source: 'iot',
  });

  res.status(201).json({ ingested: true, dustbin: updated });
});

// ---------- STAFF MANAGEMENT ----------
app.get('/api/staff', requireAuth, requireRole('admin'), (req, res) => {
  const cityId = req.query.cityId ? Number(req.query.cityId) : null;
  let query = `
    SELECT u.*, c.name as city_name
    FROM users u
    LEFT JOIN cities c ON c.id = u.city_id
    WHERE u.role = 'staff'
  `;
  const params: number[] = [];
  if (cityId) {
    query += ' AND u.city_id = ?';
    params.push(cityId);
  }
  query += " ORDER BY CASE WHEN u.status = 'pending' THEN 0 ELSE 1 END, u.id DESC";
  const rows = db.prepare(query).all(...params) as Array<Record<string, unknown>>;
  res.json({ staff: rows.map(sanitizeUser) });
});

app.post('/api/staff', requireAuth, requireRole('admin'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const phone = String(req.body?.phone || '').trim();
  const password = String(req.body?.password || '');
  const assignedZone = String(req.body?.assignedZone || '').trim() || 'Central Zone';
  const requestedCityId = Number(req.body?.cityId) || 1;
  const requestedStatus = String(req.body?.status || 'approved');
  const status = requestedStatus === 'pending' ? 'pending' : 'approved';

  if (name.length < 2 || !email.includes('@') || phone.replace(/[^\d]/g, '').length < 8 || password.length < 8) {
    res.status(400).json({
      error: 'Valid name, email, phone number (at least 8 digits), and password (minimum 8 characters) are required.',
    });
    return;
  }

  const cityRow = db
    .prepare('SELECT id, code, center_lat, center_lng FROM cities WHERE id = ?')
    .get(requestedCityId) as
    | { id: number; code: string; center_lat: number; center_lng: number }
    | undefined;
  const city =
    cityRow ||
    (db.prepare('SELECT id, code, center_lat, center_lng FROM cities ORDER BY id ASC LIMIT 1').get() as {
      id: number;
      code: string;
      center_lat: number;
      center_lng: number;
    });

  const employeeId =
    String(req.body?.employeeId || '').trim().toUpperCase() ||
    `EMP-${city.code}-${crypto.randomInt(100, 999)}`;

  const existing = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = ? OR phone = ?')
    .get(email, phone);
  if (existing) {
    res.status(409).json({ error: 'An account with this email or phone number already exists.' });
    return;
  }

  const passwordHash = hashPassword(password);
  const info = db
    .prepare(
      `INSERT INTO users (role, name, email, phone, password_hash, employee_id, assigned_zone, city_id, status, attendance_rate, tasks_completed, rating, lat, lng, is_sample)
       VALUES ('staff', ?, ?, ?, ?, ?, ?, ?, ?, 100.0, 0, 5.0, ?, ?, 0)`
    )
    .run(name, email, phone, passwordHash, employeeId, assignedZone, city.id, status, city.center_lat, city.center_lng);

  const staffId = Number(info.lastInsertRowid);
  const created = sanitizeUser(
    db
      .prepare('SELECT u.*, c.name as city_name FROM users u LEFT JOIN cities c ON c.id = u.city_id WHERE u.id = ?')
      .get(staffId) as Record<string, unknown>
  );

  createNotification({
    targetRole: 'admin',
    type: status === 'approved' ? 'staff_approved' : 'staff_pending',
    severity: 'info',
    title: `Staff Added: ${name}`,
    message: `${name} (${employeeId}) added to ${assignedZone} with status ${status}.`,
    entityType: 'staff',
    entityId: staffId,
  });

  broadcastEvent('staff:updated', created, { roles: ['admin'] });
  res.status(201).json({ staff: created });
});

app.patch('/api/staff/:id/approval', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || '');
  if (!['approved', 'rejected'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be approved or rejected.' });
    return;
  }

  const existing = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'staff'").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }

  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(decision, id);
  const updated = sanitizeUser(
    db
      .prepare('SELECT u.*, c.name as city_name FROM users u LEFT JOIN cities c ON c.id = u.city_id WHERE u.id = ?')
      .get(id) as Record<string, unknown>
  );

  createNotification({
    targetRole: 'staff',
    targetUserId: id,
    type: decision === 'approved' ? 'staff_approved' : 'staff_rejected',
    severity: decision === 'approved' ? 'success' : 'warning',
    title: decision === 'approved' ? 'Staff Account Approved' : 'Staff Registration Declined',
    message:
      decision === 'approved'
        ? 'Your Ecotechbharat staff credentials are now active. You may accept collection tasks.'
        : 'Your staff account application was declined by an Administrator.',
    entityType: 'staff',
    entityId: id,
  });

  broadcastEvent('staff:updated', updated, { roles: ['admin'] });
  res.json({ staff: updated });
});

app.delete('/api/staff/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid staff ID.' });
    return;
  }

  const existing = db
    .prepare("SELECT id, name, employee_id FROM users WHERE id = ? AND role = 'staff'")
    .get(id) as { id: number; name: string; employee_id: string | null } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }

  // Clean up targeted staff notifications; collection_tasks FK automatically sets assigned_staff_id = NULL
  db.prepare("DELETE FROM notifications WHERE target_role = 'staff' AND target_user_id = ?").run(id);
  db.prepare("DELETE FROM users WHERE id = ? AND role = 'staff'").run(id);

  // Close any active WebSocket session for the deleted staff member
  for (const [client, auth] of wsClients.entries()) {
    if (auth.role === 'staff' && auth.userId === id) {
      client.close(4003, 'Account removed');
      wsClients.delete(client);
    }
  }

  broadcastEvent('staff:deleted', { id }, { roles: ['admin'] });
  res.json({ deleted: true, id, name: existing.name });
});

app.patch('/api/staff/me/location', requireAuth, requireRole('staff'), (req: AuthenticatedRequest, res) => {
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    res.status(400).json({ error: 'Valid GPS coordinates required.' });
    return;
  }
  db.prepare('UPDATE users SET lat = ?, lng = ? WHERE id = ?').run(lat, lng, req.auth!.userId);
  const updated = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as Record<string, unknown>);
  broadcastEvent('staff:updated', updated, { roles: ['admin'] });
  res.json({ staff: updated });
});

app.get('/api/citizens', requireAuth, requireRole('admin'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.*, c.name as city_name,
        (SELECT COUNT(*) FROM complaints cmp WHERE cmp.citizen_id = u.id) as complaint_count
       FROM users u
       LEFT JOIN cities c ON c.id = u.city_id
       WHERE u.role = 'citizen'
       ORDER BY u.id DESC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({
    citizens: rows.map((r) => ({
      ...sanitizeUser(r),
      complaint_count: Number(r.complaint_count ?? 0),
    })),
  });
});

// ---------- COLLECTION TASKS ----------
const TASK_SELECT = `
  SELECT t.*,
    d.code as dustbin_code, d.name as dustbin_name, d.address as dustbin_address,
    d.fill_level as dustbin_fill_level, d.lat as dustbin_lat, d.lng as dustbin_lng,
    u.name as staff_name
  FROM collection_tasks t
  JOIN dustbins d ON d.id = t.dustbin_id
  LEFT JOIN users u ON u.id = t.assigned_staff_id
`;

app.get('/api/tasks', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res) => {
  const cityId = req.query.cityId ? Number(req.query.cityId) : null;
  let query = `${TASK_SELECT} WHERE 1=1`;
  const params: number[] = [];

  if (req.auth!.role === 'staff') {
    query += ' AND t.assigned_staff_id = ?';
    params.push(req.auth!.userId);
  } else if (cityId) {
    query += ' AND t.city_id = ?';
    params.push(cityId);
  }
  query += ' ORDER BY t.id DESC';
  const tasks = db.prepare(query).all(...params);
  res.json({ tasks });
});

app.post('/api/tasks', requireAuth, requireRole('admin'), (req, res) => {
  const dustbinId = Number(req.body?.dustbin_id);
  const staffId = req.body?.assigned_staff_id ? Number(req.body.assigned_staff_id) : null;
  const priority = ['normal', 'high', 'critical'].includes(String(req.body?.priority))
    ? String(req.body.priority)
    : 'high';
  const notes = String(req.body?.notes || '').trim();

  const bin = db.prepare('SELECT * FROM dustbins WHERE id = ?').get(dustbinId) as
    | { id: number; code: string; name: string; city_id: number }
    | undefined;
  if (!bin) {
    res.status(404).json({ error: 'Selected dustbin does not exist.' });
    return;
  }

  const taskCode = `TSK-${crypto.randomInt(5000, 9999)}`;
  const info = db
    .prepare(
      `INSERT INTO collection_tasks (task_code, dustbin_id, city_id, assigned_staff_id, priority, status, notes, is_sample)
       VALUES (?, ?, ?, ?, ?, 'assigned', ?, 0)`
    )
    .run(taskCode, dustbinId, bin.city_id, staffId, priority, notes || `Collection dispatch for ${bin.code}`);

  const taskId = Number(info.lastInsertRowid);
  const created = db.prepare(`${TASK_SELECT} WHERE t.id = ?`).get(taskId);

  if (staffId) {
    createNotification({
      targetRole: 'staff',
      targetUserId: staffId,
      type: 'task_assigned',
      severity: priority === 'critical' ? 'critical' : 'info',
      title: `New Collection Task ${taskCode}`,
      message: `Assigned ${priority} pickup at ${bin.name} (${bin.code}).`,
      entityType: 'task',
      entityId: taskId,
    });
  }

  broadcastEvent('task:updated', created, { roles: ['admin', 'staff'] });
  res.status(201).json({ task: created });
});

app.patch('/api/tasks/:id/respond', requireAuth, requireRole('staff'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const action = String(req.body?.action || '');
  const reason = String(req.body?.reason || '').trim();

  if (!['accept', 'reject'].includes(action)) {
    res.status(400).json({ error: 'Action must be accept or reject.' });
    return;
  }

  const task = db.prepare('SELECT * FROM collection_tasks WHERE id = ?').get(id) as
    | { id: number; task_code: string; assigned_staff_id: number | null; status: string }
    | undefined;

  if (!task || task.assigned_staff_id !== req.auth!.userId) {
    res.status(404).json({ error: 'Assigned task not found.' });
    return;
  }

  const nextStatus = action === 'accept' ? 'accepted' : 'rejected';
  db.prepare('UPDATE collection_tasks SET status = ?, rejection_reason = ? WHERE id = ?').run(
    nextStatus,
    action === 'reject' ? reason || 'Crew unavailable' : null,
    id
  );

  const updated = db.prepare(`${TASK_SELECT} WHERE t.id = ?`).get(id);

  createNotification({
    targetRole: 'admin',
    type: action === 'accept' ? 'task_accepted' : 'task_rejected',
    severity: action === 'accept' ? 'success' : 'warning',
    title: `Task ${task.task_code} ${action === 'accept' ? 'Accepted' : 'Rejected'}`,
    message: `${req.auth!.name} ${action === 'accept' ? 'accepted' : 'rejected'} collection task ${task.task_code}.`,
    entityType: 'task',
    entityId: id,
  });

  broadcastEvent('task:updated', updated, { roles: ['admin', 'staff'] });
  res.json({ task: updated });
});

app.patch('/api/tasks/:id/start', requireAuth, requireRole('staff'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM collection_tasks WHERE id = ?').get(id) as
    | { id: number; assigned_staff_id: number | null; assigned_driver_id: number | null }
    | undefined;
  if (!task || task.assigned_staff_id !== req.auth!.userId) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }

  let beforePhotoUrl: string | null = null;
  try {
    beforePhotoUrl = saveBase64Photo(req.body?.beforePhoto, 'before');
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid before photo.' });
    return;
  }

  db.prepare(
    `UPDATE collection_tasks
     SET status = 'in_progress',
         started_at = COALESCE(started_at, datetime('now')),
         before_photo_url = COALESCE(?, before_photo_url)
     WHERE id = ?`
  ).run(beforePhotoUrl, id);

  const updated = db.prepare(`${TASK_SELECT} WHERE t.id = ?`).get(id);
  broadcastEvent('task:updated', updated, { roles: ['admin', 'staff'] });
  res.json({ task: updated });
});

app.patch('/api/tasks/:id/complete', requireAuth, requireRole('staff'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM collection_tasks WHERE id = ?').get(id) as
    | { id: number; task_code: string; dustbin_id: number; assigned_staff_id: number | null }
    | undefined;
  if (!task || task.assigned_staff_id !== req.auth!.userId) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }

  let beforePhotoUrl: string | null = null;
  let afterPhotoUrl: string | null = null;
  try {
    beforePhotoUrl = saveBase64Photo(req.body?.beforePhoto, 'before');
    afterPhotoUrl = saveBase64Photo(req.body?.afterPhoto, 'after');
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid photo upload.' });
    return;
  }

  const report = String(req.body?.completionReport || '').trim() || 'Bin emptied, sanitized, and sensor reset.';

  db.prepare(
    `UPDATE collection_tasks
     SET status = 'completed',
         completed_at = datetime('now'),
         before_photo_url = COALESCE(?, before_photo_url),
         after_photo_url = COALESCE(?, after_photo_url),
         completion_report = ?
     WHERE id = ?`
  ).run(beforePhotoUrl, afterPhotoUrl, report, id);

  db.prepare('UPDATE users SET tasks_completed = tasks_completed + 1 WHERE id = ?').run(req.auth!.userId);

  // Emptying bin resets fill level to 0% normal
  applyFillUpdate({
    dustbinId: task.dustbin_id,
    fillLevel: 0,
    source: 'manual',
  });

  // Resolve any open complaints linked to this bin
  db.prepare(
    `UPDATE complaints SET status = 'resolved', admin_notes = COALESCE(admin_notes, ?), updated_at = datetime('now')
     WHERE dustbin_id = ? AND status != 'resolved'`
  ).run(`Resolved via task ${task.task_code}`, task.dustbin_id);

  const updated = db.prepare(`${TASK_SELECT} WHERE t.id = ?`).get(id);

  createNotification({
    targetRole: 'admin',
    type: 'task_completed',
    severity: 'success',
    title: `Collection Completed: ${task.task_code}`,
    message: `${req.auth!.name} completed collection and submitted verification report.`,
    entityType: 'task',
    entityId: id,
  });

  broadcastEvent('task:updated', updated, { roles: ['admin', 'staff'] });
  res.json({ task: updated });
});

// ---------- CITIZEN COMPLAINTS ----------
const COMPLAINT_SELECT = `
  SELECT cmp.*, d.code as dustbin_code, d.name as dustbin_name
  FROM complaints cmp
  LEFT JOIN dustbins d ON d.id = cmp.dustbin_id
`;

app.get('/api/complaints', requireAuth, requireRole('admin', 'citizen'), (req: AuthenticatedRequest, res) => {
  const cityId = req.query.cityId ? Number(req.query.cityId) : null;
  let query = `${COMPLAINT_SELECT} WHERE 1=1`;
  const params: number[] = [];

  if (req.auth!.role === 'citizen') {
    query += ' AND cmp.citizen_id = ?';
    params.push(req.auth!.userId);
  } else if (cityId) {
    query += ' AND cmp.city_id = ?';
    params.push(cityId);
  }
  query += ' ORDER BY cmp.id DESC';
  const complaints = db.prepare(query).all(...params);
  res.json({ complaints });
});

app.post('/api/complaints', requireAuth, requireRole('citizen'), (req: AuthenticatedRequest, res) => {
  const citizen = db.prepare('SELECT id, name, phone, city_id FROM users WHERE id = ?').get(req.auth!.userId) as
    | { id: number; name: string; phone: string | null; city_id: number }
    | undefined;
  if (!citizen) {
    res.status(404).json({ error: 'Citizen profile not found.' });
    return;
  }

  const dustbinId = req.body?.dustbin_id ? Number(req.body.dustbin_id) : null;
  const locationText = String(req.body?.location_text || '').trim();
  const description = String(req.body?.description || '').trim();
  const lat = req.body?.lat !== undefined && req.body?.lat !== null ? Number(req.body.lat) : null;
  const lng = req.body?.lng !== undefined && req.body?.lng !== null ? Number(req.body.lng) : null;

  if (!locationText || description.length < 5) {
    res.status(400).json({ error: 'Location and a description (minimum 5 characters) are required.' });
    return;
  }

  let photoUrl: string | null = null;
  try {
    photoUrl = saveBase64Photo(req.body?.photo, 'complaint');
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid photo upload.' });
    return;
  }

  let cityId = citizen.city_id || 1;
  if (dustbinId) {
    const bin = db.prepare('SELECT city_id FROM dustbins WHERE id = ?').get(dustbinId) as { city_id: number } | undefined;
    if (bin) cityId = bin.city_id;
  }

  const complaintCode = `CMP-${crypto.randomInt(1000, 9999)}`;
  const info = db
    .prepare(
      `INSERT INTO complaints (complaint_code, citizen_id, citizen_name, citizen_phone, dustbin_id, city_id, location_text, lat, lng, description, photo_url, status, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0)`
    )
    .run(
      complaintCode,
      citizen.id,
      citizen.name,
      citizen.phone || 'Verified Mobile',
      dustbinId,
      cityId,
      locationText,
      lat,
      lng,
      description,
      photoUrl
    );

  const complaintId = Number(info.lastInsertRowid);
  const created = db.prepare(`${COMPLAINT_SELECT} WHERE cmp.id = ?`).get(complaintId);

  createNotification({
    targetRole: 'admin',
    type: 'complaint_new',
    severity: 'warning',
    title: `New Citizen Complaint ${complaintCode}`,
    message: `${citizen.name} reported an issue at ${locationText}.`,
    entityType: 'complaint',
    entityId: complaintId,
  });

  broadcastEvent('complaint:updated', created, { roles: ['admin', 'citizen'], userId: citizen.id });
  res.status(201).json({ complaint: created });
});

app.patch('/api/complaints/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM complaints WHERE id = ?').get(id) as
    | { id: number; complaint_code: string; citizen_id: number; location_text: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  const status = String(req.body?.status || '');
  if (!['pending', 'in_review', 'dispatched', 'resolved'].includes(status)) {
    res.status(400).json({ error: 'Invalid complaint status.' });
    return;
  }
  const adminNotes = req.body?.admin_notes !== undefined ? String(req.body.admin_notes).trim() : null;

  db.prepare(
    `UPDATE complaints SET status = ?, admin_notes = COALESCE(?, admin_notes), updated_at = datetime('now') WHERE id = ?`
  ).run(status, adminNotes, id);

  const updated = db.prepare(`${COMPLAINT_SELECT} WHERE cmp.id = ?`).get(id);

  createNotification({
    targetRole: 'citizen',
    targetUserId: existing.citizen_id,
    type: 'complaint_update',
    severity: status === 'resolved' ? 'success' : 'info',
    title: `Complaint ${existing.complaint_code} ${status.replace('_', ' ')}`,
    message: adminNotes || `Your report at ${existing.location_text} is now marked ${status.replace('_', ' ')}.`,
    entityType: 'complaint',
    entityId: id,
  });

  broadcastEvent('complaint:updated', updated, { roles: ['admin', 'citizen'], userId: existing.citizen_id });
  res.json({ complaint: updated });
});

// ---------- NOTIFICATIONS ----------
app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const { role, userId } = req.auth!;
  let rows: unknown[] = [];
  if (role === 'admin') {
    rows = db
      .prepare("SELECT * FROM notifications WHERE target_role IN ('admin', 'all') ORDER BY id DESC LIMIT 60")
      .all();
  } else {
    rows = db
      .prepare(
        `SELECT * FROM notifications
         WHERE (target_role = ? AND (target_user_id IS NULL OR target_user_id = ?))
            OR target_role = 'all'
         ORDER BY id DESC LIMIT 40`
      )
      .all(role, userId);
  }
  res.json({ notifications: rows });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const notif = db.prepare('SELECT target_role, target_user_id FROM notifications WHERE id = ?').get(id) as
    | { target_role: string; target_user_id: number | null }
    | undefined;
  if (!notif) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  if (req.auth!.role !== 'admin' && notif.target_user_id && notif.target_user_id !== req.auth!.userId) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const { role, userId } = req.auth!;
  if (role === 'admin') {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE target_role IN ('admin', 'all')").run();
  } else {
    db.prepare(
      "UPDATE notifications SET is_read = 1 WHERE target_role = ? AND (target_user_id IS NULL OR target_user_id = ?)"
    ).run(role, userId);
  }
  res.json({ ok: true });
});

// ---------- VITE / STATIC PRODUCTION SERVER ----------
async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ecotechbharat Smart Dustbin Monitor server listening on http://0.0.0.0:${PORT}`);
  });
}

start();
