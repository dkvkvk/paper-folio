# 研笺 · PaperFolio

零依赖、离线优先（Offline-First）的学术论文精读、三色高亮批注与双链知识图谱 PWA 工作台。

## 核心特性

- **精读台（Reader）**
  - 本地文献库管理，支持拖入/导入 `.md`、`.txt`、`.pdf`（纯前端轻量 PDF 文本流解析，扫描件自动降级生成精读模板），以及粘贴 `arXiv ID / URL` 一键建卡。
  - 内置两篇经典精读示例（*Attention Is All You Need* & *LoRA*），开箱即可体验完整双链与批注工作流。
  - 划词 **三色荧光高亮**（核心论点 Amber / 方法创新 Teal / 局限待疑 Rose）与行内批注实时编辑。
  - 可折叠右侧 **论文卡片（Paper Card）**（核心问题 / 方法创新 / 实验结果 / 局限与待疑）与 **AI 精读助教**（支持本地 BYOK OpenAI 兼容接口流式请求；未配置 Key 时自动生成结构化提示词一键复制）。
- **双链图谱（Graph & Notes）**
  - 交互式 SVG **双链知识图谱**：自动解析 `[[论文标题]]` 双链与 `#标签` 节点，支持缩放、悬停邻域高亮、点击跳转精读或按标签筛选。
  - 三色高亮汇总收件箱 + **Obsidian Markdown 一键导出 / 复制**（含 YAML Frontmatter、论文卡片、反向链接与分类高亮）。
- **设置与备份（Settings & Backup）**
  - 跟随系统 / 浅色 / 深色主题，暖纸（Paper）/ 青苔（Moss）双配色，阅读字号滑块。
  - 支持明文 JSON 导出/导入，以及基于 Web Crypto API 的 **AES-256-GCM + PBKDF2-SHA256 端到端加密备份**。
- **效率快捷键**
  - `Ctrl+K` 全局命令与搜索面板、`?` 快捷键面板、`1 / 2 / 3` 选中文本快速三色高亮、`[` / `]` 切换论文、`Alt+1/2/3` 切换视图。

## 本地运行与测试

```bash
# 语法检查
npm run check

# 运行单元测试（Node 20+）
npm test

# 本地静态预览（任选其一）
npx serve web
# 或
python -m http.server 8080 -d web
```

## 部署

仓库已配置 `.github/workflows/pages.yml`，推送至 `main` 分支即可自动执行语法检查、单元测试、Service Worker 缓存指纹注入并部署至 GitHub Pages。
