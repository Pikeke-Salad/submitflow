import sharp from 'sharp';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const pexec = promisify(execFile);

// 优先用 npm 自带的 ffmpeg-static（免系统安装）
let FFMPEG = 'ffmpeg';
try { const m = await import('ffmpeg-static'); if (m.default && fs.existsSync(m.default)) FFMPEG = m.default; } catch { /* 用系统 ffmpeg */ }
// ghostscript：解析常见路径，避免依赖 npm start 时的 PATH
const GS = ['/opt/homebrew/bin/gs', '/usr/local/bin/gs', '/usr/bin/gs'].find((p) => fs.existsSync(p)) || 'gs';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
export const GEN_DIR = path.join(dataDir, 'generated');
fs.mkdirSync(GEN_DIR, { recursive: true });

// ── 检测可用外部工具 ──
async function probe(bin, arg) { try { await pexec(bin, [arg]); return true; } catch (e) { return e.code !== 'ENOENT'; } }
let CAP = null;
export async function capabilities() {
  if (CAP) return CAP;
  CAP = { image: true, ffmpeg: await probe(FFMPEG, '-version'), gs: await probe(GS, '--version') };
  return CAP;
}

// 抓取图片字节（带 Referer 绕防盗链）
async function fetchImgBuf(u) {
  const origin = (() => { try { return new URL(u).origin; } catch { return ''; } })();
  for (const headers of [{ 'User-Agent': 'Mozilla/5.0', Referer: origin + '/', Accept: 'image/*,*/*' }, { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*,*/*' }]) {
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 12000);
      const r = await fetch(u, { headers, redirect: 'follow', signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) return Buffer.from(await r.arrayBuffer());
    } catch { /* 试下一种 */ }
  }
  return null;
}

// 从一组图片里挑出"主视觉海报"：跳过二维码（关键词 + 小尺寸正方形），取首张够大的图
export async function pickCover(images = []) {
  const nonQr = (images || []).filter((u) => !/qr|erweima|ewm|二维码|code|gzh|gongzhonghao/i.test(u));
  // 1) 优先：能探测到尺寸、且不是小正方形（二维码）的够大图
  for (const u of nonQr.slice(0, 6)) {
    const buf = await fetchImgBuf(u);
    if (!buf) continue;
    try {
      const m = await sharp(buf).metadata();
      const w = m.width || 0, h = m.height || 0;
      if (!w || !h || w < 300) continue;
      if (w < 500 && h < 500 && Math.abs(w / h - 1) < 0.12) continue; // 小正方形 → 二维码
      return u;
    } catch { /* 探测失败，继续 */ }
  }
  // 2) 探测都失败（多半是服务器抓不到，但浏览器能渲染）→ 退回首张非二维码图，别丢图
  return nonQr[0] || null;
}

const mb = (n) => +(n / 1024 / 1024).toFixed(2);
const out = (name) => path.join(GEN_DIR, name);
const stamp = () => Date.now().toString(36);

// ── 主转换入口 ──
// op: to_png | to_jpg | to_webp | to_tiff | compress | mp4_to_gif | compress_video | compress_pdf
export async function convert({ inPath, baseName, op, quality = 80 }) {
  const before = mb(fs.statSync(inPath).size);
  const safe = (baseName || 'output').replace(/[\\/:*?"<>|]/g, '').slice(0, 40);
  const tag = stamp();
  const cap = await capabilities();

  const imageOut = async (fmt, pipeFn) => {
    const fn = `${safe}_${tag}.${fmt}`;
    const buf = await pipeFn(sharp(inPath, { failOn: 'none' })).toBuffer();
    fs.writeFileSync(out(fn), buf);
    return { ok: true, filename: fn, before, after: mb(buf.length), note: `→ ${fmt.toUpperCase()}` };
  };

  switch (op) {
    case 'to_png': return imageOut('png', (s) => s.png({ compressionLevel: 9 }));
    case 'to_jpg': return imageOut('jpg', (s) => s.flatten({ background: '#fff' }).jpeg({ quality, mozjpeg: true }));
    case 'to_webp': return imageOut('webp', (s) => s.webp({ quality }));
    case 'to_tiff': return imageOut('tiff', (s) => s.tiff());
    case 'compress': {
      const meta = await sharp(inPath, { failOn: 'none' }).metadata();
      const f = (meta.format || '').toLowerCase();
      if (f === 'png') return imageOut('png', (s) => s.png({ compressionLevel: 9, palette: true, quality }));
      if (f === 'webp') return imageOut('webp', (s) => s.webp({ quality }));
      return imageOut('jpg', (s) => s.jpeg({ quality, mozjpeg: true }));
    }
    case 'mp4_to_gif': {
      if (!cap.ffmpeg) return { ok: false, note: '需要 ffmpeg（见下方安装提示）' };
      const fn = `${safe}_${tag}.gif`;
      const pal = out(`pal_${tag}.png`);
      await pexec(FFMPEG, ['-y', '-i', inPath, '-vf', 'fps=12,scale=480:-1:flags=lanczos,palettegen', pal]);
      await pexec(FFMPEG, ['-y', '-i', inPath, '-i', pal, '-lavfi', 'fps=12,scale=480:-1:flags=lanczos[x];[x][1:v]paletteuse', out(fn)]);
      fs.existsSync(pal) && fs.unlinkSync(pal);
      return { ok: true, filename: fn, before, after: mb(fs.statSync(out(fn)).size), note: '→ GIF (480px·12fps)' };
    }
    case 'compress_video': {
      if (!cap.ffmpeg) return { ok: false, note: '需要 ffmpeg（见下方安装提示）' };
      const fn = `${safe}_${tag}.mp4`;
      await pexec(FFMPEG, ['-y', '-i', inPath, '-vcodec', 'libx264', '-crf', '28', '-preset', 'medium', '-acodec', 'aac', out(fn)], { maxBuffer: 1 << 26 });
      return { ok: true, filename: fn, before, after: mb(fs.statSync(out(fn)).size), note: '→ H.264 CRF28' };
    }
    case 'compress_pdf': {
      if (!cap.gs) return { ok: false, note: '需要 ghostscript（见下方安装提示）' };
      const fn = `${safe}_${tag}.pdf`;
      await pexec(GS, ['-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.4', '-dPDFSETTINGS=/ebook', '-dNOPAUSE', '-dQUIET', '-dBATCH', `-sOutputFile=${out(fn)}`, inPath]);
      return { ok: true, filename: fn, before, after: mb(fs.statSync(out(fn)).size), note: '→ 压缩 PDF (/ebook)' };
    }
    default: return { ok: false, note: '未知操作' };
  }
}
