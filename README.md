<p align="center"><img src="web/icon.svg" width="76" alt="研笺 · PaperFolio 图标"></p>
<h1 align="center">研笺 · PaperFolio</h1>
<p align="center"><strong>零依赖、离线优先的学术论文精读、三色高亮批注与双链知识图谱 PWA 工作台。</strong></p>
<p align="center">
  <a href="https://dkvkvk.github.io/paper-folio/"><strong>立即在线体验 ↗</strong></a>
  · <a href="#界面预览">界面预览</a>
  · <a href="#核心特性">核心特性</a>
  · <a href="#快捷键">快捷键</a>
  · <a href="#本地运行与测试">本地运行</a>
</p>

纯原生 HTML / CSS / ES Modules 构建的科研阅读书桌，内置 *Attention Is All You Need* 与 *LoRA* 两篇精读示例，打开即用；数据完全留在本地，支持导出为标准 Obsidian Markdown 与 BibTeX。

![研笺三栏精读工作台（暖纸浅色模式）](docs/screenshots/reader-light.png)

## 界面预览

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/graph-light.png" alt="交互式 SVG 双链知识图谱与高亮汇总"><br>
      <sub><b>双链知识图谱</b> · 自动解析 [[双链]] 与 #标签，支持缩放与点击跳转</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/matrix-light.png" alt="三色高亮收件箱与跨论文横向对比矩阵"><br>
      <sub><b>高亮收件箱与对比矩阵</b> · 跨论文四要素横向对比，一键导出表格 .md</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/screenshots/reader-dark.png" alt="深色青苔模式与 AI 精读助教"><br>
      <sub><b>深色青苔模式与 AI 精读助教</b> · 支持离线结构化提示词一键复制或本地 BYOK 流式直连</sub>
    </td>
  </tr>
</table>

## 核心特性

| 模块 | 功能说明 |
| :--- | :--- |
| **多格式文献库与状态管理** | 支持拖入导入 `.md`、`.txt`、`.pdf`（纯前端轻量文本流解析，扫描件自动降级生成精读模板）与 `.bib` 书目文件，以及粘贴 `arXiv ID / URL` 一键建卡；支持 `待读 / 精读中 / 已精读` 状态筛选与五星评级。 |
| **三色荧光高亮与沉浸阅读** | 划词或按 `1 / 2 / 3` 快速标注 **核心论点（Amber）**、**方法创新（Teal）** 与 **局限待疑（Rose）** 并附行内批注；内置自动章节目录跳转条、字号滑块与一键沉浸精读模式（`F`）。 |
| **四要素论文卡片与 BibTeX** | 右侧可折叠论文卡片实时记录 *Problem / Method / Experiments / Limitations* 与双链反向链接；支持一键复制规范 BibTeX 引用与全库 `.bib` 导出。 |
| **双链知识图谱与对比矩阵** | 交互式 SVG 图谱自动关联 `[[论文标题]]` 与 `#标签` 节点；内置**跨论文横向对比矩阵**，并排检视多篇文献四要素，支持一键复制或导出 Markdown 表格。 |
| **高亮闪卡与 Obsidian 导出** | 将三色高亮与批注转化为**主动回忆闪卡**抽背复习；支持单篇或全库导出含 YAML Frontmatter、论文卡片与反向链接的 Obsidian Markdown。 |
| **AI 精读助教（离线 / BYOK）** | 内置「三句话总结 / 拆解方法 / 审稿找局限 / 生成卡片」预设任务；未配置 API Key 时自动组装含正文与三色高亮的结构化提示词一键复制，填写本地 BYOK 接口后可直接流式对话。 |
| **本地加密备份与隐私保护** | 暖纸（Paper）/ 青苔（Moss）双色系与深浅主题；明文 JSON 导出自动剔除 API Key，同时支持原生 Web Crypto API **PBKDF2-SHA256 + AES-256-GCM** 端到端加密备份（`.pfenc.json`）。 |

## 快捷键

| 快捷键 | 说明 |
| :--- | :--- |
| `Ctrl+K` / `⌘K` | 打开全局命令与全文搜索面板 |
| `1` / `2` / `3` | 选中文本后快速三色高亮（核心论点 / 方法创新 / 局限待疑） |
| `[` / `]` | 切换上一篇 / 下一篇论文 |
| `Alt+1` / `2` / `3` | 切换「精读台 / 双链图谱 / 设置与备份」 |
| `F` | 切换沉浸精读模式（隐藏两侧栏专注阅读） |
| `?` / `Esc` | 打开快捷键说明 / 关闭弹窗或退出沉浸模式 |

## 本地运行与测试

需要 Node.js 20+（零 `npm install` 依赖）。

```bash
# 语法检查
npm run check

# 运行单元测试与安全回归测试
npm test

# 本地静态预览（任选其一）
npx serve web
# 或
python -m http.server 8080 -d web
```

仓库已配置 `.github/workflows/pages.yml` 与 `.github/workflows/ci.yml`，推送至 `main` 分支即自动执行语法检查、回归测试、Service Worker 缓存指纹注入并部署至 GitHub Pages。

---

<sub>属于 <b>素笺工坊 · Folio Suite</b> 离线优先工具系列 · 同系列：<a href="https://github.com/dkvkvk/verba-folio">素笺研习 Verba Folio</a> · <a href="https://github.com/dkvkvk/clear-ledger">素账 ClearLedger</a> · <a href="https://github.com/dkvkvk/quiet-desk">静案 QuietDesk</a> · <a href="https://github.com/dkvkvk/prompt-forge">码坊 PromptForge</a></sub>
