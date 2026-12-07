import {
  STORAGE_KEY,
  DEFAULT_AI_BASE_URL,
  HIGHLIGHT_COLORS,
  PAPER_STATUSES,
  VALID_COLORS,
  VALID_STATUSES,
  createDefaultState,
  loadState,
  saveState,
  parseArxivInput,
  addPaper,
  updatePaper,
  updatePaperCard,
  deletePaper,
  addHighlight,
  updateHighlight,
  deleteHighlight,
  applyHighlightToCard,
  extractHeadings,
  generateBibtex,
  generateAllBibtex,
  parseBibtex,
  exportComparisonMatrixMarkdown,
  updateSettings,
  exportPaperToObsidianMarkdown,
  exportWorkspaceToObsidianMarkdown,
  buildAiPrompt,
  exportBackupJson,
  importBackupJson,
  encryptBackup,
  decryptBackup,
} from "./store.js";
import {
  normalizeTitleKey,
  collectPaperLinks,
  buildKnowledgeGraph,
  layoutGraph,
} from "./graph.js";
import { extractPdfText } from "./pdf-extract.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let state = loadState();
let activeView = "reader";
let isEditMode = false;
let activeDockTab = "card";
let activeAiTask = "summary";
let libraryQuery = "";
let libraryStatusFilter = "all";
let focusReadMode = false;
let reviewDeck = [];
let reviewIndex = 0;
let graphTagFilter = null;
let inboxColorFilter = "all";
let graphZoom = 100;
let lastSelectionText = "";
let toastTimer = null;
let paletteIndex = 0;
let paletteItems = [];

const mediaDark = window.matchMedia("(prefers-color-scheme: dark)");
const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

/* ---------- Helpers ---------- */

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHighlightColor(color) {
  return VALID_COLORS.includes(color) ? color : "amber";
}

function safePaperStatus(status) {
  return VALID_STATUSES.includes(status) ? status : "to-read";
}

function safeHttpUrl(raw) {
  const str = String(raw || "").trim();
  if (!str) return null;
  try {
    const parsed = new URL(str);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    // Invalid URL
  }
  return null;
}

function cssEscapeAttr(val) {
  const str = String(val || "");
  if (globalThis.CSS && typeof globalThis.CSS.escape === "function") {
    return globalThis.CSS.escape(str);
  }
  return str.replace(/["\\]/g, "\\$&");
}

function getActivePaper() {
  return state.papers.find((p) => p.id === state.activePaperId) || state.papers[0];
}

function persist(options) {
  const res = saveState(state, globalThis.localStorage, options);
  if (!res.ok) {
    if (res.conflict) {
      showToast("检测到其他标签页已修改数据，为避免覆盖已暂停保存，请刷新页面同步。", 5000);
    } else {
      showToast(`保存失败：${res.error || "本地存储空间不足"}`, 4500);
    }
  }
  return res;
}

function showToast(msg, duration = 2600) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, duration);
}

function updateSliderFill(slider) {
  if (!slider) return;
  const min = Number(slider.min) || 0;
  const max = Number(slider.max) || 100;
  const val = Number(slider.value) || 0;
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  slider.style.setProperty("--pct", `${pct}%`);
}

function downloadText(filename, content, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text, successMsg = "已复制到剪贴板") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    showToast(successMsg);
  }
}

function safeFileName(title) {
  return String(title || "paper")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64) || "paper";
}

/* ---------- Theme & Settings Application ---------- */

function resolveTheme(choice) {
  if (choice === "dark") return "dark";
  if (choice === "light") return "light";
  return mediaDark.matches ? "dark" : "light";
}

function applyAppearance() {
  const { theme, palette, fontSize, dockOpen } = state.settings;
  const resolved = resolveTheme(theme);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.palette = palette;
  document.documentElement.style.setProperty("--reader-font-size", `${fontSize}px`);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", resolved === "dark" ? "#0f1318" : palette === "moss" ? "#2c5b4c" : "#244b5a");
  }

  $("#btn-quick-theme").textContent = resolved === "dark" ? "☀" : "☾";

  const readerSlider = $("#reader-font-slider");
  const settingsSlider = $("#settings-font-slider");
  if (readerSlider) {
    readerSlider.value = String(fontSize);
    $("#reader-font-out").textContent = `${fontSize}px`;
    updateSliderFill(readerSlider);
  }
  if (settingsSlider) {
    settingsSlider.value = String(fontSize);
    $("#settings-font-out").textContent = `${fontSize}px`;
    updateSliderFill(settingsSlider);
  }

  const stage = $("#view-reader");
  const toggleBtn = $("#btn-toggle-dock");
  if (stage && toggleBtn) {
    stage.classList.toggle("dock-collapsed", !dockOpen);
    toggleBtn.setAttribute("aria-expanded", String(dockOpen));
    toggleBtn.textContent = dockOpen ? "收起卡片" : "展开卡片";
  }

  $$("[data-theme-choice]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.themeChoice === theme));
  });
  $$("[data-palette-choice]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.paletteChoice === palette));
  });
}

/* ---------- Safe Markdown + Highlight Renderer ---------- */

function injectHighlightsIntoHtml(html, highlights) {
  if (!highlights || highlights.length === 0) return html;
  const sorted = [...highlights]
    .filter((h) => h.quote && h.quote.length >= 2)
    .sort((a, b) => b.quote.length - a.quote.length);

  // Split HTML into tags and text segments so we never corrupt markup
  const parts = html.split(/(<[^>]+>)/g);
  for (const h of sorted) {
    const escapedQuote = escapeHtml(h.quote);
    let insideMark = false;
    let insideInteractive = false;
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i];
      if (seg.startsWith("<")) {
        if (/^<mark\b/i.test(seg)) insideMark = true;
        else if (/^<\/mark>/i.test(seg)) insideMark = false;
        else if (/^<(button|a|code)\b/i.test(seg)) insideInteractive = true;
        else if (/^<\/(button|a|code)>/i.test(seg)) insideInteractive = false;
        continue;
      }
      if (insideMark || insideInteractive || !seg.includes(escapedQuote)) continue;
      const idx = seg.indexOf(escapedQuote);
      if (idx !== -1) {
        const before = seg.slice(0, idx);
        const after = seg.slice(idx + escapedQuote.length);
        const safeColor = safeHighlightColor(h.color);
        const markHtml = `<mark class="hl hl-${safeColor}" data-hl-id="${escapeHtml(h.id)}" title="点击查看或编辑批注">${escapedQuote}</mark>`;
        parts.splice(i, 1, before, markHtml, after);
        break; // Highlight first occurrence cleanly
      }
    }
  }
  return parts.join("");
}

function renderInlineMarkdown(escapedLine) {
  return escapedLine
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[\[([^[\]|#]+?)(?:\|([^[\]]+))?\]\]/g, (_, target, alias) => {
      const label = alias || target;
      return `<button type="button" class="wikilink" data-wikilink="${target}">[[${label}]]</button>`;
    })
    .replace(/(^|[\s,，;；(（[【])#([A-Za-z\u4E00-\u9FFF][\w\u4E00-\u9FFF-]{0,31})/g, (m, pre, tag) => {
      if (/^[0-9a-fA-F]{3,8}$/.test(tag)) return m;
      return `${pre}<button type="button" class="inline-tag" data-tag="${tag.toLowerCase()}">#${tag}</button>`;
    });
}

function renderPaperMarkdown(content, highlights) {
  const lines = String(content || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let listType = null;
  let listItems = [];

  const flushList = () => {
    if (!listType) return;
    blocks.push(`<${listType}>${listItems.join("")}</${listType}>`);
    listType = null;
    listItems = [];
  };

  let secIdx = 0;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      flushList();
      const level = Math.min(3, hMatch[1].length);
      const idAttr = level >= 2 ? ` id="sec-${secIdx++}"` : "";
      blocks.push(`<h${level}${idAttr}>${renderInlineMarkdown(escapeHtml(hMatch[2]))}</h${level}>`);
      continue;
    }

    if (trimmed.startsWith("> ")) {
      flushList();
      blocks.push(`<blockquote>${renderInlineMarkdown(escapeHtml(trimmed.slice(2)))}</blockquote>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (listType && listType !== "ul") flushList();
      listType = "ul";
      listItems.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType && listType !== "ol") flushList();
      listType = "ol";
      listItems.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
      continue;
    }

    flushList();
    blocks.push(`<p>${renderInlineMarkdown(escapeHtml(trimmed))}</p>`);
  }
  flushList();

  const html = blocks.join("\n") || '<p class="muted">暂无正文内容，点击右上角「编辑原文」粘贴论文或笔记。</p>';
  return injectHighlightsIntoHtml(html, highlights);
}

/* ---------- View Switching ---------- */

function switchView(view) {
  activeView = view;
  const views = ["reader", "graph", "settings"];
  for (const v of views) {
    const tab = $(`#tab-${v}`);
    const panel = $(`#view-${v}`);
    const isCurrent = v === view;
    if (tab) tab.setAttribute("aria-selected", String(isCurrent));
    if (panel) panel.hidden = !isCurrent;
  }
  hideSelectionBar();
  if (view === "graph") renderGraphView();
  if (view === "settings") renderSettingsView();
}

function openPaper(paperId) {
  if (!state.papers.some((p) => p.id === paperId)) return;
  state.activePaperId = paperId;
  isEditMode = false;
  persist();
  switchView("reader");
  renderReaderView();
}

/* ---------- Render: Reader View ---------- */

function renderLibrary() {
  const listEl = $("#paper-list");
  const q = libraryQuery.trim().toLowerCase();
  $$("[data-lib-status]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.libStatus === libraryStatusFilter));
  });
  const filtered = state.papers.filter((p) => {
    if (libraryStatusFilter !== "all" && (p.status || "to-read") !== libraryStatusFilter) return false;
    if (!q) return true;
    const hay = `${p.title} ${p.authors} ${p.venue} ${p.year} ${(p.tags || []).join(" ")}`.toLowerCase();
    return hay.includes(q.replace(/^#/, ""));
  });

  $("#library-count").textContent = `${state.papers.length} 篇`;
  listEl.innerHTML = "";

  if (filtered.length === 0) {
    listEl.innerHTML = `<li class="muted small" style="padding:10px 4px;">没有匹配的论文条目。</li>`;
    return;
  }

  for (const p of filtered) {
    const li = document.createElement("li");
    li.className = `paper-item${p.id === state.activePaperId ? " active" : ""}`;
    li.dataset.paperId = p.id;

    const statusKey = safePaperStatus(p.status);
    const rating = Math.max(0, Math.min(5, Math.round(Number(p.rating) || 0)));
    const stars = rating ? `★${rating}` : "";
    const metaParts = [p.venue || p.year || "本地文献", `${p.highlights.length} 条高亮`, stars].filter(Boolean);
    li.innerHTML = `
      <div class="paper-item-main">
        <span class="paper-item-title"><i class="status-dot status-dot-${statusKey}" title="${escapeHtml(PAPER_STATUSES[statusKey].label)}"></i>${escapeHtml(p.title)}</span>
        <span class="paper-item-meta">${escapeHtml(metaParts.join(" · "))}</span>
      </div>
      <button type="button" class="paper-del-btn" data-del-paper="${escapeHtml(p.id)}" title="删除这篇论文" aria-label="删除 ${escapeHtml(p.title)}">×</button>
    `;
    listEl.appendChild(li);
  }
}

function renderPaperHighlights(paper) {
  const list = $("#paper-hl-list");
  $("#paper-hl-count").textContent = `${paper.highlights.length} 条`;
  list.innerHTML = "";

  if (paper.highlights.length === 0) {
    list.innerHTML = `<li class="muted small">在上方正文中选中任意句子，点击三色高亮按钮（或按快捷键 1 / 2 / 3）即可创建批注。</li>`;
    return;
  }

  for (const h of paper.highlights) {
    const safeColor = safeHighlightColor(h.color);
    const meta = HIGHLIGHT_COLORS[safeColor];
    const li = document.createElement("li");
    li.className = `hl-card hl-card-${safeColor}`;
    li.dataset.hlCardId = h.id;
    li.innerHTML = `
      <div class="hl-card-head">
        <span class="hl-badge"><span class="dot dot-${safeColor}"></span>${escapeHtml(meta.label)}</span>
        <div class="row">
          <button type="button" class="btn-quiet btn-xs" data-to-card="${escapeHtml(h.id)}" title="将此高亮与批注填入右侧论文卡片">填入卡片</button>
          <button type="button" class="btn-quiet btn-xs" data-cycle-hl="${escapeHtml(h.id)}" title="切换高亮颜色">换色</button>
          <button type="button" class="btn-quiet btn-xs danger-btn" data-del-hl="${escapeHtml(h.id)}" title="删除这条高亮">删除</button>
        </div>
      </div>
      <p class="hl-quote">“${escapeHtml(h.quote)}”</p>
      <input type="text" class="hl-note-input" data-note-hl="${escapeHtml(h.id)}" value="${escapeHtml(h.note)}" placeholder="添加你的批注、质疑或 [[双链]]…">
    `;
    list.appendChild(li);
  }
}

function renderDock(paper) {
  $("#card-problem").value = paper.card?.problem || "";
  $("#card-method").value = paper.card?.method || "";
  $("#card-experiments").value = paper.card?.experiments || "";
  $("#card-limitations").value = paper.card?.limitations || "";

  // Render wikilinks + backlinks in dock
  const graph = buildKnowledgeGraph(state.papers);
  const { wikilinks } = collectPaperLinks(paper);
  const backlinks = graph.backlinks[paper.id] || [];
  const box = $("#dock-links-list");
  box.innerHTML = "";

  for (const target of wikilinks) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tag-chip";
    btn.dataset.wikilink = target;
    btn.textContent = `→ [[${target}]]`;
    box.appendChild(btn);
  }
  for (const b of backlinks) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tag-chip";
    btn.dataset.openPaper = b.paperId;
    btn.textContent = `← ${b.title}`;
    box.appendChild(btn);
  }
  if (wikilinks.length === 0 && backlinks.length === 0) {
    box.innerHTML = `<span class="muted small">暂无双链，可在正文或卡片中输入 <code>[[论文标题]]</code> 建立关联。</span>`;
  }

  // AI status
  const hasKey = Boolean(state.settings.aiApiKey && state.settings.aiApiKey.trim());
  $("#ai-mode-badge").textContent = hasKey ? `BYOK · ${state.settings.aiModel || "OpenAI"}` : "离线提示词模式";
  $("#ai-mode-desc").textContent = hasKey
    ? `将直接请求 ${state.settings.aiBaseUrl}（${state.settings.aiModel}），结合当前论文正文与三色高亮生成精读回答。`
    : "未配置 API Key 时，将自动组装包含正文与三色高亮的结构化提示词，一键复制即可投喂任意大模型。";
  $("#btn-ai-run").textContent = hasKey ? "调用 AI 精读助教" : "生成结构化提示词";
}

function renderReaderView() {
  renderLibrary();
  const paper = getActivePaper();
  if (!paper) return;

  $("#reader-title").textContent = paper.title;
  $("#reader-authors").textContent = paper.authors || "作者待补充";
  $("#reader-venue-year").textContent = [paper.venue, paper.year].filter(Boolean).join(" · ") || "PAPER";

  // Status & 5-Star Rating
  const statusSel = $("#reader-status-select");
  if (statusSel) statusSel.value = safePaperStatus(paper.status);
  const starsEl = $("#reader-stars");
  if (starsEl) {
    const rating = Math.max(0, Math.min(5, Math.round(Number(paper.rating) || 0)));
    starsEl.innerHTML = [1, 2, 3, 4, 5]
      .map((n) => `<button type="button" class="star-btn${n <= rating ? " on" : ""}" data-rate="${n}" title="评为 ${n} 星" aria-label="${n} 星">★</button>`)
      .join("");
  }

  // Focus reading mode state
  const stage = $("#view-reader");
  const focusBtn = $("#btn-focus-read");
  if (stage && focusBtn) {
    stage.classList.toggle("focus-mode", focusReadMode);
    focusBtn.setAttribute("aria-pressed", String(focusReadMode));
    focusBtn.textContent = focusReadMode ? "退出沉浸" : "沉浸";
  }

  const srcLink = $("#reader-source-link");
  const safeSource = safeHttpUrl(paper.source);
  if (safeSource) {
    srcLink.href = safeSource;
    srcLink.hidden = false;
  } else {
    srcLink.removeAttribute("href");
    srcLink.hidden = true;
  }

  const { tags } = collectPaperLinks(paper);
  const tagRow = $("#reader-tags");
  tagRow.innerHTML = tags
    .map((t) => `<button type="button" class="tag-chip" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`)
    .join("");

  const article = $("#reader-article");
  const editorWrap = $("#reader-editor-wrap");
  const toggleBtn = $("#btn-toggle-edit");
  const tocEl = $("#reader-toc");

  if (isEditMode) {
    article.hidden = true;
    tocEl.hidden = true;
    editorWrap.hidden = false;
    toggleBtn.textContent = "返回阅读";
    $("#edit-title").value = paper.title;
    $("#edit-authors").value = paper.authors;
    $("#edit-venue").value = paper.venue;
    $("#edit-year").value = paper.year;
    $("#edit-source").value = paper.source;
    $("#edit-tags").value = (paper.tags || []).join(", ");
    $("#edit-content").value = paper.content;

    // Quick [[wikilink]] insert bar
    const others = state.papers.filter((p) => p.id !== paper.id).slice(0, 8);
    const wlBar = $("#editor-wikilink-bar");
    if (wlBar) {
      wlBar.innerHTML = others.length
        ? `<span class="small muted">快捷插入双链：</span>` +
          others.map((p) => `<button type="button" class="tag-chip" data-insert-wl="${escapeHtml(p.title)}">+ [[${escapeHtml(p.title.slice(0, 26))}${p.title.length > 26 ? "…" : ""}]]</button>`).join("")
        : "";
    }
  } else {
    article.hidden = false;
    editorWrap.hidden = true;
    toggleBtn.textContent = "编辑原文";
    article.innerHTML = renderPaperMarkdown(paper.content, paper.highlights);

    // Auto TOC jump strip
    const headings = extractHeadings(paper.content);
    if (headings.length >= 2) {
      tocEl.hidden = false;
      tocEl.innerHTML = `<span class="toolbar-label">目录：</span>` +
        headings.map((h) => `<button type="button" class="toc-chip${h.level === 3 ? " sub" : ""}" data-jump-sec="${escapeHtml(h.id)}">${escapeHtml(h.text)}</button>`).join("");
    } else {
      tocEl.hidden = true;
    }
  }

  renderPaperHighlights(paper);
  renderDock(paper);
}

/* ---------- Selection & 3-Color Highlights ---------- */

function hideSelectionBar() {
  $("#selection-bar").hidden = true;
}

function checkReaderSelection() {
  if (isEditMode || activeView !== "reader") {
    hideSelectionBar();
    return;
  }
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
    hideSelectionBar();
    return;
  }
  const article = $("#reader-article");
  const range = sel.getRangeAt(0);
  if (!article.contains(range.commonAncestorContainer)) {
    hideSelectionBar();
    return;
  }
  const text = sel.toString().replace(/\s+/g, " ").trim();
  if (text.length < 2) {
    hideSelectionBar();
    return;
  }
  lastSelectionText = text;
  const rect = range.getBoundingClientRect();
  const bar = $("#selection-bar");
  bar.hidden = false;
  const barW = bar.offsetWidth || 260;
  const left = Math.max(12, Math.min(window.innerWidth - barW - 12, rect.left + rect.width / 2 - barW / 2));
  const top = Math.max(12, rect.top - 48);
  bar.style.left = `${left}px`;
  bar.style.top = `${top}px`;
}

function applyHighlightColor(color) {
  const paper = getActivePaper();
  if (!paper) return;
  const sel = window.getSelection();
  const liveText = sel ? sel.toString().replace(/\s+/g, " ").trim() : "";
  const quote = liveText.length >= 2 ? liveText : lastSelectionText;
  if (!quote || quote.length < 2) {
    showToast("请先在论文正文中划选一段文字，再点击三色高亮。");
    return;
  }
  state = addHighlight(state, paper.id, { quote, color, note: "" });
  persist();
  lastSelectionText = "";
  if (sel) sel.removeAllRanges();
  hideSelectionBar();
  renderReaderView();

  const updated = getActivePaper();
  const newest = updated.highlights[updated.highlights.length - 1];
  if (newest) {
    const input = document.querySelector(`[data-note-hl="${cssEscapeAttr(newest.id)}"]`);
    if (input) {
      input.focus();
      input.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
  showToast(`已添加「${HIGHLIGHT_COLORS[safeHighlightColor(color)].label}」高亮`);
}

/* ---------- Wikilink & Tag Navigation ---------- */

function handleWikilinkClick(targetTitle) {
  const key = normalizeTitleKey(targetTitle);
  const found = state.papers.find(
    (p) => normalizeTitleKey(p.title) === key || normalizeTitleKey(p.title.split("（")[0]) === key
  );
  if (found) {
    openPaper(found.id);
    showToast(`已跳转至《${found.title}》`);
    return;
  }
  if (confirm(`文献库中尚未创建《${targetTitle}》，是否立即新建这篇双链论文条目？`)) {
    state = addPaper(state, {
      title: targetTitle,
      authors: "待补充",
      venue: "双链新建",
      year: String(new Date().getFullYear()),
      tags: ["linked"],
      content: `## ${targetTitle}\n\n由双链引用自动创建。反向引用来源：[[${getActivePaper()?.title || ""}]]。\n\n#linked`,
    });
    persist();
    renderReaderView();
    showToast(`已新建双链论文《${targetTitle}》`);
  }
}

function jumpToTagInGraph(tag) {
  graphTagFilter = tag;
  switchView("graph");
}

/* ---------- Render: Graph & Notes View ---------- */

function renderGraphView() {
  const graph = buildKnowledgeGraph(state.papers);
  const layout = layoutGraph(graph, { width: 760, height: 440 });
  const svg = $("#knowledge-graph-svg");

  const zoomSlider = $("#graph-zoom-slider");
  if (zoomSlider) {
    zoomSlider.value = String(graphZoom);
    updateSliderFill(zoomSlider);
  }

  const paperCount = graph.nodes.filter((n) => n.type === "paper").length;
  const tagCount = graph.allTags.length;
  $("#graph-stats").textContent = `${paperCount} 篇论文 · ${tagCount} 个标签 · ${graph.edges.length} 条关联`;

  const scale = graphZoom / 100;
  const vw = Math.round(760 / scale);
  const vh = Math.round(440 / scale);
  const vx = Math.round((760 - vw) / 2);
  const vy = Math.round((440 - vh) / 2);
  svg.setAttribute("viewBox", `${vx} ${vy} ${vw} ${vh}`);

  const nodeById = new Map(layout.nodes.map((n) => [n.id, n]));
  const ns = "http://www.w3.org/2000/svg";
  svg.innerHTML = "";

  const edgeGroup = document.createElementNS(ns, "g");
  const nodeGroup = document.createElementNS(ns, "g");

  for (const e of layout.edges) {
    const a = nodeById.get(e.source);
    const b = nodeById.get(e.target);
    if (!a || !b) continue;
    const line = document.createElementNS(ns, "line");
    line.setAttribute("x1", a.x);
    line.setAttribute("y1", a.y);
    line.setAttribute("x2", b.x);
    line.setAttribute("y2", b.y);
    line.setAttribute("class", `graph-edge edge-${e.kind}`);
    line.dataset.source = e.source;
    line.dataset.target = e.target;
    edgeGroup.appendChild(line);
  }

  for (const n of layout.nodes) {
    const g = document.createElementNS(ns, "g");
    const isActiveTag = n.type === "tag" && graphTagFilter === n.tag;
    g.setAttribute("class", `graph-node graph-node-${n.type}${isActiveTag ? " active-node" : ""}`);
    g.setAttribute("transform", `translate(${n.x}, ${n.y})`);
    g.dataset.nodeId = n.id;

    const r = n.type === "paper" ? Math.min(20, 12 + n.degree * 1.4) : n.type === "tag" ? 9.5 : 10;
    const circle = document.createElementNS(ns, "circle");
    circle.setAttribute("r", String(r));
    g.appendChild(circle);

    const text = document.createElementNS(ns, "text");
    text.setAttribute("y", String(r + 14));
    text.textContent = n.shortLabel;
    g.appendChild(text);

    const title = document.createElementNS(ns, "title");
    title.textContent = n.type === "paper"
      ? `${n.label}（点击打开精读）`
      : n.type === "tag"
        ? `${n.label}（点击按标签筛选）`
        : `${n.label}（待建双链，点击创建）`;
    g.appendChild(title);

    g.addEventListener("mouseenter", () => highlightGraphNeighborhood(svg, n.id, layout.edges));
    g.addEventListener("mouseleave", () => clearGraphHighlight(svg));
    g.addEventListener("click", () => {
      if (n.type === "paper") openPaper(n.paperId);
      else if (n.type === "tag") {
        graphTagFilter = graphTagFilter === n.tag ? null : n.tag;
        renderGraphView();
      } else if (n.type === "ghost") {
        handleWikilinkClick(n.label);
      }
    });

    nodeGroup.appendChild(g);
  }

  svg.appendChild(edgeGroup);
  svg.appendChild(nodeGroup);

  renderTagFilterBar(graph.allTags);
  renderExcerptInbox();
  renderComparisonMatrix();
}

function renderComparisonMatrix() {
  const tbody = $("#comparison-matrix-body");
  if (!tbody) return;
  const rows = state.papers.filter((p) => {
    if (!graphTagFilter) return true;
    return collectPaperLinks(p).tags.includes(graphTagFilter);
  });
  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted">当前标签下暂无可对比的文献。</td></tr>`;
    return;
  }
  tbody.innerHTML = rows
    .map((p) => {
      const statusKey = safePaperStatus(p.status);
      const statusLabel = PAPER_STATUSES[statusKey].label;
      const rating = Math.max(0, Math.min(5, Math.round(Number(p.rating) || 0)));
      const stars = rating ? "★".repeat(rating) : "";
      return `
        <tr>
          <td>
            <button type="button" class="matrix-paper-link" data-open-paper="${escapeHtml(p.id)}">${escapeHtml(p.title)}</button>
            <div class="small muted">${escapeHtml([p.venue, p.year].filter(Boolean).join(" · "))}</div>
            <div class="small"><i class="status-dot status-dot-${statusKey}"></i>${escapeHtml(statusLabel)} <span style="color: var(--accent-warm)">${stars}</span></div>
          </td>
          <td>${escapeHtml(p.card?.problem || "—")}</td>
          <td>${escapeHtml(p.card?.method || "—")}</td>
          <td>${escapeHtml(p.card?.experiments || "—")}</td>
          <td>${escapeHtml(p.card?.limitations || "—")}</td>
        </tr>
      `;
    })
    .join("");
}

function openReviewModal() {
  const deck = [];
  for (const paper of state.papers) {
    for (const hl of paper.highlights) {
      deck.push({ paper, hl });
    }
  }
  if (deck.length === 0) {
    showToast("暂无三色高亮可供复习，请先在精读台划句标注");
    return;
  }
  reviewDeck = deck;
  reviewIndex = 0;
  renderReviewCard();
  $("#review-dialog").showModal();
}

function renderReviewCard() {
  const item = reviewDeck[reviewIndex];
  if (!item) return;
  const safeColor = safeHighlightColor(item.hl.color);
  const meta = HIGHLIGHT_COLORS[safeColor];
  $("#review-progress").textContent = `${reviewIndex + 1} / ${reviewDeck.length}`;
  $("#review-color-badge").innerHTML = `<span class="dot dot-${safeColor}"></span>${escapeHtml(meta.label)}`;
  $("#review-paper-title").textContent = item.paper.title;
  $("#review-quote").textContent = `“${item.hl.quote}”`;
  $("#review-note").textContent = item.hl.note || "（这条高亮暂未填写批注，试着用自己的话复述其核心含义）";
  $("#review-answer").hidden = true;
  $("#btn-review-reveal").textContent = "显示批注";
}

function highlightGraphNeighborhood(svg, nodeId, edges) {
  const neighbors = new Set([nodeId]);
  for (const e of edges) {
    if (e.source === nodeId) neighbors.add(e.target);
    if (e.target === nodeId) neighbors.add(e.source);
  }
  svg.querySelectorAll(".graph-node").forEach((el) => {
    el.classList.toggle("dimmed", !neighbors.has(el.dataset.nodeId));
  });
  svg.querySelectorAll(".graph-edge").forEach((el) => {
    const connected = el.dataset.source === nodeId || el.dataset.target === nodeId;
    el.classList.toggle("dimmed", !connected);
  });
}

function clearGraphHighlight(svg) {
  svg.querySelectorAll(".dimmed").forEach((el) => el.classList.remove("dimmed"));
}

function renderTagFilterBar(allTags) {
  const bar = $("#tag-filter-bar");
  bar.innerHTML = "";
  const allBtn = document.createElement("button");
  allBtn.type = "button";
  allBtn.className = "btn-chip";
  allBtn.textContent = "全部标签";
  allBtn.setAttribute("aria-pressed", String(graphTagFilter === null));
  allBtn.addEventListener("click", () => {
    graphTagFilter = null;
    renderGraphView();
  });
  bar.appendChild(allBtn);

  for (const item of allTags) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-chip";
    btn.textContent = `#${item.tag} (${item.count})`;
    btn.setAttribute("aria-pressed", String(graphTagFilter === item.tag));
    btn.addEventListener("click", () => {
      graphTagFilter = graphTagFilter === item.tag ? null : item.tag;
      renderGraphView();
    });
    bar.appendChild(btn);
  }
}

function renderExcerptInbox() {
  const list = $("#inbox-list");
  $$("[data-filter-color]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.filterColor === inboxColorFilter));
  });

  const items = [];
  for (const paper of state.papers) {
    const { tags } = collectPaperLinks(paper);
    if (graphTagFilter && !tags.includes(graphTagFilter)) continue;
    for (const h of paper.highlights) {
      if (inboxColorFilter !== "all" && h.color !== inboxColorFilter) continue;
      items.push({ paper, hl: h });
    }
  }

  list.innerHTML = "";
  if (items.length === 0) {
    list.innerHTML = `<li class="muted small">当前筛选条件下暂无高亮摘录。</li>`;
    return;
  }

  for (const { paper, hl } of items) {
    const safeColor = safeHighlightColor(hl.color);
    const meta = HIGHLIGHT_COLORS[safeColor];
    const li = document.createElement("li");
    li.className = `hl-card hl-card-${safeColor}`;
    li.innerHTML = `
      <div class="hl-card-head">
        <span class="hl-badge"><span class="dot dot-${safeColor}"></span>${escapeHtml(meta.label)}</span>
        <button type="button" class="inbox-paper-btn" data-open-paper="${escapeHtml(paper.id)}">${escapeHtml(paper.title)} ↗</button>
      </div>
      <p class="hl-quote">“${escapeHtml(hl.quote)}”</p>
      ${hl.note ? `<p class="small muted">批注：${escapeHtml(hl.note)}</p>` : ""}
    `;
    list.appendChild(li);
  }
}

/* ---------- Render: Settings View ---------- */

function renderSettingsView() {
  applyAppearance();
  $("#cfg-ai-url").value = state.settings.aiBaseUrl || DEFAULT_AI_BASE_URL;
  $("#cfg-ai-model").value = state.settings.aiModel || "gpt-4o-mini";
  $("#cfg-ai-key").value = state.settings.aiApiKey || "";
}

/* ---------- AI Reading Assistant (BYOK + Offline Prompt) ---------- */

async function runAiAssistant() {
  const paper = getActivePaper();
  if (!paper) return;
  const customQ = $("#ai-custom-question").value.trim();
  const task = customQ ? "custom" : activeAiTask;
  const prompt = buildAiPrompt(paper, task, customQ);
  const output = $("#ai-output");
  const apiKey = (state.settings.aiApiKey || "").trim();

  if (!apiKey) {
    $("#ai-output-label").textContent = "结构化提示词（离线模式 · 可一键复制）";
    output.value = prompt;
    showToast("已生成结构化提示词，点击「复制」即可投喂大模型");
    return;
  }

  const baseUrl = (state.settings.aiBaseUrl || DEFAULT_AI_BASE_URL).replace(/\/+$/, "");
  const model = state.settings.aiModel || "gpt-4o-mini";
  const btn = $("#btn-ai-run");
  btn.disabled = true;
  btn.textContent = "正在思考…";
  $("#ai-output-label").textContent = `AI 助教回复（${model}）`;
  output.value = "";

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        stream: true,
        messages: [
          { role: "system", content: "你是 PaperFolio 学术论文精读助教，回答简洁、结构化、严谨。" },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 160)}`);
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("text/event-stream") && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") continue;
          try {
            const json = JSON.parse(payload);
            const delta = json.choices?.[0]?.delta?.content;
            if (delta) output.value += delta;
          } catch {
            // ignore malformed chunk
          }
        }
      }
    } else {
      const json = await res.json();
      output.value = json.choices?.[0]?.message?.content || "（模型未返回文本内容）";
    }
    showToast("AI 精读助教回复完成");
  } catch (err) {
    output.value = `调用失败：${err.message}\n\n--- 以下为离线可用提示词 ---\n\n${prompt}`;
    showToast("接口请求失败，已降级展示离线提示词");
  } finally {
    btn.disabled = false;
    btn.textContent = "调用 AI 精读助教";
  }
}

/* ---------- File Import (.md / .txt / .pdf) ---------- */

async function handleImportedFile(file) {
  if (!file) return;
  const name = file.name || "未命名文献";
  const lower = name.toLowerCase();

  if (lower.endsWith(".bib")) {
    const text = await file.text();
    const entries = parseBibtex(text);
    if (entries.length === 0) {
      showToast("未在 .bib 文件中识别到有效 BibTeX 条目");
      return;
    }
    for (const entry of entries) {
      state = addPaper(state, entry);
    }
    persist();
    isEditMode = false;
    renderReaderView();
    showToast(`成功从 BibTeX 导入 ${entries.length} 篇文献`);
    return;
  }

  if (lower.endsWith(".pdf")) {
    const buf = await file.arrayBuffer();
    const res = await extractPdfText(buf, { fileName: name });
    state = addPaper(state, {
      title: name.replace(/\.pdf$/i, ""),
      authors: "本地 PDF 导入",
      venue: `PDF · ${res.pages || 1} 页`,
      year: String(new Date().getFullYear()),
      tags: ["pdf"],
      content: res.text,
    });
    persist();
    isEditMode = false;
    renderReaderView();
    showToast(res.ok ? `已解析 PDF《${name}》` : res.warning, 3600);
    return;
  }

  const text = await file.text();
  const h1Match = text.match(/^#\s+(.+)$/m);
  const title = h1Match ? h1Match[1].trim() : name.replace(/\.(md|markdown|txt)$/i, "");
  state = addPaper(state, {
    title,
    authors: "本地文档导入",
    venue: lower.endsWith(".txt") ? "TXT" : "Markdown",
    year: String(new Date().getFullYear()),
    tags: ["imported"],
    content: text,
  });
  persist();
  isEditMode = false;
  renderReaderView();
  showToast(`已导入《${title}》`);
}

/* ---------- Command Palette (Ctrl+K) ---------- */

function buildPaletteItems(query) {
  const q = String(query || "").trim().toLowerCase();
  const items = [];

  // View commands
  items.push(
    { label: "切换到 精读台", kind: "视图", run: () => switchView("reader") },
    { label: "切换到 双链图谱与高亮汇总", kind: "视图", run: () => switchView("graph") },
    { label: "切换到 设置与加密备份", kind: "视图", run: () => switchView("settings") },
    { label: "新建空白论文笔记", kind: "操作", run: () => createBlankPaper() },
    { label: "切换沉浸精读模式 (F)", kind: "阅读", run: () => { focusReadMode = !focusReadMode; renderReaderView(); } },
    { label: "复制当前论文 BibTeX 引用", kind: "引用", run: () => { const p = getActivePaper(); if (p) copyText(generateBibtex(p), "已复制 BibTeX 引用"); } },
    { label: "开始三色高亮闪卡复习", kind: "复习", run: () => openReviewModal() },
    { label: "导出跨论文对比矩阵 Markdown", kind: "导出", run: () => { downloadText("paperfolio-matrix.md", exportComparisonMatrixMarkdown(state.papers), "text/markdown;charset=utf-8"); showToast("已导出跨论文对比矩阵"); } },
    { label: "导出当前论文为 Obsidian Markdown", kind: "导出", run: () => exportActivePaperMd() },
    {
      label: "切换浅色 / 深色主题",
      kind: "外观",
      run: () => {
        const next = resolveTheme(state.settings.theme) === "dark" ? "light" : "dark";
        state = updateSettings(state, { theme: next });
        persist();
        applyAppearance();
      },
    }
  );

  // Papers
  for (const p of state.papers) {
    items.push({
      label: p.title,
      kind: "论文",
      search: `${p.title} ${p.authors} ${(p.tags || []).join(" ")}`,
      run: () => openPaper(p.id),
    });
  }

  // Tags
  const graph = buildKnowledgeGraph(state.papers);
  for (const t of graph.allTags) {
    items.push({
      label: `#${t.tag} (${t.count})`,
      kind: "标签",
      search: `#${t.tag} ${t.tag}`,
      run: () => jumpToTagInGraph(t.tag),
    });
  }

  // Highlights
  for (const p of state.papers) {
    for (const h of p.highlights) {
      items.push({
        label: `「${h.quote.slice(0, 34)}${h.quote.length > 34 ? "…" : ""}」`,
        kind: HIGHLIGHT_COLORS[h.color]?.short || "高亮",
        search: `${h.quote} ${h.note} ${p.title}`,
        run: () => openPaper(p.id),
      });
    }
  }

  if (!q) return items.slice(0, 14);
  return items
    .filter((it) => `${it.label} ${it.kind} ${it.search || ""}`.toLowerCase().includes(q))
    .slice(0, 18);
}

function renderPaletteList() {
  const list = $("#palette-list");
  list.innerHTML = "";
  if (paletteItems.length === 0) {
    list.innerHTML = `<li class="muted small" style="padding:8px;">未找到匹配项</li>`;
    return;
  }
  paletteItems.forEach((item, idx) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = idx === paletteIndex ? "selected" : "";
    btn.innerHTML = `<span>${escapeHtml(item.label)}</span><span class="palette-kind">${escapeHtml(item.kind)}</span>`;
    btn.addEventListener("click", () => {
      $("#palette-dialog").close();
      item.run();
    });
    li.appendChild(btn);
    list.appendChild(li);
  });
}

function openPalette() {
  const dlg = $("#palette-dialog");
  const input = $("#palette-input");
  input.value = "";
  paletteIndex = 0;
  paletteItems = buildPaletteItems("");
  renderPaletteList();
  dlg.showModal();
  input.focus();
}

/* ---------- Actions ---------- */

function createBlankPaper() {
  state = addPaper(state, {
    title: "新研读论文",
    authors: "",
    venue: "研读笔记",
    year: String(new Date().getFullYear()),
    tags: ["reading"],
    content: "## 核心摘要\n\n在此粘贴论文核心段落，使用 `[[论文标题]]` 建立双链，使用 `#标签` 归类主题。 #reading",
  });
  persist();
  isEditMode = true;
  switchView("reader");
  renderReaderView();
  $("#edit-title").focus();
}

function exportActivePaperMd() {
  const paper = getActivePaper();
  if (!paper) return;
  const graph = buildKnowledgeGraph(state.papers);
  const md = exportPaperToObsidianMarkdown(paper, graph.backlinks[paper.id] || []);
  downloadText(`${safeFileName(paper.title)}.md`, md, "text/markdown;charset=utf-8");
  showToast(`已导出 Obsidian Markdown：${paper.title}.md`);
}

/* ---------- Event Binding ---------- */

function bindEvents() {
  // Topbar tabs
  $$(".view-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  });

  $("#btn-palette").addEventListener("click", openPalette);
  $("#btn-shortcuts").addEventListener("click", () => $("#shortcuts-dialog").showModal());
  $("#btn-close-shortcuts").addEventListener("click", () => $("#shortcuts-dialog").close());

  $("#btn-quick-theme").addEventListener("click", () => {
    const next = resolveTheme(state.settings.theme) === "dark" ? "light" : "dark";
    state = updateSettings(state, { theme: next });
    persist();
    applyAppearance();
  });

  mediaDark.addEventListener("change", () => {
    if (state.settings.theme === "system") applyAppearance();
  });

  // Library search & actions
  $("#library-search").addEventListener("input", (e) => {
    libraryQuery = e.target.value;
    renderLibrary();
  });

  $("#btn-new-paper").addEventListener("click", createBlankPaper);

  $("#paper-list").addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-del-paper]");
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.dataset.delPaper;
      const target = state.papers.find((p) => p.id === id);
      if (target && confirm(`确定删除《${target.title}》及其所有高亮批注吗？`)) {
        state = deletePaper(state, id);
        persist();
        renderReaderView();
        showToast("已删除论文条目");
      }
      return;
    }
    const item = e.target.closest(".paper-item");
    if (item) openPaper(item.dataset.paperId);
  });

  // Dropzone & file import
  const dropzone = $("#import-dropzone");
  const fileInput = $("#file-import-input");
  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleImportedFile(file);
  });
  fileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleImportedFile(file);
    fileInput.value = "";
  });

  // ArXiv quick import
  $("#arxiv-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#arxiv-input");
    const parsed = parseArxivInput(input.value);
    if (!parsed) {
      showToast("未识别到有效的 arXiv ID（示例：2305.14314 或完整链接）");
      return;
    }
    state = addPaper(state, parsed);
    persist();
    input.value = "";
    isEditMode = false;
    renderReaderView();
    showToast(`已创建 arXiv:${parsed.arxivId} 研读条目`);
  });

  // Reader actions
  $("#btn-toggle-edit").addEventListener("click", () => {
    isEditMode = !isEditMode;
    hideSelectionBar();
    renderReaderView();
  });

  $("#btn-save-edit").addEventListener("click", () => {
    const paper = getActivePaper();
    if (!paper) return;
    const tags = $("#edit-tags")
      .value.split(/[,，\s]+/)
      .map((t) => t.replace(/^#/, "").trim().toLowerCase())
      .filter(Boolean);
    state = updatePaper(state, paper.id, {
      title: $("#edit-title").value.trim() || "未命名论文",
      authors: $("#edit-authors").value.trim(),
      venue: $("#edit-venue").value.trim(),
      year: $("#edit-year").value.trim(),
      source: $("#edit-source").value.trim(),
      tags,
      content: $("#edit-content").value,
    });
    persist();
    isEditMode = false;
    renderReaderView();
    showToast("已保存论文修改");
  });

  $("#btn-cancel-edit").addEventListener("click", () => {
    isEditMode = false;
    renderReaderView();
  });

  $("#btn-export-paper-md").addEventListener("click", exportActivePaperMd);

  $("#btn-toggle-dock").addEventListener("click", () => {
    state = updateSettings(state, { dockOpen: !state.settings.dockOpen });
    persist();
    applyAppearance();
  });

  // Font sliders (reader & settings)
  const onFontChange = (e) => {
    state = updateSettings(state, { fontSize: Number(e.target.value) });
    persist();
    applyAppearance();
  };
  $("#reader-font-slider").addEventListener("input", onFontChange);
  $("#settings-font-slider").addEventListener("input", onFontChange);

  // 3-color highlight buttons (toolbar + floating bar)
  document.addEventListener("mousedown", (e) => {
    // Prevent losing text selection when clicking highlight buttons
    if (e.target.closest("[data-hl-color]")) e.preventDefault();
  });
  document.addEventListener("click", (e) => {
    const hlBtn = e.target.closest("[data-hl-color]");
    if (hlBtn) {
      applyHighlightColor(hlBtn.dataset.hlColor);
      return;
    }
    const wikiBtn = e.target.closest("[data-wikilink]");
    if (wikiBtn) {
      handleWikilinkClick(wikiBtn.dataset.wikilink);
      return;
    }
    const tagBtn = e.target.closest("[data-tag]");
    if (tagBtn) {
      jumpToTagInGraph(tagBtn.dataset.tag);
      return;
    }
    const openPaperBtn = e.target.closest("[data-open-paper]");
    if (openPaperBtn) {
      openPaper(openPaperBtn.dataset.openPaper);
      return;
    }
    const mark = e.target.closest("mark[data-hl-id]");
    if (mark) {
      const id = cssEscapeAttr(mark.dataset.hlId);
      const card = document.querySelector(`[data-hl-card-id="${id}"]`);
      const input = document.querySelector(`[data-note-hl="${id}"]`);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        card.classList.add("flash");
        setTimeout(() => card.classList.remove("flash"), 1000);
      }
      if (input) input.focus();
    }
  });

  // Track text selection inside reader
  $("#reader-article").addEventListener("mouseup", () => setTimeout(checkReaderSelection, 10));
  $("#reader-article").addEventListener("keyup", () => setTimeout(checkReaderSelection, 10));
  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) hideSelectionBar();
  });

  // Inline highlight list actions
  $("#paper-hl-list").addEventListener("input", (e) => {
    const input = e.target.closest("[data-note-hl]");
    if (!input) return;
    const paper = getActivePaper();
    if (!paper) return;
    state = updateHighlight(state, paper.id, input.dataset.noteHl, { note: input.value });
    persist();
  });

  $("#paper-hl-list").addEventListener("click", (e) => {
    const paper = getActivePaper();
    if (!paper) return;
    const del = e.target.closest("[data-del-hl]");
    if (del) {
      state = deleteHighlight(state, paper.id, del.dataset.delHl);
      persist();
      renderReaderView();
      showToast("已删除高亮");
      return;
    }
    const cyc = e.target.closest("[data-cycle-hl]");
    if (cyc) {
      const hl = paper.highlights.find((h) => h.id === cyc.dataset.cycleHl);
      if (!hl) return;
      const nextColor = VALID_COLORS[(VALID_COLORS.indexOf(hl.color) + 1) % VALID_COLORS.length];
      state = updateHighlight(state, paper.id, hl.id, { color: nextColor });
      persist();
      renderReaderView();
    }
  });

  // Right dock tabs
  $$(".dock-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeDockTab = btn.dataset.dock;
      $$(".dock-tab").forEach((b) => {
        const on = b.dataset.dock === activeDockTab;
        b.setAttribute("aria-selected", String(on));
        b.setAttribute("aria-pressed", String(on));
      });
      $("#dock-card").hidden = activeDockTab !== "card";
      $("#dock-ai").hidden = activeDockTab !== "ai";
    });
  });

  // Paper Card auto-save
  const cardFieldMap = {
    "card-problem": "problem",
    "card-method": "method",
    "card-experiments": "experiments",
    "card-limitations": "limitations",
  };
  for (const [id, key] of Object.entries(cardFieldMap)) {
    $(`#${id}`).addEventListener("input", (e) => {
      const paper = getActivePaper();
      if (!paper) return;
      state = updatePaperCard(state, paper.id, { [key]: e.target.value });
      persist();
    });
  }

  // AI Assistant controls
  $("#btn-go-ai-settings").addEventListener("click", () => switchView("settings"));
  $$(".ai-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeAiTask = btn.dataset.aiTask;
      $$(".ai-preset").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.aiTask === activeAiTask)));
    });
  });
  $("#btn-ai-run").addEventListener("click", runAiAssistant);
  $("#btn-ai-copy").addEventListener("click", () => {
    const val = $("#ai-output").value.trim();
    if (!val) {
      showToast("当前没有可复制的内容");
      return;
    }
    copyText(val, "已复制 AI 助教内容");
  });
  $("#btn-ai-apply").addEventListener("click", () => {
    const paper = getActivePaper();
    const val = $("#ai-output").value.trim();
    if (!paper || !val) {
      showToast("请先生成内容后再记入卡片");
      return;
    }
    const targetField = activeAiTask === "method" ? "method" : activeAiTask === "critique" ? "limitations" : "problem";
    const prev = paper.card?.[targetField] || "";
    const snippet = val.slice(0, 600);
    const merged = prev ? `${prev}\n${snippet}` : snippet;
    state = updatePaperCard(state, paper.id, { [targetField]: merged });
    persist();
    renderDock(getActivePaper());
    showToast("已追加至论文卡片");
  });

  // Graph view controls
  $("#graph-zoom-slider").addEventListener("input", (e) => {
    graphZoom = Number(e.target.value);
    renderGraphView();
  });

  $$("[data-filter-color]").forEach((btn) => {
    btn.addEventListener("click", () => {
      inboxColorFilter = btn.dataset.filterColor;
      renderExcerptInbox();
    });
  });

  $("#btn-export-all-md").addEventListener("click", () => {
    const graph = buildKnowledgeGraph(state.papers);
    const md = exportWorkspaceToObsidianMarkdown(state, graph.backlinks);
    downloadText(`PaperFolio-Obsidian-${new Date().toISOString().slice(0, 10)}.md`, md, "text/markdown;charset=utf-8");
    showToast("已导出全库 Obsidian Markdown");
  });

  $("#btn-copy-all-md").addEventListener("click", () => {
    const graph = buildKnowledgeGraph(state.papers);
    const md = exportWorkspaceToObsidianMarkdown(state, graph.backlinks);
    copyText(md, "已复制全库 Obsidian Markdown");
  });

  // Settings view controls
  $$("[data-theme-choice]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state = updateSettings(state, { theme: btn.dataset.themeChoice });
      persist();
      applyAppearance();
    });
  });
  $$("[data-palette-choice]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state = updateSettings(state, { palette: btn.dataset.paletteChoice });
      persist();
      applyAppearance();
    });
  });

  $("#btn-toggle-key-vis").addEventListener("click", () => {
    const input = $("#cfg-ai-key");
    const isPass = input.type === "password";
    input.type = isPass ? "text" : "password";
    $("#btn-toggle-key-vis").textContent = isPass ? "隐藏" : "显示";
  });

  $("#ai-config-form").addEventListener("submit", (e) => {
    e.preventDefault();
    state = updateSettings(state, {
      aiBaseUrl: $("#cfg-ai-url").value.trim() || DEFAULT_AI_BASE_URL,
      aiModel: $("#cfg-ai-model").value.trim() || "gpt-4o-mini",
      aiApiKey: $("#cfg-ai-key").value.trim(),
    });
    persist();
    renderDock(getActivePaper());
    showToast("已保存 BYOK AI 配置（仅本地存储）");
  });

  $("#btn-clear-ai-key").addEventListener("click", () => {
    state = updateSettings(state, { aiApiKey: "" });
    persist();
    $("#cfg-ai-key").value = "";
    renderDock(getActivePaper());
    showToast("已清除本地 API Key，恢复离线提示词模式");
  });

  // Plaintext JSON backup
  $("#btn-export-json").addEventListener("click", () => {
    const json = exportBackupJson(state);
    downloadText(`paper-folio-backup-${new Date().toISOString().slice(0, 10)}.json`, json, "application/json");
    showToast("已导出明文 JSON 备份（已自动剔除 API Key 与自定义 Base URL）");
  });

  $("#input-import-json").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        showToast("导入失败：备份文件超过 10MB 大小上限。", 3600);
        return;
      }
      const text = await file.text();
      const imported = importBackupJson(text);
      const paperCount = imported.papers.length;
      const highlightCount = imported.papers.reduce((sum, p) => sum + (p.highlights?.length || 0), 0);
      if (!window.confirm(`即将导入备份：共 ${paperCount} 篇论文、${highlightCount} 条高亮。\n导入将替换当前本地文献库，确定继续吗？`)) {
        showToast("已取消导入");
        return;
      }
      state = { ...imported, _rev: state._rev || 0 };
      persist({ force: true });
      applyAppearance();
      renderReaderView();
      showToast(`已导入 ${paperCount} 篇论文备份`);
    } catch (err) {
      showToast(`导入失败：${err.message}`, 3600);
    } finally {
      e.target.value = "";
    }
  });

  // AES-256-GCM Encrypted backup
  $("#btn-export-enc").addEventListener("click", async () => {
    const passEl = $("#backup-passphrase");
    const pass = passEl.value;
    try {
      const encrypted = await encryptBackup(state, pass);
      downloadText(
        `paper-folio-encrypted-${new Date().toISOString().slice(0, 10)}.pfenc.json`,
        encrypted,
        "application/json"
      );
      showToast("已使用 AES-256-GCM 加密导出备份");
    } catch (err) {
      showToast(err.message, 3200);
    } finally {
      passEl.value = "";
    }
  });

  $("#input-import-enc").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const passEl = $("#backup-passphrase");
    const pass = passEl.value;
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        showToast("导入失败：加密备份文件超过 10MB 大小上限。", 3600);
        return;
      }
      const text = await file.text();
      const imported = await decryptBackup(text, pass);
      const paperCount = imported.papers.length;
      const highlightCount = imported.papers.reduce((sum, p) => sum + (p.highlights?.length || 0), 0);
      if (!window.confirm(`解密成功：共 ${paperCount} 篇论文、${highlightCount} 条高亮。\n导入将替换当前本地文献库，确定继续吗？`)) {
        showToast("已取消导入");
        return;
      }
      state = { ...imported, _rev: state._rev || 0 };
      persist({ force: true });
      applyAppearance();
      renderReaderView();
      showToast(`解密成功，已恢复 ${paperCount} 篇论文`);
    } catch (err) {
      showToast(err.message, 3600);
    } finally {
      e.target.value = "";
      passEl.value = "";
    }
  });

  $("#btn-reset-demo").addEventListener("click", () => {
    if (!confirm("确定重置为内置的两篇示例论文吗？当前未备份的本地笔记将被覆盖。")) return;
    state = { ...createDefaultState(), _rev: state._rev || 0 };
    persist({ force: true });
    applyAppearance();
    renderReaderView();
    showToast("已恢复内置示例工作台");
  });

  // Cross-tab storage sync notification
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    showToast("检测到其他标签页已修改研笺数据，请刷新页面以同步最新内容。", 5000);
  });

  // Command palette input & keyboard navigation
  $("#palette-input").addEventListener("input", (e) => {
    paletteIndex = 0;
    paletteItems = buildPaletteItems(e.target.value);
    renderPaletteList();
  });
  $("#palette-input").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      paletteIndex = (paletteIndex + 1) % Math.max(1, paletteItems.length);
      renderPaletteList();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      paletteIndex = (paletteIndex - 1 + Math.max(1, paletteItems.length)) % Math.max(1, paletteItems.length);
      renderPaletteList();
    } else if (e.key === "Enter" && paletteItems[paletteIndex]) {
      e.preventDefault();
      const chosen = paletteItems[paletteIndex];
      $("#palette-dialog").close();
      chosen.run();
    }
  });

  // v2.0: Library status filter
  $("#library-status-filters")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-lib-status]");
    if (!btn) return;
    libraryStatusFilter = btn.dataset.libStatus;
    renderLibrary();
  });

  // v2.0: Reader status & 5-star rating
  $("#reader-status-select")?.addEventListener("change", (e) => {
    const paper = getActivePaper();
    if (!paper) return;
    state = updatePaper(state, paper.id, { status: e.target.value });
    persist();
    renderLibrary();
    showToast(`阅读状态已更新为「${PAPER_STATUSES[e.target.value]?.label || e.target.value}」`);
  });

  $("#reader-stars")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-rate]");
    const paper = getActivePaper();
    if (!btn || !paper) return;
    const rate = Number(btn.dataset.rate);
    const nextRate = paper.rating === rate ? 0 : rate;
    state = updatePaper(state, paper.id, { rating: nextRate });
    persist();
    renderReaderView();
  });

  // v2.0: Copy BibTeX & Export All BibTeX
  $("#btn-copy-bibtex")?.addEventListener("click", () => {
    const paper = getActivePaper();
    if (!paper) return;
    copyText(generateBibtex(paper), "已复制 BibTeX 引用格式");
  });

  $("#btn-export-all-bib")?.addEventListener("click", () => {
    downloadText("paperfolio-library.bib", generateAllBibtex(state.papers), "application/x-bibtex;charset=utf-8");
    showToast(`已导出全部 ${state.papers.length} 篇文献 BibTeX`);
  });

  // v2.0: Focus Reading Mode
  $("#btn-focus-read")?.addEventListener("click", () => {
    focusReadMode = !focusReadMode;
    renderReaderView();
  });

  // v2.0: Auto TOC jump
  $("#reader-toc")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-jump-sec]");
    if (!btn) return;
    const target = document.getElementById(btn.dataset.jumpSec);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // v2.0: Quick [[wikilink]] insert in editor
  $("#editor-wikilink-bar")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-insert-wl]");
    if (!btn) return;
    const ta = $("#edit-content");
    const snippet = `[[${btn.dataset.insertWl}]]`;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, start) + snippet + ta.value.slice(end);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = start + snippet.length;
  });

  // v2.0: Highlight -> Paper Card 1-click fill
  $("#paper-hl-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-to-card]");
    const paper = getActivePaper();
    if (!btn || !paper) return;
    state = applyHighlightToCard(state, paper.id, btn.dataset.toCard);
    persist();
    renderDock(getActivePaper());
    showToast("已填入右侧论文卡片对应维度");
  });

  // v2.0: Comparison Matrix actions
  $("#comparison-matrix-body")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-open-paper]");
    if (btn) openPaper(btn.dataset.openPaper);
  });
  $("#btn-export-matrix-md")?.addEventListener("click", () => {
    downloadText("paperfolio-matrix.md", exportComparisonMatrixMarkdown(state.papers), "text/markdown;charset=utf-8");
    showToast("已导出跨论文横向对比矩阵 (.md)");
  });
  $("#btn-copy-matrix-md")?.addEventListener("click", () => {
    copyText(exportComparisonMatrixMarkdown(state.papers), "已复制对比矩阵 Markdown 表格");
  });

  // v2.0: Active Recall Highlight Review Modal
  $("#btn-open-review")?.addEventListener("click", openReviewModal);
  $("#btn-close-review")?.addEventListener("click", () => $("#review-dialog").close());
  $("#btn-review-reveal")?.addEventListener("click", () => {
    const ans = $("#review-answer");
    ans.hidden = !ans.hidden;
    $("#btn-review-reveal").textContent = ans.hidden ? "显示批注" : "隐藏批注";
  });
  $("#btn-review-next")?.addEventListener("click", () => {
    if (!reviewDeck.length) return;
    reviewIndex = (reviewIndex + 1) % reviewDeck.length;
    renderReviewCard();
  });
  $("#btn-review-open-paper")?.addEventListener("click", () => {
    const item = reviewDeck[reviewIndex];
    if (!item) return;
    $("#review-dialog").close();
    openPaper(item.paper.id);
  });

  // Global keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openPalette();
      return;
    }
    if (e.altKey && ["1", "2", "3"].includes(e.key)) {
      e.preventDefault();
      switchView(e.key === "1" ? "reader" : e.key === "2" ? "graph" : "settings");
      return;
    }
    const tagName = document.activeElement?.tagName;
    const isTyping = tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
    if (isTyping) return;

    if (e.key === "?") {
      e.preventDefault();
      $("#shortcuts-dialog").showModal();
      return;
    }
    if (e.key === "Escape") {
      hideSelectionBar();
      if (focusReadMode) {
        focusReadMode = false;
        renderReaderView();
      }
      return;
    }
    if (activeView === "reader" && !isEditMode) {
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        focusReadMode = !focusReadMode;
        renderReaderView();
        return;
      }
      if (e.key === "1" || e.key === "2" || e.key === "3") {
        const selText = window.getSelection()?.toString().trim();
        if (selText && selText.length >= 2) {
          e.preventDefault();
          applyHighlightColor(e.key === "1" ? "amber" : e.key === "2" ? "teal" : "rose");
          return;
        }
      }
      if (e.key === "[" || e.key === "]") {
        const idx = state.papers.findIndex((p) => p.id === state.activePaperId);
        if (idx !== -1 && state.papers.length > 1) {
          const nextIdx = e.key === "["
            ? (idx - 1 + state.papers.length) % state.papers.length
            : (idx + 1) % state.papers.length;
          openPaper(state.papers[nextIdx].id);
        }
      }
    }
  });
}

/* ---------- PWA Service Worker ---------- */

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    return;
  }

  const hadController = Boolean(navigator.serviceWorker.controller);
  let waitingWorker = null;
  let userRequestedReload = false;
  let reloading = false;

  const showUpdateNotice = (worker) => {
    waitingWorker = worker;
    const notice = $("#update-notice");
    if (notice) notice.hidden = false;
  };

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || !userRequestedReload || reloading) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker.register("./sw.js").then((reg) => {
    if (reg.waiting && hadController) {
      showUpdateNotice(reg.waiting);
    }
    reg.addEventListener("updatefound", () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          showUpdateNotice(reg.waiting || installing);
        }
      });
    });
  }).catch(() => {});

  $("#btn-reload-sw").addEventListener("click", () => {
    if (isEditMode) {
      const ok = window.confirm("当前正处于「编辑原文」模式，刷新将丢失尚未保存的修改。确定立即刷新启用新版本吗？");
      if (!ok) return;
    }
    userRequestedReload = true;
    if (waitingWorker) {
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    } else {
      location.reload();
    }
  });
}

/* ---------- Boot ---------- */

applyAppearance();
renderReaderView();
bindEvents();
const initialHash = window.location.hash.replace(/^#/, "");
if (initialHash === "graph" || initialHash === "settings") {
  switchView(initialHash);
}
registerServiceWorker();
