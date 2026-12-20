const LABEL = "(?:Source|출처|出典|来源|S)";

// 캡처 그룹 1: 출처 번호, 2: 스크랩 ID
const CITATION_PATTERN = `\\[${LABEL}\\s*(\\d+)\\]|\\[ID:([A-Za-z0-9_-]{1,128})\\]`;
const GROUPED_RE = new RegExp(
  `\\[${LABEL}\\s*\\d+(?:\\s*[,、，;]\\s*(?:${LABEL}\\s*)?\\d+)+\\]`,
  "gi"
);

/**
 * `[Source 1, 3]`처럼 묶인 출처 표기를 `[Source 1][Source 3]`으로 나눕니다.
 */
export const expandGroupedCitations = (content) =>
  String(content || "").replace(GROUPED_RE, (group) =>
    group.match(/\d+/g).map((n) => `[Source ${n}]`).join("")
  );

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
