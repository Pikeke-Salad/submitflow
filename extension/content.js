// 内容脚本：检测比赛页 → 浮标「收赛」；投稿页 → 自动填表
(function () {
  const KEYWORDS = [
    '设计大赛', '征集', '比赛', '大赛', '投稿', '参赛', '截止', '赛道', '奖项', '报名',
    '黑客松', 'hackathon', 'aigc', 'ai绘画', '文生图', 'ai短片', 'ai视频',
    '算法', '编程', '代码', 'kaggle', '天池', '数据科学', '机器学习', '大模型', 'agent',
    '摄影', '短片', '创新创业', '创意', '广告',
    'competition', 'contest', 'awards', 'call for', 'challenge', 'submit',
  ];
  const bodyText = () => document.body ? document.body.innerText : '';

  function looksLikeContest() {
    const t = bodyText().slice(0, 6000);
    let hits = 0;
    for (const k of KEYWORDS) if (t.includes(k)) hits++;
    return hits >= 3;
  }

  function send(type, payload) {
    return new Promise((resolve) => chrome.runtime.sendMessage({ type, ...payload }, resolve));
  }

  // ── 浮标 ──
  function mountBadge() {
    if (document.getElementById('sf-badge')) return;
    const badge = document.createElement('div');
    badge.id = 'sf-badge';
    badge.innerHTML = `<span class="sf-ico">🧩</span><span class="sf-txt">识别到比赛 · 收赛</span>`;
    document.documentElement.appendChild(badge);
    badge.addEventListener('click', openPanel);
  }

  async function openPanel() {
    if (document.getElementById('sf-panel')) { document.getElementById('sf-panel').remove(); return; }
    const panel = document.createElement('div');
    panel.id = 'sf-panel';
    panel.innerHTML = `<div class="sf-head">🧩 SubmitFlow 解析此页 <span id="sf-close">✕</span></div>
      <div class="sf-body"><div class="sf-loading">解析中…</div></div>`;
    document.documentElement.appendChild(panel);
    panel.querySelector('#sf-close').onclick = () => panel.remove();

    const text = bodyText().slice(0, 12000);
    const r = await send('parse', { text, url: location.href });
    const body = panel.querySelector('.sf-body');
    if (!r || !r.ok) { body.innerHTML = `<div class="sf-err">后端未连接。请先启动 SubmitFlow App（localhost:4000）。</div>`; return; }
    const p = r.data;
    body.innerHTML = `
      <div class="sf-title">${esc(p.title || '未命名比赛')}</div>
      <div class="sf-meta">${p._engine === 'llm' ? 'AI 解析' : '规则解析'}</div>
      <div class="sf-spec">
        ${row('截止', p.deadline)}
        ${row('赛道', (p.tracks || []).join(' / '))}
        ${row('尺寸', p.spec?.size)}
        ${row('格式', p.spec?.format)}
        ${row('大小', p.spec?.max_size_mb ? '≤' + p.spec.max_size_mb + 'MB' : '')}
        ${row('奖项', p.spec?.awards)}
      </div>
      <button id="sf-collect" class="sf-btn">+ 收入赛事库</button>`;
    body.querySelector('#sf-collect').onclick = async (e) => {
      e.target.textContent = '收入中…';
      const c = await send('collect', { text, url: location.href });
      e.target.textContent = c && c.ok ? '✓ 已收入赛事库' : '失败，请检查后端';
      e.target.classList.add('done');
    };
  }

  const row = (k, v) => v ? `<div class="sf-row"><span>${k}</span><b>${esc(String(v))}</b></div>` : '';
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  // ── 投稿页：自动填表 ──
  function looksLikeForm() {
    return document.querySelectorAll('input[type=text],input[type=email],input[type=tel],textarea').length >= 2
      && /投稿|报名|提交作品|register|submit/i.test(bodyText().slice(0, 3000));
  }

  async function offerPrefill() {
    if (document.getElementById('sf-fillbtn')) return;
    const btn = document.createElement('div');
    btn.id = 'sf-fillbtn';
    btn.textContent = '✨ 用我的档案自动填表';
    document.documentElement.appendChild(btn);
    btn.onclick = async () => {
      const r = await send('prefill', {});
      if (!r || !r.ok) { btn.textContent = '后端未连接'; return; }
      const filled = autofill(r.data);
      btn.textContent = `已填 ${filled} 个字段`;
    };
  }

  // 字段标签 → 表单提示词 的同义词
  const SYN = {
    '姓名': /姓名|名字|name|作者/i, '学校/机构': /学校|机构|单位|school/i, '学校': /学校|机构|单位|school/i,
    '分工/角色': /分工|角色|职责|role/i, '联系电话': /电话|手机|phone|tel|mobile/i, '邮箱': /邮箱|email|e-?mail/i,
    '身份证': /身份证|证件号?|id\s*card|证件/i, '指导老师': /指导老师|指导教师|导师|advisor|instructor|teacher/i,
    '专业': /专业|major/i, '年级': /年级|grade/i, '微信': /微信|wechat/i, '联系地址': /地址|address/i, '准考证号': /准考证/i,
  };
  const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

  // 从表单提示词中识别"第几位成员"（成员1/队员二/第3位/作者2/member 2）
  function memberIndex(hint) {
    let m = hint.match(/(?:成员|队员|作者|参赛者|队友|member)\s*([0-9]{1,2})/i);
    if (m) return +m[1];
    m = hint.match(/(?:成员|队员|作者|第)\s*([一二三四五六七八九十])/);
    if (m) return CN_NUM[m[1]];
    m = hint.match(/第\s*([0-9]{1,2})\s*(?:位|名|个|人)/);
    if (m) return +m[1];
    return null;
  }
  // 在一组字段里按提示词找匹配值
  function valueFromFields(fields, hint) {
    for (const f of (fields || [])) {
      if (!f || !f.value) continue;
      const re = SYN[f.label];
      if ((re && re.test(hint)) || (f.label && hint.includes(f.label))) return f.value;
    }
    return null;
  }

  function autofill(data) {
    const p = data.profile || {};
    const members = Array.isArray(p.members) ? p.members : [];
    const setVal = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    let n = 0;
    document.querySelectorAll('input,textarea').forEach((el) => {
      if (el.value) return;
      const hint = (el.name || '') + ' ' + (el.placeholder || '') + ' ' + (el.id || '') + ' ' + labelFor(el);

      // 1) 团队级：队名 / 团队名称
      if (/团队名称|队名|团队名|team\s*name/i.test(hint) && p.team_name) { setVal(el, p.team_name); n++; return; }

      // 2) 多人表单：识别"成员N"并仅从该成员取值（不回退到队长，避免错填）
      const idx = memberIndex(hint);
      if (idx) {
        const mem = members[idx - 1];
        if (mem) { const v = valueFromFields(mem.fields, hint); if (v) { setVal(el, v); n++; } }
        return;
      }

      // 3) 主档案（个人 / 队长）自定义字段
      const v = valueFromFields(p.fields, hint);
      if (v) { setVal(el, v); n++; return; }

      // 4) 作品名 / 作品说明
      if (/作品名|title|题目/i.test(hint) && data.work_title) { setVal(el, data.work_title); n++; return; }
      if (/简介|说明|阐述|声明|description|statement/i.test(hint) && p.statement) { setVal(el, p.statement); n++; return; }
    });
    return n;
  }
  function labelFor(el) {
    if (el.id) { const l = document.querySelector(`label[for="${el.id}"]`); if (l) return l.innerText; }
    const p = el.closest('label'); return p ? p.innerText : '';
  }

  // ── 插件内 AI 助手：对当前网页提问（任意赛事页/官网/集合站）──
  function apiCall(method, path, body) {
    return new Promise((resolve) => chrome.runtime.sendMessage({ type: 'api', method, path, body }, resolve));
  }
  function mountAssistant() {
    if (document.getElementById('sf-ai-fab')) return;
    const fab = document.createElement('div');
    fab.id = 'sf-ai-fab';
    fab.textContent = '🤖';
    document.documentElement.appendChild(fab);

    // 拖动 vs 点击
    let dragging = false, moved = false, sx, sy, ox, oy;
    fab.addEventListener('mousedown', (e) => {
      dragging = true; moved = false; sx = e.clientX; sy = e.clientY;
      const r = fab.getBoundingClientRect(); ox = r.left; oy = r.top; e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      if (Math.abs(e.clientX - sx) > 4 || Math.abs(e.clientY - sy) > 4) moved = true;
      fab.style.left = Math.max(4, ox + e.clientX - sx) + 'px';
      fab.style.top = Math.max(4, oy + e.clientY - sy) + 'px';
      fab.style.right = 'auto'; fab.style.bottom = 'auto';
    });
    window.addEventListener('mouseup', () => { if (dragging && !moved) togglePanel(); dragging = false; });

    function togglePanel() {
      const ex = document.getElementById('sf-ai-panel');
      if (ex) { ex.remove(); return; }
      const p = document.createElement('div');
      p.id = 'sf-ai-panel';
      p.innerHTML = `
        <div class="sf-ai-head">🤖 SubmitFlow 助手 · 问当前页 <span id="sf-ai-x">✕</span></div>
        <div class="sf-ai-body" id="sf-ai-body">
          <div class="sf-ai-msg ai">我能帮你读这个页面。试试问：主办方是谁、这是第几届、什么时候截止、有哪些赛道、要不要报名费、怎么投递。</div>
          <div class="sf-ai-presets">
            <span>主办方是谁</span><span>有哪些赛道</span><span>什么时候截止</span><span>要报名费吗</span><span>怎么投递</span>
          </div>
        </div>
        <div class="sf-ai-foot"><input id="sf-ai-in" placeholder="问问这个页面…"><button id="sf-ai-send">问</button></div>`;
      // 定位到 fab 附近
      const r = fab.getBoundingClientRect();
      p.style.left = Math.min(r.left, window.innerWidth - 340) + 'px';
      p.style.top = Math.max(10, r.top - 420) + 'px';
      document.documentElement.appendChild(p);
      // 面板可拖动
      const head = p.querySelector('.sf-ai-head');
      let pd = false, psx, psy, pox, poy;
      head.addEventListener('mousedown', (e) => { if (e.target.id === 'sf-ai-x') return; pd = true; psx = e.clientX; psy = e.clientY; const pr = p.getBoundingClientRect(); pox = pr.left; poy = pr.top; e.preventDefault(); });
      window.addEventListener('mousemove', (e) => { if (!pd) return; p.style.left = (pox + e.clientX - psx) + 'px'; p.style.top = Math.max(4, poy + e.clientY - psy) + 'px'; });
      window.addEventListener('mouseup', () => { pd = false; });

      p.querySelector('#sf-ai-x').onclick = () => p.remove();
      const body = p.querySelector('#sf-ai-body');
      const input = p.querySelector('#sf-ai-in');
      const add = (text, cls) => { const d = document.createElement('div'); d.className = 'sf-ai-msg ' + cls; d.textContent = text; body.appendChild(d); body.scrollTop = body.scrollHeight; return d; };
      async function ask(q) {
        if (!q.trim()) return; add(q, 'me'); input.value = '';
        const loading = add('思考中…', 'ai');
        const pageText = (document.body ? document.body.innerText : '').slice(0, 12000);
        const r = await apiCall('POST', '/api/assistant/page', { message: q, text: pageText, url: location.href });
        loading.textContent = (r && r.ok && r.data && r.data.reply) ? r.data.reply.replace(/\*\*/g, '') : (r && r.data && r.data.error) || '没读到答案，可能页面还没加载完或后端未连接';
        body.scrollTop = body.scrollHeight;
      }
      p.querySelector('#sf-ai-send').onclick = () => ask(input.value);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ask(input.value); });
      p.querySelectorAll('.sf-ai-presets span').forEach((s) => s.onclick = () => ask(s.textContent));
    }
  }

  // ── 启动 ──
  function init() {
    // 不在 SubmitFlow App 自己的页面上注入（它本身已内置助手），避免出现两个
    if (document.querySelector('meta[name="submitflow-app"]')) return;
    if (looksLikeContest()) mountBadge();
    if (looksLikeForm()) offerPrefill();
    mountAssistant(); // 任意其它页面都挂上 AI 助手
  }
  if (document.readyState === 'complete') init();
  else window.addEventListener('load', init);
})();
