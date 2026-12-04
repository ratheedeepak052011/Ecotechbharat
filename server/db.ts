import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DustbinStatus } from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'civicbin.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function computeBinStatus(fillLevel: number): DustbinStatus {
  if (fillLevel >= 100) return 'full';
  if (fillLevel >= 80) return 'warning';
  return 'normal';
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS cities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      timezone TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL CHECK(role IN ('admin', 'staff', 'citizen')),
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      password_hash TEXT,
      employee_id TEXT,
      assigned_zone TEXT,
      city_id INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'approved', 'pending', 'rejected')),
      attendance_rate REAL NOT NULL DEFAULT 96.0,
      tasks_completed INTEGER NOT NULL DEFAULT 0,
      rating REAL NOT NULL DEFAULT 4.8,
      lat REAL,
      lng REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_sample INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (city_id) REFERENCES cities(id)
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      phone TEXT PRIMARY KEY,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS dustbins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      city_id INTEGER NOT NULL,
      zone TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      fill_level INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'normal' CHECK(status IN ('normal', 'warning', 'full')),
      sensor_status TEXT NOT NULL DEFAULT 'online' CHECK(sensor_status IN ('online', 'offline', 'maintenance')),
      battery_level INTEGER NOT NULL DEFAULT 100,
      temperature_c REAL NOT NULL DEFAULT 26.0,
      capacity_liters INTEGER NOT NULL DEFAULT 240,
      last_updated TEXT NOT NULL DEFAULT (datetime('now')),
      last_emptied TEXT NOT NULL DEFAULT (datetime('now')),
      is_sample INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (city_id) REFERENCES cities(id)
    );

    CREATE TABLE IF NOT EXISTS sensor_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dustbin_id INTEGER NOT NULL,
      fill_level INTEGER NOT NULL,
      battery_level INTEGER NOT NULL,
      temperature_c REAL NOT NULL,
      source TEXT NOT NULL DEFAULT 'iot' CHECK(source IN ('iot', 'manual')),
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_sample INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (dustbin_id) REFERENCES dustbins(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collection_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_code TEXT NOT NULL UNIQUE,
      dustbin_id INTEGER NOT NULL,
      city_id INTEGER NOT NULL,
      assigned_staff_id INTEGER,
      assigned_driver_id INTEGER,
      priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal', 'high', 'critical')),
      status TEXT NOT NULL DEFAULT 'assigned' CHECK(status IN ('assigned', 'accepted', 'rejected', 'in_progress', 'completed')),
      notes TEXT,
      before_photo_url TEXT,
      after_photo_url TEXT,
      completion_report TEXT,
      rejection_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at TEXT,
      completed_at TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (dustbin_id) REFERENCES dustbins(id) ON DELETE CASCADE,
      FOREIGN KEY (city_id) REFERENCES cities(id),
      FOREIGN KEY (assigned_staff_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_code TEXT NOT NULL UNIQUE,
      citizen_id INTEGER NOT NULL,
      citizen_name TEXT NOT NULL,
      citizen_phone TEXT NOT NULL,
      dustbin_id INTEGER,
      city_id INTEGER NOT NULL,
      location_text TEXT NOT NULL,
      lat REAL,
      lng REAL,
      description TEXT NOT NULL,
      photo_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'in_review', 'dispatched', 'resolved')),
      admin_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_sample INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (citizen_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (dustbin_id) REFERENCES dustbins(id) ON DELETE SET NULL,
      FOREIGN KEY (city_id) REFERENCES cities(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_role TEXT NOT NULL CHECK(target_role IN ('admin', 'staff', 'citizen', 'all')),
      target_user_id INTEGER,
      type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK(severity IN ('info', 'warning', 'critical', 'success')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_sample INTEGER NOT NULL DEFAULT 0
    );
  `);

  // Migrate legacy SFO sample dataset to India Smart Cities while preserving any claimed Admin user
  const legacyCity = db.prepare("SELECT id FROM cities WHERE code = 'SFO' LIMIT 1").get();
  if (legacyCity) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('DELETE FROM notifications WHERE is_sample = 1;');
    db.exec('DELETE FROM complaints WHERE is_sample = 1;');
    db.exec('DELETE FROM collection_tasks WHERE is_sample = 1;');
    db.exec('DELETE FROM sensor_readings WHERE is_sample = 1;');
    db.exec('DELETE FROM dustbins WHERE is_sample = 1;');
    db.exec('DELETE FROM users WHERE is_sample = 1;');
    db.exec('DELETE FROM cities;');
    db.exec('PRAGMA foreign_keys = ON;');
  }

  seedInitialSampleData();
}

function seedInitialSampleData(): void {
  const cityCount = db.prepare('SELECT COUNT(*) as count FROM cities').get() as { count: number };
  if (cityCount.count > 0) return;

  const insertCity = db.prepare(
    'INSERT INTO cities (id, name, code, center_lat, center_lng, timezone) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertCity.run(1, 'New Delhi', 'DEL', 28.6139, 77.2090, 'Asia/Kolkata');
  insertCity.run(2, 'Mumbai', 'BOM', 19.0760, 72.8777, 'Asia/Kolkata');
  insertCity.run(3, 'Bengaluru', 'BLR', 12.9716, 77.5946, 'Asia/Kolkata');
  insertCity.run(4, 'Jaipur', 'JAI', 26.9124, 75.7873, 'Asia/Kolkata');

  const insertUser = db.prepare(`
    INSERT INTO users (role, name, email, phone, password_hash, employee_id, assigned_zone, city_id, status, attendance_rate, tasks_completed, rating, lat, lng, is_sample)
    VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  // Sample Active Staff (Indian Smart Cities)
  const s1 = insertUser.run('staff', 'Aarav Sharma', 'aarav.sharma@civicbin-sample.in', '+919811001101', 'EMP-DEL-101', 'Connaught Place', 1, 'approved', 98.5, 52, 4.9, 28.6315, 77.2167);
  const s2 = insertUser.run('staff', 'Neha Kulkarni', 'neha.kulkarni@civicbin-sample.in', '+919820002202', 'EMP-BOM-204', 'Bandra & Marine Drive', 2, 'approved', 96.8, 44, 4.8, 19.0596, 72.8295);
  const s3 = insertUser.run('staff', 'Karthik Reddy', 'karthik.reddy@civicbin-sample.in', '+919900003303', 'EMP-BLR-309', 'MG Road & Indiranagar', 3, 'approved', 95.4, 38, 4.8, 12.9756, 77.6066);

  // Sample Pending Staff Approvals
  const p1 = insertUser.run('staff', 'Priya Verma', 'priya.verma@civicbin-sample.in', '+919811004404', 'EMP-DEL-145', 'Karol Bagh', 1, 'pending', 100.0, 0, 5.0, 28.6514, 77.1907);
  insertUser.run('staff', 'Rohan Rathore', 'rohan.rathore@civicbin-sample.in', '+919829005505', 'EMP-JAI-412', 'MI Road & Pink City', 4, 'pending', 100.0, 0, 5.0, 26.9157, 75.8190);

  // Sample Citizens
  const c1 = insertUser.run('citizen', 'Ananya Gupta', null, '+919811112233', null, null, 'Connaught Place', 1, 'active', 100, 0, 5.0, 28.6289, 77.2150);
  const c2 = insertUser.run('citizen', 'Vikram Nair', null, '+919820223344', null, null, 'Colaba & Marine Drive', 2, 'active', 100, 0, 5.0, 18.9432, 72.8235);

  const insertBin = db.prepare(`
    INSERT INTO dustbins (code, name, city_id, zone, address, lat, lng, fill_level, status, sensor_status, battery_level, temperature_c, capacity_liters, last_updated, last_emptied, is_sample)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?), datetime('now', ?), 1)
  `);

  const sampleBins: Array<[string, string, number, string, string, number, number, number, string, number, number, number, string, string]> = [
    ['DEL-101', 'Connaught Place Rajiv Chowk', 1, 'Connaught Place', 'Block A, Inner Circle, New Delhi', 28.6328, 77.2197, 100, 'online', 86, 29.4, 240, '-4 minutes', '-18 hours'],
    ['DEL-102', 'India Gate Kartavya Path', 1, 'Central Vista', 'Kartavya Path North Lawn, New Delhi', 28.6129, 77.2295, 86, 'online', 92, 28.1, 360, '-8 minutes', '-13 hours'],
    ['DEL-103', 'Hauz Khas Metro Plaza', 1, 'South Delhi', 'Outer Ring Rd, Hauz Khas, New Delhi', 28.5433, 77.2066, 44, 'online', 81, 27.5, 240, '-14 minutes', '-6 hours'],
    ['DEL-104', 'Chandni Chowk Heritage Walk', 1, 'Old Delhi', 'Main Bazaar Rd, Chandni Chowk, Delhi', 28.6506, 77.2303, 94, 'online', 68, 30.2, 240, '-6 minutes', '-16 hours'],
    ['BOM-201', 'Marine Drive Promenade', 2, 'South Mumbai', 'Netaji Subhash Chandra Bose Rd, Mumbai', 18.9432, 72.8235, 100, 'online', 74, 31.0, 360, '-3 minutes', '-20 hours'],
    ['BOM-202', 'Bandra Kurla Complex Hub', 2, 'BKC', 'G Block BKC, Bandra East, Mumbai', 19.0652, 72.8680, 52, 'online', 94, 29.8, 240, '-11 minutes', '-7 hours'],
    ['BOM-203', 'Dadar Shivaji Park Gate', 2, 'Dadar West', 'Veer Savarkar Marg, Dadar, Mumbai', 19.0270, 72.8384, 83, 'online', 79, 30.4, 240, '-9 minutes', '-14 hours'],
    ['BLR-301', 'MG Road Metro Station', 3, 'MG Road', 'Mahatma Gandhi Rd, Bengaluru', 12.9756, 77.6066, 100, 'online', 63, 25.6, 240, '-5 minutes', '-21 hours'],
    ['BLR-302', 'Indiranagar 100 Feet Road', 3, 'Indiranagar', '100 Feet Rd, HAL 2nd Stage, Bengaluru', 12.9784, 77.6408, 36, 'online', 96, 24.9, 360, '-15 minutes', '-4 hours'],
    ['BLR-303', 'Cubbon Park East Entrance', 3, 'Central Bengaluru', 'Kasturba Rd, Bengaluru', 12.9763, 77.5929, 64, 'offline', 21, 26.2, 240, '-3 hours', '-9 hours'],
    ['JAI-401', 'Hawa Mahal Plaza', 4, 'Pink City', 'Hawa Mahal Rd, Badi Choupad, Jaipur', 26.9239, 75.8267, 89, 'online', 88, 31.8, 240, '-7 minutes', '-15 hours'],
    ['JAI-402', 'MI Road Panch Batti', 4, 'MI Road', 'Mirza Ismail Rd, Jaipur', 26.9157, 75.8056, 31, 'online', 91, 30.5, 360, '-18 minutes', '-5 hours'],
  ];

  const binIds: number[] = [];
  for (const b of sampleBins) {
    const res = insertBin.run(
      b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7],
      computeBinStatus(b[7]),
      b[8], b[9], b[10], b[11], b[12], b[13]
    );
    binIds.push(Number(res.lastInsertRowid));
  }

  const insertReading = db.prepare(`
    INSERT INTO sensor_readings (dustbin_id, fill_level, battery_level, temperature_c, source, recorded_at, is_sample)
    VALUES (?, ?, ?, ?, 'iot', datetime('now', ?), 1)
  `);
  const hours = ['-24 hours', '-20 hours', '-16 hours', '-12 hours', '-8 hours', '-4 hours', '-1 hours'];
  const curve = [18, 32, 47, 63, 79, 91, 100];
  for (let i = 0; i < hours.length; i++) {
    insertReading.run(binIds[0], curve[i], 92 - i, 27.5 + i * 0.3, hours[i]);
    insertReading.run(binIds[1], Math.min(86, curve[i] - 6), 95 - i, 26.8 + i * 0.2, hours[i]);
    insertReading.run(binIds[4], curve[i], 80 - i, 29.0 + i * 0.3, hours[i]);
  }

  const staff1Id = Number(s1.lastInsertRowid);
  const staff2Id = Number(s2.lastInsertRowid);
  const staff3Id = Number(s3.lastInsertRowid);
  const pending1Id = Number(p1.lastInsertRowid);
  const citizen1Id = Number(c1.lastInsertRowid);
  const citizen2Id = Number(c2.lastInsertRowid);

  const insertTask = db.prepare(`
    INSERT INTO collection_tasks (task_code, dustbin_id, city_id, assigned_staff_id, priority, status, notes, before_photo_url, after_photo_url, completion_report, created_at, started_at, completed_at, is_sample)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?), ?, ?, 1)
  `);

  insertTask.run('TSK-5019', binIds[0], 1, staff1Id, 'critical', 'assigned', 'DEL-101 reached 100% capacity at Connaught Place. Immediate clearance needed.', null, null, null, '-15 minutes', null, null);
  insertTask.run('TSK-5018', binIds[3], 1, staff1Id, 'high', 'in_progress', 'Chandni Chowk bin at 94% warning threshold.', '/src/assets/images/sample_complaint_overflow_1796352533506.jpg', null, null, '-2 hours', new Date(Date.now() - 45 * 60 * 1000).toISOString(), null);
  insertTask.run('TSK-5017', binIds[4], 2, staff2Id, 'critical', 'accepted', 'Marine Drive promenade bin full after evening crowd.', null, null, null, '-1 hours', null, null);
  insertTask.run('TSK-5012', binIds[2], 1, staff1Id, 'normal', 'completed', 'Morning clearance at Hauz Khas Metro Plaza.', '/src/assets/images/sample_complaint_overflow_1796352533506.jpg', '/src/assets/images/sample_cleaned_station_1796352532946.jpg', 'Emptied 240L container, washed surrounding footpath, verified ultrasonic sensor at 0%.', '-10 hours', new Date(Date.now() - 9 * 3600 * 1000).toISOString(), new Date(Date.now() - 8.5 * 3600 * 1000).toISOString());
  insertTask.run('TSK-5011', binIds[5], 2, staff2Id, 'normal', 'completed', 'BKC G Block routine morning pickup.', '/src/assets/images/sample_complaint_overflow_1796352533506.jpg', '/src/assets/images/sample_cleaned_station_1796352532946.jpg', 'Cleared mixed waste liner and sanitized solar lid.', '-14 hours', new Date(Date.now() - 13 * 3600 * 1000).toISOString(), new Date(Date.now() - 12.2 * 3600 * 1000).toISOString());
  insertTask.run('TSK-5010', binIds[8], 3, staff3Id, 'normal', 'completed', 'Indiranagar 100 Feet Road clearance.', '/src/assets/images/sample_complaint_overflow_1796352533506.jpg', '/src/assets/images/sample_cleaned_station_1796352532946.jpg', 'Cleared bin before morning traffic; battery verified at 96%.', '-26 hours', new Date(Date.now() - 25 * 3600 * 1000).toISOString(), new Date(Date.now() - 24.4 * 3600 * 1000).toISOString());

  const insertComplaint = db.prepare(`
    INSERT INTO complaints (complaint_code, citizen_id, citizen_name, citizen_phone, dustbin_id, city_id, location_text, lat, lng, description, photo_url, status, admin_notes, created_at, updated_at, is_sample)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?), datetime('now', ?), 1)
  `);

  insertComplaint.run('CMP-904', citizen1Id, 'Ananya Gupta', '+919811112233', binIds[0], 1, 'Connaught Place Rajiv Chowk, New Delhi', 28.6328, 77.2197, 'Dustbin is full to the top near Metro Gate 4.', '/src/assets/images/sample_complaint_overflow_1796352533506.jpg', 'dispatched', 'Assigned critical task TSK-5019 to Aarav Sharma.', '-25 minutes', '-15 minutes');
  insertComplaint.run('CMP-903', citizen2Id, 'Vikram Nair', '+919820223344', binIds[4], 2, 'Marine Drive Promenade, Mumbai', 18.9432, 72.8235, 'Bin overflow near promenade seating area.', '/src/assets/images/sample_complaint_overflow_1796352533506.jpg', 'pending', null, '-45 minutes', '-45 minutes');
  insertComplaint.run('CMP-899', citizen1Id, 'Ananya Gupta', '+919811112233', binIds[2], 1, 'Hauz Khas Metro Plaza, New Delhi', 28.5433, 77.2066, 'Waste bin needed cleaning near metro entrance.', '/src/assets/images/sample_cleaned_station_1796352532946.jpg', 'resolved', 'Cleared and sanitized under TSK-5012.', '-12 hours', '-8 hours');

  const insertNotif = db.prepare(`
    INSERT INTO notifications (target_role, target_user_id, type, severity, title, message, entity_type, entity_id, is_read, created_at, is_sample)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now', ?), 1)
  `);
  insertNotif.run('admin', null, 'bin_full', 'critical', 'Critical: Bin DEL-101 at 100%', 'Connaught Place Rajiv Chowk reached 100% capacity.', 'dustbin', binIds[0], '-4 minutes');
  insertNotif.run('admin', null, 'bin_full', 'critical', 'Critical: Bin BOM-201 at 100%', 'Marine Drive Promenade reached 100% capacity.', 'dustbin', binIds[4], '-3 minutes');
  insertNotif.run('admin', null, 'bin_warning', 'warning', 'Warning: Bin DEL-102 at 86%', 'India Gate Kartavya Path crossed the 80% warning threshold.', 'dustbin', binIds[1], '-8 minutes');
  insertNotif.run('admin', null, 'complaint_new', 'warning', 'New Citizen Complaint CMP-903', 'Vikram Nair reported an overflowing bin at Marine Drive, Mumbai.', 'complaint', 2, '-45 minutes');
  insertNotif.run('admin', null, 'staff_pending', 'info', '2 Staff Registrations Pending', 'Priya Verma and Rohan Rathore are awaiting account approval.', 'staff', pending1Id, '-1 hours');
  insertNotif.run('staff', staff1Id, 'task_assigned', 'critical', 'New Critical Task TSK-5019', 'Assigned collection at Connaught Place Rajiv Chowk (DEL-101).', 'task', 1, '-15 minutes');
  insertNotif.run('citizen', citizen1Id, 'complaint_update', 'info', 'Complaint CMP-904 Dispatched', 'Field staff Aarav Sharma has been assigned to Connaught Place.', 'complaint', 1, '-15 minutes');
}
