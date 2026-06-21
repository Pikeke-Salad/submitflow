import sharp from 'sharp';
import path from 'node:path';
import fs from 'node:fs';
import PptxGenJS from 'pptxgenjs';
import { GEN_DIR } from './tools.js';
import { HAS_LLM } from './env.js';

const out = (name) => path.join(GEN_DIR, name);
const stamp = () => Date.now().toString(36);
const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const safe = (s) => String(s || 'work').replace(/[\\/:*?"<>|]/g, '').slice(0, 40);

// 按字符数粗略折行（中英混排够用）
function wrap(text, perLine) {
  const words = String(text || '').replace(/\s+/g, ' ').trim();
  const lines = []; let cur = '';
  for (const ch of words) {
    cur += ch;
    if (cur.length >= perLine) { lines.push(cur); cur = ''; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ── 赛事封面（无图时生成设计感封面，保证每个赛事都有图）──
const COVER_COLORS = {
  '设计': ['#7d6fff', '#6a5cff'], 'AI影像': ['#ff7db0', '#ff5d9e'], 'AI视频': ['#ff7db0', '#ff5d9e'],
  '代码算法': ['#43e0d2', '#26d6c8'], '黑客松': ['#ffc36b', '#ffb547'], '摄影影像': ['#6db8ff', '#4ea8ff'],
  '创意广告': ['#ff8ec0', '#ff5d9e'], '产品创新': ['#ffc36b', '#ffb547'], '学术科研': ['#8b7bff', '#6a5cff'],
};
export async function genCover(contest = {}) {
  const fn = `cover_${contest.id}.png`;
  const fp = out(fn);
  if (fs.existsSync(fp)) return fp;
  const W = 800, H = 460;
  const [c1, c2] = COVER_COLORS[contest.category] || ['#8b7bff', '#5ce6da'];
  const title = contest.title || '赛事';
  const lines = wrap(title, 13).slice(0, 3);
  const titleSvg = lines.map((l, i) => `<text x="56" y="${210 + i * 70}" class="t">${esc(l)}</text>`).join('');
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    <circle cx="${W - 90}" cy="80" r="180" fill="rgba(255,255,255,.08)"/>
    <circle cx="${W - 10}" cy="${H - 30}" r="120" fill="rgba(255,255,255,.06)"/>
    <text x="56" y="90" class="cat">${esc(contest.category || '赛事')}</text>
    ${titleSvg}
    <text x="56" y="${H - 48}" class="org">${esc(contest.organizer || 'SubmitFlow 收录')}</text>
    <style>
      .t{font-family:'PingFang SC','Noto Sans SC',sans-serif;font-size:54px;font-weight:800;fill:#fff}
      .cat{font-family:sans-serif;font-size:24px;font-weight:700;fill:rgba(255,255,255,.92);letter-spacing:4px}
      .org{font-family:'PingFang SC','Noto Sans SC',sans-serif;font-size:24px;fill:rgba(255,255,255,.85)}
    </style>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(fp);
  return fp;
}

// ── 成员介绍（文本，可编辑）──
export async function genMembersIntro(profile = {}) {
  const members = profile.members || [];
  const get = (fields, label) => (fields || []).find((f) => f.label === label || (label === '姓名' && /姓名|name/i.test(f.label)))?.value;
  if (!members.length) return profile.mode === 'team' ? '（还没有团队成员，去「我的档案」添加后再生成）' : '（当前为个人参赛，无需成员介绍）';
  const lines = members.map((m, i) => {
    const f = m.fields || [];
    const name = get(f, '姓名') || `成员${i + 1}`;
    const role = (f.find((x) => /分工|角色|role/i.test(x.label)) || {}).value;
    const school = (f.find((x) => /学校|机构|school/i.test(x.label)) || {}).value;
    const bits = [school, role].filter(Boolean).join(' · ');
    return `${i + 1}. ${name}${bits ? `（${bits}）` : ''}：在本项目中负责${role || '相关创作与执行'}，与团队协作完成作品的构思与落地。`;
  });
  const head = profile.team_name ? `团队「${profile.team_name}」由 ${members.length} 名成员组成。\n` : `团队由 ${members.length} 名成员组成。\n`;
  return head + lines.join('\n');
}

// ── 作品展板（A3 竖版 PNG）──
export async function genBoard({ work, imagePath, authorName }) {
  const W = 1748, H = 2480; // A3 @150dpi
  const title = esc(work.title || '作品');
  const descLines = wrap(work.description || '（暂无作品说明，可先在作品库用 AI 生成）', 34).slice(0, 8);
  const author = esc(authorName || '作者');
  const cat = esc(work.category || '');

  // 上半部分放作品图（图片类）或占位
  let imgComposite = null;
  const imgBoxY = 150, imgBoxH = 1500;
  if (imagePath && fs.existsSync(imagePath)) {
    try {
      const resized = await sharp(imagePath, { failOn: 'none' })
        .resize(W - 300, imgBoxH, { fit: 'inside', withoutEnlargement: false }).png().toBuffer();
      const meta = await sharp(resized).metadata();
      imgComposite = { input: resized, top: imgBoxY + Math.round((imgBoxH - meta.height) / 2), left: Math.round((W - meta.width) / 2) };
    } catch { /* ignore */ }
  }

  const descSvg = descLines.map((l, i) => `<text x="150" y="${1820 + i * 52}" class="d">${esc(l)}</text>`).join('');
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="#ffffff"/>
    <rect x="0" y="0" width="${W}" height="14" fill="#6a5cff"/>
    <rect x="60" y="${imgBoxY}" width="${W - 120}" height="${imgBoxH}" fill="#f4f5fd" rx="18"/>
    <text x="150" y="120" class="cat">${cat}</text>
    <text x="150" y="1740" class="t">${title}</text>
    ${descSvg}
    <text x="150" y="${H - 90}" class="au">作者 / ${author}</text>
    <text x="${W - 150}" y="${H - 90}" text-anchor="end" class="au">SubmitFlow 自动生成 · 仅作展示</text>
    <style>
      .t{font-family:'PingFang SC','Noto Sans SC',sans-serif;font-size:74px;font-weight:800;fill:#0d1027}
      .cat{font-family:sans-serif;font-size:30px;font-weight:700;fill:#6a5cff;letter-spacing:3px}
      .d{font-family:'PingFang SC','Noto Sans SC',sans-serif;font-size:34px;fill:#3a3f63}
      .au{font-family:sans-serif;font-size:28px;fill:#8b8f99}
    </style>
  </svg>`;

  const layers = [{ input: Buffer.from(svg) }];
  if (imgComposite) layers.push(imgComposite);
  const fn = `${safe(work.title)}_展板_${stamp()}.png`;
  await sharp({ create: { width: W, height: H, channels: 4, background: '#fff' } })
    .composite(layers).png().toFile(out(fn));
  return { filename: fn };
}

// ── 汇报 PPT（.pptx）──
export async function genDeck({ work, imagePath, profile = {} }) {
  const p = new PptxGenJS();
  p.defineLayout({ name: 'W', width: 10, height: 5.63 });
  p.layout = 'W';
  const VIOLET = '6A5CFF', INK = '0D1027', GRAY = '6B6F8D';

  // 封面
  let s = p.addSlide();
  s.background = { color: 'F4F5FD' };
  s.addText(work.category || '设计作品', { x: 0.6, y: 0.5, fontSize: 14, color: VIOLET, bold: true });
  s.addText(work.title || '作品', { x: 0.6, y: 1.6, w: 8.8, fontSize: 40, bold: true, color: INK });
  s.addText(`作者 / ${authorOf(profile)}`, { x: 0.6, y: 4.6, fontSize: 16, color: GRAY });

  // 作品图
  if (imagePath && fs.existsSync(imagePath)) {
    s = p.addSlide();
    s.addText('作品展示', { x: 0.6, y: 0.3, fontSize: 18, bold: true, color: INK });
    try { s.addImage({ path: imagePath, x: 0.6, y: 0.9, w: 8.8, h: 4.3, sizing: { type: 'contain', w: 8.8, h: 4.3 } }); } catch { /* ignore */ }
  }

  // 作品说明
  s = p.addSlide();
  s.addText('作品说明', { x: 0.6, y: 0.3, fontSize: 18, bold: true, color: INK });
  s.addText(work.description || '（暂无说明，可在作品库用 AI 生成后再导出）', { x: 0.6, y: 1.0, w: 8.8, h: 3.8, fontSize: 18, color: '3A3F63', lineSpacingMultiple: 1.3, valign: 'top' });

  // 团队成员
  const members = profile.members || [];
  if (profile.mode === 'team' && members.length) {
    s = p.addSlide();
    s.addText('团队成员', { x: 0.6, y: 0.3, fontSize: 18, bold: true, color: INK });
    const rows = members.map((m, i) => {
      const f = m.fields || [];
      const name = (f.find((x) => /姓名|name/i.test(x.label)) || {}).value || `成员${i + 1}`;
      const role = (f.find((x) => /分工|角色|role/i.test(x.label)) || {}).value || '';
      const school = (f.find((x) => /学校|机构|school/i.test(x.label)) || {}).value || '';
      return [{ text: name }, { text: role }, { text: school }];
    });
    s.addTable([[{ text: '姓名', options: { bold: true } }, { text: '分工', options: { bold: true } }, { text: '学校/机构', options: { bold: true } }], ...rows],
      { x: 0.6, y: 1.0, w: 8.8, fontSize: 16, color: '3A3F63', border: { type: 'solid', color: 'E5E5EF', pt: 1 } });
  }

  // 致谢
  s = p.addSlide();
  s.background = { color: 'F4F5FD' };
  s.addText('感谢聆听', { x: 0.6, y: 2.2, fontSize: 36, bold: true, color: INK });
  s.addText('本 PPT 由 SubmitFlow 从作品自动生成 · 仅作汇报展示，建议按需润色', { x: 0.6, y: 3.2, fontSize: 13, color: GRAY });

  const fn = `${safe(work.title)}_汇报_${stamp()}.pptx`;
  await p.writeFile({ fileName: out(fn) });
  return { filename: fn };
}

function authorOf(profile = {}) {
  const f = profile.fields || [];
  const name = (f.find((x) => /姓名|name/i.test(x.label)) || {}).value;
  return name || profile.team_name || '作者';
}
