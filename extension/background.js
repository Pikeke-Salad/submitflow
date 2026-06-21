// 后台 service worker：集中处理与 SubmitFlow 后端的通信
const DEFAULT_API = 'http://localhost:4000';

async function apiBase() {
  const { apiBase } = await chrome.storage.sync.get('apiBase');
  return apiBase || DEFAULT_API;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get('apiBase', ({ apiBase }) => {
    if (!apiBase) chrome.storage.sync.set({ apiBase: DEFAULT_API });
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const base = await apiBase();
    try {
      if (msg.type === 'collect') {
        const res = await fetch(`${base}/api/collect`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: msg.text, url: msg.url }),
        });
        sendResponse({ ok: res.ok, data: await res.json() });
      } else if (msg.type === 'parse') {
        const res = await fetch(`${base}/api/parse`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: msg.text, url: msg.url }),
        });
        sendResponse({ ok: res.ok, data: await res.json() });
      } else if (msg.type === 'prefill') {
        const res = await fetch(`${base}/api/prefill`);
        sendResponse({ ok: res.ok, data: await res.json() });
      } else if (msg.type === 'health') {
        const res = await fetch(`${base}/api/health`);
        sendResponse({ ok: res.ok, data: await res.json() });
      } else if (msg.type === 'api') {
        // 通用代理：{ method, path, body }
        const res = await fetch(`${base}${msg.path}`, {
          method: msg.method || 'GET',
          headers: msg.body ? { 'Content-Type': 'application/json' } : undefined,
          body: msg.body ? JSON.stringify(msg.body) : undefined,
        });
        sendResponse({ ok: res.ok, data: await res.json().catch(() => null) });
      }
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
  })();
  return true; // 异步响应
});
