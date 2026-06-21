# 投稿管家 SubmitFlow

设计比赛投递自动化 —— **网站 App + 浏览器插件**。
把「找 · 对 · 投」接成一条流水线：插件全网搜集赛事 → AI/规则解析提交规格 → 截止提醒 → 作品上传即**自动匹配、自动适配格式、自动填写信息并投递**到合适的比赛，剩下需人工确认的（版权/报名费等）单独列出。

```
submitflow/
├─ server/        Node + Express + SQLite 后端（解析/匹配/格式适配/投递）
├─ web/           React + Vite 前端（发现/上传自动投递/截止/看板/档案）
└─ extension/     Chrome MV3 插件（收赛 / 解析规格卡 / 投稿页自动填表）
```

## 1. 启动后端

```bash
cd server
cp .env.example .env       # 可选：填 OPENAI_BASE_URL / OPENAI_API_KEY 启用 AI 解析
npm install
npm start                  # → http://localhost:4000
```

> 不填 API key 也能跑：自动降级为**启发式规则解析**（正则抽取截止/尺寸/格式等），完全离线。
> 想用开源/兼容模型：在 `.env` 填 OpenRouter / DeepSeek / 本地 Ollama 等任意 OpenAI 兼容地址即可。

## 2. 启动前端

```bash
cd web
npm install
npm run dev                # → http://localhost:5173
```

打开 http://localhost:5173 ，点右上「+ 灌入示例」立即体验，或「手动收赛」粘贴一段真实公告。
核心体验：进 **上传·自动投递** → 拖入一张图片 → 看它自动匹配、适配格式、生成投递。

## 3. 安装插件

1. Chrome 打开 `chrome://extensions`
2. 右上角开「开发者模式」
3. 「加载已解压的扩展程序」→ 选 `submitflow/extension` 文件夹
4. 点插件图标，确认后端地址为 `http://localhost:4000`

之后浏览任意比赛页面 → 右下角出现「🧩 收赛」浮标；投稿表单页 → 出现「✨ 自动填表」。

## 接口一览（后端）

| 方法 | 路径 | 作用 |
|---|---|---|
| POST | `/api/parse` | 公告原文 → 规格卡 |
| POST | `/api/collect` | 解析并入库（插件用） |
| GET/POST/DELETE | `/api/contests` | 比赛 CRUD |
| POST | `/api/works` | 上传作品（multipart） |
| POST | `/api/works/:id/automatch` | **核心**：匹配+适配+生成投递 |
| GET/PATCH | `/api/submissions` | 投递看板 |
| GET | `/api/reminders` | 截止提醒 |
| GET/PUT | `/api/profile` | 个人档案（自动填表数据源） |
| GET | `/api/prefill` | 给插件的填表数据 |
| POST | `/api/seed` | 灌入示例比赛 |

## 自动化能力对照（落地范围）

| 环节 | 现状 |
|---|---|
| 赛事搜集 | ✅ 插件一键收 + 手动粘贴 |
| 规格核对 | ✅ AI/规则解析成统一规格卡 |
| 截止提醒 | ✅ 日历 + 剩余天数 |
| 智能匹配 | ✅ 赛道/主题/格式/截止/质量综合打分 |
| 格式匹配 | ✅ 位图自动转格式/改尺寸/压缩/命名（sharp）；矢量源标人工 |
| 信息填写 | ✅ 档案驱动，插件在投稿页自动填表 |
| 自动投递 | ⚠️ **半自动**：达标项自动生成投递包并预填表单，最后提交一步保留人工（合规 + 验证码/报名费现实约束） |

## 边界说明

真正 0 操作直投，仅对**有开放接口或标准网页表单**的比赛可行。需登录验证码、线下交付、版权授权勾选、报名费的环节会被标为「待确认」，保留人工最后一步——这是诚实的产品边界，也是合规要求。
