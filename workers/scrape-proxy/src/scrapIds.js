/**
 * AI 응답 본문에 섞인 내부 ID 표기를 정리합니다. 화면 쪽 같은 규칙은 `src/utils/citations.js`에 있습니다.
 */

const LABEL = "(?:Source|출처|出典|来源|S)";
const ID_TOKEN = "IDs?\\s*[:：]\\s*[A-Za-z0-9_-]{1,128}";

// `[ID:a]`, `[ID:a, b]`, `(ID: a; ID: b)`
const INLINE_ID_RE = new RegExp(
  `[ \\t]*[[(【]\\s*${ID_TOKEN}(?:\\s*[,，、;|]\\s*(?:IDs?\\s*[:：]\\s*)?[A-Za-z0-9_-]{1,128})*\\s*[\\])】]`,
  "gi"
);
const BARE_ID_RE = /[ \t]*(?:\(([A-Za-z0-9_-]{20,128})\)|\[([A-Za-z0-9_-]{20,128})\]|`([A-Za-z0-9_-]{20,128})`|(?<![A-Za-z0-9_/=-])([A-Za-z0-9_-]{20,128})(?![A-Za-z0-9_/=-]))/g;

// `[Source 1, 3]`, `[Source 1 | ID:a]`, `[Source 1, ID:a]`, `[ID:a, b]`
const CITATION_ITEM = `(?:${LABEL}\\s*\\d+|${ID_TOKEN})`;
const CITATION_GROUP_RE = new RegExp(
  `[ \\t]*[[(【]\\s*${CITATION_ITEM}(?:\\s*[,，、;|]\\s*(?:${CITATION_ITEM}|\\d{1,3}|[A-Za-z0-9_-]{20,128}))*\\s*[\\])】]`,
  "gi"
);

/** 20자는 Firestore 자동 ID 형식입니다. `(ID: admin)`처럼 스크랩 내용에 있던 표기와 구분합니다. */
const isInternalId = (id, knownIds) => knownIds.has(id) || /^[A-Za-z0-9]{20}$/.test(id);

const stripIdPrefix = (part) => part.replace(/^\s*IDs?\s*[:：]\s*/i, "").trim();
const unwrap = (marker) => marker.trim().slice(1, -1);

/**
 * 글에서 내부 ID 표기를 지우고, 지운 ID 목록을 함께 돌려줍니다. `knownIds`는 AI에게 넘긴 ID의 Set입니다.
 */
export const stripInlineScrapIds = (text, knownIds) => {
  const ids = [];
  const stripped = String(text || "")
    .replace(INLINE_ID_RE, (marker) => {
      const markerIds = unwrap(marker).split(/[,，、;|]/).map(stripIdPrefix).filter(Boolean);
      if (!markerIds.some((id) => isInternalId(id, knownIds))) return marker;
      ids.push(...markerIds);
      return "";
    })
    .replace(BARE_ID_RE, (match, ...groups) => {
      const id = groups.slice(0, 4).find(Boolean);
      if (!knownIds.has(id)) return match;
      ids.push(id);
      return "";
    });
  return { text: stripped.trim(), ids };
};

/**
 * 인사이트 본문의 출처 표기를 `[Source N]`으로 통일합니다. `orderedIds`에 없는 내부 ID는 지웁니다.
 */
export const normalizeSourceCitations = (content, orderedIds) => {
  const knownIds = new Set(orderedIds);
  const normalized = String(content || "").replace(CITATION_GROUP_RE, (marker) => {
    const numbers = [];
    let hasInternalId = false;
    for (const group of unwrap(marker).split(/[,，、;]/)) {
      const parts = group.split("|").map((part) => part.trim());
      const groupNumbers = [];
      const idNumbers = [];
      for (const part of parts) {
        const number = part.match(new RegExp(`^(?:${LABEL}\\s*)?(\\d{1,3})$`, "i"));
        if (number) {
          groupNumbers.push(Number(number[1]));
          continue;
        }
        const id = stripIdPrefix(part);
        if (!isInternalId(id, knownIds)) continue;
        hasInternalId = true;
        if (knownIds.has(id)) idNumbers.push(orderedIds.indexOf(id) + 1);
      }
      // `Source 1 | ID:a`는 같은 출처를 두 번 적은 것이므로 번호만 씁니다.
      numbers.push(...(groupNumbers.length > 0 ? groupNumbers : idNumbers));
    }
    const isBracket = marker.trim().startsWith("[");
    if (!hasInternalId && !(isBracket && numbers.length > 0)) return marker;
    const space = numbers.length > 0 ? marker.match(/^[ \t]*/)[0] : "";
    return space + [...new Set(numbers)].map((n) => `[Source ${n}]`).join("");
  });
  return stripInlineScrapIds(normalized, knownIds).text;
};
