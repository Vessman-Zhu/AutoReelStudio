# AutoReel Studio — 零 API Key 桌面端 AI 视频全自动工场

运行在 Windows 桌面端（纯 CPU 友好）的自动化 AI 视频生产与多平台分发应用，默认部署与视频输出路径均位于 `F:\AutoReelStudio`。

## 核心能力
- **零付费 API Key**：本地 Ollama 大模型（内置兜底结构化引擎）+ 免费微软 Edge-TTS 神经网络配音 + Remotion 程序化高清动效 + 免费免 Key 生图（Pollinations.ai，断网自动程序化降级）+ 纯本地无版权背景音乐合成。
- **双模板可扩展引擎**：
  1. `知识科普 / AI科技资讯`（数据卡片、要点弹幕、对比分屏、动态图表、安全区字幕）
  2. `AI 图文故事 / 情感绘本`（AI 配图 + 2.5D Ken Burns 运镜 + 电影感暗角与字幕）
- **一鱼两吃双端渲染**：一套脚本自动同步导出 **9:16 抖音竖屏**（含安全区字幕避让）与 **16:9 B站横屏** + 双平台高点击率封面图。
- **多平台自动发布**：基于 Playwright 独立持久化浏览器配置对接抖音创作者平台与 B 站创作中心，支持草稿箱预审模式与直接发布，遇验证码自动暂停并通知人工处理。
- **每日定时全自动**：内置 `node-cron` 调度器，支持每天定时抓热点、生成视频与分时段发布。

## 快速启动
- 双击 `F:\AutoReelStudio\启动AutoReelStudio.bat`，或在终端执行：
  ```powershell
  cd F:\AutoReelStudio
  npm run start
  ```
- 开发热更新模式：
  ```powershell
  npm run dev
  ```
- 命令行端到端渲染测试：
  ```powershell
  npm run test:pipeline
  ```
