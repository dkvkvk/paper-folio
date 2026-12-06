/**
 * Bi-directional [[wikilink]] and #tag extraction + deterministic
 * force-directed SVG graph layout for PaperFolio.
 */

export function normalizeTitleKey(title) {
  return String(title || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function extractWikilinks(text) {
  if (!text) return [];
  const seen = new Set();
  const links = [];
  const re = /\[\[([^[\]|#]+?)(?:\|[^[\]]+)?\]\]/g;
  let m;
  while ((m = re.exec(String(text))) !== null) {
    const target = m[1].trim();
    if (!target) continue;
    const key = normalizeTitleKey(target);
    if (!seen.has(key)) {
      seen.add(key);
      links.push(target);
    }
  }
  return links;
}

export function extractTags(text) {
  if (!text) return [];
  const seen = new Set();
  const tags = [];
  // Match #tag preceded by start-of-string or whitespace/punctuation (not inside URLs or markdown headings)
  const re = /(?:^|[\s,，;；(（[【])#([A-Za-z\u4E00-\u9FFF][\w\u4E00-\u9FFF-]{0,31})/gm;
  let m;
  while ((m = re.exec(String(text))) !== null) {
    const raw = m[1].trim();
    // Skip hex color lookalikes like #fff or #1a2b3c
    if (/^[0-9a-fA-F]{3,8}$/.test(raw)) continue;
    const tag = raw.toLowerCase();
    if (!seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }
  return tags;
}

export function collectPaperLinks(paper) {
  const card = paper.card || {};
  const hlNotes = (paper.highlights || []).map((h) => `${h.quote || ""} ${h.note || ""}`).join("\n");
  const combined = [
    paper.content || "",
    card.problem || "",
    card.method || "",
    card.experiments || "",
    card.limitations || "",
    hlNotes,
  ].join("\n");

  const wikilinks = extractWikilinks(combined);
  const inlineTags = extractTags(combined);
  const tagSet = new Set();
  for (const t of paper.tags || []) {
    const clean = String(t).replace(/^#/, "").trim().toLowerCase();
    if (clean) tagSet.add(clean);
  }
  for (const t of inlineTags) tagSet.add(t);

  return {
    wikilinks,
    tags: Array.from(tagSet),
  };
}

function truncateLabel(text, max = 20) {
  const s = String(text || "").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

export function buildKnowledgeGraph(papers) {
  const paperList = Array.isArray(papers) ? papers : [];
  const titleToPaper = new Map();
  const paperNodes = new Map();
  const tagNodes = new Map();
  const ghostNodes = new Map();
  const edgeMap = new Map();
  const backlinks = {};

  for (const p of paperList) {
    backlinks[p.id] = [];
    titleToPaper.set(normalizeTitleKey(p.title), p);
    // Also index short English/Chinese prefix before full-width parenthesis
    const shortTitle = String(p.title || "").split("（")[0].trim();
    if (shortTitle) titleToPaper.set(normalizeTitleKey(shortTitle), p);

    paperNodes.set(p.id, {
      id: p.id,
      type: "paper",
      paperId: p.id,
      label: p.title,
      shortLabel: truncateLabel(shortTitle || p.title, 22),
      highlightCount: (p.highlights || []).length,
      degree: 0,
    });
  }

  const addEdge = (source, target, kind) => {
    if (source === target) return;
    const key = kind === "wikilink"
      ? `w:${source}->${target}`
      : `t:${[source, target].sort().join("--")}`;
    if (edgeMap.has(key)) return;
    edgeMap.set(key, { id: key, source, target, kind });
  };

  for (const p of paperList) {
    const { wikilinks, tags } = collectPaperLinks(p);

    for (const targetTitle of wikilinks) {
      const matched = titleToPaper.get(normalizeTitleKey(targetTitle));
      if (matched) {
        if (matched.id !== p.id) {
          addEdge(p.id, matched.id, "wikilink");
          if (!backlinks[matched.id].some((b) => b.paperId === p.id)) {
            backlinks[matched.id].push({ paperId: p.id, title: p.title });
          }
        }
      } else {
        const ghostId = "ghost:" + normalizeTitleKey(targetTitle);
        if (!ghostNodes.has(ghostId)) {
          ghostNodes.set(ghostId, {
            id: ghostId,
            type: "ghost",
            paperId: null,
            label: targetTitle,
            shortLabel: truncateLabel(targetTitle, 20),
            degree: 0,
          });
        }
        addEdge(p.id, ghostId, "wikilink");
      }
    }

    for (const tag of tags) {
      const tagId = "tag:" + tag;
      if (!tagNodes.has(tagId)) {
        tagNodes.set(tagId, {
          id: tagId,
          type: "tag",
          tag,
          label: "#" + tag,
          shortLabel: "#" + truncateLabel(tag, 16),
          degree: 0,
        });
      }
      addEdge(p.id, tagId, "tag");
    }
  }

  const nodes = [
    ...paperNodes.values(),
    ...tagNodes.values(),
    ...ghostNodes.values(),
  ];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const edges = Array.from(edgeMap.values());

  for (const e of edges) {
    const a = nodeById.get(e.source);
    const b = nodeById.get(e.target);
    if (a) a.degree += 1;
    if (b) b.degree += 1;
  }

  const allTags = Array.from(tagNodes.values())
    .map((n) => ({ tag: n.tag, count: n.degree }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

  return { nodes, edges, backlinks, allTags };
}

export function layoutGraph(graph, { width = 760, height = 460 } = {}) {
  const nodes = (graph.nodes || []).map((n) => ({ ...n, x: 0, y: 0, vx: 0, vy: 0 }));
  const edges = (graph.edges || []).map((e) => ({ ...e }));
  const count = nodes.length;
  if (count === 0) return { nodes, edges, width, height };

  const cx = width / 2;
  const cy = height / 2;
  const rx = Math.min(width, height) * 0.34;
  const ry = Math.min(width, height) * 0.31;

  // Deterministic initial placement: papers inner ring, tags/ghosts outer ring
  const papers = nodes.filter((n) => n.type === "paper");
  const others = nodes.filter((n) => n.type !== "paper");

  papers.forEach((n, i) => {
    const angle = (i / Math.max(1, papers.length)) * Math.PI * 2 - Math.PI / 4;
    const rScale = papers.length === 1 ? 0 : 0.56;
    n.x = cx + Math.cos(angle) * rx * rScale;
    n.y = cy + Math.sin(angle) * ry * rScale;
  });

  others.forEach((n, i) => {
    const angle = (i / Math.max(1, others.length)) * Math.PI * 2 + 0.35;
    n.x = cx + Math.cos(angle) * rx * 1.12;
    n.y = cy + Math.sin(angle) * ry * 1.12;
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const iterations = 110;
  const repulsion = 6200;
  const springK = 0.045;
  const gravity = 0.018;
  const damping = 0.82;
  const padX = 68;
  const padY = 44;

  for (let iter = 0; iter < iterations; iter++) {
    // Repulsion between all pairs
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const a = nodes[i];
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const distSq = dx * dx + dy * dy + 16;
        const dist = Math.sqrt(distSq);
        const force = repulsion / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    // Spring attraction along edges
    for (const e of edges) {
      const a = byId.get(e.source);
      const b = byId.get(e.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const targetLen = e.kind === "wikilink" ? 155 : 112;
      const pull = (dist - targetLen) * springK;
      const fx = (dx / dist) * pull;
      const fy = (dy / dist) * pull;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    // Gravity toward center + velocity update + clamp
    for (const n of nodes) {
      n.vx = (n.vx + (cx - n.x) * gravity) * damping;
      n.vy = (n.vy + (cy - n.y) * gravity) * damping;
      n.x = Math.max(padX, Math.min(width - padX, n.x + n.vx));
      n.y = Math.max(padY, Math.min(height - padY, n.y + n.vy));
    }
  }

  return {
    nodes: nodes.map(({ vx, vy, ...rest }) => ({
      ...rest,
      x: Math.round(rest.x * 10) / 10,
      y: Math.round(rest.y * 10) / 10,
    })),
    edges,
    width,
    height,
  };
}
