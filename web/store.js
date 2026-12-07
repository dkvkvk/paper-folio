/**
 * State store, CRUD, Obsidian Markdown export, and AES-256-GCM PBKDF2
 * encrypted backup for PaperFolio (研笺).
 */

export const STORAGE_KEY = "paper-folio:state:v1";
export const DEFAULT_AI_BASE_URL = "https://api.openai.com/v1";
export const MIN_PBKDF2_ITERATIONS = 100000;
export const MAX_PBKDF2_ITERATIONS = 600000;

export const HIGHLIGHT_COLORS = {
  amber: { id: "amber", label: "核心论点", short: "论点", desc: "主旨、贡献、关键结论" },
  teal: { id: "teal", label: "方法创新", short: "方法", desc: "架构、算法、技术亮点" },
  rose: { id: "rose", label: "局限待疑", short: "局限", desc: "假设漏洞、待复现、争议点" },
};

export const VALID_COLORS = Object.keys(HIGHLIGHT_COLORS);

export const PAPER_STATUSES = {
  "to-read": { id: "to-read", label: "待读" },
  reading: { id: "reading", label: "精读中" },
  done: { id: "done", label: "已精读" },
};
export const VALID_STATUSES = Object.keys(PAPER_STATUSES);

function makeId(prefix = "id") {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return `${prefix}_${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDemoPapers() {
  const now = new Date().toISOString();
  return [
    {
      id: "paper_transformer_2017",
      title: "Attention Is All You Need",
      authors: "Ashish Vaswani, Noam Shazeer, Niki Parmar, Jakob Uszkoreit et al.",
      venue: "NeurIPS 2017",
      year: "2017",
      source: "https://arxiv.org/abs/1706.03762",
      arxivId: "1706.03762",
      status: "done",
      rating: 5,
      tags: ["transformer", "self-attention", "architecture"],
      createdAt: now,
      updatedAt: now,
      content: [
        "## 摘要与核心主张",
        "主流序列转导模型长期依赖复杂的循环神经网络（RNN）或卷积神经网络（CNN）。本文提出全新的 **Transformer** 架构，完全摒弃循环与卷积结构，仅基于注意力机制即可完成全局依赖建模。",
        "",
        "## 多头自注意力机制（Multi-Head Self-Attention）",
        "缩放点积注意力将查询（Query）与键（Key）的点积除以维度平方根，避免在维度较大时 softmax 进入梯度极小区域。通过将特征投影到多个子空间并行计算，模型能够同时关注不同位置与不同表示子空间的信息。",
        "",
        "## 实验结论与后续脉络",
        "在 WMT 2014 英德翻译任务上取得 28.4 BLEU，训练成本显著低于此前最优集成模型。由于参数规模与上下文长度持续扩展，后续微调范式演化出参数高效方法，参见 [[LoRA: Low-Rank Adaptation of Large Language Models]]。",
        "",
        "## 局限与思考",
        "标准自注意力的时间与显存复杂度随序列长度呈二次方增长 O(n^2)，在超长文档或高分辨率视觉任务中存在明显瓶颈，这也催生了稀疏注意力、线性注意力与 FlashAttention 等后续改进。 #transformer #self-attention #architecture",
      ].join("\n"),
      highlights: [
        {
          id: "hl_demo_1",
          color: "amber",
          quote: "完全摒弃循环与卷积结构，仅基于注意力机制即可完成全局依赖建模。",
          note: "范式转折点：用 O(1) 路径长度替代 RNN 的顺序依赖，释放大规模并行训练潜力。",
          createdAt: now,
        },
        {
          id: "hl_demo_2",
          color: "teal",
          quote: "通过将特征投影到多个子空间并行计算，模型能够同时关注不同位置与不同表示子空间的信息。",
          note: "Multi-Head 设计类似 CNN 的多通道卷积核，后续微调时也常优先对 Q/V 投影矩阵注入低秩适配器。",
          createdAt: now,
        },
        {
          id: "hl_demo_3",
          color: "rose",
          quote: "标准自注意力的时间与显存复杂度随序列长度呈二次方增长 O(n^2)",
          note: "长上下文推理的主要瓶颈，需结合 KV-Cache 压缩或分块注意力评估实际延迟。",
          createdAt: now,
        },
      ],
      card: {
        problem: "RNN/LSTM 序列依赖导致训练难以并行，长距离语义依赖路径长且易梯度衰减。",
        method: "Encoder-Decoder 纯注意力架构 + Scaled Dot-Product Attention + Multi-Head 投影 + 正弦位置编码。",
        experiments: "WMT14 EN-DE 达到 28.4 BLEU，EN-FR 达到 41.8 BLEU；8 张 P100 训练 3.5 天。",
        limitations: "序列长度二次复杂度 O(n^2)；位置编码外推能力有限，需 RoPE/ALiBi 等扩展。",
      },
    },
    {
      id: "paper_lora_2021",
      title: "LoRA: Low-Rank Adaptation of Large Language Models",
      authors: "Edward J. Hu, Yelong Shen, Phillip Wallis, Zeyuan Allen-Zhu et al.",
      venue: "ICLR 2022",
      year: "2022",
      source: "https://arxiv.org/abs/2106.09685",
      arxivId: "2106.09685",
      status: "reading",
      rating: 5,
      tags: ["peft", "llm", "fine-tuning"],
      createdAt: now,
      updatedAt: now,
      content: [
        "## 研究背景",
        "随着基于 [[Attention Is All You Need]] 的大语言模型参数规模突破千亿，全量微调（Full Fine-Tuning）为每个下游任务保存独立权重副本在存储与部署上代价极高。",
        "",
        "## 核心假设与低秩分解",
        "预训练模型在适配特定任务时，权重更新矩阵 ΔW 具有很低的内在秩（Intrinsic Rank）。LoRA 冻结原始预训练权重 W0，在 Transformer 注意力层的线性投影旁路注入两个可训练的低秩矩阵 A 与 B（ΔW = B · A，秩 r << d）。",
        "",
        "## 零推理延迟优势",
        "训练完成后，可将低秩增量矩阵直接合并回原始权重 W = W0 + (α/r) BA，因此在推理部署阶段完全不引入额外计算延迟，同时支持按任务热切换轻量级适配器。",
        "",
        "## 实验与局限讨论",
        "在 GPT-3 175B 上，LoRA 将可训练参数量减少约 10,000 倍、显存占用降低约 3 倍，效果持平甚至优于全量微调。但若不同样本在同一批次内需要路由至不同领域的 LoRA 权重，批处理合并会变得复杂。 #peft #llm #fine-tuning",
      ].join("\n"),
      highlights: [
        {
          id: "hl_demo_4",
          color: "amber",
          quote: "预训练模型在适配特定任务时，权重更新矩阵 ΔW 具有很低的内在秩（Intrinsic Rank）。",
          note: "核心理论直觉：微调并非重学世界知识，而是在极低维子空间内重塑任务方向。",
          createdAt: now,
        },
        {
          id: "hl_demo_5",
          color: "teal",
          quote: "可将低秩增量矩阵直接合并回原始权重 W = W0 + (α/r) BA，因此在推理部署阶段完全不引入额外计算延迟",
          note: "相比 Adapter 串行插层与 Prefix-Tuning 占用上下文长度，这是 LoRA 工业界普及的关键原因。",
          createdAt: now,
        },
        {
          id: "hl_demo_6",
          color: "rose",
          quote: "若不同样本在同一批次内需要路由至不同领域的 LoRA 权重，批处理合并会变得复杂。",
          note: "多租户 Serving 场景下需要 S-LoRA / Punica 等自定义 CUDA Kernel 支持。",
          createdAt: now,
        },
      ],
      card: {
        problem: "大模型全量微调显存开销大、每个下游任务需维护完整权重副本，部署切换成本高。",
        method: "冻结原权重 W0，在注意力层 Wq/Wv 旁路注入低秩矩阵 ΔW = BA（A 高斯初始化，B 零初始化）。",
        experiments: "RoBERTa、DeBERTa、GPT-2 与 GPT-3 175B 上可训练参数降至 0.01%，性能媲美或超越全量微调。",
        limitations: "多任务混批推理难以直接合并权重；面对领域差异极大或持续预训练任务时表达能力受限于秩 r。",
      },
    },
  ];
}

export function createDefaultState() {
  const papers = createDemoPapers();
  return {
    version: 1,
    _rev: 0,
    activePaperId: papers[0].id,
    papers,
    settings: {
      theme: "system", // system | light | dark
      palette: "paper", // paper | moss
      fontSize: 16,
      dockOpen: true,
      aiBaseUrl: DEFAULT_AI_BASE_URL,
      aiModel: "gpt-4o-mini",
      aiApiKey: "",
    },
  };
}

function normalizeHighlight(h) {
  const color = VALID_COLORS.includes(h?.color) ? h.color : "amber";
  return {
    id: String(h?.id || makeId("hl")),
    color,
    quote: String(h?.quote || "").trim(),
    note: String(h?.note || "").trim(),
    createdAt: String(h?.createdAt || new Date().toISOString()),
  };
}

function normalizePaper(p) {
  const now = new Date().toISOString();
  const card = p?.card || {};
  return {
    id: String(p?.id || makeId("paper")),
    title: String(p?.title || "未命名论文").trim() || "未命名论文",
    authors: String(p?.authors || "").trim(),
    venue: String(p?.venue || "").trim(),
    year: String(p?.year || "").trim(),
    source: String(p?.source || "").trim(),
    arxivId: String(p?.arxivId || "").trim(),
    status: VALID_STATUSES.includes(p?.status) ? p.status : "to-read",
    rating: Math.max(0, Math.min(5, Math.round(Number(p?.rating) || 0))),
    tags: Array.isArray(p?.tags)
      ? Array.from(new Set(p.tags.map((t) => String(t).replace(/^#/, "").trim().toLowerCase()).filter(Boolean)))
      : [],
    createdAt: String(p?.createdAt || now),
    updatedAt: String(p?.updatedAt || now),
    content: String(p?.content || ""),
    highlights: Array.isArray(p?.highlights)
      ? p.highlights.map(normalizeHighlight).filter((h) => h.quote.length > 0)
      : [],
    card: {
      problem: String(card.problem || ""),
      method: String(card.method || ""),
      experiments: String(card.experiments || ""),
      limitations: String(card.limitations || ""),
    },
  };
}

export function normalizeState(raw) {
  const fallback = createDefaultState();
  if (!raw || typeof raw !== "object") return fallback;
  const papers = Array.isArray(raw.papers) && raw.papers.length > 0
    ? raw.papers.map(normalizePaper)
    : fallback.papers;

  const rawSettings = raw.settings || {};
  const theme = ["system", "light", "dark"].includes(rawSettings.theme) ? rawSettings.theme : "system";
  const palette = ["paper", "moss"].includes(rawSettings.palette) ? rawSettings.palette : "paper";
  const fontSize = Math.max(13, Math.min(22, Number(rawSettings.fontSize) || 16));

  const activeExists = papers.some((p) => p.id === raw.activePaperId);
  const rev = Number.isInteger(raw._rev) && raw._rev >= 0 ? raw._rev : 0;
  return {
    version: 1,
    _rev: rev,
    activePaperId: activeExists ? raw.activePaperId : papers[0].id,
    papers,
    settings: {
      theme,
      palette,
      fontSize,
      dockOpen: rawSettings.dockOpen !== false,
      aiBaseUrl: String(rawSettings.aiBaseUrl || DEFAULT_AI_BASE_URL).trim(),
      aiModel: String(rawSettings.aiModel || "gpt-4o-mini").trim(),
      aiApiKey: String(rawSettings.aiApiKey || ""),
    },
  };
}

export function loadState(storage = globalThis.localStorage) {
  try {
    if (!storage) return createDefaultState();
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return createDefaultState();
  }
}

export function saveState(state, storage = globalThis.localStorage, options = {}) {
  try {
    if (!storage) {
      return { ok: false, conflict: false, error: "当前环境不支持本地存储。" };
    }
    const localRev = Number.isInteger(state?._rev) && state._rev >= 0 ? state._rev : 0;
    let storedRev = 0;
    try {
      const existingRaw = storage.getItem(STORAGE_KEY);
      if (existingRaw) {
        const parsed = JSON.parse(existingRaw);
        if (Number.isInteger(parsed?._rev) && parsed._rev >= 0) {
          storedRev = parsed._rev;
        }
      }
    } catch {
      // Ignore corrupt existing storage when overwriting
    }

    if (!options.force && storedRev > localRev) {
      return {
        ok: false,
        conflict: true,
        localRev,
        storedRev,
        error: "检测到其他标签页已更新数据（版本冲突），已阻止覆盖。",
      };
    }

    const nextRev = Math.max(localRev, storedRev) + 1;
    const payload = { ...state, _rev: nextRev };
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    if (state && typeof state === "object") {
      state._rev = nextRev;
    }
    return { ok: true, rev: nextRev };
  } catch (err) {
    const isQuota =
      err?.name === "QuotaExceededError" ||
      err?.code === 22 ||
      err?.code === 1014 ||
      /quota/i.test(String(err?.message || ""));
    return {
      ok: false,
      conflict: false,
      quotaExceeded: isQuota,
      error: isQuota
        ? "本地存储空间已满（QuotaExceededError），请先导出备份或清理部分内容。"
        : String(err?.message || "保存本地数据失败。"),
    };
  }
}

export function parseArxivInput(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const match = raw.match(/(?:arxiv\.org\/(?:abs|pdf)\/|arxiv:)?(\d{4}\.\d{4,5}(?:v\d+)?)/i);
  if (!match) return null;
  const arxivId = match[1];
  const yearPrefix = arxivId.slice(0, 2);
  const year = Number(yearPrefix) >= 90 ? `19${yearPrefix}` : `20${yearPrefix}`;
  return {
    title: `arXiv:${arxivId}`,
    authors: "待补充作者",
    venue: "arXiv Preprint",
    year,
    source: `https://arxiv.org/abs/${arxivId}`,
    arxivId,
    tags: ["arxiv", "to-read"],
    content: [
      `## arXiv:${arxivId} 精读笔记`,
      "",
      `- 原文链接：https://arxiv.org/abs/${arxivId}`,
      `- PDF 地址：https://arxiv.org/pdf/${arxivId}.pdf`,
      "",
      "## 摘要与核心问题",
      "点击上方「编辑原文」粘贴论文摘要或正文，选中文本即可使用三色高亮批注。",
      "",
      "## 关联文献",
      "使用 `[[论文标题]]` 建立双链，例如 [[Attention Is All You Need]]，使用 `#标签` 归类主题。 #arxiv #to-read",
    ].join("\n"),
  };
}

export function addPaper(state, payload = {}) {
  const paper = normalizePaper({
    ...payload,
    id: payload.id || makeId("paper"),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return {
    ...state,
    activePaperId: paper.id,
    papers: [paper, ...state.papers],
  };
}

export function updatePaper(state, paperId, patch = {}) {
  const now = new Date().toISOString();
  return {
    ...state,
    papers: state.papers.map((p) => {
      if (p.id !== paperId) return p;
      const merged = { ...p, ...patch, id: p.id, updatedAt: now };
      return normalizePaper(merged);
    }),
  };
}

export function updatePaperCard(state, paperId, cardPatch = {}) {
  const now = new Date().toISOString();
  return {
    ...state,
    papers: state.papers.map((p) => {
      if (p.id !== paperId) return p;
      return {
        ...p,
        updatedAt: now,
        card: {
          ...p.card,
          ...cardPatch,
        },
      };
    }),
  };
}

export function deletePaper(state, paperId) {
  const remaining = state.papers.filter((p) => p.id !== paperId);
  if (remaining.length === 0) {
    const fresh = normalizePaper({
      title: "新研读笔记",
      content: "## 开始精读\n\n粘贴论文正文或拖入 `.md` / `.txt` / `.pdf` 文件开始批注。 #reading",
      tags: ["reading"],
    });
    return {
      ...state,
      activePaperId: fresh.id,
      papers: [fresh],
    };
  }
  const nextActive = state.activePaperId === paperId ? remaining[0].id : state.activePaperId;
  return {
    ...state,
    activePaperId: nextActive,
    papers: remaining,
  };
}

export function addHighlight(state, paperId, { quote, color = "amber", note = "" }) {
  const cleanQuote = String(quote || "").trim();
  if (!cleanQuote) return state;
  const safeColor = VALID_COLORS.includes(color) ? color : "amber";
  const hl = {
    id: makeId("hl"),
    color: safeColor,
    quote: cleanQuote,
    note: String(note || "").trim(),
    createdAt: new Date().toISOString(),
  };
  return {
    ...state,
    papers: state.papers.map((p) => {
      if (p.id !== paperId) return p;
      return {
        ...p,
        updatedAt: new Date().toISOString(),
        highlights: [...p.highlights, hl],
      };
    }),
  };
}

export function updateHighlight(state, paperId, highlightId, patch = {}) {
  return {
    ...state,
    papers: state.papers.map((p) => {
      if (p.id !== paperId) return p;
      return {
        ...p,
        updatedAt: new Date().toISOString(),
        highlights: p.highlights.map((h) => {
          if (h.id !== highlightId) return h;
          const nextColor = patch.color && VALID_COLORS.includes(patch.color) ? patch.color : h.color;
          return {
            ...h,
            ...patch,
            id: h.id,
            color: nextColor,
          };
        }),
      };
    }),
  };
}

export function deleteHighlight(state, paperId, highlightId) {
  return {
    ...state,
    papers: state.papers.map((p) => {
      if (p.id !== paperId) return p;
      return {
        ...p,
        updatedAt: new Date().toISOString(),
        highlights: p.highlights.filter((h) => h.id !== highlightId),
      };
    }),
  };
}

export function updateSettings(state, patch = {}) {
  return normalizeState({
    ...state,
    settings: {
      ...state.settings,
      ...patch,
    },
  });
}

export function applyHighlightToCard(state, paperId, highlightId) {
  const paper = state.papers.find((p) => p.id === paperId);
  if (!paper) return state;
  const hl = paper.highlights.find((h) => h.id === highlightId);
  if (!hl) return state;
  const fieldMap = { amber: "problem", teal: "method", rose: "limitations" };
  const field = fieldMap[hl.color] || "problem";
  const snippet = hl.note ? `${hl.note}（摘：“${hl.quote}”）` : `“${hl.quote}”`;
  const existing = String(paper.card?.[field] || "").trim();
  const nextVal = existing ? `${existing}\n- ${snippet}` : snippet;
  return updatePaperCard(state, paperId, { [field]: nextVal });
}

export function extractHeadings(markdown = "") {
  const lines = String(markdown || "").split(/\r?\n/);
  const headings = [];
  let idx = 0;
  for (const line of lines) {
    const m = line.match(/^(#{2,3})\s+(.+?)\s*$/);
    if (m) {
      headings.push({
        id: `sec-${idx++}`,
        level: m[1].length,
        text: m[2].replace(/\*\*/g, "").trim(),
      });
    }
  }
  return headings;
}

export function generateBibtex(paper) {
  const firstAuthor = String(paper.authors || "unknown")
    .split(/[,;&]|\band\b/i)[0]
    .trim()
    .split(/\s+/)
    .pop()
    ?.toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "paper";
  const year = String(paper.year || new Date().getFullYear()).replace(/[^0-9]/g, "") || "2026";
  const firstWord = (String(paper.title || "note").match(/[a-zA-Z0-9]+/) || ["note"])[0].toLowerCase();
  const citeKey = `${firstAuthor}${year}${firstWord}`;
  const isConf = /neurips|iclr|icml|acl|emnlp|cvpr|iccv|eccv|aaai|sigir|kdd|www|chi/i.test(paper.venue || "");
  const entryType = isConf ? "inproceedings" : paper.arxivId && !paper.venue ? "misc" : "article";
  const venueField = isConf ? "booktitle" : "journal";

  const fields = [
    `  title = {${String(paper.title || "").trim()}}`,
    `  author = {${String(paper.authors || "Unknown").replace(/,\s*/g, " and ")}}`,
    `  year = {${year}}`,
  ];
  if (paper.venue) fields.push(`  ${venueField} = {${paper.venue}}`);
  if (paper.arxivId) {
    fields.push(`  eprint = {${paper.arxivId}}`);
    fields.push(`  archivePrefix = {arXiv}`);
  }
  if (paper.source) fields.push(`  url = {${paper.source}}`);

  return `@${entryType}{${citeKey},\n${fields.join(",\n")}\n}`;
}

export function generateAllBibtex(papers = []) {
  return papers.map((p) => generateBibtex(p)).join("\n\n");
}

export function parseBibtex(bibText) {
  const text = String(bibText || "");
  const entries = [];
  const entryRegex = /@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)\n\s*\}(?=\s*@|\s*$)/g;
  let match;
  while ((match = entryRegex.exec(text)) !== null) {
    const body = match[3];
    const fields = {};
    const fieldRegex = /(\w+)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|"([^"]*)"|(\d+))/g;
    let fm;
    while ((fm = fieldRegex.exec(body)) !== null) {
      const key = fm[1].toLowerCase();
      const val = (fm[2] ?? fm[3] ?? fm[4] ?? "").replace(/\s+/g, " ").replace(/[{}]/g, "").trim();
      fields[key] = val;
    }
    if (!fields.title) continue;
    const arxivId = fields.eprint || (fields.url?.match(/(\d{4}\.\d{4,5}(?:v\d+)?)/)?.[1] || "");
    entries.push({
      title: fields.title,
      authors: (fields.author || "").replace(/\s+and\s+/gi, ", "),
      venue: fields.booktitle || fields.journal || (arxivId ? "arXiv Preprint" : ""),
      year: fields.year || "",
      source: fields.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : ""),
      arxivId,
      status: "to-read",
      rating: 0,
      tags: ["bibtex", ...(arxivId ? ["arxiv"] : [])],
      content: [
        `## ${fields.title}`,
        "",
        fields.abstract ? `### 摘要\n${fields.abstract}\n` : "通过 BibTeX 导入。点击「编辑原文」粘贴正文或摘要开始精读与三色高亮。",
        "",
        "## 核心笔记",
        "- 使用 `[[论文标题]]` 建立双链，使用 `#标签` 归类主题。 #bibtex",
      ].join("\n"),
    });
  }
  return entries;
}

export function exportComparisonMatrixMarkdown(papers = []) {
  const escCell = (s) => String(s || "—").replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim() || "—";
  const lines = [
    "# 研笺 · PaperFolio 跨论文横向对比矩阵",
    "",
    `> 共对比 ${papers.length} 篇文献 · 导出时间：${new Date().toISOString().slice(0, 10)}`,
    "",
    "| 论文 | 会议/年份 | 状态与评级 | 核心问题 | 方法创新 | 实验结果 | 局限与待疑 |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const p of papers) {
    const statusLabel = PAPER_STATUSES[p.status]?.label || "待读";
    const stars = p.rating ? "★".repeat(p.rating) : "未评";
    lines.push(
      `| [[${escCell(p.title)}]] | ${escCell([p.venue, p.year].filter(Boolean).join(" · "))} | ${statusLabel} ${stars} | ${escCell(p.card?.problem)} | ${escCell(p.card?.method)} | ${escCell(p.card?.experiments)} | ${escCell(p.card?.limitations)} |`
    );
  }
  return lines.join("\n");
}

function escapeYaml(str) {
  const s = String(str || "").replace(/\r?\n/g, " ").trim();
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function exportPaperToObsidianMarkdown(paper, backlinks = []) {
  const tagsYaml = (paper.tags || []).length
    ? paper.tags.map((t) => `  - ${t}`).join("\n")
    : "  - paper";

  const lines = [
    "---",
    `title: ${escapeYaml(paper.title)}`,
    `authors: ${escapeYaml(paper.authors || "Unknown")}`,
    `venue: ${escapeYaml(paper.venue || "")}`,
    `year: ${escapeYaml(paper.year || "")}`,
    `status: ${escapeYaml(paper.status || "to-read")}`,
    `rating: ${Number(paper.rating) || 0}`,
    `source: ${escapeYaml(paper.source || "")}`,
    ...(paper.arxivId ? [`arxiv: ${escapeYaml(paper.arxivId)}`] : []),
    "tags:",
    tagsYaml,
    `updated: ${escapeYaml(paper.updatedAt || new Date().toISOString())}`,
    "---",
    "",
    `# ${paper.title}`,
    "",
    "## 论文卡片（Paper Card）",
    `- **核心问题**：${paper.card?.problem || "（待补充）"}`,
    `- **方法创新**：${paper.card?.method || "（待补充）"}`,
    `- **实验结果**：${paper.card?.experiments || "（待补充）"}`,
    `- **局限与待疑**：${paper.card?.limitations || "（待补充）"}`,
    "",
  ];

  if (backlinks && backlinks.length > 0) {
    lines.push("## 反向链接（Backlinks）");
    for (const b of backlinks) {
      lines.push(`- [[${b.title}]]`);
    }
    lines.push("");
  }

  lines.push("## 精读高亮与批注");
  if (!paper.highlights || paper.highlights.length === 0) {
    lines.push("（暂无高亮批注）", "");
  } else {
    for (const colorKey of VALID_COLORS) {
      const group = paper.highlights.filter((h) => h.color === colorKey);
      if (group.length === 0) continue;
      const meta = HIGHLIGHT_COLORS[colorKey];
      lines.push(`### ${meta.label}（${meta.short}）`);
      for (const h of group) {
        lines.push(`> ${h.quote}`);
        if (h.note) lines.push(`- 批注：${h.note}`);
        lines.push("");
      }
    }
  }

  lines.push("## 论文正文 / 笔记", "", paper.content || "", "");
  return lines.join("\n");
}

export function exportWorkspaceToObsidianMarkdown(state, backlinksMap = {}) {
  const header = [
    "# 研笺 · PaperFolio 文献库导出",
    "",
    `- 导出时间：${new Date().toISOString()}`,
    `- 论文数量：${state.papers.length}`,
    "",
    "## 目录",
    ...state.papers.map((p) => `- [[${p.title}]] ${p.tags.map((t) => `#${t}`).join(" ")}`),
    "",
    "---",
    "",
  ].join("\n");

  const body = state.papers
    .map((p) => exportPaperToObsidianMarkdown(p, backlinksMap[p.id] || []))
    .join("\n---\n\n");

  return header + body;
}

export function buildAiPrompt(paper, taskType = "summary", customQuestion = "") {
  const excerpt = String(paper.content || "").slice(0, 3200);
  const hlText = (paper.highlights || [])
    .map((h) => `- [${HIGHLIGHT_COLORS[h.color]?.label || h.color}] 「${h.quote}」${h.note ? ` → 批注：${h.note}` : ""}`)
    .join("\n");

  const taskInstructions = {
    summary: "请用 3 句高度凝练的中文概括这篇论文的核心问题、关键方法与主要结论。",
    method: "请拆解这篇论文的方法创新点、架构/算法核心步骤，以及与前人工作最本质的区别。",
    critique: "请以严谨的顶会审稿人视角，指出这篇论文的潜在局限、实验薄弱点以及值得进一步追问的开放问题。",
    card: "请严格按以下 4 项输出结构化论文卡片：1) 核心问题 2) 方法创新 3) 实验结果 4) 局限与待疑。",
    custom: customQuestion.trim() || "请结合论文正文和我的高亮批注，给出深入的研读启发。",
  };

  return [
    "你是一位严谨、简洁的学术论文精读助教。请基于以下论文资料与我的高亮批注回答：",
    "",
    `【论文标题】${paper.title}`,
    paper.authors ? `【作者】${paper.authors}` : "",
    paper.venue ? `【发表/来源】${paper.venue} ${paper.year || ""}`.trim() : "",
    "",
    "【论文正文节选】",
    excerpt || "（正文为空）",
    "",
    "【我的三色高亮与批注】",
    hlText || "（暂无高亮）",
    "",
    "【本次任务】",
    taskInstructions[taskType] || taskInstructions.summary,
  ]
    .filter(Boolean)
    .join("\n");
}

/* ---------- Plaintext & AES-256-GCM PBKDF2 Encrypted Backup ---------- */

export function validateBackupPayload(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("无效的 PaperFolio 备份 JSON 格式。");
  }
  if (raw.format === "paper-folio-encrypted-v1") {
    throw new Error("这是一个加密备份文件，请使用「加密导入」并输入口令。");
  }
  if (raw.format !== undefined && raw.format !== "paper-folio-backup-v1") {
    throw new Error(`不支持的备份格式：${String(raw.format)}`);
  }
  const rawState = raw.format === "paper-folio-backup-v1" ? raw.data : raw;
  if (!rawState || typeof rawState !== "object" || Array.isArray(rawState)) {
    throw new Error("无效的 PaperFolio 备份数据结构。");
  }
  if (!Array.isArray(rawState.papers) || rawState.papers.length === 0) {
    throw new Error("备份中不包含有效的论文列表。");
  }
  if (
    rawState.settings !== undefined &&
    (typeof rawState.settings !== "object" || rawState.settings === null || Array.isArray(rawState.settings))
  ) {
    throw new Error("备份中的设置字段（settings）格式无效。");
  }
  for (let i = 0; i < rawState.papers.length; i++) {
    const p = rawState.papers[i];
    if (!p || typeof p !== "object" || Array.isArray(p)) {
      throw new Error(`第 ${i + 1} 篇论文条目已损坏。`);
    }
    if (typeof p.title !== "string" || !p.title.trim()) {
      throw new Error(`第 ${i + 1} 篇论文缺少有效标题。`);
    }
    if (p.highlights !== undefined) {
      if (!Array.isArray(p.highlights)) {
        throw new Error(`第 ${i + 1} 篇论文的高亮字段格式无效。`);
      }
      for (let j = 0; j < p.highlights.length; j++) {
        const h = p.highlights[j];
        if (!h || typeof h !== "object" || Array.isArray(h) || typeof h.quote !== "string") {
          throw new Error(`第 ${i + 1} 篇论文的第 ${j + 1} 条高亮已损坏。`);
        }
      }
    }
    if (p.tags !== undefined && !Array.isArray(p.tags)) {
      throw new Error(`第 ${i + 1} 篇论文的标签字段格式无效。`);
    }
    if (p.card !== undefined && (typeof p.card !== "object" || p.card === null || Array.isArray(p.card))) {
      throw new Error(`第 ${i + 1} 篇论文的卡片字段格式无效。`);
    }
  }
  return rawState;
}

export function exportBackupJson(state) {
  const payload = {
    format: "paper-folio-backup-v1",
    exportedAt: new Date().toISOString(),
    data: {
      ...state,
      settings: {
        ...state.settings,
        // Strip both API key and custom base URL in plaintext exports to avoid leaking
        // credentials or private/internal proxy endpoints.
        aiBaseUrl: DEFAULT_AI_BASE_URL,
        aiApiKey: "",
      },
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function importBackupJson(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(String(jsonText || ""));
  } catch {
    throw new Error("备份文件 JSON 解析失败。");
  }
  const rawState = validateBackupPayload(parsed);
  return normalizeState(rawState);
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(String(b64 || "").trim());
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(passphrase, salt, iterations = 210000) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("当前环境不支持 Web Crypto API。");
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey(
    "raw",
    enc.encode(passphrase),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptBackup(state, passphrase) {
  const pass = String(passphrase || "");
  if (pass.length < 8) {
    throw new Error("加密口令长度至少需要 8 位字符。");
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("当前环境不支持 Web Crypto API。");

  const iterations = 210000;
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(pass, salt, iterations);

  const plaintext = new TextEncoder().encode(JSON.stringify({
    format: "paper-folio-backup-v1",
    exportedAt: new Date().toISOString(),
    data: state,
  }));

  const cipherBuf = await subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const envelope = {
    format: "paper-folio-encrypted-v1",
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations },
    cipher: "AES-256-GCM",
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  };
  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackup(encryptedJsonText, passphrase) {
  const pass = String(passphrase || "");
  if (!pass) throw new Error("请输入解密口令。");

  let envelope;
  try {
    envelope = JSON.parse(String(encryptedJsonText || ""));
  } catch {
    throw new Error("加密文件 JSON 解析失败。");
  }

  if (envelope?.format !== "paper-folio-encrypted-v1" || !envelope.salt || !envelope.iv || !envelope.ciphertext) {
    throw new Error("不是有效的 PaperFolio 加密备份文件。");
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("当前环境不支持 Web Crypto API。");

  const rawIterations = envelope.kdf?.iterations;
  const iterations = rawIterations === undefined ? 210000 : Number(rawIterations);
  if (!Number.isInteger(iterations) || iterations < MIN_PBKDF2_ITERATIONS || iterations > MAX_PBKDF2_ITERATIONS) {
    throw new Error(`不支持的 PBKDF2 迭代次数（需在 ${MIN_PBKDF2_ITERATIONS} 至 ${MAX_PBKDF2_ITERATIONS} 之间）。`);
  }

  let salt;
  let iv;
  let ciphertext;
  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new Error("加密备份参数编码无效。");
  }
  if (salt.length !== 16) {
    throw new Error("加密备份 salt 长度无效（应为 16 字节）。");
  }
  if (iv.length !== 12) {
    throw new Error("加密备份 iv 长度无效（应为 12 字节）。");
  }
  if (ciphertext.length === 0) {
    throw new Error("加密备份密文为空。");
  }

  const key = await deriveAesKey(pass, salt, iterations);

  let plainBuf;
  try {
    plainBuf = await subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  } catch {
    throw new Error("解密失败：口令错误或备份文件已损坏。");
  }

  const decoded = new TextDecoder().decode(plainBuf);
  let parsed;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    throw new Error("解密后的数据 JSON 解析失败。");
  }
  const rawState = validateBackupPayload(parsed);
  return normalizeState(rawState);
}
