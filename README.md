# LingQ Lite

一个受 LingQ 启发的轻量级单页阅读原型，适合用来做外语阅读、单词标记和简单复习。

## 功能简介

- 支持直接粘贴文本并渲染成可点击的阅读内容。
- 支持在浏览器中导入 `.txt`、`.srt`、`.epub` 文件。
- 支持在正文中直接点词，标记为 `new`、`learning`、`known`。
- 按段落分页阅读，目标每页约 200 词，并尽量避免强行拆段。
- 离开当前页面时，会自动把该页单词标记为 `known`。
- 已掌握单词会持久化到本地文件，后续阅读时会自动带入状态。
- 当前课程的笔记、上下文和阅读状态会保存在浏览器本地状态中。
- 支持 `AI Explain`，为当前选中的单词生成中文释义和简短分析。
- 支持把已标记单词导出为 Markdown 和 JSON，字段包括 `word / sentence / chinese / analysis`。
- 支持在页面中配置任意兼容 OpenAI 接口格式的中转服务。
- 支持只复习仍需巩固的单词。

## 项目结构

- [index.html](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/index.html)：页面结构
- [style.css](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/style.css)：样式
- [app.js](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/app.js)：前端阅读、分页、标记、导出逻辑
- [server.js](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/server.js)：本地静态服务、单词存储、AI 代理请求
- [data/words-db.json](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/data/words-db.json)：已保存的单词状态
- [data/ai-config.json](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/data/ai-config.json)：AI 配置
- [data/ai-debug.log](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/data/ai-debug.log)：AI 调试日志

## 运行方式

项目不依赖复杂构建流程，直接使用 Node.js 启动：

```bash
node server.js
```

启动后打开：

[http://127.0.0.1:3000](http://127.0.0.1:3000)

Windows 下也可以直接双击：

[start-lingq-lite.bat](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/start-lingq-lite.bat)

## AI 配置

页面里有 `AI Settings` 区域，可以保存以下配置：

- `Base URL`：你的中转地址或兼容接口地址
- `API Key`：对应服务的密钥
- `Model`：该接口暴露的模型名

当前默认值保存在：

[data/ai-config.json](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/data/ai-config.json)

默认配置示例：

- `Base URL`: `https://api.moleapi.com/v1/chat/completions`
- `Model`: `gpt-5-mini`

如果页面里已经保存了配置，就不再强依赖环境变量。`OPENAI_API_KEY` 仍可作为后备方式使用。

## 数据存储说明

- 单词掌握状态会写入本地的 [data/words-db.json](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/data/words-db.json)。
- 当前课程内容、阅读页码和前端状态会保存在浏览器的 `localStorage`。
- AI 请求和错误信息会追加到 [data/ai-debug.log](/Users/lantern/Downloads/lingq-20260321160336-1a394vd_副本/lingq/data/ai-debug.log)。

## 使用流程

1. 启动本地服务并打开页面。
2. 粘贴文本，或导入 `.txt`、`.srt`、`.epub` 文件。
3. 点击 `Render Lesson` 开始阅读。
4. 阅读时点击单词，设置为 `learning` 或 `known`。
5. 需要时点击 `AI Explain` 获取中文释义和简要分析。
6. 在复习区查看待复习单词，或导出为 Markdown / JSON。

## 注意事项

- 这是一个轻量原型，适合个人本地使用，不是完整的生产级应用。
- `.epub` 导入依赖浏览器从 CDN 加载 `JSZip`，首次使用时需要网络访问。
- 单词状态是按本地文件和当前浏览器环境保存的，换目录或换浏览器后数据不会自动同步。
