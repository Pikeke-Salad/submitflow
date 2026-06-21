// 作品 ↔ 比赛 匹配打分 + 格式可适配性判断
import { fileKind, normFmtToken } from './adapt.js';

const RASTER = ['JPG', 'JPEG', 'PNG', 'TIFF', 'TIF', 'WEBP'];
const ADAPTABLE_FROM = ['JPG', 'JPEG', 'PNG', 'TIFF', 'TIF', 'WEBP', 'PSD', 'PDF']; // sharp 可读

// 返回 {score 0-100, reasons[], adaptable, needsConfirm, confirmReasons[]}
export function scoreMatch(work, contest) {
  const reasons = [];
  const confirmReasons = [];
  let score = 0;

  // 作品标签 = 主题 + 品类 + 标题关键词（即使没手动打标签也有信号）
  const wTags = uniq([...(work.themes || []), work.category, ...kw(work.title)].map(low).filter(Boolean));
  const cTags = uniq([...(contest.tracks || []), ...(contest.ai_tags || []), ...(contest.themes || []), contest.category].map(low).filter(Boolean));

  // 1) 品类匹配 (最高 28)
  const wc = work.category || '', cc = contest.category || '';
  if (wc && cc) {
    if (wc === cc) { score += 28; reasons.push(`品类一致：${cc}`); }
    else if (AI_FAM.test(wc) && AI_FAM.test(cc)) { score += 22; reasons.push('AI 影像/视频相关'); }
    else if (sameFamily(wc, cc)) { score += 16; reasons.push('相近品类'); }
    else { score += 4; }
  } else { score += 12; } // 品类未知 → 中性分

  // 2) 赛道/主题重合 (最高 22)
  const matched = [];
  for (const tag of cTags) if (wTags.some((w) => w && (tag.includes(w) || w.includes(tag)))) matched.push(tag);
  const overlap = matched.length;
  let themeScore;
  if (cTags.length === 0) themeScore = 11;
  else if (wTags.length === 0) themeScore = 8;
  else themeScore = Math.min(22, overlap * 9 + 4);
  score += themeScore;
  if (overlap) reasons.push(`命中 ${overlap} 个赛道/标签`);

  // 2) 格式可适配性 (最高 30) —— 覆盖图片/视频/音频/网页/压缩包等所有类型
  const spec = contest.spec || {};
  const target = normFmtToken(spec.format || '');        // 目标格式 token（可能为空=不限定）
  const src = (work.format || '').toUpperCase().replace('JPEG', 'JPG');
  const srcKind = work.kind || fileKind(work.format || '');
  const tgtKind = target ? fileKind(target) : '';
  let adaptable = true;
  if (!target) {
    // 未限定格式：图片基本都能投；视频/音频等需赛事确实接收多媒体
    const richHint = `${(contest.tracks || []).join(' ')} ${contest.title || ''} ${contest.category || ''}`;
    const acceptsRich = /视频|短片|影片|动画|多媒体|影像|交互|网页|动效|film|video|motion|media/i.test(richHint);
    if (srcKind === 'image' || acceptsRich) {
      score += 22; reasons.push('比赛未限定格式，可直接投');
    } else {
      score += 6; adaptable = false;
      confirmReasons.push(`未注明是否收${labelKind(srcKind)}作品，需人工确认`);
    }
  } else if (src === target) {
    score += 30; reasons.push(`格式已符合（${target}）`);
  } else if (srcKind === 'image' && RASTER.includes(target)) {
    score += 26; reasons.push(`图片格式将自动适配 ${src} → ${target}`);
  } else if (target === 'PDF' && ADAPTABLE_FROM.includes(src)) {
    score += 24; reasons.push('将自动导出为 PDF');
  } else if (srcKind === tgtKind && srcKind !== 'image') {
    // 同类媒体（如 MOV↔MP4、WAV↔MP3）：可投，但转码需人工
    score += 18; confirmReasons.push(`${labelKind(srcKind)} ${src} → ${target} 需人工转码`);
    adaptable = false;
  } else {
    adaptable = false; score += 6;
    confirmReasons.push(`格式 ${src || '源'} → ${target} 需人工处理`);
  }

  // 3) 截止可行性 (最高 12)
  if (contest.deadline) {
    const days = Math.ceil((new Date(contest.deadline) - Date.now()) / 86400000);
    if (days < 0) { score = Math.min(score, 25); confirmReasons.push('已过截止日期'); }
    else if (days <= 3) { score += 7; reasons.push(`仅剩 ${days} 天，建议尽快`); }
    else if (days <= 30) { score += 12; }
    else { score += 10; }
  } else { score += 8; }

  // 4) 质量分级 (最高 8)
  score += { A: 8, B: 6, C: 3 }[contest.quality_tier] ?? 5;

  // 报名费 / 参赛费：明确标出
  let fee = null;
  const feeStr = spec.entry_fee || '';
  if (/付费|收费|¥|￥|\d+\s*元|报名费|参赛费|缴费/.test(feeStr) && !/免费/.test(feeStr)) {
    fee = feeStr.replace(/^需付费\s*/, '') || '需报名费';
    confirmReasons.push(`💰 需缴费：${fee}`);
  } else if (/转让|授权|独家/.test((spec.copyright || '') + ' ' + (spec.awards || ''))) {
    confirmReasons.push('涉及版权授权，需你确认');
  }

  score = Math.max(0, Math.min(100, score));
  const needsConfirm = !adaptable || !!fee || confirmReasons.length > 0;
  return { score, reasons, adaptable, needsConfirm, confirmReasons, matched, fee };
}

function labelKind(k) { return { video: '视频', audio: '音频', web: '网页', archive: '压缩包', vector: '矢量', doc: '文档', model3d: '3D模型' }[k] || '文件'; }

const low = (x) => String(x || '').toLowerCase();
const uniq = (a) => [...new Set(a)];
const AI_FAM = /AI影像|AI视频/;
const FAMILIES = [['设计', '创意广告', '产品创新'], ['AI影像', 'AI视频', '摄影影像'], ['代码算法', '黑客松']];
function sameFamily(a, b) { return FAMILIES.some((f) => f.includes(a) && f.includes(b)); }
// 从标题里抽取可匹配关键词
const VOCAB = ['动画', '插画', '海报', '视觉', '品牌', '包装', '字体', '文创', '摄影', '短片', '视频', '影像', 'ai', 'aigc', '绘画', '游戏', 'ui', 'ux', '产品', '创意', '广告', '纪录片', '漫画', 'ip', '吉祥物', '装置', '交互', '网页', '3d', '建筑', '景观', '服装', '动漫'];
function kw(s = '') { const t = low(s); return VOCAB.filter((v) => t.includes(v)); }

// 阈值：>= AUTO 且无需确认 → 自动投递；>= SUGGEST 但需确认 → 待确认；否则不建议
export const THRESHOLD = { AUTO: 65, SUGGEST: 42 };
