// 真实赛事 / 平台目录（官方链接经联网核实，2026-06 整理）
// 多为年度赛事：deadline 填已知的当届真实截止；过期或未知则置 null，
// 并在 description 注明「年度赛事·以官网最新公告为准」，绝不编造日期。

export const REAL_CONTESTS = [
  // ───────────── 设计 ─────────────
  {
    title: 'Red Dot Award: Design Concept', category: '设计', organizer: 'Red Dot（德国）',
    source_url: 'https://www.red-dot.org/design-concept', deadline: null,
    tracks: ['产品设计', '概念设计'], themes: ['国际', '概念', '原型'],
    description: '全球最具影响力的设计奖之一「红点奖」的概念设计组，面向尚未量产的设计概念与原型，获奖作品进入新加坡红点设计博物馆展出。年度赛事，每年约 12 月开放报名、次年春季截止，以官网 Dates & Fees 为准。',
    spec: { format: '图片/PDF 作品集 + 在线报名', copyright: '需原创', awards: 'Red Dot: Best of the Best + 全球巡展', submit_url: 'https://www.red-dot.org/design-concept' }, quality_tier: 'A',
  },
  {
    title: '中国设计智造大奖 DIA', category: '设计', organizer: '中国美术学院',
    source_url: 'https://www.di-award.org/zh', deadline: null,
    tracks: ['工业设计', '产品设计', '文化创新'], themes: ['数字经济', '产业装备', '生活智慧'],
    description: '中国工业设计领域最高规格奖项之一，总奖金高达 600 万元，设产业组、概念组两大组别及数字经济/产业装备/生活智慧/文化创新四大类别。每年约 6 月初免费报名截止，后续追加报名收费，以 DIA 官网为准。',
    spec: { format: '在线报名 + 作品图文/视频', copyright: '需原创', awards: '金奖/银奖/铜奖·总奖金 600 万', submit_url: 'https://www.di-award.org/zh' }, quality_tier: 'A',
  },
  {
    title: '未来设计师·全国高校数字艺术设计大赛 NCDA', category: '设计', organizer: '工信部人才交流中心',
    source_url: 'https://www.ncda.org.cn/', deadline: null,
    tracks: ['数字艺术', 'UI', '视觉传达', '插画'], themes: ['高校', '数字艺术'],
    description: '面向全国高校师生的大型数字艺术设计赛事（NCDA），含视觉传达、数字插画、UI、影像动画等众多命题与非命题赛道。年度举办，通常春季启动、夏季校级截止，以官网赛事通知为准。',
    spec: { format: '官网在线提交', copyright: '需原创', awards: '全国等级奖 + 优秀指导教师', submit_url: 'https://www.ncda.org.cn/' }, quality_tier: 'A',
  },
  {
    title: '白金创意国际大学生平面设计大赛', category: '设计', organizer: '中国美术学院 / 浙江省美协',
    source_url: 'https://www.shejijingsai.com/2025/11/1448825.html', deadline: null,
    tracks: ['平面设计', '视觉传达', '字体', '海报'], themes: ['大学生', '平面', '国际'],
    description: '创立于 2000 年的老牌国际大学生平面设计赛事，已举办 26 届，面向全球设计院校师生，设海报、字体、书籍、包装、品牌等门类。年度赛事，以官方公告为准。',
    spec: { format: '线上提交 + 原作邮寄（部分门类）', copyright: '需原创', awards: '白金奖/金奖 + 作品集收录' }, quality_tier: 'A',
  },
  {
    title: 'Adobe Design Achievement Awards (ADAA)', category: '设计', organizer: 'Adobe',
    source_url: 'https://www.adobeawards.com/', deadline: null,
    tracks: ['数字媒体', '动效', '插画', 'UI'], themes: ['学生', '全球', '数字创作'],
    description: 'Adobe 面向全球在校学生的数字媒体创作大奖，连接行业专家、学术领袖与顶级品牌，门类涵盖平面、动效、摄影、交互、社会影响力设计等。年度赛事，以官网 Behance 报名通道为准。',
    spec: { format: 'Behance 作品集提交', copyright: '需原创·在校学生', awards: '全球大奖 + 行业曝光', submit_url: 'https://www.behance.net/adobeawards' }, quality_tier: 'A',
  },

  // ───────────── AI 影像 / AIGC ─────────────
  {
    title: '北京国际电影节 · AIGC 影片单元', category: 'AI视频', organizer: '北京国际电影节 / 中国传媒大学',
    source_url: 'https://www.bjiff.com/', deadline: null,
    tracks: ['AI短片', 'AIGC', '文生视频'], themes: ['AI影像', '电影节', '叙事'],
    description: '北京国际电影节官方设立的 AIGC 影片单元，面向全球征集 AI 技术应用率不低于 50% 的影片作品，是国内最高规格的 AI 影像赛事之一。年度赛事，每届约春季截止，以 bjiff.com 公告为准。',
    spec: { format: 'MP4 影片 + 创作说明 + AI工具标注', copyright: '需标注 AI 工具使用', awards: '官方荣誉 + 展映', submit_url: 'https://www.bjiff.com/' }, quality_tier: 'A',
  },
  {
    title: 'AIGC for Future Global Challenge', category: 'AI影像', organizer: '国际 AIGC 创作社区',
    source_url: 'https://opportunitydesk.org/2026/05/22/aigc-for-future-global-challenge-2026/', deadline: null,
    tracks: ['AIGC', '文生图', '生成式'], themes: ['可持续', '创新', '全球协作'],
    description: '面向全球青年创作者、跨学科团队、企业与研究机构的 AIGC 国际挑战赛，征集推动创新、可持续与包容的 AI 生成项目，奖金与资助池约 1 万美元并提供国际展出机会。年度赛事，以官方 Open Call 为准。',
    spec: { format: 'AI 生成作品 + 项目说明', copyright: '需说明生成方式', awards: '总奖金池 $10,000 + 国际展出' }, quality_tier: 'B',
  },
  {
    title: '飞天·AIGC 创新设计大赛（敦煌当代美术馆）', category: 'AI影像', organizer: '敦煌当代美术馆',
    source_url: 'https://www.dunhuangartmuseum.com/aigc-1', deadline: null,
    tracks: ['AIGC', 'AI绘画', '文化创新'], themes: ['敦煌', '飞天', '传统再造'],
    description: '敦煌当代美术馆主办的「古今飞天·AIGC 创新设计大赛」，以敦煌飞天为母题，用 AIGC 进行当代再创作，设青年组与成人组。以官网及邮箱 aigc@dunhuangartmuseum.com 投稿通道为准。',
    spec: { format: 'AI 生成图像 + 提示词/参数', copyright: '需原创', awards: '美术馆展出 + 奖金', submit_url: 'https://www.dunhuangartmuseum.com/aigc-1' }, quality_tier: 'B',
  },

  // ───────────── 代码 / 算法 ─────────────
  {
    title: '天池 · IEEE AICAS 2026 AI 大模型 Grand Challenge', category: '代码算法', organizer: '阿里云天池 / IEEE AICAS',
    source_url: 'https://tianchi.aliyun.com/competition/entrance/532450', deadline: null,
    tracks: ['大模型', '算法', '机器学习'], themes: ['LLM', '推理', '排行榜'],
    description: '阿里云天池联合 IEEE AICAS 2026 举办的 AI 大模型挑战赛，围绕大模型能力与系统优化设排行榜赛题，需提交可复现代码/模型。以天池赛题页报名时间为准。',
    spec: { format: '代码仓库 + 模型 + Docker 提交', copyright: '需可复现', awards: '奖金 + IEEE 会议机会', submit_url: 'https://tianchi.aliyun.com/competition/entrance/532450' }, quality_tier: 'A',
  },
  {
    title: '阿里云天池大赛（赛事平台）', category: '代码算法', organizer: '阿里云天池',
    source_url: 'https://tianchi.aliyun.com/competition/', deadline: null,
    tracks: ['算法', '数据挖掘', '计算机视觉', 'NLP'], themes: ['平台', '常年开放', '排行榜'],
    description: '国内头部算法竞赛平台，常年并行数十场赛事：CV、NLP、推荐、时序、调度、天文/航空数据挖掘等，含学习赛与高奖金商业赛。点击进入挑选当前在招赛题。',
    spec: { format: '在线提交 / Notebook / 代码', copyright: '依各赛题', awards: '各赛题独立·最高数十万', submit_url: 'https://tianchi.aliyun.com/competition/' }, quality_tier: 'A',
  },
  {
    title: 'Kaggle Competitions（赛事平台）', category: '代码算法', organizer: 'Kaggle (Google)',
    source_url: 'https://www.kaggle.com/competitions', deadline: null,
    tracks: ['数据科学', '机器学习', '深度学习'], themes: ['平台', 'Leaderboard', '全球'],
    description: '全球最大的数据科学/机器学习竞赛平台，常年举办从入门到 $100,000+ 奖金的各类赛题，提交 CSV/Notebook 自动评分排行。点击进入挑选当前赛题。',
    spec: { format: 'CSV 提交 + 公开 Notebook', copyright: '依各赛题规则', awards: '各赛题独立·奖金 + 奖牌', submit_url: 'https://www.kaggle.com/competitions' }, quality_tier: 'A',
  },

  // ───────────── 黑客松 ─────────────
  {
    title: 'Devpost Hackathons（黑客松平台）', category: '黑客松', organizer: 'Devpost',
    source_url: 'https://devpost.com/hackathons', deadline: null,
    tracks: ['黑客松', '全栈', '智能体', 'Web3'], themes: ['平台', '线上/线下', '全球'],
    description: '全球最大的黑客松平台，承载绝大多数线上/线下黑客松，常年数百场在招：AI Agent、Web、区块链、硬件等主题，提交 Demo 视频 + 仓库链接 + 项目页。点击筛选当前在招黑客松。',
    spec: { format: 'Demo 视频 + 仓库 + 项目说明', copyright: '团队署名', awards: '各赛独立·现金 + 云资源', submit_url: 'https://devpost.com/hackathons' }, quality_tier: 'A',
  },
  {
    title: 'Major League Hacking (MLH) 2026 赛季', category: '黑客松', organizer: 'MLH',
    source_url: 'https://mlh.com/seasons/2026/events', deadline: null,
    tracks: ['黑客松', '学生', '全栈'], themes: ['高校', '全球', '官方联盟'],
    description: '全球官方高校黑客松联盟 MLH 的 2026 赛季活动日历，汇集全年遍布各地的学生黑客松，适合在校生组队参加。点击查看赛季全部站点与时间。',
    spec: { format: '现场/线上组队 + Demo', copyright: '团队署名', awards: '各站独立 + MLH 认证', submit_url: 'https://mlh.com/seasons/2026/events' }, quality_tier: 'B',
  },

  // ───────────── 摄影影像 ─────────────
  {
    title: 'Sony World Photography Awards', category: '摄影影像', organizer: 'World Photography Organisation',
    source_url: 'https://www.worldphoto.org/sony-world-photography-awards', deadline: null,
    tracks: ['摄影', '纪实', '观念摄影'], themes: ['国际', '免费参赛', '展览'],
    description: '索尼世界摄影大赛，已举办至第 19 届，全球最具影响力的摄影赛事之一，免费参赛，设专业组（系列）、公开组（单张）、学生组、青少年组。大奖 Photographer of the Year 奖金高达 $25,000 并于伦敦展出。年度赛事，通常 1 月截止，以官网为准。',
    spec: { format: '线上上传 JPG', copyright: '需原创·保留版权', awards: '最高 $25,000 + 伦敦展览 + 索尼器材', submit_url: 'https://www.worldphoto.org/sony-world-photography-awards' }, quality_tier: 'A',
  },

  // ───────────── 创意 / 广告 ─────────────
  {
    title: '全国大学生广告艺术大赛（大广赛）', category: '创意广告', organizer: '中国传媒大学 / 大广赛组委会',
    source_url: 'https://www.shejijingsai.com/2026/01/1486718.html', deadline: null,
    tracks: ['创意', '广告', '文案', '影视'], themes: ['大学生', 'campaign', '命题'],
    description: '教育部认可的 A 类大学生学科竞赛之一，第 18 届（2026）主题「创意赋新章」，由真实品牌出命题，含平面、视频、动画、文案、互动等多门类，规模大、含金量高。以大广赛官网/各地区赛区通知为准。',
    spec: { format: '依门类（视频/平面/图文）+ 在线报名', copyright: '需原创', awards: '国家级等级奖 + 企业实习', submit_url: 'https://www.shejijingsai.com/2026/01/1486718.html' }, quality_tier: 'A',
  },
  {
    title: '中国好创意暨全国数字艺术设计大赛', category: '创意广告', organizer: '中国创意设计年会',
    source_url: 'https://www.dyscy.com/', deadline: null,
    tracks: ['创意', '数字艺术', '视觉传达'], themes: ['命题', '非命题', '高校'],
    description: '已举办至第 20 届（2026）的全国性数字艺术与创意设计赛事，含命题与非命题组，覆盖平面、数字影像、动画、产品、环境、新媒体等众多类别，面向高校师生与社会创作者。以官网公告为准。',
    spec: { format: '官网在线提交', copyright: '需原创', awards: '全国等级奖 + 优秀指导教师' }, quality_tier: 'B',
  },

  // ───────────── 赛事聚合渠道（点进去发现更多真实比赛）─────────────
  {
    title: '设计竞赛网（赛事聚合渠道）', category: '其他', organizer: 'shejijingsai.com',
    source_url: 'https://www.shejijingsai.com/', deadline: null,
    tracks: ['聚合', '设计', '广告', '插画'], themes: ['渠道', '资讯', '常年更新'],
    description: '国内主流设计赛事资讯站，常年汇总数百场设计/广告/插画/文创比赛的征集公告与截止信息。逛该站时用 SubmitFlow 插件可一键把任意比赛「收赛」入库。',
    spec: { format: '资讯聚合', awards: '—', submit_url: 'https://www.shejijingsai.com/' }, quality_tier: 'B',
  },
  {
    title: '我爱设计赛网（赛事聚合渠道）', category: '其他', organizer: '52shejisai.com',
    source_url: 'https://www.52shejisai.com/', deadline: null,
    tracks: ['聚合', '设计', '大学生'], themes: ['渠道', '资讯', '参赛系统'],
    description: '面向大学生设计参赛者的赛事聚合与资讯平台，发布大量设计类比赛的报名、截止与获奖信息。配合插件可批量收赛。',
    spec: { format: '资讯聚合', awards: '—', submit_url: 'https://www.52shejisai.com/' }, quality_tier: 'B',
  },
];
