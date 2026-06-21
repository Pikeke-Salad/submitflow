import archiver from 'archiver';
import fs from 'node:fs';
import path from 'node:path';
import { adaptWork, OUT_DIR } from './adapt.js';
import { genBoard, genDeck } from './generate.js';
import { GEN_DIR } from './tools.js';

const safe = (s) => String(s || 'pkg').replace(/[\\/:*?"<>|]/g, '').slice(0, 36);
const stamp = () => Date.now().toString(36);

function profileText(profile = {}, work = {}) {
  const lines = [`作品名称：${work.title || ''}`, `作品类别：${work.category || ''}`, ''];
  (profile.fields || []).forEach((x) => { if (x.value) lines.push(`${x.label}：${x.value}`); });
  if (profile.team_name) lines.push(`\n团队名称：${profile.team_name}`);
  (profile.members || []).forEach((m, i) => {
    const mf = (m.fields || []).filter((y) => y.value).map((y) => `${y.label} ${y.value}`).join('，');
    lines.push(`成员${i + 1}：${mf}`);
  });
  return lines.join('\n');
}

function makeZip(zipPath, fileEntries, textEntries) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    for (const f of fileEntries) if (f.path && fs.existsSync(f.path)) archive.file(f.path, { name: f.name });
    for (const t of textEntries) archive.append(t.content, { name: t.name });
    archive.finalize();
  });
}

// 为某个比赛构建"投递包"：适配后的主文件 + 该赛事所需材料，按其规格命名后打包
export async function buildPackage({ work, contest, profile = {}, workPath }) {
  const spec = contest.spec || {};
  const dl = spec.deliverables || [];
  const need = (kw) => dl.some((d) => d.includes(kw));
  const base = safe(`${(profile.fields || []).find((x) => /姓名|name/i.test(x.label))?.value || '作者'}_${work.title}`);
  const fileEntries = []; const textEntries = []; const items = [];
  let adapted = null, adaptNote = '';

  // 1) 主文件：按赛事格式/尺寸适配
  if (workPath && fs.existsSync(workPath)) {
    try {
      const r = await adaptWork({ workPath, work, contest });
      if (r.ok) { adapted = r.filename; adaptNote = r.note; fileEntries.push({ name: `01_作品_${r.filename}`, path: path.join(OUT_DIR, r.filename) }); items.push(`作品主文件（${r.note}）`); }
      else { adaptNote = r.note; items.push(`作品主文件需人工导出（${r.note}）`); }
    } catch (e) { adaptNote = e.message; }
  }

  // 2) 作品说明（有就放）
  if (work.description) { textEntries.push({ name: '02_作品说明.txt', content: work.description }); items.push('作品说明'); }

  // 3) 参赛者/团队信息（报名表所需信息）
  if (need('报名表') || need('身份') || profile.fields?.length) { textEntries.push({ name: '03_参赛者信息.txt', content: profileText(profile, work) }); items.push('参赛者信息'); }

  // 4) 原创声明（按需，模板）
  if (need('原创') || need('授权')) {
    textEntries.push({ name: '04_原创声明.txt', content: `原创声明\n\n本人/本团队郑重声明：参赛作品《${work.title || ''}》系本人/本团队独立原创完成，不存在抄袭、剽窃或侵犯他人知识产权之情形，并对作品的著作权完整性负责。如有不实，愿承担相应责任。\n\n（此为 SubmitFlow 自动生成的模板，请按赛事要求签字/盖章后使用）` });
    items.push('原创声明（模板）');
  }

  // 5) 作品展板（按需，从作品生成）
  const imgPath = (work.kind === 'image' && workPath) ? workPath : null;
  if (need('展板')) {
    try { const b = await genBoard({ work, imagePath: imgPath, authorName: base.split('_')[0] }); fileEntries.push({ name: '05_作品展板.png', path: path.join(GEN_DIR, b.filename) }); items.push('作品展板'); } catch { /* skip */ }
  }
  // 6) 汇报PPT（按需）
  if (need('PPT') || need('汇报') || need('演示文稿') || need('路演')) {
    try { const d = await genDeck({ work, imagePath: imgPath, profile }); fileEntries.push({ name: '06_汇报.pptx', path: path.join(GEN_DIR, d.filename) }); items.push('汇报PPT'); } catch { /* skip */ }
  }

  const zipName = `${base}_${safe(contest.title)}_投递包_${stamp()}.zip`;
  const zipPath = path.join(GEN_DIR, zipName);
  await makeZip(zipPath, fileEntries, textEntries);
  return { zip: zipName, adapted, adaptNote, items };
}
