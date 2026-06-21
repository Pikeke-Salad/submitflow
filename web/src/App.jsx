import React, { useEffect, useState, useRef } from 'react';
import { api, tokenStore } from './api.js';

// 主菜单：按「投递流程 → 进度跟踪 → 设置」分层
const NAV = [
  { group: '投递工作台', items: [
    ['discover', '发现比赛', '🔍'],
    ['works', '作品库', '🎨'],
    ['upload', '一键自动投递', '🚀'],
  ] },
  { group: '进度跟踪', items: [
    ['calendar', '截止提醒', '⏰'],
    ['kanban', '投递看板', '📊'],
  ] },
  { group: '效率工具', items: [
    ['toolbox', '格式工具箱', '🧰'],
  ] },
  { group: '设置', items: [
    ['profile', '我的档案', '👤'],
  ] },
];

const FILLS = ['fill1', 'fill3', 'fill4', 'fill2', 'fill5'];
const KIND_ICON = { image: '🖼️', video: '🎬', audio: '🎵', web: '🌐', archive: '🗜️', vector: '✒️', doc: '📄', model3d: '🧊', other: '📦' };
const CAT_GRAD = { '设计': 'linear-gradient(135deg,#7d6fff,#6a5cff)', 'AI影像': 'linear-gradient(135deg,#ff7db0,#ff5d9e)', 'AI视频': 'linear-gradient(135deg,#ff7db0,#ff5d9e)', '代码算法': 'linear-gradient(135deg,#43e0d2,#26d6c8)', '黑客松': 'linear-gradient(135deg,#ffc36b,#ffb547)', '摄影影像': 'linear-gradient(135deg,#6db8ff,#4ea8ff)', '创意广告': 'linear-gradient(135deg,#ff8ec0,#ff5d9e)', '产品创新': 'linear-gradient(135deg,#ffc36b,#ffb547)' };
const workGrad = (cat) => CAT_GRAD[cat] || 'linear-gradient(135deg,#8b7bff,#5ce6da)';
const imgProxy = (url) => url ? `/api/img?url=${encodeURIComponent(url)}` : url; // 经后端代理，绕过防盗链
const isQR = (u) => /qr|erweima|ewm|二维码|gzh|gongzhonghao/i.test(u);
// 浏览器直连逐张加载；加载后按真实尺寸判定：小正方形=二维码则跳过，
// 只留够大的"主视觉海报"。单张失败先试代理，再换下一张；全失败才用生成封面
function PosterImg({ images = [], coverUrl, alt }) {
  const list = (images || []).filter((u) => !isQR(u));
  const [idx, setIdx] = useState(0);
  const [proxied, setProxied] = useState(false);
  const advance = () => { setProxied(false); setIdx((i) => i + 1); };
  const exhausted = idx >= list.length;
  const url = exhausted ? coverUrl : (proxied ? imgProxy(list[idx]) : list[idx]);
  const onLoad = exhausted ? undefined : (e) => {
    const w = e.target.naturalWidth, h = e.target.naturalHeight;
    if (!w || !h) return;
    const ratio = w / h;
    // 只跳过"明显的二维码/小图标"：小正方形，或极小图；其余都显示
    const isQRshape = (w < 460 && h < 460 && Math.abs(ratio - 1) < 0.16) || (w < 150 || h < 120);
    if (isQRshape) advance();
  };
  const onError = exhausted ? undefined : () => { if (!proxied) setProxied(true); else advance(); };
  // 双层：模糊铺底填满 + 完整海报居中（contain），既不裁切又无空白边
  return (
    <>
      <img className="pi-bg" src={url} aria-hidden="true" referrerPolicy="no-referrer" />
      <img className="pi-fg" src={url} alt={alt || ''} loading="lazy" referrerPolicy="no-referrer" onLoad={onLoad} onError={onError} />
    </>
  );
}
const STEPS = [
  ['读取作品规格', '尺寸 · dpi · 格式 · 主题'],
  ['在赛事库中匹配', '按赛道/主题/奖项/截止综合打分'],
  ['逐赛适配格式', '转格式 · 改尺寸 · 压缩 · 命名'],
  ['自动填写报名信息', '从个人档案带入'],
  ['提交并加入跟踪', '回执入看板 · DDL 进日历'],
];

// 需要登录才能用的页面
const AUTH_TABS = new Set(['works', 'kanban', 'profile', 'admin']);

export default function App() {
  const [tab, setTab] = useState('discover');
  const [pickWork, setPickWork] = useState(null);
  const [health, setHealth] = useState(null);
  const [toast, setToast] = useState('');
  const [user, setUser] = useState(undefined); // undefined=初始化中, null=游客
  const [authModal, setAuthModal] = useState(false); // 登录弹窗
  const toastT = useRef();
  const showToast = (m) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(''), 2800); };

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth({ ok: false }));
    if (tokenStore.get()) api.me().then((r) => setUser(r.user)).catch(() => setUser(null)); else setUser(null);
    const onLogout = () => { setUser(null); };
    window.addEventListener('sf-logout', onLogout);
    return () => window.removeEventListener('sf-logout', onLogout);
  }, []);

  const logout = () => { tokenStore.clear(); setUser(null); setTab('discover'); };
  const onAuthed = (u) => { setUser(u); setAuthModal(false); };

  // 切换 tab：需要登录的页面 → 弹登录框
  const goTab = (t) => {
    if (AUTH_TABS.has(t) && !user) { setAuthModal(true); return; }
    setTab(t);
  };

  // 加载中
  if (user === undefined) return <div className="bg-field"><span className="blob b1" /><span className="blob b2" /></div>;

  const nav = [...NAV, ...(user?.role === 'admin' ? [{ group: '管理', items: [['admin', '管理后台', '🛡️']] }] : [])];

  return (
    <>
      <div className="bg-field"><span className="blob b1" /><span className="blob b2" /><span className="blob b3" /><span className="blob b4" /></div>
      <div className="layout">
        <aside className="sidebar">
          <div className="brand"><span className="logo">🎯</span><span>投稿管家<br /><span className="accent">SubmitFlow</span></span></div>
          <div className="tagline">设计比赛投递自动化</div>

          {nav.map((grp) => (
            <div className="navgroup" key={grp.group}>
              <h6>{grp.group}</h6>
              {grp.items.map(([k, l, ico]) => (
                <button key={k} className={'navitem' + (k === 'upload' ? ' cta' : '') + (tab === k ? ' on' : '')} onClick={() => goTab(k)}>
                  <span className="ico">{ico}</span><span className="lbl">{l}</span>
                  {AUTH_TABS.has(k) && !user && <span style={{ fontSize: 10, opacity: 0.5, marginLeft: 4 }}>🔒</span>}
                </button>
              ))}
            </div>
          ))}

          <div className="footer">
            {user ? (
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>👤 {user.username}{user.role === 'admin' && <span className="tag" style={{ marginLeft: 5, fontSize: 10 }}>管理员</span>}</span>
                <span className="cap" style={{ cursor: 'pointer', color: 'var(--c1)' }} onClick={logout}>退出</span>
              </div>
            ) : (
              <button className="btn primary" style={{ width: '100%', marginBottom: 8 }} onClick={() => setAuthModal(true)}>登录 / 注册</button>
            )}
            {health && (
              <span className={'statuschip' + (health.llm === 'heuristic' ? ' warn' : '')}>
                {health.ok ? (health.llm === 'on' ? `AI 引擎：${health.model}` : 'AI：启发式规则') : '后端未连接'}
              </span>
            )}
          </div>
        </aside>

        <main className="main">
          {tab === 'discover' && <Discover showToast={showToast} go={goTab} />}
          {tab === 'works' && (user ? <Works showToast={showToast} go={goTab} onSubmit={(w) => { setPickWork(w); goTab('upload'); }} /> : <LoginPrompt onLogin={() => setAuthModal(true)} label="作品库" />)}
          {tab === 'upload' && <Upload showToast={showToast} go={goTab} pickWork={pickWork} clearPick={() => setPickWork(null)} user={user} onLoginRequired={() => setAuthModal(true)} />}
          {tab === 'calendar' && <Calendar />}
          {tab === 'kanban' && (user ? <Kanban showToast={showToast} /> : <LoginPrompt onLogin={() => setAuthModal(true)} label="投递看板" />)}
          {tab === 'toolbox' && <Toolbox showToast={showToast} />}
          {tab === 'profile' && (user ? <Profile showToast={showToast} /> : <LoginPrompt onLogin={() => setAuthModal(true)} label="个人档案" />)}
          {tab === 'admin' && user?.role === 'admin' && <Admin showToast={showToast} />}
        </main>
      </div>
      <AssistantFloat showToast={showToast} />
      <div className={'toast' + (toast ? ' show' : '')}>{toast}</div>

      {/* 登录弹窗 */}
      {authModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20 }} onClick={(e) => e.target === e.currentTarget && setAuthModal(false)}>
          <AuthPanel onAuthed={onAuthed} onClose={() => setAuthModal(false)} />
        </div>
      )}
    </>
  );
}

/* 未登录时的占位提示 */
function LoginPrompt({ onLogin, label }) {
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: 300 }}>
      <div className="card" style={{ padding: 36, textAlign: 'center', maxWidth: 340 }}>
        <div style={{ fontSize: 36, marginBottom: 12 }}>🔒</div>
        <h3 style={{ marginBottom: 8 }}>登录后使用{label}</h3>
        <p className="cap" style={{ marginBottom: 20 }}>登录或注册账号，即可保存作品、跟踪投递进度。</p>
        <button className="btn primary" style={{ width: '100%' }} onClick={onLogin}>登录 / 注册</button>
      </div>
    </div>
  );
}

/* ───────── 登录 / 注册面板（弹窗和独立页共用）───────── */
function AuthPanel({ onAuthed, onClose }) {
  const [mode, setMode] = useState('login');
  const [email, setE] = useState('');
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const switchMode = (m) => { setMode(m); setErr(''); };

  const submit = async () => {
    if (busy || !email || !password) return;
    setBusy(true); setErr('');
    try {
      const r = mode === 'login'
        ? await api.login(email, password)
        : await api.register(email, password, username);
      tokenStore.set(r.token); onAuthed(r.user);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="card" style={{ width: 400, maxWidth: '100%', padding: 30, position: 'relative' }}>
      {onClose && <button onClick={onClose} style={{ position: 'absolute', top: 14, right: 16, background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--fg2)' }}>✕</button>}
      <div className="brand" style={{ marginBottom: 4 }}><span className="logo">🎯</span> 投稿管家 <span className="accent">SubmitFlow</span></div>
      <p className="cap" style={{ marginBottom: 18 }}>设计比赛投递自动化 · {mode === 'login' ? '登录' : '注册'}</p>

      <div className="field"><label>邮箱</label><input type="email" value={email} onChange={(e) => setE(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="you@example.com" autoFocus /></div>
      {mode === 'register' && (
        <div className="field"><label>昵称（选填）</label><input value={username} onChange={(e) => setU(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="默认用邮箱前缀" /></div>
      )}
      <div className="field"><label>密码</label><input type="password" value={password} onChange={(e) => setP(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="4 位以上" /></div>

      {err && <div className="cap" style={{ color: 'var(--warn)', marginBottom: 10 }}>⚠ {err}</div>}
      <button className="btn primary" style={{ width: '100%' }} onClick={submit} disabled={busy || !email || !password}>
        {busy ? '请稍候…' : (mode === 'login' ? '登录' : '注册并进入')}
      </button>
      <div className="cap" style={{ textAlign: 'center', marginTop: 14 }}>
        {mode === 'login' ? '还没有账号？' : '已有账号？'}
        <span style={{ color: 'var(--c1)', cursor: 'pointer', marginLeft: 4 }} onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? '去注册' : '去登录'}
        </span>
      </div>
    </div>
  );
}

/* ───────── 管理后台（仅管理员）───────── */
function Admin({ showToast }) {
  const [ov, setOv] = useState(null);
  const [users, setUsers] = useState([]);
  const [subs, setSubs] = useState([]);
  const [view, setView] = useState('users');
  useEffect(() => {
    api.adminOverview().then(setOv).catch((e) => showToast(e.message));
    api.adminUsers().then(setUsers).catch(() => {});
    api.adminSubmissions().then(setSubs).catch(() => {});
  }, []);
  const stat = (label, v) => <div className="card" style={{ padding: 16, textAlign: 'center' }}><div className="kpi" style={{ fontSize: 30 }}>{v ?? '—'}</div><div className="cap" style={{ marginTop: 4 }}>{label}</div></div>;
  return (
    <>
      <span className="eyebrow">管理后台 · 仅你可见</span>
      <h1>后台数据总览</h1>
      <p className="lead" style={{ marginTop: 8, marginBottom: 16 }}>掌握全部用户账号、作品、投递记录与赛事收录情况。</p>
      <div className="grid g4" style={{ marginBottom: 18 }}>
        {stat('注册用户', ov?.users)}{stat('作品总数', ov?.works)}{stat('投递记录', ov?.submissions)}{stat('赛事收录', ov?.contests)}
      </div>
      <div className="row" style={{ gap: 6, marginBottom: 14 }}>
        {[['users', '用户'], ['subs', '投递记录']].map(([k, l]) => <button key={k} className={'btn sm ' + (view === k ? 'primary' : 'ghost')} onClick={() => setView(k)}>{l}</button>)}
      </div>
      {view === 'users' && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="cmp">
            <thead><tr><th>ID</th><th>昵称</th><th>邮箱</th><th>角色</th><th>作品</th><th>投递</th><th>收录赛事</th><th>姓名/联系(档案)</th><th>注册时间</th></tr></thead>
            <tbody>{users.map((u) => {
              const f = u.profile?.fields || [];
              const nm = (f.find((x) => /姓名|name/i.test(x.label)) || {}).value;
              const ph = (f.find((x) => /电话|手机|phone/i.test(x.label)) || {}).value;
              return <tr key={u.id}><td>{u.id}</td><td><b>{u.username}</b></td><td className="cap">{u.email || '—'}</td><td>{u.role === 'admin' ? '管理员' : '用户'}</td><td>{u.works}</td><td>{u.submissions}</td><td>{u.collected}</td><td>{[nm, ph].filter(Boolean).join(' / ') || '—'}</td><td className="cap">{(u.created_at || '').slice(0, 10)}</td></tr>;
            })}</tbody>
          </table>
        </div>
      )}
      {view === 'subs' && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="cmp">
            <thead><tr><th>用户</th><th>作品</th><th>投递比赛</th><th>匹配</th><th>状态</th></tr></thead>
            <tbody>{subs.map((s) => <tr key={s.id}><td><b>{s.username || '—'}</b></td><td>{s.work_title}</td><td>{s.contest_title}</td><td>{s.match_score}%</td><td>{s.status}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

function prestigeBadge(c) {
  const p = c.prestige || 0;
  const tier = c.prestige_label || (p >= 80 ? 'S 顶级' : p >= 64 ? 'A 高' : p >= 46 ? 'B 中' : 'C 一般');
  const color = p >= 80 ? '#7c3aed' : p >= 64 ? '#0fa89c' : p >= 46 ? '#c98415' : '#8b8f99';
  const bg = p >= 80 ? 'rgba(124,58,237,.12)' : p >= 64 ? 'rgba(38,214,200,.16)' : p >= 46 ? 'rgba(255,181,71,.18)' : 'rgba(139,143,153,.14)';
  return <span className="pill" style={{ background: bg, color }} title={`含金量评分 ${p}/100`}>★ 含金量 {tier}</span>;
}
function feeChip(spec = {}) {
  const f = spec.entry_fee;
  if (!f) return null;
  const free = /免费/.test(f);
  return <span style={{ fontSize: 11.5, color: free ? 'var(--ok)' : 'var(--warn)', background: free ? 'rgba(31,185,138,.12)' : 'rgba(255,122,89,.12)', borderRadius: 7, padding: '3px 8px' }}>{free ? '✓ 免费' : '¥ ' + f.replace(/^需付费\s*/, '')}</span>;
}
function daysLeft(d) { if (!d) return null; return Math.ceil((new Date(d) - Date.now()) / 86400000); }
function duePill(d) {
  const n = daysLeft(d);
  if (n === null) return <span className="pill soft">报名中</span>;
  if (n < 0) return <span className="pill due">已截止</span>;
  if (n <= 7) return <span className="pill due">{n}天后截止</span>;
  return <span className="pill soft">{n}天后截止</span>;
}

/* ───────── 发现比赛 + 收赛/解析 ───────── */
function Discover({ showToast, go }) {
  const [contests, setContests] = useState([]);
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [cat, setCat] = useState('全部');
  const load = () => api.contests().then(setContests);
  useEffect(() => { load(); }, []);

  const [crawling, setCrawling] = useState(false);
  const seed = async () => { const r = await api.seed(); load(); showToast(`已载入真实赛事目录（新增 ${r.inserted}）`); };
  const crawl = async () => {
    setCrawling(true); showToast('正在从聚合站抓取真实赛事…');
    try { const r = await api.crawl(30); await load(); showToast(`抓取完成：扫描 ${r.scanned}，新增 ${r.inserted} 个比赛`); }
    catch (e) { showToast('抓取失败: ' + e.message); }
    setCrawling(false);
  };
  const [sort, setSort] = useState('prestige');
  const [freeOnly, setFreeOnly] = useState(false);
  const [query, setQuery] = useState('');
  const cats = ['全部', ...Array.from(new Set(contests.map((c) => c.category || '其他')))];
  const prizeOf = (c) => c.spec?.prize_amount || 0;
  const ddlOf = (c) => c.deadline ? new Date(c.deadline).getTime() : Infinity;
  let shown = cat === '全部' ? [...contests] : contests.filter((c) => (c.category || '其他') === cat);
  if (freeOnly) shown = shown.filter((c) => /免费/.test(c.spec?.entry_fee || ''));
  const q = query.trim().toLowerCase();
  if (q) shown = shown.filter((c) => `${c.title} ${c.organizer || ''} ${c.category || ''} ${(c.tracks || []).join(' ')} ${c.description || ''}`.toLowerCase().includes(q));
  shown.sort((a, b) => {
    if (sort === 'prestige') return (b.prestige || 0) - (a.prestige || 0);
    if (sort === 'prize') return prizeOf(b) - prizeOf(a);
    if (sort === 'deadline') return ddlOf(a) - ddlOf(b);
    return (b.id || 0) - (a.id || 0); // newest
  });
  const catColor = (c) => ({ 'AI影像': 't2', 'AI视频': 't2', '代码算法': 't3', '黑客松': 't4', '设计': '', '摄影影像': 't3', '产品创新': 't4', '创意广告': 't2' }[c] || 'gray');

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
        <div>
          <span className="eyebrow">赛事搜集 · 全网聚合</span>
          <h1>在征集中的比赛</h1>
          <p className="lead" style={{ marginTop: 8 }}>插件从公众号/官网/社群收来的比赛都在这里，AI 已解析成统一规格卡。</p>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={seed}>↻ 精选目录</button>
          <button className="btn primary" onClick={crawl} disabled={crawling}>{crawling ? '抓取中…' : '🌐 抓取赛事源'}</button>
          <button className="btn ghost" onClick={() => setOpen(true)}>🧩 手动收赛</button>
        </div>
      </div>

      {contests.length > 0 && (
        <>
          <div style={{ position: 'relative', marginBottom: 12 }}>
            <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 16, opacity: .5 }}>🔍</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索比赛名称、主办方、赛道、关键词…"
              style={{ paddingLeft: 40, height: 44, fontSize: 14.5 }} />
            {query && <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', color: 'var(--mute)' }} onClick={() => setQuery('')}>✕</span>}
          </div>
          <div className="row" style={{ gap: 6, marginBottom: 10 }}>
            {cats.map((k) => (
              <button key={k} className={'tag ' + (cat === k ? '' : 'gray')} style={{ cursor: 'pointer', border: 'none' }} onClick={() => setCat(k)}>
                {k}{k !== '全部' ? ` ${contests.filter((c) => (c.category || '其他') === k).length}` : ` ${contests.length}`}
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 10, marginBottom: 16, alignItems: 'center' }}>
            <span className="cap">排序</span>
            {[['prestige', '含金量'], ['prize', '奖金'], ['deadline', '截止最近'], ['new', '最新加入']].map(([k, l]) => (
              <button key={k} className={'btn sm ' + (sort === k ? 'primary' : 'ghost')} onClick={() => setSort(k)}>{l}</button>
            ))}
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer', fontSize: 13 }}>
              <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} style={{ width: 'auto' }} /> 仅免费
            </label>
            <span className="cap" style={{ marginLeft: 'auto' }}>共 {shown.length} 个</span>
          </div>
        </>
      )}

      {contests.length === 0
        ? <div className="card empty">还没有比赛。点「灌入示例」立刻体验，或「手动收赛」粘贴一段公告。</div>
        : <div className="grid g3">
            {shown.map((c) => {
              return (
                <div key={c.id} className="contestcard" onClick={() => setDetail(c)}>
                  <div className="poster" style={{ background: workGrad(c.category) }}>
                    <PosterImg images={c.images} coverUrl={`/api/contests/${c.id}/cover`} alt={c.title} />
                    <div className="pfade" />
                    <span className="pcat">{c.category || '其他'}</span>
                    <span className="pdue">{duePill(c.deadline)}</span>
                  </div>
                  <h3 style={{ lineHeight: 1.3 }}>{c.title}</h3>
                  {(c.tracks || []).length > 0 && (
                    <div className="row" style={{ gap: 5, marginTop: 8, flexWrap: 'wrap' }}>
                      {c.tracks.slice(0, 3).map((t) => <span key={t} style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--c1)', background: 'rgba(106,92,255,.1)', borderRadius: 7, padding: '2px 8px' }}>🎯 {t}</span>)}
                    </div>
                  )}
                  <div className="row" style={{ gap: 6, marginTop: 8, alignItems: 'center' }}>
                    {prestigeBadge(c)}
                    {feeChip(c.spec)}
                  </div>
                  {c.spec?.awards && <div className="cap" style={{ marginTop: 8, color: 'var(--ink-soft)' }}>🏆 {String(c.spec.awards).slice(0, 20)}</div>}
                  <div className="cap" style={{ marginTop: 8, color: 'var(--c1)' }}>{(c.official_url || c.source_url) ? '查看详情 + 官网 →' : '查看详情 →'}</div>
                </div>
              );
            })}
          </div>}

      {open && <CollectModal onClose={() => setOpen(false)} onDone={() => { setOpen(false); load(); showToast('已收入赛事库'); }} showToast={showToast} />}
      {detail && <SpecModal contest={detail} onClose={() => setDetail(null)} onDeleted={() => { setDetail(null); load(); showToast('已更新'); }} go={go} showToast={showToast} />}
    </>
  );
}

function CollectModal({ onClose, onDone, showToast }) {
  const [mode, setMode] = useState('links'); // links=批量链接 · text=粘贴正文
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [urls, setUrls] = useState('');
  const [preview, setPreview] = useState(null);
  const [batchResult, setBatchResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const doParse = async () => {
    if (!text.trim()) return showToast('请先粘贴公告文本');
    setBusy(true);
    try { setPreview(await api.parse(text, url)); } catch (e) { showToast('解析失败: ' + e.message); }
    setBusy(false);
  };
  const doCollect = async () => {
    setBusy(true);
    try { await api.collect(text, url); onDone(); } catch (e) { showToast('入库失败: ' + e.message); }
    setBusy(false);
  };
  const doBatch = async () => {
    const list = urls.split(/\s+/).map((u) => u.trim()).filter(Boolean);
    if (!list.length) return showToast('请粘贴至少一个链接');
    setBusy(true); setBatchResult(null);
    try {
      const r = await api.collectUrls(list);
      setBatchResult(r);
      showToast(`收录 ${r.inserted} 个 · 重复 ${r.duplicate} · 失败 ${r.failed}`);
    } catch (e) { showToast('批量收赛失败: ' + e.message); }
    setBusy(false);
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>手动收赛</h2>
        <div className="row" style={{ gap: 6, margin: '12px 0 14px' }}>
          <button className={'btn sm ' + (mode === 'links' ? 'primary' : 'ghost')} onClick={() => setMode('links')}>🔗 批量链接</button>
          <button className={'btn sm ' + (mode === 'text' ? 'primary' : 'ghost')} onClick={() => setMode('text')}>📋 粘贴正文</button>
        </div>

        {mode === 'links' ? (
          <>
            <p className="cap" style={{ marginBottom: 12 }}>粘贴比赛链接（公众号文章 / 官网 / 资讯页），每行一个，系统自动抓取解析。小红书等需登录的页面请在该页用插件「收录当前页」。</p>
            <div className="field"><textarea value={urls} onChange={(e) => setUrls(e.target.value)} placeholder={'https://mp.weixin.qq.com/s/xxxx\nhttps://www.xxx.com/contest/123\n…一行一个，最多 40 个'} style={{ minHeight: 140 }} /></div>
            <div className="row"><button className="btn primary" onClick={doBatch} disabled={busy}>{busy ? '抓取中…' : '批量收赛'}</button></div>
            {batchResult && (
              <div className="card" style={{ marginTop: 14, background: '#faf9ff', maxHeight: 220, overflowY: 'auto' }}>
                <div className="cap" style={{ marginBottom: 8 }}>收录 {batchResult.inserted} · 重复 {batchResult.duplicate} · 失败 {batchResult.failed}</div>
                {batchResult.detail.map((d, i) => (
                  <div key={i} className="cap" style={{ padding: '3px 0', color: d.status === 'ok' ? 'var(--ok)' : d.status === 'duplicate' ? 'var(--mute)' : 'var(--warn)' }}>
                    {d.status === 'ok' ? '✓ ' : d.status === 'duplicate' ? '• 已存在 ' : '✕ 失败 '}{(d.title || d.url).slice(0, 42)}
                  </div>
                ))}
              </div>
            )}
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn ghost" onClick={onClose}>{batchResult ? '完成' : '取消'}</button>
              {batchResult && batchResult.inserted > 0 && <button className="btn primary" onClick={onDone}>刷新列表</button>}
            </div>
          </>
        ) : (
          <>
            <p className="cap" style={{ marginBottom: 12 }}>把征集公告整段粘进来（含截止、尺寸、格式、奖项等），AI/规则自动抽成规格卡。</p>
            <div className="field"><label>来源链接（可选）</label><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." /></div>
            <div className="field"><label>公告原文</label><textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="把征集要求整段粘进来…" /></div>
            <div className="row"><button className="btn ghost" onClick={doParse} disabled={busy}>预览解析</button></div>
            {preview && (
              <div className="card" style={{ marginTop: 14, background: '#faf9ff' }}>
                <h3>{preview.title} <span className="tag gray" style={{ marginLeft: 6 }}>{preview._engine === 'llm' ? 'AI 解析' : '规则解析'}</span></h3>
                <TrackBlock contest={preview} />
                <div style={{ marginTop: 10 }}><Spec spec={preview.spec} deadline={preview.deadline} /></div>
              </div>
            )}
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
              <button className="btn ghost" onClick={onClose}>取消</button>
              <button className="btn primary" onClick={doCollect} disabled={busy}>+ 收入赛事库</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ChannelFinder({ contest, onSaved, showToast }) {
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const find = async () => {
    setBusy(true);
    try { setData(await api.resolveChannel(contest.id)); }
    catch (e) { showToast && showToast('搜索失败: ' + e.message); }
    setBusy(false);
  };
  const setOfficial = async (url) => { await api.patchContest(contest.id, { official_url: url }); onSaved(); };
  const ct = data?.contact;
  return (
    <div style={{ marginTop: 12 }}>
      <button className="btn primary sm" onClick={find} disabled={busy}>{busy ? '搜索中…' : '🔎 查找投递渠道'}</button>
      {data && (
        <div className="card" style={{ marginTop: 10, background: '#faf9ff' }}>
          {ct && (ct.email || ct.phone || ct.wechat || ct.qq) && (
            <div style={{ marginBottom: 10 }}>
              <div className="cap" style={{ fontWeight: 700, color: 'var(--ink)', marginBottom: 4 }}>📮 公告里的投递/联系渠道</div>
              {ct.email && <div className="cap">邮箱投递：<a href={`mailto:${ct.email}`} style={{ color: 'var(--c1)' }}>{ct.email}</a></div>}
              {ct.phone && <div className="cap">电话：{ct.phone}</div>}
              {ct.wechat && <div className="cap">微信：{ct.wechat}</div>}
              {ct.qq && <div className="cap">QQ群：{ct.qq}</div>}
            </div>
          )}
          {data.candidates.length > 0 ? (
            <>
              <div className="cap" style={{ fontWeight: 700, color: 'var(--ink)', marginBottom: 4 }}>🔗 可能的官网/报名页（{data.engine === 'serper' ? 'Google' : 'DuckDuckGo'}）</div>
              {data.candidates.map((c, i) => (
                <div key={i} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '4px 0' }}>
                  <a href={c.url} target="_blank" rel="noreferrer" className="cap" style={{ color: c.likelyOfficial ? 'var(--c1)' : 'var(--mute)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.likelyOfficial ? '★ ' : ''}{c.domain} — {c.title}
                  </a>
                  <button className="btn ghost sm" style={{ flexShrink: 0 }} onClick={() => setOfficial(c.url)}>设为官网</button>
                </div>
              ))}
            </>
          ) : (
            <div className="cap" style={{ color: 'var(--warn)' }}>
              服务器搜索没拿到结果（可能被限流）。
              <a href={data.search_url} target="_blank" rel="noreferrer" style={{ color: 'var(--c1)', marginLeft: 4 }}>↗ 在你自己的浏览器里搜索</a>
              ，找到官网后用下方输入框或插件「设为官网」回填。
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function OfficialFill({ contest, onSaved }) {
  const [url, setUrl] = useState('');
  const save = async () => {
    const v = url.trim();
    if (!/^https?:\/\//.test(v)) return alert('请输入以 http(s):// 开头的官网链接');
    await api.patchContest(contest.id, { official_url: v });
    onSaved();
  };
  return (
    <div className="row" style={{ gap: 8, marginTop: 8 }}>
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="粘贴比赛官网链接 https://…" style={{ flex: 1 }} />
      <button className="btn primary sm" onClick={save}>保存官网</button>
    </div>
  );
}

function Spec({ spec = {}, deadline }) {
  // 只显示有明确信息的字段，空的不占位
  const rows = [
    ['截止', deadline],
    ['尺寸', spec.size],
    ['格式', spec.format],
    ['dpi', spec.dpi],
    ['大小限制', spec.max_size_mb ? `≤ ${spec.max_size_mb}MB` : null],
    ['命名', spec.naming],
    ['版权', spec.copyright],
    ['奖金', spec.awards],
    ['报名费', spec.entry_fee],
  ].filter(([, v]) => v);
  return (
    <div>
      {rows.map(([k, v]) => {
        const isFee = k === '报名费' && !/免费/.test(v);
        return <div className="specrow" key={k}><span className="k">{k}</span><span className="v" style={isFee ? { color: 'var(--warn)', fontWeight: 700 } : undefined}>{isFee ? '💰 ' + v : v}</span></div>;
      })}
      {(spec.deliverables || []).length > 0 && (
        <div className="specrow"><span className="k">提交清单</span><span className="v" style={{ maxWidth: '65%' }}>{spec.deliverables.join('、')}</span></div>
      )}
    </div>
  );
}

// 突出显示赛道 + AI 匹配标签（在详情页可编辑、可从官网精确识别）
function TrackBlock({ contest, editable, showToast }) {
  const [tracks, setTracks] = useState(contest.tracks || []);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState('');
  const [suggest, setSuggest] = useState(null);
  const [busy, setBusy] = useState(false);
  const aiTags = contest.ai_tags || [];

  const save = async (list) => {
    setTracks(list);
    await api.patchContest(contest.id, { tracks: list });
    showToast && showToast('赛道已更新');
  };
  const refine = async () => {
    setBusy(true); setSuggest(null);
    try {
      const r = await api.refineTracks(contest.id);
      if (!r.from) showToast && showToast('该赛事还没有官网/来源链接，先去补全官网');
      else if (!r.tracks.length) showToast && showToast(r.error || '官网里没解析到明确赛道，请手动编辑');
      setSuggest(r);
    } catch (e) { showToast && showToast('识别失败: ' + e.message); }
    setBusy(false);
  };
  if (!editable && !tracks.length && !aiTags.length) return null;

  return (
    <div style={{ margin: '12px 0' }}>
      <div style={{ background: 'rgba(106,92,255,.07)', border: '1px solid rgba(106,92,255,.25)', borderRadius: 12, padding: '10px 14px' }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span className="cap" style={{ fontWeight: 700, color: 'var(--c1)' }}>🎯 赛道 / 类别</span>
          {editable && (
            <span className="row" style={{ gap: 10 }}>
              <span className="cap" style={{ cursor: 'pointer', color: 'var(--c1)' }} onClick={refine}>{busy ? '识别中…' : '从官网精确识别'}</span>
              <span className="cap" style={{ cursor: 'pointer', color: 'var(--mute)' }} onClick={() => { setDraft(tracks.join('、')); setEdit(!edit); }}>{edit ? '取消' : '编辑'}</span>
            </span>
          )}
        </div>

        {edit ? (
          <div>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="用、或逗号分隔，如：视觉传达类、产品设计类、数字媒体类" />
            <button className="btn primary sm" style={{ marginTop: 8 }} onClick={() => { save(draft.split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean)); setEdit(false); }}>保存赛道</button>
          </div>
        ) : tracks.length > 0 ? (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {tracks.map((t) => <span key={t} style={{ fontSize: 13, fontWeight: 600, color: 'var(--c1)', background: '#fff', border: '1px solid rgba(106,92,255,.3)', borderRadius: 8, padding: '4px 11px' }}>{t}</span>)}
          </div>
        ) : <div className="cap">暂无赛道，点「从官网精确识别」或「编辑」补充</div>}

        {suggest && suggest.tracks?.length > 0 && (
          <div style={{ marginTop: 10, borderTop: '1px dashed rgba(106,92,255,.3)', paddingTop: 8 }}>
            <div className="cap" style={{ marginBottom: 4 }}>官网识别到（点击加入，或一键替换）：</div>
            <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
              {suggest.tracks.map((t) => <span key={t} className="tag gray" style={{ cursor: 'pointer' }} onClick={() => save([...new Set([...tracks, t])])}>+ {t}</span>)}
            </div>
            <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => { save(suggest.tracks); setSuggest(null); }}>用官网赛道全部替换</button>
          </div>
        )}
      </div>
      {aiTags.length > 0 && (
        <div className="row" style={{ gap: 5, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
          <span className="cap">AI 匹配标签</span>
          {aiTags.map((t) => <span key={t} className="tag gray" style={{ fontSize: 11 }}>{t}</span>)}
        </div>
      )}
    </div>
  );
}

function SpecModal({ contest, onClose, onDeleted, go, showToast }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>{contest.title}</h2>{duePill(contest.deadline)}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
          <span className={'tag ' + ({ 'AI影像': 't2', 'AI视频': 't2', '代码算法': 't3', '黑客松': 't4', '摄影影像': 't3', '产品创新': 't4', '创意广告': 't2' }[contest.category] || 'gray')}>{contest.category || '其他'}</span>
          {prestigeBadge(contest)}
          {feeChip(contest.spec)}
        </div>
        <div className="cap" style={{ marginTop: 8 }}>
          {contest.organizer ? `主办：${contest.organizer}` : '主办方：未标注（可用插件在官网补全）'}
          {contest.spec?.awards && ` · 奖金：${contest.spec.awards}`}
        </div>
        <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => window.dispatchEvent(new CustomEvent('sf-ask-contest', { detail: contest }))}>🤖 问 AI 关于此赛事（主办方 / 第几届 / 截止…）</button>
        {contest.description && <p className="lead" style={{ fontSize: 14, marginTop: 12 }}>{contest.description}</p>}
        <TrackBlock contest={contest} editable showToast={showToast} />
        <div className="divider" />
        <h3 style={{ marginBottom: 8 }}>📐 提交规格</h3>
        <Spec spec={contest.spec} deadline={contest.deadline} />
        {contest.images && contest.images.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h3 style={{ marginBottom: 8 }}>🖼️ 公告图片 / 二维码 <span className="cap">（{contest.images.length}）</span></h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))', gap: 8 }}>
              {contest.images.map((src, i) => (
                <a key={i} href={src} target="_blank" rel="noreferrer" style={{ display: 'block', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--line)', background: '#faf9ff', aspectRatio: '1', position: 'relative' }}>
                  <img src={src} alt={'公告图 ' + (i + 1)} loading="lazy" referrerPolicy="no-referrer"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={(e) => { if (e.currentTarget.src === src) { e.currentTarget.src = imgProxy(src); } else { e.currentTarget.parentElement.style.display = 'none'; } }} />
                </a>
              ))}
            </div>
            <div className="cap" style={{ marginTop: 6 }}>含报名/联系二维码请扫码或点开查看原图</div>
          </div>
        )}
        {contest.raw_text && contest.raw_text.length > 60 && (
          <details style={{ marginTop: 14 }}>
            <summary className="cap" style={{ cursor: 'pointer', color: 'var(--c1)' }}>📄 展开完整征集公告</summary>
            <div style={{ marginTop: 10, maxHeight: 240, overflowY: 'auto', fontSize: 13, lineHeight: 1.7, color: 'var(--ink-soft)', whiteSpace: 'pre-wrap', background: '#faf9ff', borderRadius: 12, padding: 14 }}>
              {contest.raw_text}
            </div>
          </details>
        )}
        {contest.spec?.contact && (
          <div className="card" style={{ marginTop: 14, background: contest.official_url ? '#faf9ff' : 'rgba(255,181,71,.1)', borderColor: contest.official_url ? 'var(--line)' : 'rgba(255,181,71,.4)' }}>
            <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>📞 联系方式{!contest.official_url && '（无官网，请通过以下方式报名/咨询）'}</div>
            <div style={{ fontSize: 13, lineHeight: 1.9, color: 'var(--ink-soft)' }}>
              {contest.spec.contact.person && <div>联系人：{contest.spec.contact.person}</div>}
              {contest.spec.contact.phone && <div>电话：<b>{contest.spec.contact.phone}</b></div>}
              {contest.spec.contact.email && <div>邮箱：<b>{contest.spec.contact.email}</b></div>}
              {contest.spec.contact.wechat && <div>微信：<b>{contest.spec.contact.wechat}</b></div>}
              {contest.spec.contact.qq && <div>QQ群：<b>{contest.spec.contact.qq}</b></div>}
            </div>
          </div>
        )}
        {contest.official_url ? (
          <a href={contest.official_url} target="_blank" rel="noreferrer" className="btn primary" style={{ width: '100%', marginTop: 16, textDecoration: 'none' }}>
            ↗ 打开比赛官网 / 报名
          </a>
        ) : (
          <div style={{ marginTop: 16 }}>
            {contest.source_url && (
              <a href={contest.source_url} target="_blank" rel="noreferrer" className="btn ghost" style={{ width: '100%', textDecoration: 'none' }}>
                ↗ 打开来源页（聚合站）找官网
              </a>
            )}
            <div className="cap" style={{ marginTop: 8, color: 'var(--warn)' }}>⚠ 未识别到官网。很多公众号/小红书是二手转发，请按比赛名查找真正的投递渠道：</div>
            <ChannelFinder contest={contest} onSaved={onDeleted} showToast={showToast} />
            <div className="cap" style={{ marginTop: 10 }}>或手动补全官网链接：</div>
            <OfficialFill contest={contest} onSaved={onDeleted} />
          </div>
        )}
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
          <button className="btn ghost sm" onClick={() => api.deleteContest(contest.id).then(onDeleted)}>删除</button>
          <button className="btn ghost sm" onClick={() => go('upload')}>用作品来匹配 →</button>
        </div>
      </div>
    </div>
  );
}

/* ───────── AI 投递助手（悬浮球）───────── */
const WELCOME = { role: 'ai', text: '我是你的投递助手。说说目标，我帮你挑该投哪些比赛。例如：「找实习，优先含金量高、企业类的」「只看免费、快截止的设计赛」「奖金高的 AI 影像比赛」。' };
function AssistantFloat() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([WELCOME]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState(null); // 当前咨询的赛事
  const bodyRef = useRef();
  const panelRef = useRef();
  const fabRef = useRef();
  const RECO_PRESETS = ['找实习，优先含金量高+企业类', '免费且快截止的设计赛', '奖金最高的 AI 影像比赛', '能保研加分的权威大赛'];
  const CTX_PRESETS = ['主办方是谁', '这是第几届', '什么时候截止', '需要报名费吗', '有哪些赛道', '提交需要哪些材料'];
  const PRESETS = ctx ? CTX_PRESETS : RECO_PRESETS;

  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight; }, [msgs, busy, open]);

  // 从赛事详情页点「问 AI」→ 载入该赛事上下文
  useEffect(() => {
    const onAsk = (e) => {
      const c = e.detail; setCtx(c); setOpen(true);
      setMsgs([{ role: 'ai', text: `已载入赛事「**${c.title}**」。你可以问：主办方是谁、这是第几届、什么时候截止、报名费、有哪些赛道、需要交哪些材料等。` }]);
    };
    window.addEventListener('sf-ask-contest', onAsk);
    return () => window.removeEventListener('sf-ask-contest', onAsk);
  }, []);

  const clearCtx = () => { setCtx(null); setMsgs([WELCOME]); };

  // 拖动悬浮球（不移动则视为点击 = 开/关）
  const dragFab = (e) => {
    e.preventDefault();
    const el = fabRef.current; const r = el.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY; let moved = false;
    const mv = (ev) => {
      if (Math.abs(ev.clientX - sx) > 4 || Math.abs(ev.clientY - sy) > 4) moved = true;
      el.style.left = Math.max(4, r.left + ev.clientX - sx) + 'px';
      el.style.top = Math.max(4, r.top + ev.clientY - sy) + 'px';
      el.style.right = 'auto'; el.style.bottom = 'auto';
    };
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); if (!moved) setOpen((o) => !o); };
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
  };
  // 拖动面板（按住标题栏）
  const dragPanel = (e) => {
    if (e.target.dataset.close) return;
    const el = panelRef.current; const r = el.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    const mv = (ev) => { el.style.left = Math.max(4, r.left + ev.clientX - sx) + 'px'; el.style.top = Math.max(4, r.top + ev.clientY - sy) + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto'; };
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
  };

  const send = async (text) => {
    const q = (text ?? input).trim(); if (!q || busy) return;
    setMsgs((m) => [...m, { role: 'me', text: q }]); setInput(''); setBusy(true);
    try { const r = await api.assistant(q, ctx?.id); setMsgs((m) => [...m, { role: 'ai', text: r.reply, picks: r.picks }]); }
    catch (e) { setMsgs((m) => [...m, { role: 'ai', text: '出错了：' + e.message }]); }
    setBusy(false);
  };
  return (
    <>
      {open && (
        <div className="assistant-panel" ref={panelRef}>
          <div className="ah" style={{ cursor: 'move', userSelect: 'none' }} onMouseDown={dragPanel}>
            <span>🤖 AI 助手 <span style={{ fontWeight: 400, fontSize: 11, opacity: .8 }}>⠿ 可拖动</span></span>
            <span data-close="1" style={{ cursor: 'pointer', fontWeight: 400 }} onClick={() => setOpen(false)}>✕</span>
          </div>
          {ctx && (
            <div style={{ padding: '7px 14px', background: 'rgba(106,92,255,.08)', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--line)' }}>
              <span style={{ color: 'var(--c1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>咨询中：{ctx.title}</span>
              <span style={{ cursor: 'pointer', color: 'var(--mute)', flexShrink: 0, marginLeft: 8 }} onClick={clearCtx}>切回推荐</span>
            </div>
          )}
          <div className="ab" ref={bodyRef}>
            {msgs.map((m, i) => (
              <div key={i}>
                <div style={{ display: 'flex', justifyContent: m.role === 'me' ? 'flex-end' : 'flex-start' }}>
                  <div className="abubble" style={{ background: m.role === 'me' ? 'linear-gradient(135deg,#7d6fff,#6a5cff)' : '#f1f1fa', color: m.role === 'me' ? '#fff' : 'var(--ink)' }}
                    dangerouslySetInnerHTML={{ __html: m.text.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>') }} />
                </div>
                {m.picks && m.picks.map((p) => (
                  <div key={p.id} className="mcard" style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 12, padding: 10, marginBottom: 8 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{p.title}</div>
                    <div className="cap" style={{ margin: '3px 0', color: 'var(--c1)' }}>{p.reason}</div>
                    <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                      {prestigeBadge(p)}
                      {p.deadline && <span className="cap">⏰ {p.deadline}</span>}
                      {(p.official_url || p.source_url) && <a href={p.official_url || p.source_url} target="_blank" rel="noreferrer" className="cap" style={{ color: 'var(--c1)' }}>↗ {p.official_url ? '官网' : '来源'}</a>}
                    </div>
                  </div>
                ))}
              </div>
            ))}
            {busy && <div className="cap">思考中…</div>}
            {msgs.length <= 1 && (
              <div style={{ marginTop: 8 }}>
                {PRESETS.map((p) => <div key={p} className="cap" style={{ cursor: 'pointer', background: '#f1f1fa', borderRadius: 9, padding: '7px 10px', marginBottom: 6, color: 'var(--ink-soft)' }} onClick={() => send(p)}>💡 {p}</div>)}
              </div>
            )}
          </div>
          <div className="af">
            <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder={ctx ? '问问这个赛事…' : '描述你的投递目标…'} style={{ flex: 1 }} />
            <button className="btn primary sm" onClick={() => send()} disabled={busy}>发送</button>
          </div>
        </div>
      )}
      <button className="fab" ref={fabRef} onMouseDown={dragFab} title="AI 投递助手（可拖动）" style={{ cursor: 'grab' }}>
        {open ? '✕' : '🤖'}{!open && <span className="dot" />}
      </button>
    </>
  );
}

/* ───────── 作品库（持久保存·分类·迭代·补充文件）───────── */
function Works({ showToast, onSubmit }) {
  const [works, setWorks] = useState([]);
  const [open, setOpen] = useState(false);
  const load = () => api.works().then(setWorks);
  useEffect(() => { load(); }, []);

  const cats = ['全部', ...Array.from(new Set(works.map((w) => w.category || '未分类')))];
  const [cat, setCat] = useState('全部');
  const shown = cat === '全部' ? works : works.filter((w) => (w.category || '未分类') === cat);

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 16 }}>
        <div>
          <span className="eyebrow">作品库 · 一次保存，反复投递</span>
          <h1>我的作品</h1>
          <p className="lead" style={{ marginTop: 8 }}>作品按分类持久保存，可迭代新版本、补充材料，投递时直接选用，无需每次重传。</p>
        </div>
        <button className="btn primary" onClick={() => setOpen(true)}>+ 新建作品</button>
      </div>

      {works.length > 0 && (
        <div className="row" style={{ gap: 6, marginBottom: 16 }}>
          {cats.map((k) => <button key={k} className={'tag ' + (cat === k ? '' : 'gray')} style={{ cursor: 'pointer', border: 'none' }} onClick={() => setCat(k)}>{k} {k === '全部' ? works.length : works.filter((w) => (w.category || '未分类') === k).length}</button>)}
        </div>
      )}

      {works.length === 0
        ? <div className="card empty">作品库还是空的。点「+ 新建作品」上传你的第一件作品，之后就能反复投递、迭代更新。</div>
        : <div className="grid g3">{shown.map((w) => <WorkCard key={w.id} w={w} reload={load} showToast={showToast} onSubmit={onSubmit} />)}</div>}

      {open && <NewWorkModal onClose={() => setOpen(false)} onDone={() => { setOpen(false); load(); showToast('已存入作品库'); }} showToast={showToast} />}
    </>
  );
}

function WorkCard({ w, reload, showToast, onSubmit }) {
  const verRef = useRef(); const supRef = useRef();
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [desc, setDesc] = useState(w.description || '');
  const [descBusy, setDescBusy] = useState(false);
  const [descDirty, setDescDirty] = useState(false);
  const addFile = async (file, role) => {
    if (!file) return; setBusy(true);
    const form = new FormData(); form.append('file', file); form.append('role', role);
    try { await api.addWorkFile(w.id, form); reload(); showToast(role === 'version' ? `已更新到 v${(w.version || 1) + 1}` : '已补充材料'); }
    catch (e) { showToast('失败: ' + e.message); }
    setBusy(false);
  };
  const genDesc = async () => {
    setDescBusy(true);
    try { const r = await api.describeWork(w.id); setDesc(r.description); setDescDirty(true); showToast(r.engine === 'llm' ? 'AI 已生成说明' : '已生成说明初稿（规则版）'); }
    catch (e) { showToast('生成失败: ' + e.message); }
    setDescBusy(false);
  };
  const saveDesc = async () => { await api.patchWork(w.id, { description: desc }); setDescDirty(false); reload(); showToast('说明已保存'); };
  const [gen, setGen] = useState({});
  const [genBusy, setGenBusy] = useState('');
  const makeBoard = async () => { setGenBusy('board'); try { const r = await api.genBoard(w.id); setGen((g) => ({ ...g, board: r.url })); showToast('展板已生成'); } catch (e) { showToast('失败: ' + e.message); } setGenBusy(''); };
  const makeDeck = async () => { setGenBusy('deck'); try { const r = await api.genDeck(w.id); setGen((g) => ({ ...g, deck: r.url })); showToast('汇报 PPT 已生成'); } catch (e) { showToast('失败: ' + e.message); } setGenBusy(''); };
  const makeMembers = async () => { setGenBusy('members'); try { const r = await api.genMembers(); setGen((g) => ({ ...g, members: r.text })); showToast('成员介绍已生成'); } catch (e) { showToast('失败: ' + e.message); } setGenBusy(''); };
  const main = w.files.find((f) => f.role === 'main' && f.version === w.version) || w.files.find((f) => f.role === 'version') || w.files[0];
  const supplements = w.files.filter((f) => f.role === 'supplement');
  const versions = w.files.filter((f) => f.role !== 'supplement');
  const isImg = w.kind === 'image' && main;
  return (
    <div className="contestcard">
      <div className="workprev" style={{ background: isImg ? '#0d1027' : workGrad(w.category) }}>
        {isImg
          ? <img src={`/files/uploads/${main.file_path}`} alt={w.title} loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          : <span className="ki">{KIND_ICON[w.kind] || '📄'}</span>}
        <span className="vbadge">v{w.version || 1}</span>
      </div>
      <h3 style={{ marginTop: 12 }}>{w.title}</h3>
      <div className="row" style={{ gap: 6, marginTop: 8 }}>
        <span className={'tag ' + (w.category ? '' : 'gray')}>{w.category || '未分类'}</span>
        <span className="cap">{(w.format || '').toLowerCase()}{w.width ? ` · ${w.width}×${w.height}` : ''}{w.size_mb ? ` · ${w.size_mb}MB` : ''}</span>
      </div>
      {(w.themes || []).length > 0 && <div className="metarow">{w.themes.map((t) => <span key={t}>{t}</span>)}</div>}

      <div style={{ marginTop: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span className="cap" style={{ fontWeight: 700, color: 'var(--ink)' }}>作品说明</span>
          <button className="btn ghost sm" disabled={descBusy} onClick={genDesc} style={{ padding: '5px 10px', fontSize: 12 }}>{descBusy ? '生成中…' : '✨ AI 生成'}</button>
        </div>
        <textarea value={desc} onChange={(e) => { setDesc(e.target.value); setDescDirty(true); }} placeholder="点「AI 生成」自动写一段，或手动填写…可随时修改"
          style={{ minHeight: 76, fontSize: 13, lineHeight: 1.6 }} />
        {descDirty && <button className="btn primary sm" style={{ marginTop: 6 }} onClick={saveDesc}>保存说明</button>}
      </div>

      <div style={{ marginTop: 10, fontSize: 12.5 }}>
        <div className="cap" style={{ marginBottom: 4 }}>文件（{w.files.length}）</div>
        {versions.map((f) => (
          <div key={f.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '3px 0' }}>
            <span>{f.role === 'main' ? '📌' : '🕑'} v{f.version} · {(f.format || '').toLowerCase()} {f.role === 'main' && w.version === f.version ? '（当前）' : ''}</span>
            <a className="cap" href={`/files/uploads/${f.file_path}`} target="_blank" rel="noreferrer" style={{ color: 'var(--c1)' }}>下载</a>
          </div>
        ))}
        {supplements.map((f) => (
          <div key={f.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '3px 0' }}>
            <span>📎 {f.original_name?.slice(0, 18) || '补充材料'}</span>
            <span className="row" style={{ gap: 8 }}>
              <a className="cap" href={`/files/uploads/${f.file_path}`} target="_blank" rel="noreferrer" style={{ color: 'var(--c1)' }}>下载</a>
              <span className="cap" style={{ color: 'var(--warn)', cursor: 'pointer' }} onClick={() => api.deleteWorkFile(w.id, f.id).then(reload)}>删</span>
            </span>
          </div>
        ))}
      </div>

      <input ref={verRef} type="file" hidden onChange={(e) => addFile(e.target.files[0], 'version')} />
      <input ref={supRef} type="file" hidden onChange={(e) => addFile(e.target.files[0], 'supplement')} />
      <div className="row" style={{ gap: 6, marginTop: 12 }}>
        <button className="btn primary sm" onClick={() => onSubmit(w)}>用此作品投递</button>
        <button className="btn ghost sm" disabled={busy} onClick={() => verRef.current.click()}>迭代新版</button>
        <button className="btn ghost sm" disabled={busy} onClick={() => supRef.current.click()}>补充文件</button>
        <button className="btn ghost sm" onClick={() => setEdit(true)}>编辑</button>
      </div>

      <div style={{ marginTop: 10, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <div className="cap" style={{ fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>🪄 自动生成辅助材料</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn ghost sm" disabled={genBusy === 'board'} onClick={makeBoard}>{genBusy === 'board' ? '生成中…' : '作品展板'}</button>
          <button className="btn ghost sm" disabled={genBusy === 'deck'} onClick={makeDeck}>{genBusy === 'deck' ? '生成中…' : '汇报 PPT'}</button>
          <button className="btn ghost sm" disabled={genBusy === 'members'} onClick={makeMembers}>{genBusy === 'members' ? '生成中…' : '成员介绍'}</button>
        </div>
        {gen.board && <a className="cap" href={gen.board} download style={{ color: 'var(--c1)', display: 'inline-block', marginTop: 6 }}>↓ 下载展板 PNG</a>}
        {gen.deck && <a className="cap" href={gen.deck} download style={{ color: 'var(--c1)', display: 'block', marginTop: 4 }}>↓ 下载汇报 PPT</a>}
        {gen.members && <div className="cap" style={{ marginTop: 6, whiteSpace: 'pre-wrap', background: '#faf9ff', borderRadius: 9, padding: 10, color: 'var(--ink-soft)', lineHeight: 1.6 }}>{gen.members}</div>}
      </div>
      {edit && <EditWorkModal w={w} onClose={() => setEdit(false)} onDone={() => { setEdit(false); reload(); showToast('已更新'); }} onDelete={() => { api.deleteWork(w.id).then(() => { setEdit(false); reload(); showToast('已删除作品'); }); }} />}
    </div>
  );
}

function NewWorkModal({ onClose, onDone, showToast }) {
  const [title, setTitle] = useState(''); const [category, setCategory] = useState(''); const [themes, setThemes] = useState('');
  const [file, setFile] = useState(null); const [busy, setBusy] = useState(false);
  const CATS = ['设计', 'AI影像', 'AI视频', '代码算法', '黑客松', '摄影影像', '产品创新', '创意广告', '其他'];
  const save = async () => {
    if (!file) return showToast('请先选择文件');
    setBusy(true);
    const form = new FormData(); form.append('file', file); form.append('title', title || file.name.replace(/\.[^.]+$/, '')); form.append('category', category); form.append('themes', themes);
    try { await api.uploadWork(form); onDone(); } catch (e) { showToast('失败: ' + e.message); }
    setBusy(false);
  };
  return (
    <div className="modal-bg" onClick={onClose}><div className="modal" onClick={(e) => e.stopPropagation()}>
      <h2>新建作品</h2>
      <p className="cap" style={{ margin: '6px 0 16px' }}>支持图片/视频/音频/网页/压缩包/PDF/3D 等。存入后可反复投递、迭代。</p>
      <div className="field"><label>作品标题</label><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="留空则用文件名" /></div>
      <div className="field"><label>分类</label>
        <div className="row" style={{ gap: 6 }}>{CATS.map((c) => <button key={c} className={'tag ' + (category === c ? '' : 'gray')} style={{ cursor: 'pointer', border: 'none' }} onClick={() => setCategory(c)}>{c}</button>)}</div>
      </div>
      <div className="field"><label>主题标签（逗号分隔，帮助比赛匹配）</label><input value={themes} onChange={(e) => setThemes(e.target.value)} placeholder="如：城市, 文创, 插画" /></div>
      <div className="field"><label>文件</label><input type="file" onChange={(e) => setFile(e.target.files[0])} /></div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn ghost" onClick={onClose}>取消</button>
        <button className="btn primary" onClick={save} disabled={busy}>存入作品库</button>
      </div>
    </div></div>
  );
}

function EditWorkModal({ w, onClose, onDone, onDelete }) {
  const [title, setTitle] = useState(w.title); const [category, setCategory] = useState(w.category || ''); const [themes, setThemes] = useState((w.themes || []).join(', '));
  const CATS = ['设计', 'AI影像', 'AI视频', '代码算法', '黑客松', '摄影影像', '产品创新', '创意广告', '其他'];
  const save = async () => { await api.patchWork(w.id, { title, category, themes: themes.split(/[,，\s]+/).filter(Boolean) }); onDone(); };
  return (
    <div className="modal-bg" onClick={onClose}><div className="modal" onClick={(e) => e.stopPropagation()}>
      <h2>编辑作品</h2>
      <div className="field" style={{ marginTop: 12 }}><label>标题</label><input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
      <div className="field"><label>分类</label><div className="row" style={{ gap: 6 }}>{CATS.map((c) => <button key={c} className={'tag ' + (category === c ? '' : 'gray')} style={{ cursor: 'pointer', border: 'none' }} onClick={() => setCategory(c)}>{c}</button>)}</div></div>
      <div className="field"><label>主题标签</label><input value={themes} onChange={(e) => setThemes(e.target.value)} /></div>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
        <button className="btn ghost sm" style={{ color: 'var(--warn)' }} onClick={onDelete}>删除作品</button>
        <span className="row"><button className="btn ghost" onClick={onClose}>取消</button><button className="btn primary" onClick={save}>保存</button></span>
      </div>
    </div></div>
  );
}

/* ───────── 上传 + 自动投递 ───────── */
function Upload({ showToast, go, pickWork, clearPick }) {
  const [work, setWork] = useState(null);
  const [themes, setThemes] = useState('');
  const [running, setRunning] = useState(-1);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [expanded, setExpanded] = useState(new Set());
  const [submitted, setSubmitted] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [drag, setDrag] = useState(false);
  const [library, setLibrary] = useState([]);
  const fileRef = useRef();

  useEffect(() => { api.works().then(setLibrary); }, []);
  // 从作品库「用此作品投递」跳转进来：直接选用并自动匹配
  useEffect(() => {
    if (pickWork) { setWork(pickWork); setResult(null); runMatch(pickWork.id); clearPick(); }
    // eslint-disable-next-line
  }, [pickWork]);

  const useLibraryWork = (w) => { if (!w) return; setWork(w); setResult(null); runMatch(w.id); };
  const pick = () => fileRef.current?.click();
  const onFile = async (file) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    form.append('title', file.name.replace(/\.[^.]+$/, ''));
    form.append('themes', themes);
    try {
      const w = await api.uploadWork(form);
      setWork(w); setResult(null);
      runMatch(w.id);
    } catch (e) { showToast('上传失败: ' + e.message); }
  };

  const runMatch = async (id) => {
    setResult(null); setSubmitted(null);
    for (let i = 0; i < STEPS.length; i++) { setRunning(i); await new Promise((r) => setTimeout(r, 700)); }
    setRunning(STEPS.length);
    try {
      const res = await api.automatch(id);
      setResult(res);
      setSelected(new Set(res.results.filter((r) => r.preselect).map((r) => r.contest_id)));
      showToast(`匹配到 ${res.total} 个，已为你预选 ${res.recommended} 个，请确认后投递`);
    } catch (e) { showToast('匹配失败: ' + e.message); }
  };

  const toggle = (cid) => setSelected((s) => { const n = new Set(s); n.has(cid) ? n.delete(cid) : n.add(cid); return n; });
  const toggleExpand = (cid) => setExpanded((s) => { const n = new Set(s); n.has(cid) ? n.delete(cid) : n.add(cid); return n; });
  const doSubmit = async () => {
    if (!work || selected.size === 0) return showToast('请至少勾选一个比赛');
    setSubmitting(true);
    try {
      const r = await api.submitWork(work.id, [...selected]);
      setSubmitted(r);
      showToast(`已投递 ${r.submitted} 个 · ${r.pending} 个待人工确认`);
    } catch (e) { showToast('投递失败: ' + e.message); }
    setSubmitting(false);
  };

  return (
    <>
      <span className="eyebrow">作品上传 · 自动匹配 + 适配 + 投递</span>
      <h1>上传作品，自动投到合适的比赛</h1>
      <p className="lead" style={{ marginTop: 8, marginBottom: 18 }}>上传一个源文件，引擎在赛事库里匹配、逐赛适配格式、带入报名信息，达标的自动投递，其余列「待确认」。</p>

      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card">
          {!work && library.length > 0 && (
            <div className="field">
              <label>从作品库选用（无需重传）</label>
              <select defaultValue="" onChange={(e) => useLibraryWork(library.find((w) => String(w.id) === e.target.value))}>
                <option value="" disabled>选择已保存的作品…</option>
                {library.map((w) => <option key={w.id} value={w.id}>{w.title}（{w.category || '未分类'} · v{w.version || 1}）</option>)}
              </select>
              <div className="cap" style={{ marginTop: 6, textAlign: 'center' }}>— 或上传新作品（会自动存入作品库）—</div>
            </div>
          )}
          <div className="field"><label>新作品的主题标签（帮助匹配，逗号分隔）</label>
            <input value={themes} onChange={(e) => setThemes(e.target.value)} placeholder="如：城市, 文创, 插画" /></div>
          <input ref={fileRef} type="file" hidden onChange={(e) => onFile(e.target.files[0])}
            accept="image/*,video/*,audio/*,.psd,.ai,.eps,.svg,.pdf,.tiff,.html,.htm,.zip,.rar,.7z,.mp4,.mov,.mp3,.wav,.obj,.glb,.fbx" />
          {!work
            ? <div className={'drop' + (drag ? ' drag' : '')} onClick={pick}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]); }}>
                <div className="big">⬆️</div>
                <div style={{ fontWeight: 600 }}>点此上传 / 拖入作品</div>
                <div className="cap" style={{ marginTop: 5 }}>图片 · 视频(MP4/MOV) · 音频(MP3/WAV) · 网页(HTML) · 压缩包(ZIP) · 矢量(AI/SVG) · 3D · PDF</div>
              </div>
            : <>
                <div className="thumb">{KIND_ICON[work.kind] || '📄'} {work.title}.{(work.format || '').toLowerCase()}{work.width ? ` · ${work.width}×${work.height}` : ''}{work.size_mb ? ` · ${work.size_mb}MB` : ''}</div>
                <button className="btn ghost sm" style={{ marginTop: 12 }} onClick={() => { setWork(null); setResult(null); setRunning(-1); }}>换一个作品</button>
              </>}
        </div>

        <div className="card">
          <h3>🤖 自动投递流水线</h3>
          {running < 0 && <p className="cap" style={{ marginTop: 10 }}>上传作品后自动开始…</p>}
          {running >= 0 && (
            <div className="flowline" style={{ marginTop: 12 }}>
              {STEPS.map(([t, d], i) => (
                <div key={i} className={'fstep ' + (i < running ? 'done' : i === running ? 'run' : 'pending')}>
                  <div className="dot">{i < running ? '✓' : i + 1}</div>
                  <div className="t">{t}</div><div className="d">{d}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {result && !submitted && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2>匹配结果 · 请确认要投递的比赛</h2>
            <span className="cap">共 {result.total} 个 · 已预选 {selected.size} 个</span>
          </div>
          <p className="cap" style={{ margin: '6px 0 12px' }}>✓ 高度匹配的已默认勾选；你可以勾选/取消任意比赛，确认后才会真正投递。</p>
          <div className="row" style={{ gap: 8, marginBottom: 12 }}>
            <button className="btn ghost sm" onClick={() => setSelected(new Set(result.results.map((r) => r.contest_id)))}>全选</button>
            <button className="btn ghost sm" onClick={() => setSelected(new Set(result.results.filter((r) => r.preselect).map((r) => r.contest_id)))}>仅推荐</button>
            <button className="btn ghost sm" onClick={() => setSelected(new Set())}>清空</button>
          </div>
          <div>
            {result.results.map((r, i) => {
              const on = selected.has(r.contest_id);
              const open = expanded.has(r.contest_id);
              const dl = r.contest.spec?.deliverables || [];
              return (
                <div key={r.contest_id} style={{ marginBottom: 10 }}>
                  <div className="subrow" onClick={() => toggle(r.contest_id)} style={{ cursor: 'pointer', marginBottom: 0, borderColor: on ? 'var(--c1)' : 'var(--line)', background: on ? 'rgba(106,92,255,.05)' : '#fff' }}>
                    <input type="checkbox" checked={on} readOnly style={{ width: 'auto', flexShrink: 0 }} />
                    <div className={'av ' + FILLS[i % FILLS.length]}>{r.suggestion === 'auto' ? '🏆' : '✨'}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{r.contest.title}
                        <span className="score" style={{ color: 'var(--c3)', marginLeft: 6 }}>{r.score}%</span>
                      </div>
                      <div className="row" style={{ gap: 6, marginTop: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                        {r.fee && <span style={{ fontSize: 11, fontWeight: 600, color: '#fff', background: 'var(--warn)', borderRadius: 7, padding: '2px 8px' }}>💰 报名费 {r.fee}</span>}
                        {r.matched?.length > 0 && (
                          <span style={{ fontSize: 12, color: 'var(--c1)', cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); toggleExpand(r.contest_id); }}>
                            命中 {r.matched.length} 个标签 {open ? '▴' : '▾'}
                          </span>
                        )}
                        {(r.contest.official_url || r.contest.source_url) && (
                          <a href={r.contest.official_url || r.contest.source_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} style={{ fontSize: 12, color: 'var(--c1)' }}>
                            ↗ {r.contest.official_url ? '官网' : '详情页'}
                          </a>
                        )}
                        {r.needsConfirm && <span className="tag t4" style={{ fontSize: 10.5 }}>需人工材料</span>}
                      </div>
                    </div>
                    {r.suggestion === 'auto' ? <span className="tag t3">推荐</span> : <span className="tag gray">可选</span>}
                  </div>
                  {open && (
                    <div className="card" style={{ marginTop: 4, padding: '10px 14px', background: '#faf9ff', fontSize: 12.5 }}>
                      <div style={{ marginBottom: 6 }}><b>命中标签：</b>{r.matched.map((t) => <span key={t} className="tag" style={{ marginRight: 4, fontSize: 11 }}>{t}</span>)}</div>
                      <div className="cap" style={{ marginBottom: 6 }}>赛事赛道：{(r.contest.tracks || []).join(' / ') || '—'}</div>
                      <div className="cap" style={{ marginBottom: 6 }}>匹配依据：{r.reasons.join('；')}</div>
                      {dl.length > 0 && <div className="cap">📋 该赛事提交清单：{dl.join('、')}（投递时自动打包可生成的材料）</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <button className="btn primary" style={{ marginTop: 8 }} disabled={submitting || selected.size === 0} onClick={doSubmit}>
            {submitting ? '投递中…' : `确认投递选中的 ${selected.size} 个 →`}
          </button>
        </div>
      )}

      {submitted && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2>投递完成</h2>
          <p className="cap" style={{ margin: '6px 0 12px' }}>已投递 {submitted.submitted} 个 · {submitted.pending} 个含版权/报名费等需你在比赛官网完成最后一步。</p>
          {submitted.results.map((r, i) => (
            <div className="subrow" key={r.submission_id} style={{ alignItems: 'flex-start' }}>
              <div className={'av ' + FILLS[i % FILLS.length]}>{r.status === 'submitted' ? '🏆' : '✨'}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600 }}>{r.contest.title}</div>
                <div className="cap" style={{ marginTop: 2 }}>{r.items?.length ? '📦 投递包含：' + r.items.join('、') : r.notes}</div>
                <div className="row" style={{ gap: 12, marginTop: 4 }}>
                  {r.package && <a className="cap" href={`/files/generated/${r.package}`} style={{ color: 'var(--c1)' }}>↓ 下载投递包 (ZIP)</a>}
                  {(r.contest.official_url || r.contest.source_url) && (
                    <a className="cap" href={r.contest.official_url || r.contest.source_url} target="_blank" rel="noreferrer" style={{ color: 'var(--c1)' }}>↗ {r.contest.official_url ? '去官网提交' : '赛事详情页'}</a>
                  )}
                </div>
              </div>
              {r.status === 'submitted' ? <span className="tag t3">✓ 已投</span> : <span className="tag t4">待确认</span>}
            </div>
          ))}
          <button className="btn primary" style={{ marginTop: 8 }} onClick={() => go('kanban')}>查看投递看板 →</button>
        </div>
      )}
    </>
  );
}

/* ───────── 截止提醒 ───────── */
function Calendar() {
  const [items, setItems] = useState([]);
  useEffect(() => { api.reminders().then(setItems); }, []);
  return (
    <>
      <span className="eyebrow">截止提醒 · 不再错过 DDL</span>
      <h1>即将到来的截止</h1>
      <div className="grid g2" style={{ marginTop: 18 }}>
        {items.length === 0 && <div className="card empty">暂无带截止日期的比赛。</div>}
        {items.map((c) => (
          <div className="card" key={c.id} style={{ borderLeft: `4px solid ${c.days_left <= 3 ? 'var(--warn)' : c.days_left <= 14 ? 'var(--c4)' : 'var(--c1)'}` }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h3>{c.title}</h3>{duePill(c.deadline)}
            </div>
            <div className="cap" style={{ marginTop: 8 }}>
              📅 {c.deadline} · {c.days_left < 0 ? '已截止' : `还剩 ${c.days_left} 天`}
              {c.days_left >= 0 && c.days_left <= 3 && ' · ⚠ 建议今天处理'}
            </div>
            <div className="metarow">{(c.tracks || []).map((t) => <span key={t}>{t}</span>)}</div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ───────── 投递看板 ───────── */
function Kanban({ showToast }) {
  const [subs, setSubs] = useState([]);
  const load = () => api.submissions().then(setSubs);
  useEffect(() => { load(); }, []);
  const cols = [
    ['pending_confirm', '待确认'], ['submitted', '已投递'], ['reviewing', '评审中'], ['result', '有结果'],
  ];
  const move = async (s, status) => { await api.patchSub(s.id, { status }); load(); showToast('已更新状态'); };

  return (
    <>
      <span className="eyebrow">投递进度 · 全程托管</span>
      <h1>投递看板</h1>
      <p className="lead" style={{ marginTop: 8, marginBottom: 18 }}>每次自动投递都生成回执。待确认项需你点「确认提交」，含版权/报名费等关键一步。</p>
      <div className="kb">
        {cols.map(([k, label]) => {
          const list = subs.filter((s) => s.status === k);
          return (
            <div className="kcol" key={k}>
              <h4>{label} <span>{list.length}</span></h4>
              {list.map((s) => (
                <div className="kcard" key={s.id}>
                  <b>{s.contest_title}</b>
                  <div className="cap" style={{ margin: '4px 0' }}>{s.work_title} · {s.match_score}%</div>
                  {s.notes && <div className="cap" style={{ color: 'var(--ink-soft)' }}>{s.notes}</div>}
                  {s.package_path && <a className="cap" style={{ color: 'var(--c1)', display: 'block', marginTop: 4 }} href={`/files/generated/${s.package_path}`} target="_blank" rel="noreferrer">↓ 下载投递包 (ZIP)</a>}
                  {s.adapted_path && <a className="cap" style={{ color: 'var(--mute)', display: 'block', marginTop: 2 }} href={`/files/adapted/${s.adapted_path}`} target="_blank" rel="noreferrer">↓ 仅适配主文件</a>}
                  <div className="row" style={{ marginTop: 8, gap: 6 }}>
                    {k === 'pending_confirm' && <button className="btn primary sm" onClick={() => move(s, 'submitted')}>确认提交</button>}
                    {k === 'submitted' && <button className="btn ghost sm" onClick={() => move(s, 'reviewing')}>标记评审中</button>}
                    {k === 'reviewing' && <button className="btn ghost sm" onClick={() => move(s, 'result')}>录入结果</button>}
                  </div>
                </div>
              ))}
              {list.length === 0 && <div className="cap" style={{ padding: '10px 2px' }}>—</div>}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ───────── 格式工具箱（转换 / 压缩） ───────── */
const TOOL_OPS = [
  { op: 'to_png', label: '转 PNG', need: 'image', q: false },
  { op: 'to_jpg', label: '转 JPG', need: 'image', q: true },
  { op: 'to_webp', label: '转 WebP', need: 'image', q: true },
  { op: 'compress', label: '压缩图片 (JPG/PNG/WebP)', need: 'image', q: true },
  { op: 'mp4_to_gif', label: 'MP4 转 GIF', need: 'ffmpeg', q: false },
  { op: 'compress_video', label: '压缩视频 (H.264)', need: 'ffmpeg', q: false },
  { op: 'compress_pdf', label: '压缩 PDF', need: 'gs', q: false },
];
function Toolbox({ showToast }) {
  const [caps, setCaps] = useState(null);
  const [file, setFile] = useState(null);
  const [op, setOp] = useState('to_png');
  const [quality, setQuality] = useState(80);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  useEffect(() => { api.toolCaps().then(setCaps); }, []);
  const curOp = TOOL_OPS.find((o) => o.op === op);
  const available = (o) => o.need === 'image' || (caps && caps[o.need]);

  const run = async () => {
    if (!file) return showToast('请先选择文件');
    setBusy(true); setResult(null);
    const form = new FormData(); form.append('file', file); form.append('op', op); form.append('quality', quality);
    try { const r = await api.convert(form); setResult(r); showToast(`完成：${r.before}MB → ${r.after}MB`); }
    catch (e) { showToast('转换失败: ' + (e.message || '')); }
    setBusy(false);
  };

  return (
    <>
      <span className="eyebrow">格式工具箱 · 匹配赛事不同要求</span>
      <h1>转换 · 压缩</h1>
      <p className="lead" style={{ marginTop: 8, marginBottom: 18 }}>图片格式互转与压缩本机即用；视频/PDF 需 ffmpeg / ghostscript。</p>

      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="field"><label>选择文件</label><input type="file" onChange={(e) => { setFile(e.target.files[0]); setResult(null); }} /></div>
          <div className="field"><label>操作</label>
            <select value={op} onChange={(e) => setOp(e.target.value)}>
              {TOOL_OPS.map((o) => <option key={o.op} value={o.op} disabled={!available(o)}>{o.label}{available(o) ? '' : '（需安装工具）'}</option>)}
            </select>
          </div>
          {curOp?.q && (
            <div className="field"><label>质量 / 压缩程度：{quality}</label>
              <input type="range" min="30" max="95" value={quality} onChange={(e) => setQuality(+e.target.value)} style={{ width: '100%' }} />
              <div className="cap">数值越低文件越小（图片有损压缩；PNG 为近无损调色板）</div>
            </div>
          )}
          <button className="btn primary" onClick={run} disabled={busy || (caps && curOp && !available(curOp))}>{busy ? '处理中…' : '开始转换'}</button>
        </div>

        <div className="card">
          <h3>结果</h3>
          {!result ? <p className="cap" style={{ marginTop: 10 }}>转换后在这里下载。</p>
            : <div style={{ marginTop: 10 }}>
                <div className="cap">{result.note}</div>
                <div style={{ fontFamily: 'var(--disp)', fontWeight: 700, fontSize: 20, margin: '8px 0' }}>{result.before}MB → {result.after}MB
                  {result.before > 0 && <span className="cap" style={{ marginLeft: 8, color: 'var(--ok)' }}>省 {Math.max(0, Math.round((1 - result.after / result.before) * 100))}%</span>}
                </div>
                <a className="btn primary block" href={result.url} download style={{ textDecoration: 'none', display: 'inline-block' }}>↓ 下载结果</a>
              </div>}
          {caps && (!caps.ffmpeg || !caps.gs) && (
            <div className="card" style={{ marginTop: 14, background: 'rgba(255,181,71,.1)', borderColor: 'rgba(255,181,71,.4)', padding: 14 }}>
              <div className="cap" style={{ fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>解锁更多转换（一次性）</div>
              {!caps.ffmpeg && <div className="cap">视频(MP4→GIF/压缩)：<code>brew install ffmpeg</code></div>}
              {!caps.gs && <div className="cap">PDF 压缩：<code>brew install ghostscript</code></div>}
              <div className="cap" style={{ marginTop: 4 }}>装好后重启后端即自动启用。</div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ───────── 参赛档案（字段可自由增减 + 输入校验） ───────── */
const DEFAULT_FIELDS = [{ label: '姓名', value: '' }, { label: '学校/机构', value: '' }, { label: '联系电话', value: '' }, { label: '邮箱', value: '' }];
const FIELD_PRESETS = ['指导老师', '身份证', '专业', '年级', '微信', '联系地址', '准考证号', '作品类别', '版权偏好'];
const MEMBER_FIELDS = [{ label: '姓名', value: '' }, { label: '分工/角色', value: '' }, { label: '学校/机构', value: '' }, { label: '联系电话', value: '' }, { label: '邮箱', value: '' }];
const MEMBER_PRESETS = ['身份证', '专业', '年级', '微信'];

const PHONE_RE = /^(?:1[3-9]\d{9}|0\d{2,3}-?\d{7,8})$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ID_RE = /^\d{17}[\dXx]$/;
function fieldType(label = '') {
  if (/手机|电话|phone|tel/i.test(label)) return 'phone';
  if (/邮箱|email|mail/i.test(label)) return 'email';
  if (/身份证|证件/.test(label)) return 'id';
  return 'text';
}
function fieldError(label, value) {
  const v = (value || '').trim();
  if (!v) return null;
  const t = fieldType(label);
  if (t === 'phone' && !PHONE_RE.test(v)) return '手机/座机号格式不正确';
  if (t === 'email' && !EMAIL_RE.test(v)) return '邮箱格式不正确';
  if (t === 'id' && !ID_RE.test(v)) return '身份证号应为 18 位（末位可为 X）';
  return null;
}
function listHasError(fields = []) { return fields.some((f) => fieldError(f.label, f.value)); }

function FieldList({ fields, onChange, presets }) {
  const set = (i, k, v) => { const f = fields.map((x, j) => j === i ? { ...x, [k]: v } : x); onChange(f); };
  const add = (label = '') => onChange([...fields, { label, value: '' }]);
  const del = (i) => onChange(fields.filter((_, j) => j !== i));
  return (
    <>
      {fields.map((f, i) => {
        const err = fieldError(f.label, f.value);
        return (
          <div key={i} style={{ marginBottom: 8 }}>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <input value={f.label} onChange={(e) => set(i, 'label', e.target.value)} placeholder="字段名" style={{ width: 122, flexShrink: 0, fontWeight: 600, fontSize: 13 }} />
              <input value={f.value} onChange={(e) => set(i, 'value', e.target.value)} placeholder={`填写${f.label || '内容'}`} style={{ flex: 1, borderColor: err ? 'var(--warn)' : undefined }} />
              <button className="btn ghost sm" style={{ color: 'var(--warn)', flexShrink: 0 }} onClick={() => del(i)} title="删除此字段">✕</button>
            </div>
            {err && <div className="cap" style={{ color: 'var(--warn)', marginTop: 3, marginLeft: 130 }}>⚠ {err}</div>}
          </div>
        );
      })}
      <div className="row" style={{ gap: 6, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn ghost sm" onClick={() => add('')}>+ 字段</button>
        {presets && presets.filter((l) => !fields.some((f) => f.label === l)).map((l) => (
          <button key={l} className="tag gray" style={{ cursor: 'pointer', border: 'none' }} onClick={() => add(l)}>+ {l}</button>
        ))}
      </div>
    </>
  );
}

function Profile({ showToast }) {
  const [p, setP] = useState({ mode: 'solo', fields: DEFAULT_FIELDS, members: [] });
  useEffect(() => {
    api.profile().then((d) => {
      const base = { mode: 'solo', members: [], ...d };
      if (!Array.isArray(base.fields)) {
        const legacy = [['姓名', d.name], ['学校/机构', d.school], ['联系电话', d.phone], ['邮箱', d.email], ['身份证', d.id_no]];
        base.fields = legacy.filter(([, v]) => v).map(([label, value]) => ({ label, value }));
        if (base.fields.length === 0) base.fields = DEFAULT_FIELDS.map((f) => ({ ...f }));
      }
      // 成员迁移成字段数组
      base.members = (base.members || []).map((m) => Array.isArray(m.fields) ? m : ({
        fields: [['姓名', m.name], ['分工/角色', m.role], ['学校/机构', m.school], ['联系电话', m.phone], ['邮箱', m.email], ['身份证', m.id_no]]
          .filter(([, v]) => v).map(([label, value]) => ({ label, value })),
      }));
      setP(base);
    });
  }, []);
  const set = (k, v) => setP((x) => ({ ...x, [k]: v }));
  const save = async () => {
    if (listHasError(p.fields) || (p.members || []).some((m) => listHasError(m.fields))) {
      return showToast('有字段格式不正确（红框处），请修正后再保存');
    }
    await api.saveProfile(p); showToast('档案已保存（插件填表时会自动带入）');
  };

  const members = p.members || [];
  const setMemberFields = (i, f) => setP((x) => ({ ...x, members: x.members.map((m, j) => j === i ? { ...m, fields: f } : m) }));
  const addMember = () => setP((x) => ({ ...x, members: [...(x.members || []), { fields: MEMBER_FIELDS.map((f) => ({ ...f })) }] }));
  const delMember = (i) => setP((x) => ({ ...x, members: (x.members || []).filter((_, k) => k !== i) }));
  const memberName = (m) => (m.fields || []).find((f) => f.label === '姓名')?.value;

  return (
    <>
      <span className="eyebrow">参赛档案 · 自动填表数据源</span>
      <h1>我的档案</h1>
      <p className="lead" style={{ marginTop: 8, marginBottom: 18 }}>字段可自由增减——不同比赛要什么就加什么。手机号/邮箱/身份证会自动校验格式。填一次，报名表单由插件自动带入。</p>

      <div className="row" style={{ gap: 8, marginBottom: 16 }}>
        <button className={'btn sm ' + (p.mode !== 'team' ? 'primary' : 'ghost')} onClick={() => set('mode', 'solo')}>👤 个人参赛</button>
        <button className={'btn sm ' + (p.mode === 'team' ? 'primary' : 'ghost')} onClick={() => set('mode', 'team')}>👥 小组参赛</button>
      </div>

      <div className="card" style={{ maxWidth: 680 }}>
        <h3 style={{ marginBottom: 12 }}>{p.mode === 'team' ? '队长 / 负责人信息' : '个人信息'}</h3>
        <FieldList fields={p.fields || []} onChange={(f) => set('fields', f)} presets={FIELD_PRESETS} />
        <div className="field" style={{ marginTop: 14 }}><label>作者声明 / 默认作品阐述</label><textarea value={p.statement || ''} onChange={(e) => set('statement', e.target.value)} placeholder="一段可复用的原创声明 / 创作说明…" /></div>
      </div>

      {p.mode === 'team' && (
        <div className="card" style={{ maxWidth: 680, marginTop: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3>团队成员（{members.length}）</h3>
            <div className="field" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ margin: 0 }}>团队名称</label>
              <input value={p.team_name || ''} onChange={(e) => set('team_name', e.target.value)} placeholder="队名" style={{ width: 180 }} />
            </div>
          </div>
          {members.length === 0 && <p className="cap" style={{ marginBottom: 10 }}>还没有成员。每位成员的字段都可单独增减。</p>}
          {members.map((m, i) => (
            <div key={i} className="card" style={{ background: '#faf9ff', marginBottom: 10, padding: 14 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13.5 }}>成员 {i + 1}{memberName(m) ? ` · ${memberName(m)}` : ''}</b>
                <span className="cap" style={{ color: 'var(--warn)', cursor: 'pointer' }} onClick={() => delMember(i)}>移除成员</span>
              </div>
              <FieldList fields={m.fields || []} onChange={(f) => setMemberFields(i, f)} presets={MEMBER_PRESETS} />
            </div>
          ))}
          <button className="btn ghost sm" onClick={addMember}>+ 添加成员</button>
        </div>
      )}

      <div style={{ maxWidth: 680, marginTop: 16 }}><button className="btn primary" onClick={save}>保存档案</button></div>
    </>
  );
}
