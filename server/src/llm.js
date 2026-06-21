import { ENV, HAS_LLM } from './env.js';

// 调用 OpenAI 兼容的 chat/completions 接口
async function chat(messages, { json = true } = {}) {
  const res = await fetch(`${ENV.OPENAI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ENV.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: ENV.OPENAI_MODEL,
      messages,
      temperature: 0.2,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

function safeJson(txt) {
  try { return JSON.parse(txt); } catch {}
  const m = txt.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

// ── 为作品生成「作品说明 / 创作阐述」──
export async function generateWorkDescription(work = {}) {
  const themes = (work.themes || []).join('、');
  const kindLabel = { image: '图像', video: '影像', audio: '音频', web: '网页', archive: '文件集', vector: '矢量', doc: '文档', model3d: '3D' }[work.kind] || '作品';
  if (HAS_LLM) {
    try {
      const content = await chat([
        { role: 'system', content: '你是设计参赛作品的文案助手。根据作品信息，写一段 60-120 字、可直接用于比赛报名的中文「作品说明/创作阐述」，语气专业克制，突出主题与设计思路。只输出说明正文，不要前后缀。' },
        { role: 'user', content: JSON.stringify({ 标题: work.title, 分类: work.category, 主题: themes, 形式: kindLabel, 格式: work.format }) },
      ], { json: false });
      if (content && content.trim().length > 10) return content.trim();
    } catch (e) { /* 降级 */ }
  }
  // 启发式兜底
  const parts = [];
  parts.push(`《${work.title || '本作品'}》是一件${work.category || ''}类${kindLabel}作品`);
  if (themes) parts.push(`聚焦「${themes}」主题`);
  parts.push(`以 ${(work.format || '原始').toUpperCase()} 形式呈现`);
  let body = parts.join('，') + '。';
  body += '作品在视觉语言与表达上力求兼顾完整度与辨识度，可适配多类赛事的投递需求。';
  body += '（此为规则生成的初稿，建议结合作品实际创作思路手动润色。）';
  return body;
}

// ── 把比赛公告原文解析成结构化「规格卡」──
export async function parseContest({ text, url }) {
  const heuristic = heuristicParse(text, url);
  if (!HAS_LLM) return { ...heuristic, _engine: 'heuristic' };

  try {
    const sys = `你是通用赛事信息抽取器，覆盖各类比赛：设计、AI影像/AIGC、AI视频/短片、代码/算法/编程、黑客松Hackathon、数据科学、创意广告、摄影影像、产品创新创业、学术科研等。从征集公告中抽取结构化字段，只输出 JSON，字段：
{
 "title": string,
 "organizer": string,
 "category": string,  // 大类，取其一：设计 / AI影像 / AI视频 / 代码算法 / 黑客松 / 创意广告 / 摄影影像 / 产品创新 / 学术科研 / 其他
 "deadline": "YYYY-MM-DD" 或 null,
 "tracks": string[]   // 赛事【官方原文】的赛道/类别/组别名称，照抄公告里的措辞，不要自己概括
 "ai_tags": string[]  // 5-12 个用于自动匹配的关键词标签（题材/媒介/风格/主题），可超出官方赛道
 "themes": string[]   // 主题关键词
 "official_url": string|null,  // 比赛【官方网站/报名页】链接（不是资讯聚合站），找不到给 null
 "spec": {
   "entry_fee": string|null,   // 报名费：免费 / "需付费 300元" 等
   "format": string,        // 如 JPG/PDF/AI
   "size": string,          // 如 A2 竖版
   "dpi": number|null,
   "max_size_mb": number|null,
   "naming": string|null,   // 命名规则
   "copyright": string|null,
   "awards": string|null,
   "submit_url": string|null
 },
 "quality_tier": "A"|"B"|"C"
}
未知字段给 null 或空数组。`;
    const content = await chat([
      { role: 'system', content: sys },
      { role: 'user', content: `来源URL: ${url || '未知'}\n\n公告原文:\n${(text || '').slice(0, 12000)}` },
    ]);
    const parsed = safeJson(content);
    if (parsed) return { ...heuristic, ...parsed, spec: { ...heuristic.spec, ...(parsed.spec || {}) }, _engine: 'llm' };
  } catch (e) {
    console.warn('[llm.parseContest] 降级到启发式:', e.message);
  }
  return { ...heuristic, _engine: 'heuristic' };
}

// ── 作品 ↔ 比赛 匹配理由（可选用 LLM 润色）──
export async function explainMatch({ work, contest, score, reasons }) {
  if (!HAS_LLM) return reasons;
  try {
    const content = await chat([
      { role: 'system', content: '你是设计参赛顾问。基于给定信息，用不超过3条简短中文短语说明这件作品为何适合/不适合该比赛。只输出 JSON: {"reasons": string[]}' },
      { role: 'user', content: JSON.stringify({ work, contest: { title: contest.title, tracks: contest.tracks, themes: contest.themes, spec: contest.spec }, score, base_reasons: reasons }) },
    ]);
    const parsed = safeJson(content);
    if (parsed?.reasons?.length) return parsed.reasons;
  } catch (e) { /* 忽略，用规则理由 */ }
  return reasons;
}

// ── 启发式解析（无 AI 时的兜底）──
export function heuristicParse(text = '', url = '') {
  const t = text.replace(/\s+/g, ' ');
  const pick = (re) => { const m = t.match(re); return m ? m[1].trim() : null; };

  // 截止日期
  let deadline = null;
  const dm = t.match(/(?:截止|deadline|提交截止|征集截止)[^0-9]{0,8}(\d{4})[年.\-/](\d{1,2})[月.\-/](\d{1,2})/i)
    || t.match(/(\d{4})[年.\-/](\d{1,2})[月.\-/](\d{1,2})\s*日?\s*(?:截止|前)/);
  if (dm) deadline = `${dm[1]}-${String(dm[2]).padStart(2, '0')}-${String(dm[3]).padStart(2, '0')}`;

  const format = pick(/(JPG|JPEG|PNG|PDF|AI|PSD|TIFF|TIF|EPS)(?:\s*格式)?/i);
  const dpiM = t.match(/(\d{2,4})\s*dpi/i);
  const sizeM = t.match(/(A[0-9]|[0-9]{2,4}\s*[×x*]\s*[0-9]{2,4}\s*(?:mm|cm|px|像素)?)/i);
  const maxM = t.match(/(?:不超过|≤|<=|小于|不大于)\s*(\d+)\s*(MB|M)\b/i);

  const TRACK_WORDS = [
    // 设计
    '视觉传达', '插画', 'UI', 'UX', '产品设计', '文创', '海报', '品牌', '包装', '动画', '工业设计', '环境设计', '服装设计', '字体', '平面设计',
    // AI 影像 / 视频
    'AIGC', 'AI绘画', 'AI生成', '文生图', '文生视频', 'AI影像', 'AI视频', 'AI短片', 'AI艺术', '生成式', 'Stable Diffusion', 'Midjourney', '扩散模型',
    // 影像 / 摄影
    '摄影', '短片', '纪录片', '短视频', '微电影', '影像', 'CG',
    // 代码 / 算法
    '算法', '编程', '代码', '全栈', '前端', '后端', '数据科学', '数据挖掘', '机器学习', '深度学习', '大模型', 'NLP', '计算机视觉', 'Kaggle', '智能体', 'Agent',
    // 黑客松 / 产品
    '黑客松', 'Hackathon', '智能硬件', '物联网', '创业', '创新创业', '商业计划',
    // 创意 / 广告 / 学术
    '创意', '广告', '营销', '文案', '论文', '科研',
  ];
  const tracks = [];
  for (const k of TRACK_WORDS) if (t.toLowerCase().includes(k.toLowerCase())) tracks.push(k);

  const category = inferCategory(t);
  const title = pick(/[《"“]([^》"”]{2,40})[》"”]/) || (text.split('\n').find((l) => l.trim().length > 3) || '').trim().slice(0, 40) || '未命名比赛';
  const ai_tags = genAiTags(title, t);

  // 报名费 / 参赛费
  let entry_fee = null;
  if (/免费报名|免报名费|不收取?(?:任何)?费用|无需缴费|免费参赛|不收费|免费投稿/.test(t)) entry_fee = '免费';
  else { const fm = t.match(/(?:报名费|参赛费|评审费|入选费|收取费用)[^0-9]{0,8}([¥￥]?\s*\d{2,6})\s*元?/); if (fm) entry_fee = '需付费 ' + fm[1].replace(/[¥￥\s]/g, '') + '元'; }

  // 文中标注的官网 / 报名网址（正文打印出的 URL）
  const official_url = pickOfficialFromText(t);
  const contact = extractContact(text);
  const deliverables = detectDeliverables(t);

  return {
    title,
    category,
    ai_tags,
    organizer: pick(/(?:主办[方单位]*[:：]\s*)([^\n，。,；;\s]{2,20})/),
    official_url,
    deadline,
    tracks,
    themes: [],
    spec: {
      format: format ? format.toUpperCase() : null,
      size: sizeM ? sizeM[1].trim() : null,
      dpi: dpiM ? Number(dpiM[1]) : null,
      max_size_mb: maxM ? Number(maxM[1]) : null,
      naming: pick(/(?:命名|文件名)[:：]?\s*([^\n。；;]{2,40})/),
      copyright: /原创|版权|著作权/.test(t) ? '需原创·注意版权条款' : null,
      awards: pickAward(t),
      entry_fee,
      contact,
      deliverables,
      submit_url: official_url || pick(/(https?:\/\/[^\s"'）)]+)/),
    },
    quality_tier: 'B',
  };
}

// AI 匹配标签：从标题+正文里提取一组关键词，供自动投递匹配用
const AI_TAG_VOCAB = [
  '视觉传达', '平面设计', '插画', '海报', '品牌', 'logo', '标志', '包装', '字体', '字形', 'UI', 'UX', '界面', '交互', '体验',
  '工业设计', '产品设计', '工业', '环境设计', '景观', '室内', '建筑', '空间', '服装', '服饰', '首饰', '珠宝', '纺织',
  '文创', '非遗', '传统', '国潮', '在地', '城市', '乡村', '公益', '可持续', '环保', '低碳', '科技', '未来', '智能',
  'AIGC', 'AI绘画', '文生图', '文生视频', '生成式', 'AI影像', 'AI短片', '动画', '动漫', '漫画', '游戏', '插图', '绘本', 'IP', '吉祥物', '表情包',
  '摄影', '纪实', '人文', '风光', '纪录片', '短片', '微电影', '短视频', '影像', 'CG', '三维', '3D', '建模', '动效', 'motion',
  '算法', '编程', '代码', '数据', '机器学习', '深度学习', '大模型', '智能体', 'NLP', '计算机视觉', '黑客松', '智能硬件', '物联网', '创客',
  '广告', '创意', '营销', '文案', '策划', 'campaign', '商业', '创业', '创新', '工程', '人机工程',
];
export function genAiTags(title = '', text = '') {
  const blob = (title + ' ' + text.slice(0, 3000)).toLowerCase();
  const hits = AI_TAG_VOCAB.filter((v) => blob.includes(v.toLowerCase()));
  return [...new Set(hits)].slice(0, 12);
}

// 解析"提交清单/需提交的材料"
export function detectDeliverables(t = '') {
  const rules = [
    [/源文件|工程文件|分层文件|ai文件|psd/, '作品源文件'],
    [/高清|成品图|作品图|效果图|大图/, '高清成品图'],
    [/作品说明|创作说明|设计说明|设计阐述|创作阐述|作品阐述/, '作品说明'],
    [/报名表|登记表|信息表|申报表/, '报名表'],
    [/原创声明|授权书|承诺书|版权声明|肖像权/, '原创声明/授权书'],
    [/展板|版式|展示板/, '作品展板'],
    [/ppt|汇报文件|演示文稿|路演/, '汇报PPT'],
    [/演示视频|答辩视频|介绍视频|短视频展示/, '演示视频'],
    [/身份证|学生证|证件照|在读证明/, '身份证明'],
  ];
  const out = [];
  for (const [re, label] of rules) if (re.test(t) && !out.includes(label)) out.push(label);
  return out;
}

// 从公告里抽取联系方式（邮箱/电话/微信/QQ群）——官网缺失时尤其重要
export function extractContact(text = '') {
  const t = String(text);
  const c = {};
  const email = t.match(/[\w.\-]+@[\w.\-]+\.[a-zA-Z]{2,}/);
  if (email) c.email = email[0];
  const phone = t.match(/(?:联系电话|电话|咨询电话|手机|联系方式|tel)[：:\s]*((?:\+?86[-\s]?)?1[3-9]\d{9}|(?:0\d{2,3}[-\s]?)?\d{7,8})/i);
  if (phone) c.phone = phone[1].trim();
  const wechat = t.match(/(?:微信号?|公众号|wechat|加微信)[：:\s]*([A-Za-z][A-Za-z0-9_\-]{4,19})/i);
  if (wechat) c.wechat = wechat[1];
  const qq = t.match(/(?:QQ群?号?|qq群)[：:\s]*(\d{5,12})/i);
  if (qq) c.qq = qq[1];
  const person = t.match(/(?:联系人)[：:\s]*([一-龥]{2,4}(?:老师|先生|女士)?)/);
  if (person) c.person = person[1];
  return Object.keys(c).length ? c : null;
}

// 提取奖金：优先抓「含金额」的片段，避免抓到"奖项仍然有效"之类的废话
function pickAward(t = '') {
  const money = t.match(/(?:奖金|总奖金|大奖|一等奖|金奖|特等奖|冠军)[^。\n；;]{0,24}?((?:[¥￥]\s*\d[\d,，]*)|(?:\d+(?:\.\d+)?\s*万元?)|(?:\d{3,}\s*元)|(?:\$\s*\d[\d,]*))/);
  if (money) return money[0].replace(/\s+/g, ' ').slice(0, 40);
  const bare = t.match(/((?:[¥￥]\s*\d[\d,，]{2,})|(?:\d+(?:\.\d+)?\s*万元)|(?:\d{4,}\s*元)|(?:\$\s*\d[\d,]{2,}))/);
  return bare ? '奖金 ' + bare[1].replace(/\s+/g, '') : null;
}

// 从正文里找"官网/报名网址"后面打印出的 URL
const DENY_DOMAIN = ['shejijingsai.com', '52shejisai.com', 'w3.org', 'googleapis', 'gstatic', 'jsdelivr', 'bootcss', 'cnzz', '51.la', 'beian', 'miit.gov', 'baidu.com', 'google.com', 'doubleclick', 'weibo.com', 'facebook', 'twitter', 'instagram', 'jquery', 'cdn.'];
export function pickOfficialFromText(t = '') {
  const m = t.match(/(?:官网|官方网站|报名网址|报名链接|报名入口|网址|投稿网址|参赛网址|大赛官网)[：:\s]*((?:https?:\/\/|www\.)[^\s"'<）)（(【「，。；、]+)/);
  if (m) { const u = m[1].startsWith('http') ? m[1] : 'https://' + m[1]; const dom = u.replace(/^https?:\/\//, '').split('/')[0]; if (!DENY_DOMAIN.some((d) => dom.includes(d))) return u; }
  return null;
}

// ── 含金量评估（0-100 + 等级 S/A/B/C）──
function prizeAmount(str = '') {
  let max = 0; const s = String(str).replace(/[,，]/g, '');
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*万/g)) max = Math.max(max, parseFloat(m[1]) * 10000);
  for (const m of s.matchAll(/[¥￥]\s*(\d{3,})/g)) max = Math.max(max, +m[1]);
  for (const m of s.matchAll(/(\d{3,})\s*元/g)) max = Math.max(max, +m[1]);
  for (const m of s.matchAll(/\$\s*(\d{3,})/g)) max = Math.max(max, +m[1] * 7);
  return max;
}
export function assessPrestige({ title = '', organizer = '', spec = {}, text = '' } = {}) {
  const head = title + ' ' + organizer;
  const blob = (head + ' ' + (spec.awards || '') + ' ' + text).toLowerCase();
  let s = 32;
  if (/教育部|国家|全国|中国|官方|政府|文旅|工信部|住建部|科技部|协会|学会|学院|大学|院士|央/.test(head)) s += 13;
  if (/国际|全球|世界|international|global/i.test(head)) s += 10;
  if (/红点|red\s*dot|reddot|if设计|ifdesign|a'?\s*design|大广赛|白金创意|站酷|adobe|cannes|戛纳|sony|世界摄影|天池|kaggle|金犊|金点|靳埭强|中国设计智造|\bdia\b|idea奖|spark|核聚奖/i.test(blob)) s += 22;
  if (/a类|国家级|权威|学科竞赛|教育部.{0,6}竞赛|入选.{0,4}目录/.test(blob)) s += 9;
  const amt = prizeAmount((spec.awards || '') + ' ' + text);
  if (amt >= 200000) s += 20; else if (amt >= 50000) s += 14; else if (amt >= 10000) s += 8; else if (amt > 0) s += 4;
  if (/校园|社团|班级|院内|校内/.test(title)) s -= 8;
  if (spec.entry_fee && /付费/.test(spec.entry_fee) && amt === 0) s -= 6; // 收费却无明确奖金，含金量存疑
  s = Math.max(5, Math.min(100, Math.round(s)));
  const label = s >= 80 ? 'S 顶级' : s >= 64 ? 'A 高' : s >= 46 ? 'B 中' : 'C 一般';
  return { prestige: s, prestige_label: label, prize_amount: amt };
}

// 按关键词推断比赛大类（启发式）
export function inferCategory(t = '') {
  const s = t.toLowerCase();
  const has = (...ws) => ws.some((w) => s.includes(w.toLowerCase()));
  if (has('黑客松', 'hackathon', 'hack ', 'hackday')) return '黑客松';
  if (has('aigc', 'ai绘画', '文生图', 'ai生成', '生成式', 'stable diffusion', 'midjourney', 'ai艺术', 'ai影像')) return 'AI影像';
  if (has('ai视频', 'ai短片', '文生视频', 'ai影视', 'sora')) return 'AI视频';
  if (has('算法', '编程', '代码', 'kaggle', '数据科学', '数据挖掘', '机器学习', '深度学习', '大模型', 'cv', 'nlp', '智能体', 'agent', 'leetcode', '天池', 'codeforces')) return '代码算法';
  if (has('摄影', '短片', '纪录片', '短视频', '微电影', '影像节', 'cg ')) return '摄影影像';
  if (has('创业', '创新创业', '商业计划', '智能硬件', '物联网', '产品创新')) return '产品创新';
  if (has('广告', '营销', '文案', 'campaign')) return '创意广告';
  if (has('论文', '科研', '学术', '会议')) return '学术科研';
  if (has('动漫', '漫画', '动画', 'ip形象', '吉祥物', '插画', '绘画')) return '设计';
  if (has('设计', '视觉', 'ui', '海报', '品牌', '包装', '文创', '字体', '景观', '环境', '艺术', '造物')) return '设计';
  return '其他';
}
