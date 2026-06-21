import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// DATA_DIR 可通过环境变量指向 Railway 持久卷挂载路径（如 /data）
const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new Database(path.join(dataDir, 'submitflow.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS contests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  organizer TEXT,
  source_url TEXT,
  deadline TEXT,             -- ISO date
  tracks TEXT,               -- JSON array
  themes TEXT,               -- JSON array
  spec TEXT,                 -- JSON {format,size,dpi,max_size_mb,naming,copyright,awards,submit_url}
  quality_tier TEXT DEFAULT 'B',
  status TEXT DEFAULT 'open',
  raw_text TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS works (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  file_path TEXT,
  format TEXT,
  width INTEGER,
  height INTEGER,
  dpi INTEGER,
  size_mb REAL,
  themes TEXT,               -- JSON array
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  work_id INTEGER,
  contest_id INTEGER,
  status TEXT DEFAULT 'pending_confirm', -- pending_confirm | submitted | reviewing | result
  match_score INTEGER,
  reasons TEXT,             -- JSON array of strings
  adapted_path TEXT,
  result TEXT,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT
);
INSERT OR IGNORE INTO profile (id, data) VALUES (1, '{}');
`);

// 平滑升级：补列
try { db.exec("ALTER TABLE contests ADD COLUMN category TEXT DEFAULT '其他'"); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE contests ADD COLUMN description TEXT'); } catch { /* 已存在 */ }
try { db.exec("ALTER TABLE works ADD COLUMN kind TEXT DEFAULT 'image'"); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE contests ADD COLUMN official_url TEXT'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE contests ADD COLUMN prestige INTEGER DEFAULT 0'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE contests ADD COLUMN prestige_label TEXT'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE contests ADD COLUMN images TEXT'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE submissions ADD COLUMN package_path TEXT'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE contests ADD COLUMN ai_tags TEXT'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE contests ADD COLUMN cover TEXT'); } catch { /* 已存在 */ }

// ── 账号系统 + 按用户隔离数据 ──
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  pass_salt TEXT, pass_hash TEXT,
  role TEXT DEFAULT 'user',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id INTEGER PRIMARY KEY,
  data TEXT
);
CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER DEFAULT 0,
  last_sent INTEGER DEFAULT 0
);
`);
try { db.exec('ALTER TABLE users ADD COLUMN email TEXT'); } catch { /* 已存在 */ }
// 旧账号无邮箱：回填 用户名@submitflow.local，保证升级后仍可登录
try { db.exec("UPDATE users SET email = lower(username) || '@submitflow.local' WHERE email IS NULL OR email=''"); } catch { /* 无 users 表/列 */ }
try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE works ADD COLUMN user_id INTEGER'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE submissions ADD COLUMN user_id INTEGER'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE contests ADD COLUMN added_by INTEGER'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE works ADD COLUMN category TEXT'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE works ADD COLUMN version INTEGER DEFAULT 1'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE works ADD COLUMN updated_at TEXT'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE works ADD COLUMN description TEXT'); } catch { /* 已存在 */ }

// 作品的多文件（主文件 / 历史版本 / 补充材料）
db.exec(`
CREATE TABLE IF NOT EXISTS work_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  work_id INTEGER NOT NULL,
  role TEXT DEFAULT 'main',        -- main | version | supplement
  file_path TEXT,
  original_name TEXT,
  format TEXT,
  kind TEXT,
  width INTEGER,
  height INTEGER,
  dpi INTEGER,
  size_mb REAL,
  version INTEGER DEFAULT 1,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
`);

// helpers
export const j = (v) => { try { return JSON.parse(v); } catch { return v ?? null; } };
export const s = (v) => JSON.stringify(v ?? null);

export function rowContest(r) {
  if (!r) return r;
  return { ...r, tracks: j(r.tracks) || [], themes: j(r.themes) || [], spec: j(r.spec) || {}, images: j(r.images) || [], ai_tags: j(r.ai_tags) || [] };
}
export function rowWork(r) {
  if (!r) return r;
  return { ...r, themes: j(r.themes) || [], files: r.files || [] };
}
export function rowSub(r) {
  if (!r) return r;
  return { ...r, reasons: j(r.reasons) || [] };
}
