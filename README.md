# 行知 · AI 研学伴游

> 2026 飞猪 AI 旅行创新大赛参赛原型 · 预设方向「游学」
>
> 把每一次家庭旅行，变成孩子自己的发现之旅。

行知是一个移动端 Web 原型：行前按孩子的年龄与兴趣生成一条真实可走的研学路线；行中拍下展品、建筑或动植物，得到分龄讲解、事实/传说标注、可继续追问的对话；行后生成一份给家长的成长报告。路线中的景点、酒店与预订入口来自 **FlyAI 实时搜索**，讲解与规划由 **阿里云百炼** 模型驱动。

## 已实现的功能

1. **行前：探索手册**
   - 输入孩子年龄、兴趣、城市；
   - 服务端串行调用 `flyai` CLI 搜索真实景点与酒店，再把真实 POI 交给 `qwen3.8-max` 编排；
   - 输出 3 个景点、分龄任务（找一找 / 数一数 / 画一画 / 问一问）与实时预订链接；
   - 生成过程有分步动画：路线逐段绘制、步骤清单依次亮起，结果返回后自动进入行程。

2. **行中：拍照即讲**
   - 上传或使用内置示例照片；
   - `qwen3-vl-plus` 识别主体，输出故事版 / 探索版 / 专业版三套讲解；
   - 事实按「史实 / 传说 / 争议」分类，附来源；
   - 规则化事实校验：对旗舰演示对象（霸王龙）做确定性纠错（两指特征、来源、任务），并提示“以现场展签为准”；
   - 可继续追问，回答标注信息类型与来源；
   - `qwen3-tts-flash` 语音朗读（失败时自动降级到浏览器语音）。

3. **行后：成长报告**
   - 汇总完成任务、提问、徽章、知识点；
   - `qwen3.8-max` 生成标题、总结、知识地图、给家长的三条建议与下一站；
   - 支持系统分享 / 复制。

4. **真实交易入口**
   - 每个景点提供 FlyAI 返回的飞猪商品链接（如浙江自然博物院免费预约、杭州博物馆 0 元预约）；
   - 酒店卡片展示 FlyAI 实时搜索到的亲子友好酒店与飞猪详情页。

## 真实运行截图

| 首页 | 行程 |
| --- | --- |
| ![首页](screenshots/01-home.png) | ![行程](screenshots/02-plan.png) |

| 拍照讲解 | 追问与任务 |
| --- | --- |
| ![拍照讲解](screenshots/03-explain.png) | ![追问](screenshots/04-chat.png) |

| 成长报告 | FlyAI 预订入口 |
| --- | --- |
| ![成长报告](screenshots/05-report.png) | ![预订](screenshots/06-booking.png) |

截图均为 2026-10-17 在本机运行时的真实界面（430 × 900），内容由百炼模型实时生成，景点与预订链接来自 FlyAI 实时搜索。

## 快速开始

```bash
npm install
# 本机已配置 .env.local，直接启动即可；
# 新环境：cp .env.example .env.local 并填写百炼 Key 与 Base URL
npm start                      # http://127.0.0.1:8787
```

> `.env.local` 已被 `.gitignore` 排除，不会进入版本库。请勿在公开 Issue 中提交 Key、手机号、收货地址等敏感信息。

### 环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `DASHSCOPE_API_KEY` | 是 | 百炼 API Key（`sk-ws-...`） |
| `DASHSCOPE_BASE_URL` | 是 | 业务空间 OpenAI 兼容地址，如 `https://llm-xxxx.cn-beijing.maas.aliyuncs.com/compatible-mode/v1` |
| `BAILIAN_CHAT_MODEL` | 否 | 默认 `qwen3.8-max` |
| `BAILIAN_VL_MODEL` | 否 | 默认 `qwen3-vl-plus` |
| `DASHSCOPE_TTS_BASE_URL` | 否 | 默认 `https://dashscope.aliyuncs.com/api/v1`（业务空间端点暂不支持 TTS） |
| `PORT` | 否 | 默认 `8787` |

没有配置 Key 时，服务会以「演示模式」启动，使用本地示例讲解与兜底行程，页面仍可完整演示。注意 `npm start` 依赖 `.env.local` 文件存在：新环境先 `cp .env.example .env.local`，演示模式下把 `DASHSCOPE_API_KEY` 的值留空即可（填了占位符会被当作在线模式，请求失败后逐项回退到本地示例）。

> 线上演示环境（2026-12 起）为了使用百炼免费额度，通过环境变量换成了 `qwen4-max`（对话）与 `qwen3.8-omni-flash`（视觉），写法见 `.env.example` 里的注释；不设置时使用上表默认模型。

## 架构

```
public/            移动端 Web（原生 JS + CSS，无构建步骤）
  index.html
  styles.css
  app.js
server.mjs         Node HTTP 服务与 API 路由
lib/bailian.mjs    百炼 chat / vision / TTS 封装、Prompt、规则化事实校验
lib/flyai.mjs      flyai CLI 封装、串行队列、429 重试、缓存
data/demo.mjs      真实杭州 POI / 酒店兜底数据与示例讲解
screenshots/       真实运行截图
```

### API

| 路由 | 作用 | 真实依赖 |
| --- | --- | --- |
| `GET /api/health` | 运行模式与模型信息 | — |
| `POST /api/plan` | 生成研学路线与任务 | flyai + `qwen3.8-max` |
| `POST /api/explain` | 拍照识别与分龄讲解 | `qwen3-vl-plus` |
| `POST /api/ask` | 连续追问 | `qwen3.8-max` |
| `POST /api/report` | 成长报告 | `qwen3.8-max` |
| `POST /api/tts` | 讲解朗读 | `qwen3-tts-flash` |

### 关键设计

- **真实库存优先**：路线中的景点、地址、免费状态与预订链接都以 FlyAI 返回为准；模型只负责编排与任务设计，服务端再用真实 POI 覆盖模型可能编造的字段。
- **事实校验层**：讲解输出按「史实 / 传说 / 争议」分类；对霸王龙等旗舰对象做规则纠错与来源统一，避免“三根手指”这类常见错误。生产版应接入博物馆/景区权威资料 RAG。
- **儿童场景约束**：任务必须基于照片中可见的细节；不假设展馆里还有别的展品；不做无依据的因果断言。
- **降级策略**：模型超时或 FlyAI 限流时自动回退到本地示例，保证演示不中断；服务端日志会记录降级原因。
- **结构化输出**：对话请求默认带 `response_format: json_object`，并在提示词中避免英文双引号触发受限解码截断；遇到 400、语句截断或字段不完整时自动关闭约束重试一次。
- **限流保护**：服务端内置按 IP 与每小时总量的内存级限流与并发控制，保护公开演示环境下的免费额度（可通过 `MAX_HOURLY_AI_REQUESTS` / `RATE_LIMIT_DISABLED` 调整）。
- **隐私**：照片仅在本次请求中转为 base64 发送给模型，不落盘；`localStorage` 只保存行程、问答与报告，不保存照片。

## 60–90 秒演示脚本

1. 首页选择 7 岁、恐龙 + 绘画、杭州，点击「生成今天的探索手册」；
2. 展示 3 个景点、分龄任务与 FlyAI 预订入口；
3. 进入「发现」，点「用示例照片试试」，展示霸王龙骨架识别与故事版 / 探索版 / 专业版切换；
4. 完成任务，获得「小观察家」徽章；
5. 点一个追问，展示「史实 / 来源」标注；
6. 进入「成长」，生成报告，展示徽章、知识地图与家长建议。

## 已知限制

- 本原型面向演示，未接入登录、支付与订单履约（服务端已内置基础 IP 限流与并发保护）；预订按钮跳转飞猪商品页。
- FlyAI CLI 当前为体验模式，存在速率限制；服务端已做串行调用、并发去重、缓存与 429 重试，生产环境应申请正式 API Key。
- 本原型聚焦 1 日亲子行程；多日行程的规划 Prompt 已预留，UI 暂未展开。
- 模型输出仍可能出错；当前仅对旗舰演示对象做规则校验，后续应以权威资料 RAG + 事实校验 Agent 扩展。
- TTS 使用经典 DashScope 端点（业务空间端点不支持该路径）；音频链接约 24 小时有效。
- 照片不会持久化，刷新页面后需重新拍照；行程与报告保存在浏览器本地。

## 素材来源

- 演示照片：Wikimedia Commons，[Tyrannosaurus Rex skeleton, Smithsonian National Museum of Natural History](https://commons.wikimedia.org/wiki/File:Tyrannosaurus_Rex_skeleton_is_on_display_in_the_Dinosaurs_hall_at_the_Smithsonian%27s_National_Museum_of_Natural_History_in_Washington,_D.C..jpg)，Public Domain（USDAgov）。
- 景点与酒店信息：FlyAI / 飞猪实时搜索结果。
- 模型与语音：阿里云百炼（Qwen3.8-Max、Qwen3-VL-Plus、Qwen3-TTS-Flash）。
