const $ = (id) => document.getElementById(id);

chrome.storage.sync.get('apiBase', ({ apiBase }) => {
  $('api').value = apiBase || 'http://localhost:4000';
  checkHealth();
});

function checkHealth() {
  chrome.runtime.sendMessage({ type: 'health' }, (r) => {
    const el = $('stat');
    if (r && r.ok) {
      el.className = 'stat on';
      el.textContent = `已连接 · AI引擎：${r.data.llm === 'on' ? r.data.model : '启发式规则'}`;
    } else {
      el.className = 'stat off';
      el.textContent = '后端未连接，请先启动 App（npm start）';
    }
  });
}

$('save').onclick = () => {
  const v = $('api').value.trim().replace(/\/$/, '');
  chrome.storage.sync.set({ apiBase: v }, () => { $('save').textContent = '已保存 ✓'; setTimeout(checkHealth, 300); });
};
$('open').onclick = () => chrome.tabs.create({ url: 'http://localhost:5173' });

// 收录当前页（公众号 / 小红书 / 任意比赛页）—— 抓取可见文字交后端解析
$('collectpage').onclick = async () => {
  const msg = $('collectmsg');
  msg.textContent = '正在读取当前页…';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => (document.body ? document.body.innerText.slice(0, 12000) : ''),
    });
    if (!result || result.length < 40) { msg.textContent = '页面文字太少，可能未加载完，稍等再试'; return; }
    const r = await api('POST', '/api/collect', { text: result, url: tab.url });
    msg.textContent = r && r.ok ? `✓ 已收录：${(r.data.contest && r.data.contest.title || '').slice(0, 24)}` : '收录失败，检查后端是否运行';
  } catch (e) { msg.textContent = '失败：' + e.message; }
};

// ── 用当前页补全比赛官网 ──
function api(method, path, body) {
  return new Promise((r) => chrome.runtime.sendMessage({ type: 'api', method, path, body }, r));
}
async function loadMissing() {
  const r = await api('GET', '/api/contests');
  const sel = $('missing');
  if (!r || !r.ok) { sel.innerHTML = '<option>后端未连接</option>'; return; }
  const missing = r.data.filter((c) => !c.official_url);
  if (!missing.length) { sel.innerHTML = '<option value="">（所有比赛都已有官网）</option>'; return; }
  sel.innerHTML = missing.map((c) => `<option value="${c.id}">${c.title.slice(0, 30)}</option>`).join('');
}
$('setofficial').onclick = async () => {
  const id = $('missing').value;
  if (!id) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const r = await api('PATCH', `/api/contests/${id}`, { official_url: tab.url });
  $('setmsg').textContent = r && r.ok ? '✓ 已把当前页设为该比赛官网' : '设置失败';
  if (r && r.ok) loadMissing();
};
loadMissing();
