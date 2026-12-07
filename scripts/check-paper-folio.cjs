const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const rootDir = path.resolve(__dirname, "..");
const webDir = path.join(rootDir, "web");

async function loadModules() {
  const store = await import(pathToFileURL(path.join(webDir, "store.js")).href);
  const graph = await import(pathToFileURL(path.join(webDir, "graph.js")).href);
  const pdf = await import(pathToFileURL(path.join(webDir, "pdf-extract.js")).href);
  return { store, graph, pdf };
}

test("Store CRUD: papers, cards, ArXiv parser, and settings", async () => {
  const { store } = await loadModules();
  let state = store.createDefaultState();
  assert.equal(state.papers.length, 2, "Default state should ship with 2 rich demo papers");

  // ArXiv parser
  const parsed = store.parseArxivInput("https://arxiv.org/abs/2305.14314v1");
  assert.ok(parsed);
  assert.equal(parsed.arxivId, "2305.14314v1");
  assert.equal(parsed.year, "2023");
  assert.equal(store.parseArxivInput("not-an-arxiv-id"), null);

  // Add paper
  state = store.addPaper(state, parsed);
  assert.equal(state.papers.length, 3);
  assert.equal(state.activePaperId, state.papers[0].id);

  const createdId = state.papers[0].id;
  state = store.updatePaper(state, createdId, {
    title: "QLoRA: Efficient Finetuning of Quantized LLMs",
    tags: ["qlora", "peft"],
  });
  assert.equal(state.papers[0].title, "QLoRA: Efficient Finetuning of Quantized LLMs");

  // Update Paper Card
  state = store.updatePaperCard(state, createdId, {
    problem: "65B 模型微调显存需求过高",
    method: "4-bit NormalFloat + Double Quantization + Paged Optimizers",
  });
  assert.equal(state.papers[0].card.problem, "65B 模型微调显存需求过高");
  assert.match(state.papers[0].card.method, /NormalFloat/);

  // Update settings
  state = store.updateSettings(state, { theme: "dark", palette: "moss", fontSize: 18 });
  assert.equal(state.settings.theme, "dark");
  assert.equal(state.settings.palette, "moss");
  assert.equal(state.settings.fontSize, 18);

  // Delete paper
  state = store.deletePaper(state, createdId);
  assert.equal(state.papers.length, 2);
});

test("3-color highlights: add, edit note, switch color, and delete", async () => {
  const { store } = await loadModules();
  let state = store.createDefaultState();
  const paperId = state.papers[0].id;
  const initialCount = state.papers[0].highlights.length;

  state = store.addHighlight(state, paperId, {
    quote: "缩放点积注意力将查询与键的点积除以维度平方根",
    color: "amber",
    note: "防止 softmax 梯度消失",
  });
  state = store.addHighlight(state, paperId, {
    quote: "多头注意力并行子空间",
    color: "teal",
    note: "多视角特征捕获",
  });
  state = store.addHighlight(state, paperId, {
    quote: "二次复杂度瓶颈",
    color: "rose",
    note: "长序列需稀疏化",
  });

  const paper = state.papers.find((p) => p.id === paperId);
  assert.equal(paper.highlights.length, initialCount + 3);

  const added = paper.highlights[paper.highlights.length - 1];
  assert.equal(added.color, "rose");

  state = store.updateHighlight(state, paperId, added.id, {
    color: "teal",
    note: "更新后的批注：可结合 FlashAttention",
  });
  const edited = state.papers.find((p) => p.id === paperId).highlights.find((h) => h.id === added.id);
  assert.equal(edited.color, "teal");
  assert.match(edited.note, /FlashAttention/);

  state = store.deleteHighlight(state, paperId, added.id);
  assert.equal(state.papers.find((p) => p.id === paperId).highlights.length, initialCount + 2);
});

test("Bi-directional [[wikilink]] and #tag graph extraction + layout", async () => {
  const { store, graph } = await loadModules();
  let state = store.createDefaultState();

  // Add a ghost wikilink to verify ghost node creation
  const p0 = state.papers[0];
  state = store.updatePaper(state, p0.id, {
    content: p0.content + "\n参见 [[FlashAttention]] #efficiency",
  });

  const kg = graph.buildKnowledgeGraph(state.papers);
  const paperNodes = kg.nodes.filter((n) => n.type === "paper");
  const tagNodes = kg.nodes.filter((n) => n.type === "tag");
  const ghostNodes = kg.nodes.filter((n) => n.type === "ghost");

  assert.equal(paperNodes.length, 2);
  assert.ok(tagNodes.some((n) => n.tag === "transformer"));
  assert.ok(tagNodes.some((n) => n.tag === "efficiency"));
  assert.ok(ghostNodes.some((n) => n.label === "FlashAttention"));

  // Mutual backlinks between the 2 demo papers
  assert.equal(kg.backlinks["paper_transformer_2017"].length, 1);
  assert.equal(kg.backlinks["paper_lora_2021"].length, 1);

  // Layout produces finite coordinates inside canvas
  const laidOut = graph.layoutGraph(kg, { width: 760, height: 440 });
  assert.equal(laidOut.nodes.length, kg.nodes.length);
  for (const n of laidOut.nodes) {
    assert.ok(Number.isFinite(n.x) && n.x >= 0 && n.x <= 760);
    assert.ok(Number.isFinite(n.y) && n.y >= 0 && n.y <= 440);
  }
});

test("Obsidian Markdown export includes YAML frontmatter, Paper Card, backlinks, and 3-color highlights", async () => {
  const { store, graph } = await loadModules();
  const state = store.createDefaultState();
  const kg = graph.buildKnowledgeGraph(state.papers);
  const paper = state.papers[0];

  const md = store.exportPaperToObsidianMarkdown(paper, kg.backlinks[paper.id]);
  assert.match(md, /^---\ntitle: "Attention Is All You Need"/);
  assert.match(md, /arxiv: "1706\.03762"/);
  assert.match(md, /## 论文卡片（Paper Card）/);
  assert.match(md, /## 反向链接（Backlinks）/);
  assert.match(md, /\[\[LoRA: Low-Rank Adaptation of Large Language Models\]\]/);
  assert.match(md, /### 核心论点（论点）/);
  assert.match(md, /### 方法创新（方法）/);
  assert.match(md, /### 局限待疑（局限）/);

  const allMd = store.exportWorkspaceToObsidianMarkdown(state, kg.backlinks);
  assert.match(allMd, /研笺 · PaperFolio 文献库导出/);
  assert.match(allMd, /论文数量：2/);
});

test("AES-256-GCM PBKDF2 encrypted backup roundtrip & wrong passphrase rejection", async () => {
  const { store } = await loadModules();
  let state = store.createDefaultState();
  state = store.updateSettings(state, { theme: "dark", palette: "moss", aiModel: "deepseek-chat" });

  // Plaintext JSON roundtrip
  const plainJson = store.exportBackupJson(state);
  const restoredPlain = store.importBackupJson(plainJson);
  assert.equal(restoredPlain.papers.length, state.papers.length);
  assert.equal(restoredPlain.settings.palette, "moss");

  // Encrypted AES-256-GCM roundtrip
  const encrypted = await store.encryptBackup(state, "studio-secret-2026");
  const envelope = JSON.parse(encrypted);
  assert.equal(envelope.format, "paper-folio-encrypted-v1");
  assert.equal(envelope.cipher, "AES-256-GCM");
  assert.equal(envelope.kdf.name, "PBKDF2");
  assert.equal(envelope.kdf.hash, "SHA-256");

  const decrypted = await store.decryptBackup(encrypted, "studio-secret-2026");
  assert.equal(decrypted.papers.length, 2);
  assert.equal(decrypted.papers[0].title, "Attention Is All You Need");
  assert.equal(decrypted.settings.aiModel, "deepseek-chat");

  // Wrong passphrase must fail
  await assert.rejects(
    () => store.decryptBackup(encrypted, "wrong-passphrase"),
    /解密失败/
  );
});

test("Lightweight PDF text extractor parses uncompressed streams and falls back gracefully", async () => {
  const { pdf } = await loadModules();

  const syntheticPdf = [
    "%PDF-1.4",
    "1 0 obj << /Type /Page >> endobj",
    "2 0 obj << /Length 98 >> stream",
    "BT",
    "/F1 12 Tf",
    "(Attention Is All You Need: Transformer Architecture Overview) Tj",
    "T*",
    "[(Self) -200 (Attention) -200 (Mechanism)] TJ",
    "ET",
    "endstream endobj",
    "%%EOF",
  ].join("\n");

  const okRes = await pdf.extractPdfText(new TextEncoder().encode(syntheticPdf), { fileName: "demo.pdf" });
  assert.equal(okRes.ok, true);
  assert.match(okRes.text, /Attention Is All You Need/);
  assert.match(okRes.text, /Self Attention Mechanism/);

  const binaryPdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Page >> endobj\n%%EOF");
  const fallbackRes = await pdf.extractPdfText(binaryPdf, { fileName: "scan.pdf" });
  assert.equal(fallbackRes.ok, false);
  assert.equal(fallbackRes.method, "fallback");
  assert.match(fallbackRes.text, /导入提示/);
});

test("Service Worker shellFiles completeness and manifest.webmanifest validity", () => {
  const swSource = fs.readFileSync(path.join(webDir, "sw.js"), "utf8");
  assert.match(swSource, /const SHELL_REVISION = "1\.0\.0-dev";/);

  const listMatch = swSource.match(/const shellFiles = \[([\s\S]*?)\];/);
  assert.ok(listMatch, "sw.js must define shellFiles array");
  const shellFiles = Array.from(listMatch[1].matchAll(/"([^"]+)"/g)).map((m) => m[1]);

  const diskFiles = fs.readdirSync(webDir).filter((f) => f !== "sw.js").sort();
  assert.deepEqual([...shellFiles].sort(), diskFiles, "Every web/ asset except sw.js must be cached by sw.js");

  const manifest = JSON.parse(fs.readFileSync(path.join(webDir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.short_name, "PaperFolio");
  assert.equal(manifest.display, "standalone");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    const iconPath = path.join(webDir, icon.src.replace(/^\.\//, ""));
    assert.ok(fs.existsSync(iconPath), `Manifest icon ${icon.src} must exist`);
  }
});

test("v2.0: reading status, 5-star rating, and Obsidian YAML export", async () => {
  const { store } = await loadModules();
  let state = store.createDefaultState();
  assert.equal(state.papers[0].status, "done");
  assert.equal(state.papers[0].rating, 5);

  state = store.updatePaper(state, state.papers[1].id, { status: "done", rating: 4 });
  assert.equal(state.papers[1].status, "done");
  assert.equal(state.papers[1].rating, 4);

  const md = store.exportPaperToObsidianMarkdown(state.papers[1], []);
  assert.match(md, /status: "done"/);
  assert.match(md, /rating: 4/);
});

test("v2.0: BibTeX citation generator and .bib parser roundtrip", async () => {
  const { store } = await loadModules();
  const state = store.createDefaultState();
  const bib = store.generateBibtex(state.papers[0]);
  assert.match(bib, /@inproceedings\{vaswani2017attention,/);
  assert.match(bib, /title = \{Attention Is All You Need\}/);
  assert.match(bib, /eprint = \{1706\.03762\}/);

  const allBib = store.generateAllBibtex(state.papers);
  const parsed = store.parseBibtex(allBib);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, "Attention Is All You Need");
  assert.equal(parsed[1].arxivId, "2106.09685");
});

test("v2.0: highlight-to-card fill, TOC heading extraction, and comparison matrix Markdown", async () => {
  const { store } = await loadModules();
  let state = store.createDefaultState();
  const paper = state.papers[0];

  const headings = store.extractHeadings(paper.content);
  assert.equal(headings.length, 4);
  assert.equal(headings[0].id, "sec-0");

  state = store.applyHighlightToCard(state, paper.id, "hl_demo_2");
  assert.match(state.papers[0].card.method, /Multi-Head/);

  const matrixMd = store.exportComparisonMatrixMarkdown(state.papers);
  assert.match(matrixMd, /跨论文横向对比矩阵/);
  assert.match(matrixMd, /\[\[Attention Is All You Need\]\]/);
  assert.match(matrixMd, /\[\[LoRA: Low-Rank Adaptation of Large Language Models\]\]/);
});

test("Security: plaintext export strips aiApiKey AND resets custom aiBaseUrl, encrypted preserves both", async () => {
  const { store } = await loadModules();
  let state = store.createDefaultState();
  state = store.updateSettings(state, {
    aiBaseUrl: "https://user:secret@internal-proxy.corp.local/v1",
    aiApiKey: "sk-live-secret-token-123456",
    aiModel: "custom-model",
  });

  const plainJson = store.exportBackupJson(state);
  const plainParsed = JSON.parse(plainJson);
  assert.equal(plainParsed.data.settings.aiApiKey, "", "Plaintext export must strip aiApiKey");
  assert.equal(
    plainParsed.data.settings.aiBaseUrl,
    "https://api.openai.com/v1",
    "Plaintext export must reset custom aiBaseUrl to default"
  );
  assert.equal(plainParsed.data.settings.aiModel, "custom-model");

  const encrypted = await store.encryptBackup(state, "strong-passphrase-2026");
  const decrypted = await store.decryptBackup(encrypted, "strong-passphrase-2026");
  assert.equal(decrypted.settings.aiApiKey, "sk-live-secret-token-123456");
  assert.equal(decrypted.settings.aiBaseUrl, "https://user:secret@internal-proxy.corp.local/v1");
});

test("Security: validateBackupPayload & importBackupJson reject malformed or corrupted backups", async () => {
  const { store } = await loadModules();

  assert.throws(() => store.importBackupJson("not-json"), /JSON 解析失败/);
  assert.throws(() => store.importBackupJson("null"), /无效/);
  assert.throws(() => store.importBackupJson("[]"), /无效/);
  assert.throws(
    () => store.importBackupJson(JSON.stringify({ format: "paper-folio-encrypted-v1", ciphertext: "abc" })),
    /加密备份/
  );
  assert.throws(
    () => store.importBackupJson(JSON.stringify({ format: "unknown-format-v9", data: { papers: [] } })),
    /不支持的备份格式/
  );
  assert.throws(
    () => store.importBackupJson(JSON.stringify({ format: "paper-folio-backup-v1", data: { papers: [] } })),
    /不包含有效的论文列表/
  );
  assert.throws(
    () => store.importBackupJson(JSON.stringify({ format: "paper-folio-backup-v1", data: { papers: [null] } })),
    /已损坏/
  );
  assert.throws(
    () => store.importBackupJson(JSON.stringify({ format: "paper-folio-backup-v1", data: { papers: [{ title: "   " }] } })),
    /缺少有效标题/
  );
  assert.throws(
    () =>
      store.importBackupJson(
        JSON.stringify({
          format: "paper-folio-backup-v1",
          data: { papers: [{ title: "Valid", highlights: [{ color: "amber" }] }] },
        })
      ),
    /高亮已损坏/
  );
  assert.throws(
    () =>
      store.importBackupJson(
        JSON.stringify({
          format: "paper-folio-backup-v1",
          data: { papers: [{ title: "Valid" }], settings: ["bad"] },
        })
      ),
    /settings/
  );
});

test("Security: crypto hardening (passphrase >= 8 on new encrypt, legacy decrypt compat, PBKDF2 bounds & salt/iv lengths)", async () => {
  const { store } = await loadModules();
  const state = store.createDefaultState();

  // New encrypt requires >= 8 chars
  await assert.rejects(() => store.encryptBackup(state, "1234567"), /至少需要 8 位/);

  // Legacy backup encrypted with a 4-char passphrase must still decrypt cleanly
  const subtle = globalThis.crypto.subtle;
  const legacyPass = "1234";
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const baseKey = await subtle.importKey("raw", new TextEncoder().encode(legacyPass), { name: "PBKDF2" }, false, ["deriveKey"]);
  const aesKey = await subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const plainBytes = new TextEncoder().encode(
    JSON.stringify({ format: "paper-folio-backup-v1", exportedAt: new Date().toISOString(), data: state })
  );
  const cipherBuf = await subtle.encrypt({ name: "AES-GCM", iv }, aesKey, plainBytes);
  const toB64 = (u8) => Buffer.from(u8).toString("base64");
  const legacyEnvelope = {
    format: "paper-folio-encrypted-v1",
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 210000 },
    cipher: "AES-256-GCM",
    salt: toB64(salt),
    iv: toB64(iv),
    ciphertext: toB64(new Uint8Array(cipherBuf)),
  };
  const decryptedLegacy = await store.decryptBackup(JSON.stringify(legacyEnvelope), legacyPass);
  assert.equal(decryptedLegacy.papers.length, 2);

  // PBKDF2 iterations bounds check (100000 <= iterations <= 600000)
  const lowIter = { ...legacyEnvelope, kdf: { ...legacyEnvelope.kdf, iterations: 1000 } };
  await assert.rejects(() => store.decryptBackup(JSON.stringify(lowIter), legacyPass), /迭代次数/);

  const highIter = { ...legacyEnvelope, kdf: { ...legacyEnvelope.kdf, iterations: 1000000 } };
  await assert.rejects(() => store.decryptBackup(JSON.stringify(highIter), legacyPass), /迭代次数/);

  // Invalid salt / iv lengths
  const badSalt = { ...legacyEnvelope, salt: toB64(new Uint8Array(8)) };
  await assert.rejects(() => store.decryptBackup(JSON.stringify(badSalt), legacyPass), /salt 长度无效/);

  const badIv = { ...legacyEnvelope, iv: toB64(new Uint8Array(8)) };
  await assert.rejects(() => store.decryptBackup(JSON.stringify(badIv), legacyPass), /iv 长度无效/);
});

test("Persistence: saveState returns { ok, rev }, handles QuotaExceededError, and detects cross-tab _rev conflict", async () => {
  const { store } = await loadModules();
  const backing = new Map();
  const mockStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
  };

  // Tab A and Tab B load initial state
  const stateA = store.loadState(mockStorage);
  const res1 = store.saveState(stateA, mockStorage);
  assert.equal(res1.ok, true);
  assert.equal(res1.rev, 1);
  assert.equal(stateA._rev, 1);

  // Tab B loads rev 1 and saves rev 2
  const stateB = store.loadState(mockStorage);
  assert.equal(stateB._rev, 1);
  const resB = store.saveState(store.updatePaper(stateB, stateB.papers[0].id, { title: "Tab B Title" }), mockStorage);
  assert.equal(resB.ok, true);
  assert.equal(resB.rev, 2);

  // Tab A (stale at rev 1) tries to save -> must detect conflict and NOT overwrite Tab B
  const conflictRes = store.saveState(stateA, mockStorage);
  assert.equal(conflictRes.ok, false);
  assert.equal(conflictRes.conflict, true);
  assert.equal(store.loadState(mockStorage).papers[0].title, "Tab B Title");

  // QuotaExceededError handling
  const quotaStorage = {
    getItem: () => null,
    setItem: () => {
      const err = new Error("Storage quota exceeded");
      err.name = "QuotaExceededError";
      throw err;
    },
  };
  const quotaRes = store.saveState(stateA, quotaStorage);
  assert.equal(quotaRes.ok, false);
  assert.equal(quotaRes.conflict, false);
  assert.equal(quotaRes.quotaExceeded, true);
  assert.match(quotaRes.error, /QuotaExceededError/);
});

test("PWA Service Worker: does not auto-skipWaiting on install and handles SKIP_WAITING message", () => {
  const swSource = fs.readFileSync(path.join(webDir, "sw.js"), "utf8");
  const installBlock = swSource.match(/addEventListener\("install",[\s\S]*?\}\);/);
  assert.ok(installBlock, "sw.js must have an install listener");
  assert.doesNotMatch(installBlock[0], /skipWaiting\(/, "sw.js must not auto-skipWaiting inside install");
  assert.match(swSource, /addEventListener\("message"/);
  assert.match(swSource, /SKIP_WAITING/);
});
