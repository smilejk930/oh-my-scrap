const TASK_ITEM_RE = /^(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*)$/;
const UNORDERED_ITEM_RE = /^[-*+]\s+(.*)$/;
const ORDERED_ITEM_RE = /^\d+[.)]\s+(.*)$/;
const HEADING_RE = /^(#{1,4})\s+(.*)$/;
const HR_RE = /^(?:[-*_]\s*){3,}$/;
const BLOCKQUOTE_RE = /^>\s?(.*)$/;
const FENCE_RE = /^```/;
const TABLE_SEP_CELL_RE = /^:?-{1,}:?$/;
const BR_SPLIT_RE = /(<br\s*\/?>)/gi;
const BR_EXACT_RE = /^<br\s*\/?>$/i;
const INLINE_TOKEN_RE =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^\s*\n](?:[^*\n]*[^\s*\n])?\*)/g;

const hasUnescapedPipe = (line) => {
  const text = String(line || "");
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === "|") {
      return true;
    }
  }

  return false;
};

/**
 * GFM 표 행을 셀 문자열 배열로 분리합니다.
 * 양 끝 `|` 유무와 이스케이프된 파이프(`\|`)를 모두 안전하게 처리합니다.
 */
export const splitTableCells = (line) => {
  const trimmed = String(line || "").trim();
  if (!trimmed) return [];

  const rawCells = [];
  let current = "";
  let escaped = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (escaped) {
      current += ch === "|" ? "|" : `\\${ch}`;
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === "|") {
      rawCells.push(current);
      current = "";
      continue;
    }
    current += ch;
  }

  if (escaped) {
    current += "\\";
  }
  rawCells.push(current);

  const hasLeadingPipe = trimmed.startsWith("|");
  let trailingBackslashes = 0;
  for (let i = trimmed.length - 2; i >= 0 && trimmed[i] === "\\"; i -= 1) {
    trailingBackslashes += 1;
  }
  const hasTrailingPipe = trimmed.endsWith("|") && trailingBackslashes % 2 === 0;

  if (hasLeadingPipe && rawCells.length > 0) {
    rawCells.shift();
  }
  if (hasTrailingPipe && rawCells.length > 0) {
    rawCells.pop();
  }

  return rawCells.map((cell) => cell.trim());
};

/**
 * GFM 표 구분선(`|---|---|`, `---|---`, `:---|:---:|---:`) 여부를 판별합니다.
 */
export const isTableSeparatorLine = (line) => {
  const trimmed = String(line || "").trim();
  if (!trimmed || !hasUnescapedPipe(trimmed)) return false;

  const cells = splitTableCells(trimmed);
  return cells.length > 0 && cells.every((cell) => TABLE_SEP_CELL_RE.test(cell));
};

/**
 * GFM 표 구분선에서 열별 텍스트 정렬(`left` | `center` | `right`)을 추출합니다.
 */
export const parseTableAlignments = (line) =>
  splitTableCells(line).map((cell) => {
    const trimmed = cell.trim();
    if (trimmed.startsWith(":") && trimmed.endsWith(":")) return "center";
    if (trimmed.endsWith(":")) return "right";
    return "left";
  });

const isTableRowCandidate = (line) => {
  const trimmed = String(line || "").trim();
  if (!trimmed) return false;
  if (FENCE_RE.test(trimmed) || HEADING_RE.test(trimmed) || BLOCKQUOTE_RE.test(trimmed)) {
    return false;
  }
  if (!hasUnescapedPipe(trimmed)) return false;

  const cells = splitTableCells(trimmed);
  return trimmed.startsWith("|") ? cells.length >= 1 : cells.length >= 2;
};

const MAX_LIST_DEPTH = 4;

const matchListItem = (line) => {
  const trimmed = line.trim();
  if (TASK_ITEM_RE.test(trimmed)) return null;
  const unordered = trimmed.match(UNORDERED_ITEM_RE);
  const match = unordered || trimmed.match(ORDERED_ITEM_RE);
  if (!match) return null;
  return {
    type: unordered ? "ul" : "ol",
    indent: line.match(/^\s*/)[0].replace(/\t/g, "    ").length,
    text: match[1].trim(),
  };
};

/** 이어지는 목록을 읽습니다. 앞 항목보다 2칸 이상 들여쓴 항목은 그 항목의 하위 목록(children)이 됩니다. */
const parseListBlock = (lines, start, depth = 1) => {
  const { type, indent: firstIndent } = matchListItem(lines[start]);
  const items = [];
  let indent = firstIndent;
  let i = start;
  while (i < lines.length) {
    const item = matchListItem(lines[i]);
    if (!item) break;
    if (items.length > 0 && item.indent >= indent + 2 && depth < MAX_LIST_DEPTH) {
      const nested = parseListBlock(lines, i, depth + 1);
      items[items.length - 1].children.push(nested.block);
      i = nested.next;
      continue;
    }
    if (item.type !== type || (depth > 1 && item.indent < indent)) break;
    indent = Math.min(indent, item.indent);
    items.push({ text: item.text, children: [] });
    i += 1;
  }
  return { block: { type, items }, next: i };
};

/**
 * Raw HTML을 허용하지 않는 안전한 순수 마크다운 블록 파서.
 * 양 끝 `|`가 생략된 GFM 표(`열1 | 열2` / `---|---`)와 정렬 구문을 함께 지원합니다.
 */
export const parseMarkdownBlocks = (markdown) => {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (FENCE_RE.test(trimmed)) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !FENCE_RE.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", text: codeLines.join("\n") });
      continue;
    }

    const headingMatch = trimmed.match(HEADING_RE);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: Math.min(4, Math.max(2, headingMatch[1].length + 1)),
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    if (HR_RE.test(trimmed) && !isTableRowCandidate(trimmed) && !isTableSeparatorLine(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    if (
      isTableRowCandidate(trimmed) &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const rawHeaders = splitTableCells(trimmed);
      const rawAlignments = parseTableAlignments(lines[i + 1]);
      i += 2;

      const rawRows = [];
      let maxRowCols = 0;
      while (i < lines.length) {
        const tLine = lines[i].trim();
        if (
          !tLine ||
          FENCE_RE.test(tLine) ||
          HEADING_RE.test(tLine) ||
          BLOCKQUOTE_RE.test(tLine) ||
          (HR_RE.test(tLine) && !hasUnescapedPipe(tLine)) ||
          isTableSeparatorLine(tLine) ||
          !isTableRowCandidate(tLine)
        ) {
          break;
        }
        const cells = splitTableCells(tLine);
        if (cells.length > maxRowCols) {
          maxRowCols = cells.length;
        }
        rawRows.push(cells);
        i += 1;
      }

      const colCount = Math.max(rawHeaders.length, rawAlignments.length, maxRowCols);
      const headers = Array.from({ length: colCount }, (_, idx) => rawHeaders[idx] ?? "");
      const alignments = Array.from(
        { length: colCount },
        (_, idx) => rawAlignments[idx] || "left"
      );
      const rows = rawRows.map((row) =>
        Array.from({ length: colCount }, (_, idx) => row[idx] ?? "")
      );

      blocks.push({ type: "table", headers, alignments, rows });
      continue;
    }

    if (TASK_ITEM_RE.test(trimmed)) {
      const items = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(TASK_ITEM_RE);
        if (!m) break;
        items.push({ lineIdx: i, checked: m[1].toLowerCase() === "x", text: m[2].trim() });
        i += 1;
      }
      blocks.push({ type: "checklist", items });
      continue;
    }

    if (matchListItem(raw)) {
      const { block, next } = parseListBlock(lines, i);
      blocks.push(block);
      i = next;
      continue;
    }

    if (BLOCKQUOTE_RE.test(trimmed)) {
      const quoteLines = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(BLOCKQUOTE_RE);
        if (!m) break;
        quoteLines.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: "quote", text: quoteLines.join(" ") });
      continue;
    }

    const paraLines = [];
    while (i < lines.length) {
      const tLine = lines[i].trim();
      if (
        !tLine ||
        FENCE_RE.test(tLine) ||
        HEADING_RE.test(tLine) ||
        (HR_RE.test(tLine) && !isTableRowCandidate(tLine) && !isTableSeparatorLine(tLine)) ||
        TASK_ITEM_RE.test(tLine) ||
        UNORDERED_ITEM_RE.test(tLine) ||
        ORDERED_ITEM_RE.test(tLine) ||
        BLOCKQUOTE_RE.test(tLine) ||
        (isTableRowCandidate(tLine) && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(tLine);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "p", text: paraLines.join(" "), lines: paraLines });
    } else {
      i += 1;
    }
  }

  return blocks;
};

/**
 * 마크다운 문자열에 표 블록이 포함되어 있는지 빠르게 판별합니다.
 */
export const hasMarkdownTable = (markdown) => {
  if (typeof markdown !== "string" || !markdown.includes("|") || !markdown.includes("-")) {
    return false;
  }
  return parseMarkdownBlocks(markdown).some((block) => block.type === "table");
};

/**
 * 인라인 마크다운(`code`, `**bold**`, `~~del~~`, `*em*`, `<br>`)을 토큰 배열로 분리합니다.
 */
export const tokenizeInlineMarkdown = (text) => {
  if (text === null || text === undefined) return [];
  const raw = String(text);
  if (!raw) return [];

  const tokens = [];
  const brSegments = raw.split(BR_SPLIT_RE);

  for (const segment of brSegments) {
    if (!segment) continue;
    if (BR_EXACT_RE.test(segment)) {
      tokens.push({ type: "br" });
      continue;
    }

    const inlineParts = segment.split(INLINE_TOKEN_RE);
    for (const part of inlineParts) {
      if (!part) continue;
      if (part.startsWith("`") && part.endsWith("`") && part.length >= 3) {
        tokens.push({ type: "code", text: part.slice(1, -1) });
      } else if (part.startsWith("**") && part.endsWith("**") && part.length >= 5) {
        tokens.push({ type: "strong", text: part.slice(2, -2) });
      } else if (part.startsWith("~~") && part.endsWith("~~") && part.length >= 5) {
        tokens.push({ type: "del", text: part.slice(2, -2) });
      } else if (part.startsWith("*") && part.endsWith("*") && part.length >= 3) {
        tokens.push({ type: "em", text: part.slice(1, -1) });
      } else {
        tokens.push({ type: "text", text: part });
      }
    }
  }

  return tokens;
};

const stripInlineToPlainText = (text) =>
  tokenizeInlineMarkdown(text)
    .map((tok) => (tok.type === "br" ? " " : tok.text || ""))
    .join("");

/**
 * 마크다운 문법(표 파이프, 구분선, 체크리스트, 인라인 서식 등)을 제거한 순수 평문 문자열을 반환합니다.
 */
export const stripMarkdownToPlainText = (markdown) => {
  if (typeof markdown !== "string" || !markdown.trim()) return "";

  const blocks = parseMarkdownBlocks(markdown);
  const parts = [];

  for (const block of blocks) {
    if (block.type === "hr") {
      continue;
    }

    if (block.type === "table") {
      const headerLine = block.headers
        .map((h) => stripInlineToPlainText(h).trim())
        .filter(Boolean)
        .join(" · ");
      if (headerLine) {
        parts.push(headerLine);
      }

      for (const row of block.rows) {
        const cells = row
          .map((cell) => stripInlineToPlainText(cell).trim())
          .filter(Boolean);
        if (cells.length > 0) {
          parts.push(cells.join(cells.length === 2 ? ": " : " · "));
        }
      }
      continue;
    }

    if (block.type === "checklist") {
      for (const item of block.items) {
        const text = stripInlineToPlainText(item.text).trim();
        if (text) parts.push(text);
      }
      continue;
    }

    if (block.type === "ul" || block.type === "ol") {
      const pushItems = (list) => {
        for (const item of list.items) {
          const text = stripInlineToPlainText(item.text).trim();
          if (text) parts.push(text);
          item.children.forEach(pushItems);
        }
      };
      pushItems(block);
      continue;
    }

    if (block.type === "code") {
      const codeText = String(block.text || "").trim();
      if (codeText) parts.push(codeText);
      continue;
    }

    const text = stripInlineToPlainText(block.text).trim();
    if (text) {
      parts.push(text);
    }
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
};

/**
 * 마크다운 블록(특히 GFM 표와 코드 펜스)이 중간에 깨지지 않도록 줄 경계 기준으로 안전하게 자릅니다.
 */
export const truncateMarkdownSafely = (markdown, maxLength) => {
  const text = String(markdown ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text || !Number.isFinite(maxLength) || maxLength <= 0) return "";
  if (text.length <= maxLength) return text;

  let candidate = text.slice(0, maxLength);
  const lastNewline = candidate.lastIndexOf("\n");
  if (lastNewline >= Math.floor(maxLength * 0.4)) {
    candidate = candidate.slice(0, lastNewline).trimEnd();
  }

  let lines = candidate.split("\n");

  let fenceCount = 0;
  let lastFenceIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (FENCE_RE.test(lines[i].trim())) {
      fenceCount += 1;
      lastFenceIdx = i;
    }
  }
  if (fenceCount % 2 === 1 && lastFenceIdx >= 0) {
    if (lines.slice(0, lastFenceIdx).some((l) => l.trim())) {
      lines = lines.slice(0, lastFenceIdx);
    }
  }

  while (lines.length > 0 && !lines[lines.length - 1].trim()) {
    lines.pop();
  }

  if (lines.length > 0 && isTableSeparatorLine(lines[lines.length - 1])) {
    lines.pop();
    if (lines.length > 0 && isTableRowCandidate(lines[lines.length - 1])) {
      lines.pop();
    }
  }

  while (lines.length > 0 && !lines[lines.length - 1].trim()) {
    lines.pop();
  }

  const result = lines.join("\n").trim();
  return result ? result.slice(0, maxLength) : text.slice(0, maxLength).trimEnd();
};
