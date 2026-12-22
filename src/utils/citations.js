const LABEL = "(?:Source|출처|出典|来源|S)";

// 캡처 그룹 1: 출처 번호, 2: 스크랩 ID
const CITATION_PATTERN = `\\[${LABEL}\\s*(\\d+)\\]|\\[ID:([A-Za-z0-9_-]{1,128})\\]`;
const ITEM = `(?:${LABEL}\\s*\\d+|IDs?\\s*[:：]\\s*[A-Za-z0-9_-]{1,128})`;
const GROUPED_RE = new RegExp(
  `[[(【]\\s*${ITEM}(?:\\s*[,、，;|]\\s*(?:${ITEM}|\\d{1,3}|[A-Za-z0-9_-]{20,128}))*\\s*[\\])】]`,
  "gi"
);
// Firestore 자동 ID 형식입니다. `(ID: admin)`처럼 스크랩 내용에 있던 표기와 구분합니다.
const SCRAP_ID_RE = /^[A-Za-z0-9]{20}$/;

/**
 * `[Source 1, 3]`, `[ID:a, b]`, `[Source 1 | ID:a]`처럼 묶이거나 변형된 출처 표기를
 * `[Source 1][Source 3]`, `[ID:a][ID:b]`, `[Source 1]`로 나눕니다.
 */
export const expandGroupedCitations = (content) =>
  String(content || "").replace(GROUPED_RE, (marker) => {
    const cites = [];
    let hasScrapId = false;
    for (const group of marker.slice(1, -1).split(/[,、，;]/)) {
      const numbers = [];
      const ids = [];
      for (const part of group.split("|")) {
        const number = part.trim().match(new RegExp(`^(?:${LABEL}\\s*)?(\\d{1,3})$`, "i"));
        if (number) {
          numbers.push(`[Source ${number[1]}]`);
          continue;
        }
        const id = part.replace(/^\s*IDs?\s*[:：]\s*/i, "").trim();
        if (!SCRAP_ID_RE.test(id)) continue;
        hasScrapId = true;
        ids.push(`[ID:${id}]`);
      }
      // `Source 1 | ID:a`는 같은 출처를 두 번 적은 것이므로 번호만 씁니다.
      cites.push(...(numbers.length > 0 ? numbers : ids));
    }
    const isBracket = marker.startsWith("[");
    return hasScrapId || (isBracket && cites.length > 0) ? cites.join("") : marker;
  });

/**
 * 본문의 출처 표기를 찾아 `replacer({ index, id, raw })` 결과로 바꿉니다.
 * `index`는 1부터 시작하는 출처 번호, `id`는 `[ID:...]` 표기의 스크랩 ID입니다.
 */
export const replaceCitations = (content, replacer) =>
  expandGroupedCitations(content).replace(
    new RegExp(CITATION_PATTERN, "gi"),
    (raw, num, id) => replacer({ index: num ? Number(num) : null, id: id || null, raw })
  );

/**
 * 텍스트를 일반 문자열과 출처 표기(`{ index, id }`) 조각으로 나눕니다.
 */
export const splitCitations = (text) => {
  const source = String(text || "");
  const parts = [];
  let last = 0;
  for (const match of source.matchAll(new RegExp(CITATION_PATTERN, "gi"))) {
    if (match.index > last) parts.push(source.slice(last, match.index));
    parts.push({ index: match[1] ? Number(match[1]) : null, id: match[2] || null });
    last = match.index + match[0].length;
  }
  if (last < source.length) parts.push(source.slice(last));
  return parts;
};

// `[ID:a, b]`, `(ID: a; ID: b)`처럼 AI 답변에 섞인 내부 스크랩 ID 묶음 표기
const INLINE_ID_GROUP_RE =
  /[ \t]*[[(]\s*IDs?\s*[:：]\s*[A-Za-z0-9_-]{1,128}(?:\s*[,，、;]\s*(?:IDs?\s*[:：]\s*)?[A-Za-z0-9_-]{1,128})*\s*[\])]/gi;

/**
 * 보관함 질문 답변에서 사용자에게 의미 없는 내부 스크랩 ID 표기를 지우고, 지운 ID 목록을 함께 돌려줍니다.
 */
export const stripInlineScrapIds = (content, knownIds) => {
  const ids = [];
  const text = String(content || "").replace(INLINE_ID_GROUP_RE, (marker) => {
    const body = marker.replace(/^[\s[(]+|[\])]\s*$/g, "");
    const markerIds = body
      .split(/[,，、;]/)
      .map((part) => part.replace(/^\s*IDs?\s*[:：]\s*/i, "").trim())
      .filter(Boolean);
    // `(ID: admin)`처럼 스크랩 내용에 있던 표기는 남깁니다. 20자는 Firestore 자동 ID 형식입니다.
    if (!markerIds.some((id) => knownIds.has(id) || /^[A-Za-z0-9]{20}$/.test(id))) return marker;
    ids.push(...markerIds);
    return "";
  });
  return { text: text.trim(), ids };
};
