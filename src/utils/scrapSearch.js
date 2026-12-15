import { stripMarkdownToPlainText } from "./markdown.js";

const WHITESPACE_OR_ZW_GLOBAL_RE = /[\s\u200B-\u200D\uFEFF]+/g;
const WHITESPACE_OR_ZW_CHAR_RE = /[\s\u200B-\u200D\uFEFF]/;

const JOINER_SEPARATOR_GLOBAL_RE =
  /[\s\u200B-\u200D\uFEFF\-‐‑‒–—―_./·•・,:'"’‘`~|()[\]{}<>!?、。「」『』【】《》]+/g;
const JOINER_SEPARATOR_CHAR_RE =
  /[\s\u200B-\u200D\uFEFF\-‐‑‒–—―_./·•・,:'"’‘`~|()[\]{}<>!?、。「」『』【】《》]/;

const COMBINING_MARK_RE = /\p{M}/u;

const HANGUL_CHOSUNG_LIST = [
  "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ",
  "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];
const HANGUL_CHOSUNG_SET = new Set(HANGUL_CHOSUNG_LIST);

const FIELD_WEIGHTS = {
  title: 100,
  tags: 85,
  originalTitle: 75,
  userNote: 60,
  fullSummary: 35,
  url: 30,
};

const PHRASE_BONUS = {
  title: 150,
  tags: 120,
  originalTitle: 120,
  userNote: 90,
  fullSummary: 70,
  url: 70,
};

const TIER_MULTIPLIER = {
  3: 1.0,
  2: 0.95,
  1: 0.85,
};

const MAX_HIGHLIGHT_HITS_PER_TERM = 20;

/**
 * 검색 비교용 텍스트 정규화:
 * - NFKC 정규화 + 소문자 변환 (전각/반각, macOS NFD 한글 자모 결합, 대소문자 통일)
 * - 라틴 문자 계열 발음 구별 기호(diacritics)만 제거 (한글 음절, 일본어 탁점/반탁점은 보존)
 * - 일본어 가타카나를 히라가나로 통일
 */
export const normalizeSearchText = (str) => {
  if (typeof str !== "string" || !str) return "";

  let out = str.normalize("NFKC").toLowerCase();

  out = out
    .replace(/[a-z\u00c0-\u024f\u1e00-\u1eff]/g, (ch) =>
      ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    )
    .replace(/([a-z])[\u0300-\u036f]+/g, "$1");

  let converted = "";
  for (let i = 0; i < out.length; i += 1) {
    const code = out.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      converted += String.fromCharCode(code - 0x60);
    } else if (code >= 0x1100 && code <= 0x1112) {
      converted += HANGUL_CHOSUNG_LIST[code - 0x1100];
    } else {
      converted += out[i];
    }
  }

  return converted;
};

/**
 * 모든 공백 및 제로 너비 문자 제거
 */
export const toCompactText = (norm) => {
  if (typeof norm !== "string" || !norm) return "";
  return norm.replace(WHITESPACE_OR_ZW_GLOBAL_RE, "");
};

/**
 * 공백, 제로 너비 문자 및 흔한 단어 연결 구분자(-, _, ., / 등) 제거
 * (+, #, &, @, $, % 등은 C++, C#, R&D 구분을 위해 보존)
 */
export const toLooseText = (norm) => {
  if (typeof norm !== "string" || !norm) return "";
  return norm.replace(JOINER_SEPARATOR_GLOBAL_RE, "");
};

/**
 * URL에서 프로토콜(http/https) 및 선행 www.를 제외한 검색 친화적 문자열 생성
 */
export const getSearchableUrlText = (rawUrl) => {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./i, "");
    const rawPathAndQuery = `${parsed.pathname}${parsed.search}`;
    let decodedPathAndQuery = rawPathAndQuery;
    try {
      decodedPathAndQuery = decodeURIComponent(rawPathAndQuery);
    } catch {
      // 잘못된 퍼센트 인코딩은 원문 유지
    }
    return `${host}${decodedPathAndQuery}`.replace(/\/+$/, "");
  } catch {
    return trimmed.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  }
};

const getHangulChosung = (ch) => {
  if (!ch) return "";
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return "";
  return HANGUL_CHOSUNG_LIST[Math.floor((code - 0xac00) / 588)];
};

const hasHangulChosung = (str) => {
  for (let i = 0; i < str.length; i += 1) {
    if (HANGUL_CHOSUNG_SET.has(str[i])) return true;
  }
  return false;
};

/**
 * 한글 초성(단독 또는 음절 혼합) 부분 문자열 탐색
 * 예: "ㄹㄹㅌ", "로렌ㅌ", "ㄹㄹ탄" → "로렌탄" / "로렌 탄" 매칭
 */
export const findChosungMatchIndex = (haystack, needle, startIndex = 0) => {
  if (!haystack || !needle || needle.length > haystack.length) return -1;
  const maxStart = haystack.length - needle.length;
  for (let i = Math.max(0, startIndex); i <= maxStart; i += 1) {
    let matched = true;
    for (let j = 0; j < needle.length; j += 1) {
      const nChar = needle[j];
      const hChar = haystack[i + j];
      if (nChar === hChar) continue;
      if (HANGUL_CHOSUNG_SET.has(nChar) && getHangulChosung(hChar) === nChar) {
        continue;
      }
      matched = false;
      break;
    }
    if (matched) return i;
  }
  return -1;
};

const buildTerm = (rawText, { isPhrase = false, isTagPrefixed = false } = {}) => {
  const norm = normalizeSearchText(rawText).replace(WHITESPACE_OR_ZW_GLOBAL_RE, " ").trim();
  const compact = toCompactText(norm);
  const loose = toLooseText(norm);
  if (!compact || !loose) return null;

  const useLoose = loose.length >= 2 || (loose.length === 1 && loose === compact);
  return {
    raw: rawText.trim(),
    norm,
    compact,
    loose,
    useLoose,
    hasChosung: hasHangulChosung(compact),
    isPhrase,
    isTagPrefixed,
  };
};

const tokenizeQuerySegments = (input) => {
  const tokens = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    while (i < len && WHITESPACE_OR_ZW_CHAR_RE.test(input[i])) {
      i += 1;
    }
    if (i >= len) break;

    let isExcluded = false;
    if (input[i] === "-" && i + 1 < len && !WHITESPACE_OR_ZW_CHAR_RE.test(input[i + 1])) {
      isExcluded = true;
      i += 1;
    }

    if (i < len && input[i] === '"') {
      const closeIdx = input.indexOf('"', i + 1);
      if (closeIdx !== -1) {
        const inner = input.slice(i + 1, closeIdx);
        tokens.push({
          text: inner,
          isExcluded,
          isPhrase: true,
          isTagPrefixed: false,
        });
        i = closeIdx + 1;
        continue;
      }
    }

    const start = i;
    while (i < len && !WHITESPACE_OR_ZW_CHAR_RE.test(input[i])) {
      i += 1;
    }
    let word = input.slice(start, i);

    let isTagPrefixed = false;
    if (word.startsWith("#") && word.length > 1) {
      isTagPrefixed = true;
      word = word.slice(1);
    }

    tokens.push({
      text: word,
      isExcluded,
      isPhrase: false,
      isTagPrefixed,
    });
  }

  return tokens;
};

/**
 * 검색 입력 문자열을 구조화된 쿼리 객체로 파싱합니다.
 * 비어 있거나 불완전한 구문("-", "#")만 있는 경우 null을 반환합니다.
 */
export const parseSearchQuery = (rawQuery) => {
  if (typeof rawQuery !== "string") return null;
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;

  let queryForParsing = trimmed;
  if (!/\s/.test(trimmed) && /^https?:\/\//i.test(trimmed)) {
    queryForParsing = getSearchableUrlText(trimmed);
  }

  const rawTokens = tokenizeQuerySegments(queryForParsing);
  const textTerms = [];
  const tagTerms = [];
  const negativeTerms = [];

  for (const tok of rawTokens) {
    if (!tok.text || tok.text === "-" || tok.text === "#") continue;

    const term = buildTerm(tok.text, {
      isPhrase: tok.isPhrase,
      isTagPrefixed: tok.isTagPrefixed,
    });
    if (!term) continue;

    if (tok.isExcluded) {
      negativeTerms.push(term);
    } else if (tok.isTagPrefixed) {
      tagTerms.push(term);
    } else {
      textTerms.push(term);
    }
  }

  let fullPhraseTerm = null;
  if (textTerms.length >= 2 && textTerms.every((t) => !t.isPhrase)) {
    fullPhraseTerm = buildTerm(
      textTerms.map((t) => t.raw).join(" "),
      { isPhrase: true, isTagPrefixed: false }
    );
  }

  const isActive = Boolean(textTerms.length || tagTerms.length || negativeTerms.length);
  if (!isActive) return null;

  return {
    raw: trimmed,
    textTerms,
    tagTerms,
    negativeTerms,
    fullPhraseTerm,
    isActive,
  };
};

const getPlainUserNote = (rawNote) => {
  if (typeof rawNote !== "string" || !rawNote.trim()) return "";
  return stripMarkdownToPlainText(rawNote) || rawNote;
};

const buildFieldIndex = (rawText) => {
  const norm = normalizeSearchText(typeof rawText === "string" ? rawText : "");
  return {
    collapsed: norm.replace(WHITESPACE_OR_ZW_GLOBAL_RE, " ").trim(),
    compact: toCompactText(norm),
    loose: toLooseText(norm),
  };
};

/**
 * 스크랩 문서 1건에 대해 정규화된 검색 인덱스를 생성합니다.
 */
export const buildScrapSearchEntry = (scrap) => {
  const rawTags = Array.isArray(scrap?.tags) ? scrap.tags : [];
  const tags = rawTags
    .map((t) => (typeof t === "string" ? t.trim() : ""))
    .filter(Boolean)
    .map((raw) => ({
      raw,
      ...buildFieldIndex(raw),
    }));

  return {
    title: buildFieldIndex(scrap?.title),
    originalTitle: buildFieldIndex(scrap?.originalTitle),
    tags,
    userNote: buildFieldIndex(getPlainUserNote(scrap?.userNote)),
    fullSummary: buildFieldIndex(scrap?.fullSummary),
    url: buildFieldIndex(getSearchableUrlText(scrap?.url)),
  };
};

const matchTermInField = (term, field, { isMultiToken = false } = {}) => {
  if (!field || !field.compact) return 0;

  if (term.hasChosung) {
    if (field.compact.includes(term.compact)) return 3;
    if (findChosungMatchIndex(field.compact, term.compact) !== -1) return 2;
    if (
      term.useLoose &&
      term.loose !== term.compact &&
      findChosungMatchIndex(field.loose, term.loose) !== -1
    ) {
      return 1;
    }
    return 0;
  }

  if (isMultiToken && !term.isPhrase && term.compact.length === 1 && /^[a-z0-9]$/.test(term.compact)) {
    const boundaryRe = new RegExp(`(?:^|[^a-z0-9])${term.compact}`);
    return boundaryRe.test(field.collapsed) ? 2 : 0;
  }

  if (term.norm && field.collapsed.includes(term.norm)) return 3;
  if (field.compact.includes(term.compact)) return 2;
  if (term.useLoose && field.loose.includes(term.loose)) return 1;
  return 0;
};

const matchTermInTags = (term, tagEntries, options) => {
  let bestTier = 0;
  for (const tagEntry of tagEntries) {
    const tier = matchTermInField(term, tagEntry, options);
    if (tier > bestTier) bestTier = tier;
    if (bestTier === 3) break;
  }
  return bestTier;
};

const getBestTermScoreAcrossFields = (term, entry, isMultiToken) => {
  const opts = { isMultiToken };
  let bestScore = 0;

  const checkField = (fieldName, fieldIndex) => {
    const tier = matchTermInField(term, fieldIndex, opts);
    if (tier > 0) {
      const score = FIELD_WEIGHTS[fieldName] * TIER_MULTIPLIER[tier];
      if (score > bestScore) bestScore = score;
    }
  };

  checkField("title", entry.title);
  checkField("originalTitle", entry.originalTitle);
  checkField("userNote", entry.userNote);
  checkField("fullSummary", entry.fullSummary);
  checkField("url", entry.url);

  const tagTier = matchTermInTags(term, entry.tags, opts);
  if (tagTier > 0) {
    const score = FIELD_WEIGHTS.tags * TIER_MULTIPLIER[tagTier];
    if (score > bestScore) bestScore = score;
  }

  return bestScore;
};

const checkFullPhraseAcrossFields = (phraseTerm, entry) => {
  let bestBonus = 0;

  const checkField = (fieldName, fieldIndex) => {
    const tier = matchTermInField(phraseTerm, fieldIndex, { isMultiToken: false });
    if (tier > 0) {
      const bonus = PHRASE_BONUS[fieldName] * TIER_MULTIPLIER[tier];
      if (bonus > bestBonus) bestBonus = bonus;
    }
  };

  checkField("title", entry.title);
  checkField("originalTitle", entry.originalTitle);
  checkField("userNote", entry.userNote);
  checkField("fullSummary", entry.fullSummary);
  checkField("url", entry.url);

  const tagTier = matchTermInTags(phraseTerm, entry.tags, { isMultiToken: false });
  if (tagTier > 0) {
    const bonus = PHRASE_BONUS.tags * TIER_MULTIPLIER[tagTier];
    if (bonus > bestBonus) bestBonus = bonus;
  }

  return bestBonus;
};

/**
 * 사전 인덱싱된 스크랩 항목이 파싱된 검색 쿼리에 일치하는지 평가하고 관련성 점수를 반환합니다.
 * 일치하지 않으면 null을 반환합니다.
 */
export const matchScrapSearch = (entry, parsedQuery) => {
  if (!parsedQuery) return { score: 0 };

  // 1. 제외어(-term / -#"tag") 검사
  for (const negTerm of parsedQuery.negativeTerms) {
    if (negTerm.isTagPrefixed) {
      if (matchTermInTags(negTerm, entry.tags, { isMultiToken: false }) > 0) {
        return null;
      }
      const hashTerm = buildTerm(`#${negTerm.raw}`);
      if (
        hashTerm &&
        (matchTermInField(hashTerm, entry.title) > 0 ||
          matchTermInField(hashTerm, entry.originalTitle) > 0 ||
          matchTermInField(hashTerm, entry.userNote) > 0 ||
          matchTermInField(hashTerm, entry.fullSummary) > 0)
      ) {
        return null;
      }
    } else {
      if (
        matchTermInField(negTerm, entry.title) > 0 ||
        matchTermInField(negTerm, entry.originalTitle) > 0 ||
        matchTermInTags(negTerm, entry.tags, { isMultiToken: false }) > 0 ||
        matchTermInField(negTerm, entry.userNote) > 0 ||
        matchTermInField(negTerm, entry.fullSummary) > 0 ||
        matchTermInField(negTerm, entry.url) > 0
      ) {
        return null;
      }
    }
  }

  let totalScore = 0;

  // 2. #태그 접두 검색어 검사
  for (const tagTerm of parsedQuery.tagTerms) {
    let bestTagScore = 0;
    for (const tagEntry of entry.tags) {
      const tier = matchTermInField(tagTerm, tagEntry, { isMultiToken: false });
      if (tier > 0) {
        const isExact = tagEntry.compact === tagTerm.compact;
        const candidateScore = isExact ? 110 : 85 * TIER_MULTIPLIER[tier];
        if (candidateScore > bestTagScore) bestTagScore = candidateScore;
      }
    }

    if (bestTagScore === 0) {
      const hashTerm = buildTerm(`#${tagTerm.raw}`);
      if (hashTerm) {
        const textTier = Math.max(
          matchTermInField(hashTerm, entry.title),
          matchTermInField(hashTerm, entry.originalTitle),
          matchTermInField(hashTerm, entry.userNote),
          matchTermInField(hashTerm, entry.fullSummary)
        );
        if (textTier > 0) {
          bestTagScore = 70 * TIER_MULTIPLIER[textTier];
        }
      }
    }

    if (bestTagScore === 0) return null;
    totalScore += bestTagScore;
  }

  // 3. 일반/구문 검색어 검사
  const { textTerms, fullPhraseTerm } = parsedQuery;
  if (textTerms.length > 0) {
    const phraseBonus = fullPhraseTerm ? checkFullPhraseAcrossFields(fullPhraseTerm, entry) : 0;
    const isMultiToken = textTerms.length > 1;
    let termsScore = 0;

    if (phraseBonus > 0) {
      totalScore += phraseBonus;
      for (const term of textTerms) {
        termsScore += getBestTermScoreAcrossFields(term, entry, isMultiToken);
      }
      totalScore += termsScore;
    } else {
      for (const term of textTerms) {
        const termScore = getBestTermScoreAcrossFields(term, entry, isMultiToken);
        if (termScore === 0) return null;
        termsScore += termScore;
      }
      totalScore += termsScore;
    }
  }

  return { score: totalScore };
};

const isHangulTrailingJamo = (code) =>
  (code >= 0x1160 && code <= 0x11ff) || (code >= 0xd7b0 && code <= 0xd7ff);

/**
 * 원문 문자열을 정규화된 compact/loose 인덱스 ↔ 원문 UTF-16 [start, end] 범위 맵으로 변환합니다.
 * 이모지 서로게이트 페어나 NFKC 확장 문자(ﬁ → fi)에서도 인덱스가 어긋나지 않습니다.
 */
const buildNormalizedMap = (text) => {
  const compactChars = [];
  const compactSpans = [];
  const looseChars = [];
  const looseSpans = [];

  let i = 0;
  const len = text.length;

  while (i < len) {
    const cp = text.codePointAt(i);
    let clusterEnd = i + (cp > 0xffff ? 2 : 1);

    while (clusterEnd < len) {
      const nextCp = text.codePointAt(clusterEnd);
      const nextStep = nextCp > 0xffff ? 2 : 1;
      const nextStr = text.slice(clusterEnd, clusterEnd + nextStep);
      if (COMBINING_MARK_RE.test(nextStr) || isHangulTrailingJamo(nextCp)) {
        clusterEnd += nextStep;
      } else {
        break;
      }
    }

    const cluster = text.slice(i, clusterEnd);
    const norm = normalizeSearchText(cluster);

    for (let k = 0; k < norm.length; k += 1) {
      const ch = norm[k];
      if (!WHITESPACE_OR_ZW_CHAR_RE.test(ch)) {
        compactChars.push(ch);
        compactSpans.push([i, clusterEnd]);
      }
      if (!JOINER_SEPARATOR_CHAR_RE.test(ch)) {
        looseChars.push(ch);
        looseSpans.push([i, clusterEnd]);
      }
    }

    i = clusterEnd;
  }

  return {
    compact: compactChars.join(""),
    compactSpans,
    loose: looseChars.join(""),
    looseSpans,
  };
};

const isValidSingleAsciiBoundary = (text, origStart, term, isMultiToken) => {
  if (
    !isMultiToken ||
    term.isPhrase ||
    term.compact.length !== 1 ||
    !/^[a-z0-9]$/.test(term.compact)
  ) {
    return true;
  }
  if (origStart <= 0) return true;
  const prevNorm = normalizeSearchText(text[origStart - 1]);
  return !/[a-z0-9]/.test(prevNorm);
};

const collectTermMatches = (text, haystack, spans, needle, term, isMultiToken, ranges) => {
  if (!haystack || !needle || needle.length > haystack.length) return false;

  let searchFrom = 0;
  let hits = 0;
  let foundAny = false;

  while (searchFrom <= haystack.length - needle.length && hits < MAX_HIGHLIGHT_HITS_PER_TERM) {
    const idx = term.hasChosung
      ? findChosungMatchIndex(haystack, needle, searchFrom)
      : haystack.indexOf(needle, searchFrom);

    if (idx === -1) break;

    const origStart = spans[idx][0];
    const origEnd = spans[idx + needle.length - 1][1];

    if (isValidSingleAsciiBoundary(text, origStart, term, isMultiToken)) {
      ranges.push([origStart, origEnd]);
      foundAny = true;
      hits += 1;
    }

    searchFrom = idx + Math.max(1, needle.length);
  }

  return foundAny;
};

/**
 * 원문 문자열에서 파싱된 검색 쿼리와 일치하는 [start, end] UTF-16 범위 목록을 반환합니다.
 */
export const findHighlightRanges = (text, parsedQuery, { isTagField = false } = {}) => {
  if (typeof text !== "string" || !text || !parsedQuery) return [];

  const map = buildNormalizedMap(text);
  if (!map.compact && !map.loose) return [];

  const termsToHighlight = isTagField
    ? [...parsedQuery.tagTerms, parsedQuery.fullPhraseTerm, ...parsedQuery.textTerms].filter(Boolean)
    : [
        parsedQuery.fullPhraseTerm,
        ...parsedQuery.textTerms,
        ...parsedQuery.tagTerms.map((t) => buildTerm(`#${t.raw}`, { isTagPrefixed: true })),
      ].filter(Boolean);

  if (termsToHighlight.length === 0) return [];

  const isMultiToken = parsedQuery.textTerms.length > 1;
  const ranges = [];

  for (const term of termsToHighlight) {
    const matchedCompact = collectTermMatches(
      text,
      map.compact,
      map.compactSpans,
      term.compact,
      term,
      isMultiToken,
      ranges
    );
    if (!matchedCompact && term.useLoose && term.loose !== term.compact) {
      collectTermMatches(
        text,
        map.loose,
        map.looseSpans,
        term.loose,
        term,
        isMultiToken,
        ranges
      );
    }
  }

  if (ranges.length === 0) return [];

  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [ranges[0]];

  for (let i = 1; i < ranges.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }

  return merged;
};

/**
 * 하이라이트 렌더링을 위해 텍스트를 { text, match } 세그먼트 배열로 분할합니다.
 */
export const splitHighlightSegments = (text, parsedQuery, options = {}) => {
  if (typeof text !== "string" || !text) return [];
  const ranges = findHighlightRanges(text, parsedQuery, options);
  if (ranges.length === 0) {
    return [{ text, match: false }];
  }

  const segments = [];
  let cursor = 0;

  for (const [start, end] of ranges) {
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), match: false });
    }
    if (end > start) {
      segments.push({ text: text.slice(start, end), match: true });
    }
    cursor = end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), match: false });
  }

  return segments;
};

/**
 * 주어진 단일 텍스트에서 검색 쿼리 일치 여부를 반환합니다.
 */
export const hasSearchMatchInText = (text, parsedQuery, options = {}) =>
  findHighlightRanges(text, parsedQuery, options).length > 0;

const adjustSliceStart = (str, index) => {
  if (index <= 0 || index >= str.length) return index;
  const code = str.charCodeAt(index);
  if (code >= 0xdc00 && code <= 0xdfff) {
    return Math.max(0, index - 1);
  }
  return index;
};

const adjustSliceEnd = (str, index) => {
  if (index <= 0 || index >= str.length) return index;
  const code = str.charCodeAt(index - 1);
  if (code >= 0xd800 && code <= 0xdbff) {
    return Math.min(str.length, index + 1);
  }
  return index;
};

/**
 * 제목/보이는 태그 외 필드(originalTitle, userNote, fullSummary, url)에서
 * 첫 번째 일치 구간 주변의 짧은 스니펫을 추출합니다.
 */
export const extractMatchSnippet = (scrap, parsedQuery) => {
  if (!scrap || !parsedQuery) return null;

  const candidates = [
    { field: "originalTitle", raw: scrap.originalTitle },
    { field: "userNote", raw: getPlainUserNote(scrap.userNote) },
    { field: "fullSummary", raw: scrap.fullSummary },
    { field: "url", raw: getSearchableUrlText(scrap.url) },
  ];

  for (const candidate of candidates) {
    if (typeof candidate.raw !== "string" || !candidate.raw.trim()) continue;
    const clean = candidate.raw.replace(/\s+/g, " ").trim();
    const ranges = findHighlightRanges(clean, parsedQuery);
    if (ranges.length === 0) continue;

    const [matchStart, matchEnd] = ranges[0];
    const winStart = adjustSliceStart(clean, Math.max(0, matchStart - 24));
    const winEnd = adjustSliceEnd(clean, Math.min(clean.length, matchEnd + 68));

    const prefix = winStart > 0 ? "…" : "";
    const suffix = winEnd < clean.length ? "…" : "";
    return {
      field: candidate.field,
      text: `${prefix}${clean.slice(winStart, winEnd)}${suffix}`,
    };
  }

  return null;
};
