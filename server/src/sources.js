// 赛事源抓取：从聚合站列表页提取所有赛事链接，逐个抓详情页并解析入库
import { parseContest, inferCategory, assessPrestige, pickOfficialFromText } from './llm.js';

// 基础设施 / 社交 / 聚合站自身：一律拒绝
const DENY = ['shejijingsai.com', '52shejisai.com', 'w3.org', 'googleapis', 'gstatic', 'jsdelivr', 'bootcss', 'cnzz', '51.la', 'beian', 'miit.gov', 'baidu.com', 'pan.baidu', 'google.com', 'doubleclick', 'weibo.com', 'facebook', 'twitter', 'instagram', 'jquery', 'cdn.', 'gov.cn/icp', 'qq.com/connect', 'sina.com', 'addthis', 'jiathis', 'bdstatic'];
// 通用报名/表单平台：只有「赛事专属深链」（带 id/数字路径）才算有效，主页无意义
const PLATFORM = ['mike-x.com', 'chuangsaiyun.com', 'univs.org', 'jinshuju', 'wjx.cn', 'wenjuan', 'jsform', 'mikecrm'];

function cleanUrl(u) {
  return String(u).replace(/&amp;/g, '&').replace(/[，。；、）)】」』"'>,;\s].*$/, '').replace(/[（(【「『].*$/, '').trim();
}
function isBareHome(u) {
  const p = u.replace(/^https?:\/\/[^/]+/i, '');
  return (p === '' || /^\/(home|index([._-][a-z]+)?)?\/?$/i.test(p)) && !/[?#]/.test(u);
}
function acceptableOfficial(u, selfDomain) {
  if (!/^https?:\/\//i.test(u)) return false;
  const dom = u.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
  if (dom.includes(selfDomain) || DENY.some((d) => dom.includes(d))) return false;
  if (PLATFORM.some((d) => dom.includes(d))) return /[?#].*\d/.test(u) || /\/[a-z]*\d{2,}/i.test(u); // 仅深链
  return true; // 独立外部域名（含其主页）= 比赛官网
}

// 从详情页提取「比赛官网/报名页」链接（保守：宁缺勿错，错的交给插件补全）
function extractOfficialUrl(html, selfDomain) {
  const re = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const links = []; let m;
  while ((m = re.exec(html))) {
    const href = cleanUrl(m[1]); const txt = m[2].replace(/<[^>]+>/g, '').trim();
    if (acceptableOfficial(href, selfDomain)) links.push({ href, txt });
  }
  // 1) 锚文本明确是「官网/报名/参赛入口」
  const pref = links.find((l) => /官网|官方网站|报名|进入|参赛|投稿|大赛网站|活动官网|官方/.test(l.txt));
  if (pref) return pref.href;
  // 2) 正文「官网：http...」
  const tm = html.replace(/<[^>]+>/g, ' ').match(/(?:官网|官方网站|报名网址|报名入口|大赛网站|活动网站|参赛网址)[：:\s]*(https?:\/\/[^\s"'<]+)/);
  if (tm) { const u = cleanUrl(tm[1]); if (acceptableOfficial(u, selfDomain)) return u; }
  // 3) 全页恰好只有一个合格外链 → 视为官网；否则留空交给插件
  return links.length === 1 ? links[0].href : null;
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

// 已配置的赛事源（可继续扩展）
export const SOURCES = [
  {
    id: 'shejijingsai',
    name: '设计竞赛网',
    home: 'https://www.shejijingsai.com',
    // 列表页（首页 + 若干分类/翻页），用于收集详情链接
    listUrls: [
      'https://www.shejijingsai.com/',
      'https://www.shejijingsai.com/index_2.html',
      'https://www.shejijingsai.com/index_3.html',
    ],
    linkRe: /https?:\/\/www\.shejijingsai\.com\/20\d{2}\/\d{2}\/\d+\.html/g,
    titleSuffix: / - 设计竞赛网\s*$/,
  },
  {
    id: '52shejisai',
    name: '我爱设计赛网',
    home: 'https://www.52shejisai.com',
    listUrls: ['https://www.52shejisai.com/', 'https://www.52shejisai.com/category/shejisai'],
    linkRe: /https?:\/\/www\.52shejisai\.com\/\d{4,}\.html/g,
    titleSuffix: /[\s\-_|]+我爱设计赛网.*$/,
  },
];

async function fetchText(url, ms = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN' }, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.text();
  } catch { return null; } finally { clearTimeout(timer); }
}

function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|br|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}

// og:image / twitter:image —— 站点对外展示用的主图，通常最适合做封面
function extractOgImage(html, baseUrl) {
  const m = html.match(/<meta[^>]+property=["']og:image(?::url)?["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i)
    || html.match(/<meta[^>]+name=["']twitter:image["'][^>]*content=["']([^"']+)["']/i);
  if (!m) return null;
  try { return new URL(m[1].replace(/&amp;/g, '&'), baseUrl).href; } catch { return null; }
}

// 提取公告正文图片（含报名/联系二维码），解析为绝对地址；og:image 优先
function extractImages(html, baseUrl) {
  const deny = /logo|icon|sprite|banner|avatar|advert|\bads?[_-]|blank|spacer|pixel|loading|share|guanggao|gg_|nav_|header|footer|weixin\.png|erweima_top|kefu|客服|无边框|toolbar|side[_-]?bar|float/i;
  const found = [];
  const re = /<img\b[^>]*>/gi; let m;
  while ((m = re.exec(html))) {
    const tag = m[0];
    const src = (tag.match(/(?:data-original|data-src|data-echo|data-lazy-src|src)\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (!src || /^data:/.test(src)) continue;
    if (deny.test(src)) continue;
    if (!/\.(jpe?g|png|gif|webp|bmp)(\?|#|$)/i.test(src)) continue;
    let abs; try { abs = new URL(src, baseUrl).href; } catch { continue; }
    if (!found.includes(abs)) found.push(abs);
  }
  // 优先正文/上传目录里的图（过滤站点装饰图）；同时保留疑似二维码
  const contentish = found.filter((u) => /\/(upload|uploads|ueditor|editor|images?|content|attach|file|201\d|202\d)\//i.test(u) || /(qr|erweima|ewm|code|二维码)/i.test(u));
  const list = contentish.length ? contentish : found;
  const og = extractOgImage(html, baseUrl);
  return [...new Set([...(og ? [og] : []), ...list])].slice(0, 30);
}

function extractTitle(html, suffix) {
  const m = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (!m) return null;
  let t = m[1].replace(/&amp;/g, '&').trim();
  if (suffix) t = t.replace(suffix, '').trim();
  return t || null;
}

// 简单并发池
async function pool(items, n, fn) {
  const out = []; let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  });
  await Promise.all(workers);
  return out;
}

// 抓取一个源：返回解析后的赛事对象数组（未入库）
export async function crawlSource(source, { limit = 30, useLLM = false } = {}) {
  // 1) 收集详情链接
  const links = new Set();
  for (const lu of source.listUrls) {
    const html = await fetchText(lu);
    if (!html) continue;
    const found = html.match(source.linkRe) || [];
    found.forEach((u) => links.add(u.split('#')[0]));
    if (links.size >= limit * 1.5) break;
  }
  const urls = [...links].slice(0, limit);

  // 2) 逐个抓详情并解析
  const results = await pool(urls, 6, async (url) => {
    const html = await fetchText(url);
    if (!html) return null;
    const title = extractTitle(html, source.titleSuffix);
    const text = htmlToText(html).slice(0, 8000);
    if (!text || text.length < 80) return null;

    let parsed;
    if (useLLM) {
      parsed = await parseContest({ text, url });
    } else {
      // 仅用本地启发式（快、免费、离线）
      const mod = await import('./llm.js');
      parsed = { ...mod.heuristicParse(text, url), _engine: 'heuristic' };
    }
    // 用干净的标题分类，避免被页面导航菜单里的其它品类词污染
    const titleCat = inferCategory(title || parsed.title || '');
    const realTitle = (title || parsed.title || '未命名比赛').slice(0, 80);
    const officialUrl = extractOfficialUrl(html, source.home.replace(/^https?:\/\/(www\.)?/, '')) || parsed.official_url || null;
    const spec = parsed.spec || {};
    const { prestige, prestige_label } = assessPrestige({ title: realTitle, organizer: parsed.organizer || '', spec, text });
    return {
      title: realTitle,
      organizer: parsed.organizer || null,         // 抓不到主办方就留空，不再误填站名
      category: titleCat,
      source_url: url,                              // 聚合站来源页（保留备查）
      official_url: officialUrl,                    // 比赛真实官网/报名页
      deadline: parsed.deadline || null,
      tracks: parsed.tracks || [],
      ai_tags: parsed.ai_tags || [],
      themes: parsed.themes || [],
      spec,                                         // 含 awards(奖金) / entry_fee(报名费)
      quality_tier: parsed.quality_tier || 'B',
      prestige, prestige_label,
      images: extractImages(html, url),
      description: text.slice(0, 220).replace(/\s+/g, ' '),
      raw_text: text,
      _from: source.name,
    };
  });

  return results.filter(Boolean);
}

// 从（官网）正文里精确抽取赛道/类别列表
export function extractTracksFromText(text = '') {
  const t = String(text).replace(/[ \t]+/g, ' ');
  const anchorRe = /(参赛类别|作品类别|征集类别|赛道设置|组别设置|竞赛单元|征集方向|设计类别|类别设置|参赛组别|赛道|组别|类别)/;
  const at = t.search(anchorRe);
  if (at < 0) return [];
  let seg = t.slice(at, at + 600);
  seg = seg.split(/(奖项设置|奖励设置|奖金|报名方式|报名时间|参赛要求|提交要求|评审|联系方式|参赛对象|征集时间|截止|投稿要求)/)[0];
  const items = [];
  // 枚举标记： （一） / 1. / ① / A.
  const reA = /(?:[（(][一二三四五六七八九十\d]{1,3}[）)]|[0-9]{1,2}[\.、]|[①②③④⑤⑥⑦⑧⑨⑩⑪⑫]|[A-H][\.、])\s*([^（()）\d①-⑫、，,；;。\n]{2,20})/g;
  let m; while ((m = reA.exec(seg))) { const v = m[1].replace(/[：:].*$/, '').trim(); if (v.length >= 2) items.push(v); }
  // 退而求其次：顿号/逗号分隔、以 设计/类/组/单元 结尾的短语
  if (items.length < 2) {
    for (const part of seg.split(/[、，,；;]/)) {
      const p = part.replace(/[：:].*$/, '').trim();
      if (/(设计|类|组|单元|方向|赛道)$/.test(p) && p.length >= 2 && p.length <= 20) items.push(p);
    }
  }
  return [...new Set(items.map((s) => s.trim()).filter((s) => s.length >= 2 && s.length <= 20))].slice(0, 14);
}

// 抓官网/来源页 → 精确识别赛道
export async function refineTracks(contest) {
  const url = contest.official_url || contest.source_url;
  if (!url) return { tracks: [], from: null };
  const html = await fetchText(url, 18000);
  if (!html) return { tracks: [], from: url, error: '无法抓取该页（可能需登录/动态渲染）' };
  const text = htmlToText(html);
  return { tracks: extractTracksFromText(text), from: url };
}

// 按关键词联网搜索"投递渠道/官网"
// 优先用 Serper.dev（需 SERPER_API_KEY，可靠）；否则退回 DuckDuckGo HTML（免 key，可能被限流）
const MEDIA_DOM = /sohu|weibo|zhihu|baijiahao|baike\.baidu|baidu\.com|jianshu|csdn|163\.com|toutiao|xiaohongshu|douban|bilibili|mp\.weixin|shejijingsai|52shejisai|sina\.|qq\.com\/?$/i;
const classify = (url, title) => {
  const dom = String(url).replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
  return { url, domain: dom, title: String(title || '').slice(0, 80), likelyOfficial: !MEDIA_DOM.test(dom) };
};

async function searchSerper(query) {
  const key = process.env.SERPER_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST', headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: query, gl: 'cn', hl: 'zh-cn', num: 10 }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.organic || []).map((o) => classify(o.link, o.title));
  } catch { return null; }
}

async function searchDDG(query) {
  const html = await fetchText('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query), 18000);
  if (!html) return [];
  const out = []; const seen = new Set();
  const re = /result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(html))) {
    let href = m[1].replace(/&amp;/g, '&');
    const um = href.match(/uddg=([^&]+)/);
    if (um) { try { href = decodeURIComponent(um[1]); } catch { continue; } }
    if (!/^https?:\/\//i.test(href)) continue;
    const c = classify(href, m[2].replace(/<[^>]+>/g, '').trim());
    if (seen.has(c.domain)) continue; seen.add(c.domain);
    out.push(c);
    if (out.length >= 8) break;
  }
  return out;
}

export async function searchChannel(query) {
  const viaApi = await searchSerper(query);
  const list = (viaApi && viaApi.length) ? viaApi : await searchDDG(query);
  const seen = new Set(); const out = [];
  for (const c of list) { if (seen.has(c.domain)) continue; seen.add(c.domain); out.push(c); if (out.length >= 8) break; }
  out.sort((a, b) => (b.likelyOfficial ? 1 : 0) - (a.likelyOfficial ? 1 : 0));
  return { engine: (viaApi && viaApi.length) ? 'serper' : 'ddg', candidates: out };
}

// 抓取任意单个 URL（公众号文章 / 比赛官网 / 任意网页）→ 解析成赛事对象
export async function crawlUrl(url) {
  const html = await fetchText(url, 18000);
  if (!html) return null;
  const self = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  let title = extractTitle(html, /\s*[-_|·–—]\s*[^-_|·–—]{0,12}$/); // 去掉尾部站名
  const text = htmlToText(html).slice(0, 9000);
  if (!text || text.length < 60) return null;
  const parsed = await parseContest({ text, url });
  const officialUrl = extractOfficialUrl(html, self) || parsed.official_url || null;
  const realTitle = (title || parsed.title || '未命名比赛').slice(0, 80);
  const category = inferCategory(realTitle) !== '其他' ? inferCategory(realTitle) : (parsed.category || '其他');
  const spec = parsed.spec || {};
  const { prestige, prestige_label } = assessPrestige({ title: realTitle, organizer: parsed.organizer || '', spec, text });
  return {
    title: realTitle, organizer: parsed.organizer || null, category,
    source_url: url, official_url: officialUrl,
    deadline: parsed.deadline || null, tracks: parsed.tracks || [], ai_tags: parsed.ai_tags || [], themes: parsed.themes || [],
    spec, quality_tier: parsed.quality_tier || 'B', prestige, prestige_label,
    images: extractImages(html, url),
    description: text.slice(0, 220).replace(/\s+/g, ' '), raw_text: text,
  };
}
