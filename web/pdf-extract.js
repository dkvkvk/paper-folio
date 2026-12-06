/**
 * Lightweight pure-JS PDF text extractor for PaperFolio.
 * Supports uncompressed PDF text streams (BT...ET, Tj, TJ, ', ") and
 * FlateDecode streams via Web DecompressionStream when available.
 * Gracefully falls back for scanned, encrypted, or CMap-encoded binary PDFs.
 */

function bytesToLatin1(bytes) {
  let out = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

function decodePdfLiteralString(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (next === "\n") continue;
    else if (next === "\r") {
      if (raw[i + 1] === "\n") i++;
      continue;
    } else if (next >= "0" && next <= "7") {
      let oct = next;
      if (raw[i + 1] >= "0" && raw[i + 1] <= "7") oct += raw[++i];
      if (raw[i + 1] >= "0" && raw[i + 1] <= "7") oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw) {
  const hex = hexRaw.replace(/\s+/g, "");
  if (!hex) return "";
  const padded = hex.length % 2 === 1 ? hex + "0" : hex;
  const bytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let str = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      str += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return str;
  }
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) out += String.fromCharCode(b);
    else if (b === 10 || b === 13 || b === 9) out += " ";
  }
  return out;
}

function extractTextFromOperators(streamText) {
  const blocks = [];
  const btRegex = /BT([\s\S]*?)ET/g;
  let match;
  while ((match = btRegex.exec(streamText)) !== null) {
    const body = match[1];
    let blockOut = "";
    let i = 0;
    const len = body.length;

    const readLiteral = () => {
      let depth = 0;
      let buf = "";
      i++; // skip '('
      while (i < len) {
        const ch = body[i];
        if (ch === "\\") {
          buf += ch + (body[i + 1] || "");
          i += 2;
          continue;
        }
        if (ch === "(") {
          depth++;
          buf += ch;
        } else if (ch === ")") {
          if (depth === 0) {
            i++;
            break;
          }
          depth--;
          buf += ch;
        } else {
          buf += ch;
        }
        i++;
      }
      return decodePdfLiteralString(buf);
    };

    const readHex = () => {
      i++; // skip '<'
      const start = i;
      while (i < len && body[i] !== ">") i++;
      const hex = body.slice(start, i);
      if (body[i] === ">") i++;
      return decodePdfHexString(hex);
    };

    while (i < len) {
      const ch = body[i];
      if (ch === "(") {
        const str = readLiteral();
        const after = body.slice(i, i + 16).match(/^\s*(Tj|'|")/);
        if (after) {
          blockOut += str;
          if (after[1] === "'" || after[1] === '"') blockOut += "\n";
          i += after[0].length;
        }
      } else if (ch === "<" && body[i + 1] !== "<") {
        const str = readHex();
        const after = body.slice(i, i + 16).match(/^\s*(Tj|'|")/);
        if (after) {
          blockOut += str;
          i += after[0].length;
        }
      } else if (ch === "[") {
        i++;
        let arrText = "";
        while (i < len && body[i] !== "]") {
          if (body[i] === "(") {
            arrText += readLiteral();
          } else if (body[i] === "<" && body[i + 1] !== "<") {
            arrText += readHex();
          } else if (body[i] === "-" || (body[i] >= "0" && body[i] <= "9")) {
            const numMatch = body.slice(i).match(/^-?\d+(?:\.\d+)?/);
            if (numMatch) {
              const kern = parseFloat(numMatch[0]);
              if (kern < -140) arrText += " ";
              i += numMatch[0].length;
            } else {
              i++;
            }
          } else {
            i++;
          }
        }
        if (body[i] === "]") i++;
        const after = body.slice(i, i + 12).match(/^\s*TJ/);
        if (after) {
          blockOut += arrText;
          i += after[0].length;
        }
      } else if (ch === "T" && (body[i + 1] === "*" || body[i + 1] === "d" || body[i + 1] === "D")) {
        if (blockOut && !blockOut.endsWith("\n")) blockOut += "\n";
        i += 2;
      } else {
        i++;
      }
    }

    const cleaned = blockOut.replace(/[ \t]+\n/g, "\n").trim();
    if (cleaned) blocks.push(cleaned);
  }
  return blocks.join("\n\n");
}

async function tryInflate(bytes) {
  if (typeof DecompressionStream !== "function") return null;
  for (const format of ["deflate", "deflate-raw"]) {
    try {
      const ds = new DecompressionStream(format);
      const stream = new Blob([bytes]).stream().pipeThrough(ds);
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      // try next format
    }
  }
  return null;
}

function sanitizeExtractedText(text) {
  const cleaned = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[^\x09\x0A\x20-\x7E\u4E00-\u9FFF\u3000-\u303F\uFF00-\uFFEF]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Compute readable character ratio to guard against binary/font-glyph garbage
  const readable = (cleaned.match(/[A-Za-z0-9\u4E00-\u9FFF]/g) || []).length;
  const ratio = cleaned.length > 0 ? readable / cleaned.length : 0;
  return { cleaned, readable, ratio };
}

export async function extractPdfText(input, { fileName = "document.pdf" } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const raw = bytesToLatin1(bytes);

  const isPdf = raw.startsWith("%PDF-") || raw.slice(0, 1024).includes("%PDF-");
  const pageMatches = raw.match(/\/Type\s*\/Page\b/g);
  const pages = pageMatches ? pageMatches.length : 1;

  if (!isPdf) {
    return {
      ok: false,
      text: `# ${fileName.replace(/\.pdf$/i, "")}\n\n> 该文件未检测到标准 PDF 文件头，请确认文件格式或直接粘贴论文正文。`,
      pages: 0,
      method: "fallback",
      warning: "未检测到有效 PDF 文件头。",
    };
  }

  const collected = [];
  let usedFlate = false;

  // Locate stream ... endstream sections
  const streamRegex = /<<([\s\S]{0,600}?)>>\s*stream\r?\n([\s\S]*?)endstream/g;
  let match;
  while ((match = streamRegex.exec(raw)) !== null) {
    const dict = match[1];
    const streamBody = match[2];
    const isFlate = /\/Filter\s*(\[\s*)?\/FlateDecode/.test(dict);
    let decodedText = "";

    if (isFlate) {
      const streamBytes = new Uint8Array(streamBody.length);
      for (let i = 0; i < streamBody.length; i++) {
        streamBytes[i] = streamBody.charCodeAt(i) & 0xff;
      }
      const inflated = await tryInflate(streamBytes);
      if (inflated) {
        usedFlate = true;
        decodedText = bytesToLatin1(inflated);
      }
    } else {
      decodedText = streamBody;
    }

    if (decodedText && decodedText.includes("BT") && decodedText.includes("ET")) {
      const part = extractTextFromOperators(decodedText);
      if (part) collected.push(part);
    }
  }

  // Fallback scan for direct BT...ET blocks outside stream wrappers
  if (collected.length === 0 && raw.includes("BT") && raw.includes("ET")) {
    const direct = extractTextFromOperators(raw);
    if (direct) collected.push(direct);
  }

  const { cleaned, readable, ratio } = sanitizeExtractedText(collected.join("\n\n"));

  if (readable >= 20 && ratio >= 0.35) {
    return {
      ok: true,
      text: cleaned,
      pages,
      method: usedFlate ? "flate-stream" : "raw-stream",
      warning: "",
    };
  }

  const baseTitle = fileName.replace(/\.pdf$/i, "");
  return {
    ok: false,
    text: [
      `## 导入提示（${fileName}）`,
      "",
      `已创建论文条目（检测到约 ${pages} 页），但该 PDF 可能为扫描件、加密文档或采用自定义字体编码，纯前端离线解析无法可靠还原全文。`,
      "",
      "### 建议工作流",
      "1. 点击上方「编辑原文」，将论文摘要或核心段落粘贴至此处；",
      "2. 使用 `[[论文标题]]` 建立双链，使用 `#标签` 归类主题；",
      "3. 选中关键句子进行三色高亮，并在右侧填写「论文卡片」。",
    ].join("\n"),
    pages,
    method: "fallback",
    warning: "该 PDF 使用了扫描图像或复杂字体编码，已自动生成可编辑的精读占位模板。",
  };
}
