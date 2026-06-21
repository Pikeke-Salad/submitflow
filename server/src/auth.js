import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const secretFile = path.join(__dirname, '..', 'data', '.auth_secret');
// 持久化签名密钥，重启后已签发的 token 仍有效
function loadSecret() {
  try { return fs.readFileSync(secretFile, 'utf8'); } catch {}
  const s = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
  try { fs.writeFileSync(secretFile, s); } catch {}
  return s;
}
const SECRET = loadSecret();
const DAY = 86400000;

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return { salt, hash };
}
export function verifyPassword(pw, salt, hash) {
  if (!salt || !hash) return false;
  const h = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return h.length === hash.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash));
}

export function signToken(payload, days = 30) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + days * DAY })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}
export function verifyToken(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expect = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (p.exp && Date.now() > p.exp) return null;
    return p;
  } catch { return null; }
}

// 解析 token → 挂 req.user（不强制登录）
export function authOptional(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : (req.query.token || '');
  const p = token ? verifyToken(token) : null;
  if (p && p.uid) {
    const u = db.prepare('SELECT id,username,email,role FROM users WHERE id=?').get(p.uid);
    if (u) req.user = u;
  }
  next();
}
export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: '请先登录' });
  next();
}
export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  next();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_TTL = 10 * 60 * 1000;   // 验证码有效期 10 分钟
const RESEND_INTERVAL = 60 * 1000; // 同一邮箱重发间隔 60 秒
const MAX_ATTEMPTS = 5;             // 最多尝试次数，超出作废

function uniqueUsername(base) {
  let name = String(base || '').trim() || 'user';
  let candidate = name, i = 1;
  while (db.prepare('SELECT id FROM users WHERE username=?').get(candidate)) candidate = `${name}${++i}`;
  return candidate;
}

// 生成并存储 6 位数字验证码，返回 code（由路由层调用 mailer 发送）
export function issueCode(email) {
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('请输入有效的邮箱地址');
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) throw new Error('该邮箱已注册');
  const existing = db.prepare('SELECT last_sent FROM email_codes WHERE email=?').get(email);
  if (existing && Date.now() - existing.last_sent < RESEND_INTERVAL) throw new Error('发送太频繁，请稍后再试');
  const code = String(Math.floor(100000 + Math.random() * 900000));
  db.prepare(`INSERT INTO email_codes (email,code,expires_at,attempts,last_sent)
    VALUES (?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET code=excluded.code,
    expires_at=excluded.expires_at, attempts=0, last_sent=excluded.last_sent`)
    .run(email, code, Date.now() + CODE_TTL, Date.now());
  return code;
}

// 验证码核对（不消耗，注册时再清除）
export function verifyCode(email, code) {
  email = String(email || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM email_codes WHERE email=?').get(email);
  if (!row) return { ok: false, error: '请先获取验证码' };
  if (Date.now() > row.expires_at) { db.prepare('DELETE FROM email_codes WHERE email=?').run(email); return { ok: false, error: '验证码已过期，请重新获取' }; }
  if (row.attempts >= MAX_ATTEMPTS) { db.prepare('DELETE FROM email_codes WHERE email=?').run(email); return { ok: false, error: '尝试次数过多，请重新获取验证码' }; }
  if (String(code || '').trim() !== row.code) {
    db.prepare('UPDATE email_codes SET attempts=attempts+1 WHERE email=?').run(email);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    return { ok: false, error: `验证码错误${left > 0 ? `，还剩 ${left} 次机会` : ''}` };
  }
  return { ok: true };
}

// 注册：邮箱 + 密码，无需验证码；第一个注册的用户自动成为管理员
export function registerUser(email, password, displayName) {
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('请输入有效的邮箱地址');
  if (String(password || '').length < 4) throw new Error('密码至少 4 位');
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) throw new Error('该邮箱已注册');
  const { salt, hash } = hashPassword(password);
  const count = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const role = count === 0 ? 'admin' : 'user';
  const username = uniqueUsername(displayName || email.split('@')[0]);
  const info = db.prepare('INSERT INTO users (username,email,pass_salt,pass_hash,role) VALUES (?,?,?,?,?)').run(username, email, salt, hash, role);
  return { id: info.lastInsertRowid, username, email, role };
}

export function loginUser(email, password) {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(email || '').trim().toLowerCase());
  if (!u || !verifyPassword(password, u.pass_salt, u.pass_hash)) throw new Error('邮箱或密码错误');
  return { id: u.id, username: u.username, email: u.email, role: u.role };
}
