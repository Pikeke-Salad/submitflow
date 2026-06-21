import './env.js';
import express from 'express';
import sharp from 'sharp';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ENV, HAS_LLM } from './env.js';
import { db, rowContest, rowWork, rowSub, s, j } from './db.js';
import { parseContest, explainMatch, assessPrestige, generateWorkDescription, inferCategory } from './llm.js';

// 上传时若未指定分类，按标题 + 文件类型推断
function inferWorkCategory(title, kind) {
  const t = (title || '').toLowerCase();
  if (kind === 'video') return /ai|aigc|动画|动漫|生成/.test(t) ? 'AI视频' : '摄影影像';
  if (kind === 'audio') return '其他';
  if (kind === 'web' || kind === 'archive') return /ai|agent|算法|代码|hack/.test(t) ? '代码算法' : '设计';
  const c = inferCategory(title);
  return c !== '其他' ? c : (kind === 'image' ? '设计' : '其他');
}
import { scoreMatch, THRESHOLD } from './match.js';
import { adaptWork, probeImage, OUT_DIR, fileKind } from './adapt.js';
import { REAL_CONTESTS } from './seed-data.js';
import { SOURCES, crawlSource, crawlUrl, searchChannel, refineTracks, extractTracksFromText } from './sources.js';
import { capabilities, convert, GEN_DIR, pickCover } from './tools.js';
import { genMembersIntro, genBoard, genDeck, genCover } from './generate.js';
import { authOptional, requireAuth, requireAdmin, registerUser, loginUser, signToken } from './auth.js';
import { sendWelcome } from './mailer.js';
import { buildPackage } from './pack.js';
import { recommend, answerContest } from './assistant.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const uploadDir = path.join(dataDir, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json({ limit: '4mb' }));
app.use(authOptional); // 解析 token → req.user（不强制）

// ── 账号：注册 / 登录 / 当前用户 ──
app.post('/api/auth/register', async (req, res) => {
  try {
    const u = registerUser(req.body?.email, req.body?.password, req.body?.username);
    sendWelcome(u.email, u.username).catch(() => {});
    res.json({ user: u, token: signToken({ uid: u.id }) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/auth/login', (req, res) => {
  try { const u = loginUser(req.body?.email, req.body?.password); res.json({ user: u, token: signToken({ uid: u.id }) }); }
  catch (e) { res.status(401).json({ error: e.message }); }
});
app.get('/api/auth/me', (req, res) => res.json({ user: req.user || null }));
const upload = multer({ dest: uploadDir, limits: { fileSize: 800 * 1024 * 1024 } }); // 单文件上限 800MB（容纳视频）

// 静态：适配产物 + 上传原图（供前端预览/下载）
app.use('/files/adapted', express.static(OUT_DIR));
app.use('/files/uploads', express.static(uploadDir));
app.use('/files/generated', express.static(GEN_DIR));

// 统一入库：自动计算含金量，写入所有字段
const insertContestStmt = db.prepare(`INSERT INTO contests
  (title,organizer,category,source_url,official_url,deadline,tracks,themes,spec,quality_tier,prestige,prestige_label,status,raw_text,description,images,ai_tags)
  VALUES (@title,@organizer,@category,@source_url,@official_url,@deadline,@tracks,@themes,@spec,@quality_tier,@prestige,@prestige_label,'open',@raw_text,@description,@images,@ai_tags)`);
const OFFICIAL_DENY = /shejijingsai|52shejisai|w3\.org|googleapis|gstatic|jsdelivr|beian|miit\.gov|(^|\.)baidu\.|pan\.baidu|cnzz|51\.la|jquery|bdstatic|doubleclick|weibo\.com|facebook|twitter|instagram|^mike-x\.com$/i;
function sanitizeOfficial(u) {
  if (!u || !/^https?:\/\//i.test(u)) return null;
  const dom = u.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
  return OFFICIAL_DENY.test(dom) ? null : u;
}
function insertContest(c) {
  const spec = (c.spec && typeof c.spec === 'object') ? c.spec : {};
  const pa = assessPrestige({ title: c.title || '', organizer: c.organizer || '', spec, text: c.raw_text || c.description || '' });
  spec.prize_amount = pa.prize_amount || 0; // 数值化奖金，供排序
  const info = insertContestStmt.run({
    title: c.title || '未命名比赛', organizer: c.organizer || null, category: c.category || '其他',
    source_url: c.source_url || null, official_url: sanitizeOfficial(c.official_url),
    deadline: c.deadline || null, tracks: s(c.tracks || []), themes: s(c.themes || []), spec: s(spec),
    quality_tier: c.quality_tier || 'B',
    prestige: Number.isFinite(c.prestige) ? c.prestige : pa.prestige,
    prestige_label: c.prestige_label || pa.prestige_label,
    raw_text: c.raw_text || null, description: c.description || null,
    images: s(c.images || []),
    ai_tags: s(c.ai_tags || []),
  });
  if (c.added_by) db.prepare('UPDATE contests SET added_by=? WHERE id=?').run(c.added_by, info.lastInsertRowid);
  return db.prepare('SELECT * FROM contests WHERE id=?').get(info.lastInsertRowid);
}

// ── 图片代理：绕过防盗链，让赛事海报能正常显示 ──
const imgFetch = async (u, headers) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try { return await fetch(u, { headers, redirect: 'follow', signal: ctrl.signal }); }
  finally { clearTimeout(t); }
};
app.get('/api/img', async (req, res) => {
  const u = req.query.url;
  if (!u || !/^https?:\/\//i.test(u)) return res.status(400).end();
  const origin = (() => { try { return new URL(u).origin; } catch { return ''; } })();
  const tries = [
    { 'User-Agent': 'Mozilla/5.0', Referer: origin + '/', Accept: 'image/*,*/*' },
    { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*,*/*' }, // 部分站点带 Referer 反而被拒
  ];
  for (const headers of tries) {
    try {
      const r = await imgFetch(u, headers);
      if (!r.ok) continue;
      res.set('Content-Type', r.headers.get('content-type') || 'image/jpeg');
      res.set('Cache-Control', 'public, max-age=86400');
      return res.end(Buffer.from(await r.arrayBuffer()));
    } catch { /* 试下一种 */ }
  }
  res.status(502).end();
});

// ── 健康检查 ──
app.get('/api/health', (req, res) => res.json({ ok: true, llm: HAS_LLM ? 'on' : 'heuristic', model: ENV.OPENAI_MODEL }));

// ── 解析公告 → 规格卡 ──
app.post('/api/parse', async (req, res) => {
  const { text = '', url = '' } = req.body || {};
  if (!text.trim()) return res.status(400).json({ error: '缺少公告文本' });
  try { res.json(await parseContest({ text, url })); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// ── 比赛 CRUD ──
app.get('/api/contests', (req, res) => {
  const rows = db.prepare('SELECT * FROM contests ORDER BY datetime(deadline) ASC, id DESC').all();
  res.json(rows.map(rowContest));
});
app.get('/api/contests/:id', (req, res) => {
  const r = db.prepare('SELECT * FROM contests WHERE id=?').get(req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(rowContest(r));
});
app.post('/api/contests', (req, res) => {
  const c = req.body || {};
  res.json(rowContest(insertContest({ ...c, source_url: c.source_url || c.url || null })));
});
app.delete('/api/contests/:id', (req, res) => {
  db.prepare('DELETE FROM contests WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
// 补全/修正比赛字段（官网链接、主办方、奖金等）——插件或手动均可调用
app.patch('/api/contests/:id', (req, res) => {
  const r = db.prepare('SELECT * FROM contests WHERE id=?').get(req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  const b = req.body || {};
  const spec = { ...(j(r.spec) || {}) };
  if (b.awards !== undefined) spec.awards = b.awards;
  if (b.entry_fee !== undefined) spec.entry_fee = b.entry_fee;
  db.prepare(`UPDATE contests SET official_url=COALESCE(@official_url,official_url),
    organizer=COALESCE(@organizer,organizer), spec=@spec,
    tracks=COALESCE(@tracks,tracks), ai_tags=COALESCE(@ai_tags,ai_tags) WHERE id=@id`).run({
    id: req.params.id,
    official_url: b.official_url ?? null,
    organizer: b.organizer ?? null,
    spec: s(spec),
    tracks: b.tracks !== undefined ? s(b.tracks) : null,
    ai_tags: b.ai_tags !== undefined ? s(b.ai_tags) : null,
  });
  res.json(rowContest(db.prepare('SELECT * FROM contests WHERE id=?').get(req.params.id)));
});

// 赛事封面兜底：浏览器已直接加载真实海报，这里只快速返回生成的设计封面（不做网络抓取，秒回）
app.get('/api/contests/:id/cover', async (req, res) => {
  const c = rowContest(db.prepare('SELECT * FROM contests WHERE id=?').get(req.params.id));
  if (!c) return res.status(404).end();
  try {
    const fp = await genCover(c);
    res.set('Cache-Control', 'public, max-age=86400');
    res.set('Content-Type', 'image/png');
    res.end(fs.readFileSync(fp));
  } catch { res.status(500).end(); }
});

// 为没有图片的赛事补图：抓 官网/来源页 的 og:image / 正文图
app.post('/api/contests/enrich-images', async (req, res) => {
  const rows = db.prepare("SELECT * FROM contests WHERE status='open'").all().map(rowContest)
    .filter((c) => (!c.images || !c.images.length) && (c.official_url || c.source_url)).slice(0, 40);
  const upd = db.prepare('UPDATE contests SET images=? WHERE id=?');
  let filled = 0;
  for (const c of rows) {
    try {
      const item = await crawlUrl(c.official_url || c.source_url);
      if (item && item.images && item.images.length) { upd.run(s(item.images), c.id); filled++; }
    } catch { /* skip */ }
  }
  res.json({ scanned: rows.length, filled });
});

// 从官网精确识别赛道（抓官网正文解析赛道列表，返回供用户确认）
app.post('/api/contests/:id/refine-tracks', async (req, res) => {
  const c = rowContest(db.prepare('SELECT * FROM contests WHERE id=?').get(req.params.id));
  if (!c) return res.status(404).json({ error: 'not found' });
  try { res.json(await refineTracks(c)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// ── 一步式收赛：解析 + 入库（插件主要用这个）──
// 有 text 用 text 解析；只给 url（公众号/小红书文章等）则服务器抓取该页
app.post('/api/collect', async (req, res) => {
  const { text = '', url = '' } = req.body || {};
  try {
    if (!text.trim() && url) {
      const item = await crawlUrl(url);
      if (!item) return res.status(422).json({ error: '无法抓取该链接（可能需登录或动态渲染，建议在该页用插件收录）' });
      const dup = db.prepare('SELECT id FROM contests WHERE source_url=?').get(url);
      const saved = dup ? db.prepare('SELECT * FROM contests WHERE id=?').get(dup.id) : insertContest({ ...item, added_by: req.user?.id });
      return res.json({ contest: rowContest(saved), engine: 'fetch', duplicate: !!dup });
    }
    const parsed = text.trim() ? await parseContest({ text, url }) : (req.body.contest || {});
    const saved = insertContest({
      title: parsed.title, organizer: parsed.organizer, category: parsed.category,
      source_url: url || null, official_url: parsed.official_url || parsed.spec?.submit_url || null,
      deadline: parsed.deadline, tracks: parsed.tracks, themes: parsed.themes, spec: parsed.spec,
      quality_tier: parsed.quality_tier, raw_text: text || null,
      description: parsed.description || (text ? text.slice(0, 200) : null),
      added_by: req.user?.id,
    });
    res.json({ contest: rowContest(saved), engine: parsed._engine || 'heuristic' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── 批量按链接收赛（粘贴一批公众号/官网/文章 URL）──
app.post('/api/collect-urls', async (req, res) => {
  const raw = (req.body && req.body.urls) || [];
  const urls = (Array.isArray(raw) ? raw : String(raw).split(/\s+/))
    .map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u)).slice(0, 40);
  if (!urls.length) return res.status(400).json({ error: '未提供有效链接' });
  const existsUrl = db.prepare('SELECT id FROM contests WHERE source_url=?');
  let inserted = 0, failed = 0, dup = 0;
  const detail = [];
  for (const url of urls) {
    try {
      if (existsUrl.get(url)) { dup++; detail.push({ url, status: 'duplicate' }); continue; }
      const item = await crawlUrl(url);
      if (!item) { failed++; detail.push({ url, status: 'failed' }); continue; }
      insertContest(item); inserted++; detail.push({ url, status: 'ok', title: item.title });
    } catch (e) { failed++; detail.push({ url, status: 'error', error: e.message }); }
  }
  res.json({ total: urls.length, inserted, duplicate: dup, failed, detail });
});

// ── 作品上传 ──
async function fileMeta(f) {
  const ext = f ? path.extname(f.originalname).slice(1).toLowerCase() : '';
  const kind = fileKind(ext);
  let meta = { width: null, height: null, dpi: null, format: null };
  if (f && kind === 'image') meta = await probeImage(f.path);
  return { ext, kind, meta };
}
const parseThemes = (v) => { try { return JSON.parse(v || '[]'); } catch { return (v || '').split(/[,，\s]+/).filter(Boolean); } };
const withFiles = (w) => ({ ...rowWork(w), files: db.prepare('SELECT * FROM work_files WHERE work_id=? ORDER BY id DESC').all(w.id) });
// 取作品并校验归属（管理员可看全部）；返回 null=不存在，'forbidden'=越权
const ownWork = (id, req) => {
  const w = db.prepare('SELECT * FROM works WHERE id=?').get(id);
  if (!w) return null;
  if (req.user?.role === 'admin' || w.user_id === req.user?.id) return w;
  return 'forbidden';
};
const guardWork = (w, res) => { if (!w) { res.status(404).json({ error: 'not found' }); return false; } if (w === 'forbidden') { res.status(403).json({ error: '无权访问该作品' }); return false; } return true; };

// 新建作品（含首个主文件）→ 存入作品库
app.post('/api/works', requireAuth, upload.single('file'), async (req, res) => {
  const f = req.file;
  const { ext, kind, meta } = await fileMeta(f);
  const info = db.prepare(`INSERT INTO works (title,file_path,format,kind,width,height,dpi,size_mb,themes,category,version,updated_at,user_id)
    VALUES (@title,@file_path,@format,@kind,@width,@height,@dpi,@size_mb,@themes,@category,1,datetime('now'),@user_id)`).run({
    title: req.body.title || (f ? f.originalname.replace(/\.[^.]+$/, '') : '未命名作品'),
    file_path: f ? f.filename : null,
    format: (meta.format || ext || '').toUpperCase() || null, kind,
    width: meta.width, height: meta.height, dpi: meta.dpi,
    size_mb: f ? +(f.size / 1024 / 1024).toFixed(2) : null,
    themes: s(parseThemes(req.body.themes)),
    category: req.body.category || inferWorkCategory(req.body.title || (f ? f.originalname : ''), kind),
    user_id: req.user.id,
  });
  const wid = info.lastInsertRowid;
  if (f) db.prepare(`INSERT INTO work_files (work_id,role,file_path,original_name,format,kind,width,height,dpi,size_mb,version)
    VALUES (?,?,?,?,?,?,?,?,?,?,1)`).run(wid, 'main', f.filename, f.originalname, (meta.format || ext || '').toUpperCase(), kind, meta.width, meta.height, meta.dpi, +(f.size / 1024 / 1024).toFixed(2));
  res.json(withFiles(db.prepare('SELECT * FROM works WHERE id=?').get(wid)));
});

// 作品库列表（只看自己的）
app.get('/api/works', requireAuth, (req, res) => {
  res.json(db.prepare('SELECT * FROM works WHERE user_id=? ORDER BY datetime(updated_at) DESC, id DESC').all(req.user.id).map(withFiles));
});
app.get('/api/works/:id', requireAuth, (req, res) => {
  const w = ownWork(req.params.id, req); if (!guardWork(w, res)) return;
  res.json(withFiles(w));
});

// 编辑作品信息（标题/分类/主题标签）
app.patch('/api/works/:id', requireAuth, (req, res) => {
  const w = ownWork(req.params.id, req); if (!guardWork(w, res)) return;
  const b = req.body || {};
  db.prepare(`UPDATE works SET title=COALESCE(@title,title), category=COALESCE(@category,category),
    themes=COALESCE(@themes,themes), description=COALESCE(@description,description), updated_at=datetime('now') WHERE id=@id`).run({
    id: req.params.id, title: b.title ?? null, category: b.category ?? null,
    themes: b.themes !== undefined ? s(b.themes) : null,
    description: b.description ?? null,
  });
  res.json(withFiles(db.prepare('SELECT * FROM works WHERE id=?').get(req.params.id)));
});

// AI 生成作品说明（返回文本，前端可编辑后保存）
app.post('/api/works/:id/describe', requireAuth, async (req, res) => {
  const w = ownWork(req.params.id, req); if (!guardWork(w, res)) return;
  const description = await generateWorkDescription(rowWork(w));
  res.json({ description, engine: HAS_LLM ? 'llm' : 'heuristic' });
});

const profileData = (uid) => j((db.prepare('SELECT data FROM user_profiles WHERE user_id=?').get(uid) || {}).data) || {};
const workImagePath = (w) => (w && w.file_path && w.kind === 'image') ? path.join(uploadDir, w.file_path) : null;
const authorNameOf = (uid) => { const p = profileData(uid); const f = p.fields || []; return (f.find((x) => /姓名|name/i.test(x.label)) || {}).value || p.team_name || '作者'; };

// ── 素材生成：作品展板 / 汇报PPT / 成员介绍 ──
app.post('/api/works/:id/board', requireAuth, async (req, res) => {
  const w0 = ownWork(req.params.id, req); if (!guardWork(w0, res)) return;
  const w = rowWork(w0);
  try {
    const r = await genBoard({ work: w, imagePath: workImagePath(w), authorName: authorNameOf(req.user.id) });
    res.json({ url: `/files/generated/${r.filename}`, filename: r.filename });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/works/:id/deck', requireAuth, async (req, res) => {
  const w0 = ownWork(req.params.id, req); if (!guardWork(w0, res)) return;
  const w = rowWork(w0);
  try {
    const r = await genDeck({ work: w, imagePath: workImagePath(w), profile: profileData(req.user.id) });
    res.json({ url: `/files/generated/${r.filename}`, filename: r.filename });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/generate/members', requireAuth, async (req, res) => {
  res.json({ text: await genMembersIntro(profileData(req.user.id)) });
});

// ── 格式工具箱：转换 / 压缩 ──
app.get('/api/tools/capabilities', async (req, res) => res.json(await capabilities()));
app.post('/api/tools/convert', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: '缺少文件' });
  try {
    const r = await convert({ inPath: req.file.path, baseName: req.file.originalname.replace(/\.[^.]+$/, ''), op: req.body.op, quality: Number(req.body.quality) || 80 });
    if (!r.ok) return res.status(422).json(r);
    res.json({ ...r, url: `/files/generated/${r.filename}` });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// 给作品加文件：role=version（迭代新版，成为新主文件）| supplement（补充材料）
app.post('/api/works/:id/files', requireAuth, upload.single('file'), async (req, res) => {
  const w = ownWork(req.params.id, req); if (!guardWork(w, res)) return;
  const f = req.file;
  if (!f) return res.status(400).json({ error: '缺少文件' });
  const role = req.body.role === 'supplement' ? 'supplement' : 'version';
  const { ext, kind, meta } = await fileMeta(f);
  const fmt = (meta.format || ext || '').toUpperCase();
  const nextVer = role === 'version' ? (w.version || 1) + 1 : (w.version || 1);
  db.prepare(`INSERT INTO work_files (work_id,role,file_path,original_name,format,kind,width,height,dpi,size_mb,version,note)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(w.id, role, f.filename, f.originalname, fmt, kind, meta.width, meta.height, meta.dpi, +(f.size / 1024 / 1024).toFixed(2), nextVer, req.body.note || null);
  // 迭代新版：更新作品主文件指针 + 版本号
  if (role === 'version') {
    db.prepare(`UPDATE works SET file_path=@fp,format=@fmt,kind=@kind,width=@w,height=@h,dpi=@dpi,size_mb=@mb,version=@v,updated_at=datetime('now') WHERE id=@id`).run({
      id: w.id, fp: f.filename, fmt, kind, w: meta.width, h: meta.height, dpi: meta.dpi, mb: +(f.size / 1024 / 1024).toFixed(2), v: nextVer,
    });
  } else {
    db.prepare("UPDATE works SET updated_at=datetime('now') WHERE id=?").run(w.id);
  }
  res.json(withFiles(db.prepare('SELECT * FROM works WHERE id=?').get(w.id)));
});

app.delete('/api/works/:id', requireAuth, (req, res) => {
  const w = ownWork(req.params.id, req); if (!guardWork(w, res)) return;
  db.prepare('DELETE FROM work_files WHERE work_id=?').run(req.params.id);
  db.prepare('DELETE FROM works WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
app.delete('/api/works/:id/files/:fid', requireAuth, (req, res) => {
  const w = ownWork(req.params.id, req); if (!guardWork(w, res)) return;
  db.prepare('DELETE FROM work_files WHERE id=? AND work_id=?').run(req.params.fid, req.params.id);
  res.json(withFiles(db.prepare('SELECT * FROM works WHERE id=?').get(req.params.id)));
});

// ── 匹配预览（不落库）：算出合适的比赛 + 建议是否勾选，交用户手动确认 ──
app.post('/api/works/:id/automatch', requireAuth, async (req, res) => {
  const w0 = ownWork(req.params.id, req); if (!guardWork(w0, res)) return;
  const work = rowWork(w0);
  const contests = db.prepare("SELECT * FROM contests WHERE status='open'").all().map(rowContest);

  const results = [];
  for (const c of contests) {
    const m = scoreMatch(work, c);
    if (m.score < THRESHOLD.SUGGEST) continue;
    let reasons = m.reasons.concat(m.confirmReasons.map((r) => '⚠ ' + r));
    reasons = await explainMatch({ work, contest: c, score: m.score, reasons });
    const autoOK = m.score >= THRESHOLD.AUTO && !m.needsConfirm;
    results.push({
      contest_id: c.id, contest: c, score: m.score, reasons,
      needsConfirm: m.needsConfirm, adaptable: m.adaptable,
      matched: m.matched, fee: m.fee,
      suggestion: autoOK ? 'auto' : 'confirm',   // auto=建议默认勾选；confirm=需你确认
      preselect: autoOK,
    });
  }
  results.sort((a, b) => b.score - a.score);
  res.json({ work, total: results.length, recommended: results.filter((r) => r.preselect).length, results });
});

// ── 手动确认后，真正投递所选比赛（适配格式 + 生成投递记录）──
app.post('/api/works/:id/submit', requireAuth, async (req, res) => {
  const w0 = ownWork(req.params.id, req); if (!guardWork(w0, res)) return;
  const work = rowWork(w0);
  const ids = (req.body && req.body.contest_ids) || [];
  if (!ids.length) return res.status(400).json({ error: '未选择任何比赛' });

  const profile = profileData(req.user.id);
  const created = [];
  for (const cid of ids) {
    const c = rowContest(db.prepare('SELECT * FROM contests WHERE id=?').get(cid));
    if (!c) continue;
    const m = scoreMatch(work, c);
    let reasons = m.reasons.concat(m.confirmReasons.map((r) => '⚠ ' + r));
    // 为该比赛构建"投递包"：适配主文件 + 所需材料，按规格命名打包
    let pkg = { zip: null, adapted: null, adaptNote: '', items: [] };
    try { pkg = await buildPackage({ work, contest: c, profile, workPath: work.file_path ? path.join(uploadDir, work.file_path) : null }); }
    catch (e) { pkg.adaptNote = '打包失败：' + e.message; }
    const notes = [pkg.adaptNote, pkg.items.length ? '投递包含：' + pkg.items.join('、') : ''].filter(Boolean).join(' · ');
    // 仍有版权/报名费/无法自动适配等 → 落「待确认」，其余「已投递」
    const status = (!m.needsConfirm && (pkg.adapted || !work.file_path)) ? 'submitted' : 'pending_confirm';
    const info = db.prepare(`INSERT INTO submissions (work_id,contest_id,status,match_score,reasons,adapted_path,package_path,notes,user_id)
      VALUES (@work_id,@contest_id,@status,@match_score,@reasons,@adapted_path,@package_path,@notes,@user_id)`).run({
      work_id: work.id, contest_id: c.id, status, match_score: m.score, reasons: s(reasons), adapted_path: pkg.adapted, package_path: pkg.zip, notes, user_id: req.user.id,
    });
    created.push({ submission_id: info.lastInsertRowid, contest: c, status, adapted: pkg.adapted, package: pkg.zip, items: pkg.items, notes });
  }
  const submitted = created.filter((x) => x.status === 'submitted').length;
  res.json({ created: created.length, submitted, pending: created.length - submitted, results: created });
});

// ── 投递列表 / 看板（只看自己的）──
app.get('/api/submissions', requireAuth, (req, res) => {
  const rows = db.prepare(`SELECT s.*, c.title AS contest_title, c.deadline AS deadline, w.title AS work_title
    FROM submissions s LEFT JOIN contests c ON c.id=s.contest_id LEFT JOIN works w ON w.id=s.work_id
    WHERE s.user_id=? ORDER BY s.updated_at DESC, s.id DESC`).all(req.user.id);
  res.json(rows.map(rowSub));
});
const ownSub = (id, req) => { const x = db.prepare('SELECT * FROM submissions WHERE id=?').get(id); if (!x) return null; return (req.user?.role === 'admin' || x.user_id === req.user?.id) ? x : 'forbidden'; };
app.patch('/api/submissions/:id', requireAuth, (req, res) => {
  const sub = ownSub(req.params.id, req); if (!sub) return res.status(404).json({ error: 'not found' }); if (sub === 'forbidden') return res.status(403).json({ error: '无权' });
  const { status, result, notes } = req.body || {};
  db.prepare(`UPDATE submissions SET status=COALESCE(@status,status), result=COALESCE(@result,result),
    notes=COALESCE(@notes,notes), updated_at=datetime('now') WHERE id=@id`)
    .run({ id: req.params.id, status: status ?? null, result: result ?? null, notes: notes ?? null });
  res.json(rowSub(db.prepare('SELECT * FROM submissions WHERE id=?').get(req.params.id)));
});

// 确认投递（待确认 → 已投递）
app.post('/api/submissions/:id/confirm', requireAuth, (req, res) => {
  const sub = ownSub(req.params.id, req); if (!sub) return res.status(404).json({ error: 'not found' }); if (sub === 'forbidden') return res.status(403).json({ error: '无权' });
  db.prepare("UPDATE submissions SET status='submitted', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

// ── 截止提醒 ──
app.get('/api/reminders', (req, res) => {
  const rows = db.prepare("SELECT * FROM contests WHERE status='open' AND deadline IS NOT NULL ORDER BY datetime(deadline) ASC").all().map(rowContest);
  const now = Date.now();
  res.json(rows.map((c) => ({ ...c, days_left: Math.ceil((new Date(c.deadline) - now) / 86400000) }))
    .filter((c) => c.days_left >= -1));
});

// ── 个人档案（每个用户独立，用于自动填表）──
app.get('/api/profile', requireAuth, (req, res) => res.json(profileData(req.user.id)));
app.put('/api/profile', requireAuth, (req, res) => {
  db.prepare('INSERT INTO user_profiles (user_id,data) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data').run(req.user.id, s(req.body || {}));
  res.json(req.body || {});
});

// 提供给插件做表单预填的数据（当前用户档案 + 最近一次适配文件）
app.get('/api/prefill', requireAuth, (req, res) => {
  const profile = profileData(req.user.id);
  const lastSub = db.prepare(`SELECT s.*, w.title AS work_title FROM submissions s LEFT JOIN works w ON w.id=s.work_id
    WHERE s.user_id=? AND s.adapted_path IS NOT NULL ORDER BY s.id DESC LIMIT 1`).get(req.user.id);
  res.json({
    profile,
    work_title: lastSub?.work_title || profile.default_work_title || '',
    adapted_file: lastSub?.adapted_path ? `/files/adapted/${lastSub.adapted_path}` : null,
  });
});

// ── 灌入真实赛事目录（按 title 去重，可重复调用）──
app.post('/api/seed', (req, res) => {
  const exists = db.prepare('SELECT id FROM contests WHERE title=?');
  let inserted = 0;
  const tx = db.transaction(() => {
    for (const c of REAL_CONTESTS) {
      if (exists.get(c.title)) continue;
      // 精选目录里 source_url 本就是官网
      insertContest({ ...c, official_url: c.source_url || c.spec?.submit_url || null, raw_text: c.description || null });
      inserted++;
    }
  });
  tx();
  res.json({ ok: true, inserted, total_catalog: REAL_CONTESTS.length });
});

// ── AI 投递助手：按自然语言需求推荐比赛 ──
app.post('/api/assistant', (req, res) => {
  const { message = '', contest_id } = req.body || {};
  if (!message.trim()) return res.status(400).json({ error: '请输入需求' });
  // 针对某个赛事提问 → 赛事问答；否则 → 全库推荐
  if (contest_id) {
    const c = db.prepare('SELECT * FROM contests WHERE id=?').get(contest_id);
    if (c) return res.json(answerContest(message, rowContest(c)));
  }
  const contests = db.prepare("SELECT * FROM contests WHERE status='open'").all().map(rowContest);
  res.json(recommend(message, contests));
});

// ── 页面问答：对"当前网页"内容提问（插件在任意赛事页用）──
app.post('/api/assistant/page', async (req, res) => {
  const { message = '', text = '', url = '' } = req.body || {};
  if (!message.trim()) return res.status(400).json({ error: '请输入问题' });
  if (!text.trim() || text.length < 40) return res.status(422).json({ error: '页面内容太少，无法解析' });
  try {
    const parsed = await parseContest({ text, url });
    const officialTracks = extractTracksFromText(text);
    const contestLike = {
      title: parsed.title, organizer: parsed.organizer, deadline: parsed.deadline,
      tracks: officialTracks.length ? officialTracks : (parsed.tracks || []), ai_tags: parsed.ai_tags || [], spec: parsed.spec || {},
      official_url: parsed.official_url || parsed.spec?.submit_url || url, source_url: url,
      raw_text: text, prestige_label: null,
    };
    const ans = answerContest(message, contestLike);
    res.json({ ...ans, title: parsed.title });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── 赛事源：列出已配置渠道 ──
app.get('/api/sources', (req, res) => res.json(SOURCES.map((s) => ({ id: s.id, name: s.name, home: s.home }))));

// ── 赛事源：抓取并入库（真实爬取聚合站全部赛事）──
app.post('/api/sources/crawl', async (req, res) => {
  const { source: sid, limit = 30 } = req.body || {};
  const targets = sid ? SOURCES.filter((s) => s.id === sid) : SOURCES;
  if (!targets.length) return res.status(400).json({ error: '未知赛事源' });

  const existsUrl = db.prepare('SELECT id FROM contests WHERE source_url=?');

  let scanned = 0, inserted = 0;
  const bySource = [];
  for (const src of targets) {
    let items = [];
    try { items = await crawlSource(src, { limit, useLLM: HAS_LLM }); }
    catch (e) { bySource.push({ source: src.name, error: e.message }); continue; }
    scanned += items.length;
    let added = 0;
    const tx = db.transaction(() => {
      for (const c of items) {
        if (c.source_url && existsUrl.get(c.source_url)) continue;
        insertContest(c);
        added++;
      }
    });
    tx();
    inserted += added;
    bySource.push({ source: src.name, scanned: items.length, inserted: added });
  }
  res.json({ ok: true, scanned, inserted, bySource });
});

// 单个比赛详情（含完整公告原文）——卡片点击的详情页数据源
app.get('/api/contests/:id/detail', (req, res) => {
  const r = db.prepare('SELECT * FROM contests WHERE id=?').get(req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(rowContest(r));
});

// ── 按关键词查找投递渠道（官网/报名页 + 联系方式）──
app.post('/api/contests/:id/resolve-channel', async (req, res) => {
  const c = rowContest(db.prepare('SELECT * FROM contests WHERE id=?').get(req.params.id));
  if (!c) return res.status(404).json({ error: 'not found' });
  const q = `${c.title} ${c.organizer || ''} 官网 报名`.trim();
  let r = { engine: 'none', candidates: [] };
  try { r = await searchChannel(q); } catch (e) { /* 搜索失败返回空 */ }
  res.json({
    query: q, engine: r.engine, candidates: r.candidates,
    contact: (c.spec && c.spec.contact) || null,
    // 服务器搜索被限流时，用户可在自己浏览器里打开这个链接搜索
    search_url: 'https://www.bing.com/search?q=' + encodeURIComponent(q),
  });
});

// ── 清空所有比赛与投递（回到干净状态）──
app.post('/api/reset', (req, res) => {
  db.exec('DELETE FROM submissions; DELETE FROM contests;');
  res.json({ ok: true });
});

// ── 旧的示例数据接口（已停用，保留占位）──
app.post('/api/seed-demo', (req, res) => {
  const samples = [
    // ── 设计 ──
    { title: 'XX 文创设计大赛 2026', category: '设计', organizer: 'XX 文化创意协会', deadline: addDays(28), tracks: ['视觉传达', '文创'], themes: ['城市', '文创', '在地'], spec: { format: 'JPG', size: 'A2 竖版', dpi: 300, max_size_mb: 10, naming: '姓名_作品名_赛道', copyright: '需原创·保留署名', awards: '金奖 ¥20000 + 证书', submit_url: 'https://designcomp.example.org/submit' }, quality_tier: 'A' },
    { title: '青年视觉双年展', category: '设计', organizer: '青年设计联盟', deadline: addDays(40), tracks: ['海报', '品牌'], themes: ['青年', '视觉', '实验'], spec: { format: 'PDF', size: 'A2', dpi: 300, max_size_mb: 30, copyright: '需原创', awards: '展览收录 + 画册' }, quality_tier: 'B' },
    { title: '新锐海报奖', category: '设计', organizer: '海报研究所', deadline: addDays(15), tracks: ['海报', '视觉传达', '字体'], themes: ['实验', '字体'], spec: { format: 'JPG', size: 'A1', dpi: 300, max_size_mb: 15, awards: '现金 + 巡展' }, quality_tier: 'A' },
    // ── AI 影像 / AIGC ──
    { title: '全球 AIGC 视觉艺术大赛', category: 'AI影像', organizer: 'AIGC 创作社区', deadline: addDays(22), tracks: ['AIGC', '文生图', 'AI绘画'], themes: ['生成式', '概念艺术', '未来'], spec: { format: 'PNG', size: '2048×2048 起', dpi: null, max_size_mb: 25, naming: '昵称_作品名', copyright: '需提供提示词与生成参数', awards: '冠军 $5000 + 算力', submit_url: 'https://aigc.example.org/submit' }, quality_tier: 'A' },
    { title: 'Stable Diffusion 创作挑战赛', category: 'AI影像', organizer: '开源模型社区', deadline: addDays(9), tracks: ['AIGC', 'Stable Diffusion'], themes: ['开源', '工作流', 'ControlNet'], spec: { format: 'PNG', size: '1024×1024 起', max_size_mb: 20, copyright: '需附 workflow', awards: '社区徽章 + 周边' }, quality_tier: 'B' },
    // ── AI 视频 / 短片 ──
    { title: 'AI 短片电影节', category: 'AI视频', organizer: '未来影像实验室', deadline: addDays(33), tracks: ['AI短片', '文生视频'], themes: ['叙事', '实验影像'], spec: { format: 'MP4 ≤1080p', size: '时长 1-5 分钟', max_size_mb: 500, copyright: '需原创·标注AI工具', awards: '最佳影片 ¥30000', submit_url: 'https://aifilm.example.org' }, quality_tier: 'A' },
    // ── 代码 / 算法 ──
    { title: '天池全球算法大赛 · 多模态检索', category: '代码算法', organizer: '云算法平台', deadline: addDays(45), tracks: ['算法', '机器学习', '计算机视觉'], themes: ['多模态', '检索', '排行榜'], spec: { format: '代码仓库 + 模型权重', size: 'Docker 镜像提交', copyright: '需提交可复现代码', awards: '一等奖 ¥100000 + offer', submit_url: 'https://tianchi.example.org' }, quality_tier: 'A' },
    { title: 'Kaggle 风格数据科学竞赛', category: '代码算法', organizer: 'DataHub', deadline: addDays(60), tracks: ['数据科学', '数据挖掘'], themes: ['表格', '预测', 'Leaderboard'], spec: { format: 'CSV 提交 + Notebook', copyright: '公开 Notebook', awards: '奖金池 $25000' }, quality_tier: 'B' },
    // ── 黑客松 ──
    { title: 'AI Agent 应用黑客松', category: '黑客松', organizer: '大模型开放平台', deadline: addDays(12), tracks: ['黑客松', '智能体', '全栈'], themes: ['Agent', 'LLM应用', '48小时'], spec: { format: 'Demo 视频 + 仓库链接 + PPT', size: '48 小时现场/线上', copyright: '团队署名', awards: '冠军 ¥80000 + 孵化', submit_url: 'https://hackathon.example.org' }, quality_tier: 'A' },
    { title: '智能硬件创客松', category: '黑客松', organizer: '硬件创新中心', deadline: addDays(20), tracks: ['黑客松', '智能硬件', '物联网'], themes: ['IoT', '原型', '创客'], spec: { format: '原型演示 + 技术文档', copyright: '需开源 BOM', awards: '最佳原型奖 ¥20000' }, quality_tier: 'B' },
    // ── 摄影影像 ──
    { title: '城市纪实摄影征集', category: '摄影影像', organizer: '影像档案馆', deadline: addDays(18), tracks: ['摄影', '纪录片'], themes: ['城市', '纪实', '人文'], spec: { format: 'JPG', size: '长边 ≥3000px', dpi: 300, max_size_mb: 15, copyright: '需原创·保留版权', awards: '收藏 + 画册' }, quality_tier: 'B' },
    // ── 产品创新 / 创意 ──
    { title: '大学生创新创业大赛', category: '产品创新', organizer: '高校创业联盟', deadline: addDays(50), tracks: ['创新创业', '商业计划', '产品设计'], themes: ['创业', '商业模式'], spec: { format: 'PDF 商业计划书 + 路演 PPT', max_size_mb: 50, awards: '金奖 + 投融对接', submit_url: 'https://startup.example.org' }, quality_tier: 'A' },
    { title: '青年创意广告节', category: '创意广告', organizer: '广告人协会', deadline: addDays(26), tracks: ['创意', '广告', '文案'], themes: ['品牌', 'campaign'], spec: { format: '视频/平面/图文皆可', max_size_mb: 200, awards: '金狮奖 + 实习' }, quality_tier: 'B' },
  ];
  const ins = db.prepare(`INSERT INTO contests (title,organizer,category,source_url,deadline,tracks,themes,spec,quality_tier,status)
    VALUES (@title,@organizer,@category,@source_url,@deadline,@tracks,@themes,@spec,@quality_tier,'open')`);
  const tx = db.transaction(() => samples.forEach((c) => ins.run({
    title: c.title, organizer: c.organizer, category: c.category, source_url: c.spec.submit_url || null, deadline: c.deadline,
    tracks: s(c.tracks), themes: s(c.themes), spec: s(c.spec), quality_tier: c.quality_tier,
  })));
  tx();
  res.json({ ok: true, inserted: samples.length });
});
function addDays(n) { const d = new Date(Date.now() + n * 86400000); return d.toISOString().slice(0, 10); }

// ── 管理后台（仅管理员）：掌握全部用户/作品/投递/赛事 ──
app.get('/api/admin/overview', requireAuth, requireAdmin, (req, res) => {
  const n = (q) => db.prepare(q).get().n;
  res.json({
    users: n('SELECT COUNT(*) n FROM users'),
    works: n('SELECT COUNT(*) n FROM works'),
    submissions: n('SELECT COUNT(*) n FROM submissions'),
    contests: n('SELECT COUNT(*) n FROM contests'),
    submitted: n("SELECT COUNT(*) n FROM submissions WHERE status='submitted'"),
  });
});
app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  const rows = db.prepare(`SELECT u.id,u.username,u.email,u.role,u.created_at,
    (SELECT COUNT(*) FROM works w WHERE w.user_id=u.id) AS works,
    (SELECT COUNT(*) FROM submissions s WHERE s.user_id=u.id) AS submissions,
    (SELECT COUNT(*) FROM contests c WHERE c.added_by=u.id) AS collected
    FROM users u ORDER BY u.id`).all();
  res.json(rows.map((u) => ({ ...u, profile: profileData(u.id) })));
});
app.get('/api/admin/users/:id/works', requireAuth, requireAdmin, (req, res) => {
  res.json(db.prepare('SELECT * FROM works WHERE user_id=? ORDER BY id DESC').all(req.params.id).map(withFiles));
});
app.get('/api/admin/submissions', requireAuth, requireAdmin, (req, res) => {
  res.json(db.prepare(`SELECT s.*, u.username, c.title AS contest_title, w.title AS work_title
    FROM submissions s LEFT JOIN users u ON u.id=s.user_id LEFT JOIN contests c ON c.id=s.contest_id LEFT JOIN works w ON w.id=s.work_id
    ORDER BY s.id DESC`).all().map(rowSub));
});
app.get('/api/admin/contests', requireAuth, requireAdmin, (req, res) => {
  res.json(db.prepare(`SELECT c.id,c.title,c.category,c.deadline,c.added_by,u.username AS added_by_name,c.created_at
    FROM contests c LEFT JOIN users u ON u.id=c.added_by ORDER BY c.id DESC`).all());
});

// ── 生产：同一服务同时托管前端构建产物（让整站只占一个 URL，便于分享）──
const webDist = path.join(__dirname, '..', '..', 'web', 'dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/files')) return next();
    res.sendFile(path.join(webDist, 'index.html'));
  });
}

app.listen(ENV.PORT, '0.0.0.0', () => {
  console.log(`\n  投稿管家 SubmitFlow · → http://localhost:${ENV.PORT}`);
  console.log(`  前端构建: ${fs.existsSync(webDist) ? '已托管（整站同端口）' : '未构建（请 cd web && npm run build）'}`);
  console.log(`  AI 引擎: ${HAS_LLM ? `LLM (${ENV.OPENAI_MODEL})` : '启发式规则（未配置 API key）'}\n`);
});
