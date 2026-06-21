import sharp from 'sharp';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
export const OUT_DIR = path.join(dataDir, 'adapted');
fs.mkdirSync(OUT_DIR, { recursive: true });

// 文件类型分类
export const EXT_KIND = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'tiff', 'tif', 'bmp', 'psd', 'heic', 'avif'],
  vector: ['ai', 'eps', 'svg', 'cdr'],
  doc: ['pdf', 'ppt', 'pptx', 'doc', 'docx', 'key'],
  video: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v', 'flv', 'wmv'],
  audio: ['mp3', 'wav', 'aac', 'flac', 'm4a', 'ogg'],
  web: ['html', 'htm'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz'],
  model3d: ['obj', 'fbx', 'glb', 'gltf', 'stl', 'c4d', 'blend'],
};
export function fileKind(extOrName = '') {
  const ext = String(extOrName).split('.').pop().toLowerCase();
  for (const [k, list] of Object.entries(EXT_KIND)) if (list.includes(ext)) return k;
  return 'other';
}
// sharp 能读的位图源
const SHARP_READABLE = ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'tif', 'gif', 'bmp', 'avif'];

// 把 A2/A3 等纸张尺寸换算成像素（按 dpi）
const PAPER_MM = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297] };
function targetPixels(sizeStr, dpi = 300) {
  if (!sizeStr) return null;
  const s = sizeStr.toUpperCase();
  const portrait = /竖|纵|portrait/.test(s);
  const a = Object.keys(PAPER_MM).find((k) => s.includes(k));
  if (a) {
    let [w, h] = PAPER_MM[a];
    if (!portrait && /横|landscape/.test(s)) [w, h] = [h, w];
    return [Math.round((w / 25.4) * dpi), Math.round((h / 25.4) * dpi)];
  }
  const m = s.match(/(\d{2,5})\s*[×x*]\s*(\d{2,5})/);
  if (m) return [Number(m[1]), Number(m[2])];
  return null;
}

// 依据比赛规格，把作品文件适配成目标格式/尺寸/大小，输出到 OUT_DIR
// 返回 { ok, outPath, filename, note }
export async function adaptWork({ workPath, work, contest }) {
  const spec = contest.spec || {};
  const srcExt = (work.format || '').toLowerCase();
  const kind = work.kind || fileKind(srcExt);
  const naming = buildName(spec.naming, work, contest);

  // ── 非图片类（视频/音频/网页/压缩包/3D/矢量）：无法用 sharp 转码 ──
  // 原样规范命名打包；如目标格式不同则提示人工处理（需 ffmpeg 等外部工具）
  if (kind !== 'image') {
    const ext = srcExt || path.extname(workPath).slice(1) || 'bin';
    const fn = `${naming}.${ext}`;
    const outPath = path.join(OUT_DIR, fn);
    try { fs.copyFileSync(workPath, outPath); } catch (e) { return { ok: false, note: `打包失败：${e.message}` }; }
    const tgt = normFmtToken(spec.format || '');
    const sizeMB = (fs.statSync(outPath).size / 1024 / 1024).toFixed(1);
    const kindLabel = { video: '视频', audio: '音频', web: '网页', archive: '压缩包', vector: '矢量', doc: '文档', model3d: '3D模型' }[kind] || '文件';
    if (tgt && tgt !== ext.toUpperCase()) {
      return { ok: true, outPath, filename: fn, transcoded: false,
        note: `${kindLabel}已规范命名打包（${ext.toUpperCase()} · ${sizeMB}MB）；赛事要求 ${tgt}，转码需人工处理` };
    }
    return { ok: true, outPath, filename: fn, transcoded: false, note: `${kindLabel}已规范命名打包（${ext.toUpperCase()} · ${sizeMB}MB）` };
  }

  // ── 图片类：用 sharp 自动转格式/改尺寸/压缩 ──
  const targetFmt = (spec.format || 'JPG').toUpperCase().replace('JPEG', 'JPG');
  const dpi = spec.dpi || work.dpi || 300;
  if (!SHARP_READABLE.includes(srcExt) && srcExt !== 'psd') {
    return { ok: false, note: `源文件 ${srcExt.toUpperCase()} 无法自动转换，需人工导出` };
  }
  try {
    await sharp(workPath, { failOn: 'none' }).metadata();
  } catch (e) {
    return { ok: false, note: `源文件无法自动转换（${e.message}），需人工导出` };
  }

  const px = targetPixels(spec.size, dpi);
  let pipe = sharp(workPath, { failOn: 'none', density: dpi });
  if (px) pipe = pipe.resize(px[0], px[1], { fit: 'inside', withoutEnlargement: false });

  const ext = targetFmt === 'PDF' ? 'pdf' : targetFmt === 'PNG' ? 'png' : targetFmt === 'TIFF' ? 'tiff' : 'jpg';
  let buf;
  if (targetFmt === 'PNG') buf = await pipe.png().toBuffer();
  else if (targetFmt === 'TIFF') buf = await pipe.tiff().toBuffer();
  else if (targetFmt === 'PDF') {
    // sharp 不直出 PDF，这里导出高质量 JPG 作为可人工合成的占位
    buf = await pipe.jpeg({ quality: 92 }).toBuffer();
    const fn = `${naming}.jpg`;
    const outPath = path.join(OUT_DIR, fn);
    fs.writeFileSync(outPath, buf);
    return { ok: true, outPath, filename: fn, note: '已生成高清 JPG；PDF 装订建议人工最后合成' };
  } else {
    // JPG，压到 max_size_mb 内
    let q = 92;
    buf = await pipe.jpeg({ quality: q }).toBuffer();
    const limit = (spec.max_size_mb || 0) * 1024 * 1024;
    while (limit && buf.length > limit && q > 40) {
      q -= 8;
      buf = await sharp(workPath, { failOn: 'none', density: dpi })
        .resize(px ? px[0] : undefined, px ? px[1] : undefined, { fit: 'inside' })
        .jpeg({ quality: q }).toBuffer();
    }
  }

  const fn = `${naming}.${ext}`;
  const outPath = path.join(OUT_DIR, fn);
  fs.writeFileSync(outPath, buf);
  const sizeMB = (buf.length / 1024 / 1024).toFixed(2);
  const noteBits = [`→ ${targetFmt}`, px ? `${px[0]}×${px[1]}px@${dpi}dpi` : null, `${sizeMB}MB`];
  return { ok: true, outPath, filename: fn, note: noteBits.filter(Boolean).join(' · ') };
}

// 从可能是整句的 spec.format 中提取一个规范格式 token（无则返回 ''）
// 注意：不含 'ai'（与 "AI 工具" 等歧义太大），矢量源用 .eps/.svg 表达
const FMT_TOKENS = ['jpeg', 'jpg', 'png', 'gif', 'webp', 'tiff', 'tif', 'pdf', 'psd', 'eps', 'svg', 'mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v', 'mp3', 'wav', 'aac', 'flac', 'html', 'htm', 'zip', 'rar', '7z', 'obj', 'fbx', 'glb'];
export function normFmtToken(str = '') {
  const s = String(str).toLowerCase();
  for (const t of FMT_TOKENS) {
    if (new RegExp(`(^|[^a-z])${t}([^a-z]|$)`).test(s)) return (t === 'jpeg' ? 'jpg' : t).toUpperCase();
  }
  return '';
}

function buildName(pattern, work, contest) {
  const safe = (x) => String(x || '').replace(/[\\/:*?"<>|]/g, '').slice(0, 40);
  if (!pattern) return safe(`${work.title}_${contest.title}`);
  // 简单模板替换
  return safe(pattern
    .replace(/姓名|作者|name/gi, '作者')
    .replace(/作品名?|title/gi, work.title)
    .replace(/赛道|track/gi, (contest.tracks || [])[0] || '')
    .replace(/[，。、\s]+/g, '_')) || safe(work.title);
}

export async function probeImage(filePath) {
  try {
    const m = await sharp(filePath, { failOn: 'none' }).metadata();
    return { width: m.width || null, height: m.height || null, dpi: m.density || null, format: (m.format || '').toUpperCase() };
  } catch {
    return { width: null, height: null, dpi: null, format: null };
  }
}
