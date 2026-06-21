// AI 投递助手：根据自然语言需求，对比赛库打分排序并给出推荐理由
// 无 LLM 时用启发式意图识别；有 LLM 时可润色总结。

const CAT_RE = {
  '设计': /设计|平面|视觉|插画|ui|海报|品牌|字体|文创/i,
  'AI影像': /ai\s*影像|aigc|ai\s*绘画|文生图|生成式/i,
  'AI视频': /ai\s*视频|ai\s*短片|文生视频/i,
  '代码算法': /代码|算法|编程|数据|机器学习|大模型|kaggle|天池/i,
  '黑客松': /黑客松|hackathon|hack/i,
  '摄影影像': /摄影|短片|纪录片|影像/i,
  '创意广告': /广告|创意|营销|文案/i,
  '产品创新': /创业|产品|创新|商业/i,
};

function enterpriseScore(c) {
  const blob = `${c.title} ${c.organizer || ''} ${c.spec?.awards || ''} ${c.description || ''}`.toLowerCase();
  let s = 0;
  if (/企业|公司|集团|股份|有限|品牌|科技|互联网|实验室/.test(blob)) s += 2;
  if (/实习|offer|录用|招聘|人才|内推|就业|入职|签约|意向书/.test(blob)) s += 3;
  if (['产品创新', '代码算法', '黑客松', '创意广告'].includes(c.category)) s += 1;
  return s;
}

// 针对某个具体赛事回答问题（主办方/第几届/截止/奖金/报名费/赛道/格式/官网/联系方式）
export function answerContest(message = '', contest = {}) {
  const q = String(message);
  const spec = contest.spec || {};
  const raw = contest.raw_text || '';
  const pick = [];
  if (/主办|谁办|承办|组织|协办/.test(q)) pick.push(['主办方', contest.organizer || (raw.match(/主办[方单位]*[:：]\s*([^\n，。;；]{2,30})/) || [])[1] || '公告未明确']);
  if (/第几届|届|多少届|历届/.test(q)) {
    const m = (contest.title + ' ' + raw).match(/第\s*([0-9一二三四五六七八九十百]+)\s*届/);
    pick.push(['届数', m ? `第 ${m[1]} 届` : '公告未注明届数']);
  }
  if (/截止|什么时候|deadline|ddl|时间|日期/.test(q)) pick.push(['截止日期', contest.deadline || '公告未明确，以官网为准']);
  if (/奖金|奖励|奖项|多少钱.*奖|大奖/.test(q)) pick.push(['奖项/奖金', spec.awards || '公告未明确']);
  if (/报名费|参赛费|费用|要钱|收费|多少钱/.test(q)) pick.push(['报名费', spec.entry_fee || '公告未提及（多为免费，以官网为准）']);
  if (/赛道|类别|组别|方向|分类/.test(q)) pick.push(['赛道/类别', [...(contest.tracks || [])].join('、') || (contest.ai_tags || []).join('、') || '公告未明确']);
  if (/格式|尺寸|dpi|大小|规格|要求/.test(q)) pick.push(['提交规格', [spec.format && `格式${spec.format}`, spec.size && `尺寸${spec.size}`, spec.dpi && `${spec.dpi}dpi`, spec.max_size_mb && `≤${spec.max_size_mb}MB`].filter(Boolean).join(' · ') || '公告未明确']);
  if (/官网|网址|在哪报名|链接|怎么投|怎么报名|投递/.test(q)) pick.push(['官网/投递', contest.official_url || contest.source_url || '未识别到官网，可在详情页用「查找投递渠道」']);
  if (/联系|邮箱|电话|微信|qq/i.test(q) && spec.contact) pick.push(['联系方式', Object.entries(spec.contact).map(([k, v]) => `${k}:${v}`).join(' ')]);
  if (/提交清单|需要交|要交什么|材料|交什么/.test(q)) pick.push(['提交清单', (spec.deliverables || []).join('、') || '公告未列明']);

  if (pick.length) return { reply: pick.map(([k, v]) => `**${k}**：${v}`).join('\n') };
  // 没命中具体意图：给一份速览
  return {
    reply: `关于「${contest.title}」我可以回答：主办方、第几届、截止、奖金、报名费、赛道、提交规格、官网、联系方式等。\n概览 → 主办：${contest.organizer || '—'}｜截止：${contest.deadline || '以官网为准'}｜含金量：${contest.prestige_label || '—'}`,
  };
}

export function recommend(message = '', contests = []) {
  const msg = String(message);
  const intent = {
    internship: /实习|找工作|求职|就业|offer|录用|大厂|校招|内推/.test(msg),
    money: /奖金|赚钱|高奖金|奖励|现金|prize|钱/.test(msg),
    free: /免费|不花钱|不收费|0\s*费用|白嫖/.test(msg),
    urgent: /快截止|紧急|马上|最近|近期|快到|赶|deadline|ddl/i.test(msg),
    prestige: /含金量|权威|高级别|国家级|保研|加分|名气|大厂|国际/.test(msg),
    student: /学生|在校|大学生|本科|研究生/.test(msg),
  };
  let cat = null;
  for (const [k, re] of Object.entries(CAT_RE)) if (re.test(msg)) { cat = k; break; }
  const hasIntent = Object.values(intent).some(Boolean) || cat;

  const now = Date.now();
  const scored = contests.map((c) => {
    let score = (c.prestige || 0) * 0.2; // 含金量始终作为基础权重
    const why = [];
    if (intent.prestige || intent.internship) score += (c.prestige || 0) * (intent.internship ? 0.4 : 0.6);
    if (intent.internship) {
      const e = enterpriseScore(c); score += e * 8;
      if (e >= 3) why.push('企业赛 / 含实习·offer 机会');
      else if (e >= 1) why.push('偏企业/产业方向');
    }
    if (intent.money) {
      const amt = c.spec?.prize_amount || 0;
      score += Math.min(40, amt / 10000 * 2);
      if (amt >= 50000) why.push(`奖金可观（约¥${Math.round(amt / 10000)}万）`);
    }
    if (intent.free) {
      if (/免费/.test(c.spec?.entry_fee || '')) { score += 15; why.push('免费参赛'); }
      else if (/付费/.test(c.spec?.entry_fee || '')) score -= 20;
    }
    if (intent.urgent && c.deadline) {
      const d = Math.ceil((new Date(c.deadline) - now) / 864e5);
      if (d >= 0 && d <= 30) { score += (30 - d); why.push(`仅剩 ${d} 天`); }
      else if (d < 0) score -= 30;
    }
    if (cat) { if (c.category === cat) { score += 22; why.push(`${cat}类`); } else score -= 10; }
    if ((intent.prestige || intent.internship) && (c.prestige || 0) >= 64) why.push(`含金量 ${c.prestige_label}`);
    return { c, score, why };
  });

  const picks = scored
    .filter((x) => x.score > (hasIntent ? 0 : -1))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ c, why }) => ({
      id: c.id, title: c.title, category: c.category, prestige: c.prestige, prestige_label: c.prestige_label,
      deadline: c.deadline, awards: c.spec?.awards || null, entry_fee: c.spec?.entry_fee || null,
      official_url: c.official_url || null, source_url: c.source_url || null,
      reason: why.join(' · ') || '综合匹配',
    }));

  // 组织回复话术
  const bits = [];
  if (intent.internship) bits.push('优先**企业类 / 含实习机会**且**含金量高**的赛事');
  if (intent.prestige && !intent.internship) bits.push('按**含金量**从高到低');
  if (intent.money) bits.push('向**高奖金**倾斜');
  if (intent.free) bits.push('只挑**免费参赛**');
  if (intent.urgent) bits.push('优先**临近截止**');
  if (cat) bits.push(`限定**${cat}**类`);
  const strategy = bits.length ? bits.join('、') : '按综合含金量为你排了序';
  const reply = picks.length
    ? `根据你的需求，我${strategy}，挑出了 ${picks.length} 个最值得投的：`
    : '没有匹配到合适的比赛，换个说法或先去「发现」抓取更多赛事试试。';

  return { reply, strategy, intent, category: cat, picks };
}
