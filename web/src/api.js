const base = '';

export const tokenStore = {
  get: () => localStorage.getItem('sf_token') || '',
  set: (t) => localStorage.setItem('sf_token', t),
  clear: () => localStorage.removeItem('sf_token'),
};

async function req(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  const token = tokenStore.get();
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(base + url, { ...opts, headers });
  if (res.status === 401) { tokenStore.clear(); window.dispatchEvent(new Event('sf-logout')); }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

export const api = {
  register: (email, password, username) => req('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, username }) }),
  login: (email, password) => req('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }),
  me: () => req('/api/auth/me'),
  adminOverview: () => req('/api/admin/overview'),
  adminUsers: () => req('/api/admin/users'),
  adminUserWorks: (id) => req(`/api/admin/users/${id}/works`),
  adminSubmissions: () => req('/api/admin/submissions'),
  adminContests: () => req('/api/admin/contests'),
  health: () => req('/api/health'),
  seed: () => req('/api/seed', { method: 'POST' }),
  reset: () => req('/api/reset', { method: 'POST' }),
  sources: () => req('/api/sources'),
  crawl: (limit = 30, source) => req('/api/sources/crawl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limit, source }) }),
  contests: () => req('/api/contests'),
  deleteContest: (id) => req(`/api/contests/${id}`, { method: 'DELETE' }),
  patchContest: (id, body) => req(`/api/contests/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  resolveChannel: (id) => req(`/api/contests/${id}/resolve-channel`, { method: 'POST' }),
  refineTracks: (id) => req(`/api/contests/${id}/refine-tracks`, { method: 'POST' }),
  parse: (text, url) => req('/api/parse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, url }) }),
  collect: (text, url) => req('/api/collect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, url }) }),
  collectUrls: (urls) => req('/api/collect-urls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ urls }) }),
  works: () => req('/api/works'),
  uploadWork: (form) => req('/api/works', { method: 'POST', body: form }),
  patchWork: (id, body) => req(`/api/works/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  addWorkFile: (id, form) => req(`/api/works/${id}/files`, { method: 'POST', body: form }),
  describeWork: (id) => req(`/api/works/${id}/describe`, { method: 'POST' }),
  genBoard: (id) => req(`/api/works/${id}/board`, { method: 'POST' }),
  genDeck: (id) => req(`/api/works/${id}/deck`, { method: 'POST' }),
  genMembers: () => req('/api/generate/members', { method: 'POST' }),
  toolCaps: () => req('/api/tools/capabilities'),
  convert: (form) => req('/api/tools/convert', { method: 'POST', body: form }),
  deleteWork: (id) => req(`/api/works/${id}`, { method: 'DELETE' }),
  deleteWorkFile: (id, fid) => req(`/api/works/${id}/files/${fid}`, { method: 'DELETE' }),
  automatch: (id) => req(`/api/works/${id}/automatch`, { method: 'POST' }),
  submitWork: (id, contest_ids) => req(`/api/works/${id}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contest_ids }) }),
  assistant: (message, contest_id) => req('/api/assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, contest_id }) }),
  submissions: () => req('/api/submissions'),
  confirm: (id) => req(`/api/submissions/${id}/confirm`, { method: 'POST' }),
  patchSub: (id, body) => req(`/api/submissions/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  reminders: () => req('/api/reminders'),
  profile: () => req('/api/profile'),
  saveProfile: (body) => req('/api/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
};
