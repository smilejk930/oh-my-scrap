import {
  normalizeSearchText,
  toCompactText,
  toLooseText,
  findChosungMatchIndex,
  getSearchableUrlText,
} from "./scrapSearch.js";

const QUESTION_SPLIT_RE = /[\s,?.!，。？！、；：""''""''()（）【】「」『』・[\]]+/;
const SINGLE_CJK_OR_HANGUL_RE = /^[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7a3]$/;
const CJK_KANA_CHUNK_RE = /[\u3040-\u30ff\u4e00-\u9fff]{2,}/g;
const HANGUL_CHOSUNG_RE = /[ㄱ-ㅎ]/;

const FIELD_WEIGHTS = {
  title: 3.0,
  tags: 2.5,
  userNote: 2.0,
  fullSummary: 1.0,
  url: 0.8,
};

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const toCreatedAtDate = (val) => {
  if (!val) return null;
  if (typeof val.toDate === "function") return val.toDate();
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  if (typeof val === "number" && Number.isFinite(val)) return new Date(val);
  if (typeof val === "object" && typeof val.seconds === "number") {
    return new Date(val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1e6));
  }
  return null;
};

const buildQueryTerms = (rawQuestion) => {
  const normalizedQuestion = normalizeSearchText(rawQuestion);
  const splitTokens = normalizedQuestion.split(QUESTION_SPLIT_RE).filter(Boolean);

  const termStrings = [];
  const seen = new Set();
  const addRaw = (raw) => {
    const clean = typeof raw === "string" ? raw.trim() : "";
    if (!clean || seen.has(clean) || termStrings.length >= 40) return;
    seen.add(clean);
    termStrings.push(clean);
  };

  for (let i = 0; i < splitTokens.length; i += 1) {
    const curr = splitTokens[i];
    if (curr.length >= 2) {
      addRaw(curr);
    } else if (SINGLE_CJK_OR_HANGUL_RE.test(curr) && splitTokens.length > 1) {
      addRaw(curr);
    }

    if (i + 1 < splitTokens.length) {
      const pair = toCompactText(curr + splitTokens[i + 1]);
      if (pair.length >= 2) {
        addRaw(pair);
      }
    }
  }

  for (const seg of splitTokens) {
    const cjkMatches = seg.match(CJK_KANA_CHUNK_RE);
    if (!cjkMatches) continue;
    for (const chunk of cjkMatches) {
      for (let i = 0; i < chunk.length - 1; i += 1) {
        addRaw(chunk.slice(i, i + 2));
      }
    }
  }

  return termStrings
    .map((norm) => {
      const compact = toCompactText(norm);
      const loose = toLooseText(norm);
      if (!compact) return null;
      return {
        norm,
        compact,
        loose,
        useLoose: loose.length >= 2,
        hasChosung: HANGUL_CHOSUNG_RE.test(compact),
      };
    })
    .filter(Boolean);
};

const indexTextField = (rawText) => {
  const norm = normalizeSearchText(typeof rawText === "string" ? rawText : "");
  const compact = toCompactText(norm);
  const loose = toLooseText(norm);
  return { norm, compact, loose, len: compact.length };
};

const matchFieldScore = (term, fieldIndex) => {
  if (!fieldIndex || !fieldIndex.compact) return 0;

  if (term.hasChosung) {
    if (fieldIndex.compact.includes(term.compact)) return 1.0;
    if (findChosungMatchIndex(fieldIndex.compact, term.compact) !== -1) return 0.9;
    if (
      term.useLoose &&
      term.loose !== term.compact &&
      findChosungMatchIndex(fieldIndex.loose, term.loose) !== -1
    ) {
      return 0.85;
    }
    return 0;
  }

  if (fieldIndex.norm.includes(term.norm)) return 1.0;
  if (fieldIndex.compact.includes(term.compact)) return 0.95;
  if (term.useLoose && fieldIndex.loose.includes(term.loose)) return 0.85;
  return 0;
};

/**
 * Stage 3A Zero-Infra Hybrid Lexical Retriever (BM25-lite + Recency + Space Scope + Adaptive Context Packing).
 * 보관함 / 특정 공간 스크랩을 희소성(IDF)·필드 가중치·문서 길이 보정·최신성 기준으로 순위화하고
 * 38,000자 예산 내에서 상위 문서에 더 깊은 컨텍스트를 할당합니다.
 */
export const selectAdaptiveAskContext = (
  question,
  scraps = [],
  { spaceId = null, maxScraps = 120, maxTotalChars = 38000 } = {}
) => {
  const allScraps = Array.isArray(scraps) ? scraps : [];
  const scopedScraps = allScraps.filter((s) => {
    if (!s || typeof s !== "object") return false;
    if (!spaceId || spaceId === "all") return true;
    if (spaceId === "inbox") return !s.spaceId;
    return s.spaceId === spaceId;
  });

  if (scopedScraps.length === 0) {
    return { selected: [], scopedCount: 0, matchedCount: 0 };
  }

  const queryTerms = buildQueryTerms(question);
  const nowMs = Date.now();

  const indexedDocs = scopedScraps.map((scrap, idx) => {
    const titleField = indexTextField(
      [scrap.title, scrap.originalTitle].filter(Boolean).join(" ")
    );
    const tagsField = indexTextField(
      Array.isArray(scrap.tags) ? scrap.tags.filter(Boolean).join(" ") : ""
    );
    const userNoteField = indexTextField(scrap.userNote || "");
    const summaryField = indexTextField(scrap.fullSummary || "");
    const urlField = indexTextField(getSearchableUrlText(scrap.url || ""));

    const docLen = Math.max(
      1,
      titleField.len + tagsField.len + userNoteField.len + summaryField.len + urlField.len
    );
    const createdDate = toCreatedAtDate(scrap.createdAt);
    const createdAtMs = createdDate ? createdDate.getTime() : 0;

    return {
      scrap,
      idx,
      createdDate,
      createdAtMs,
      docLen,
      fields: {
        title: titleField,
        tags: tagsField,
        userNote: userNoteField,
        fullSummary: summaryField,
        url: urlField,
      },
    };
  });

  const N = indexedDocs.length;
  const totalLen = indexedDocs.reduce((acc, doc) => acc + doc.docLen, 0);
  const avgDocLen = Math.max(1, totalLen / N);

  const termEntries = queryTerms.map((term) => {
    let df = 0;
    for (const doc of indexedDocs) {
      const matched =
        matchFieldScore(term, doc.fields.title) > 0 ||
        matchFieldScore(term, doc.fields.tags) > 0 ||
        matchFieldScore(term, doc.fields.userNote) > 0 ||
        matchFieldScore(term, doc.fields.fullSummary) > 0 ||
        matchFieldScore(term, doc.fields.url) > 0;
      if (matched) df += 1;
    }
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    return { term, idf };
  });

  const scored = indexedDocs.map((doc) => {
    const lenNorm = 0.75 + 0.25 * (doc.docLen / avgDocLen);
    let baseScore = 0;

    for (const { term, idf } of termEntries) {
      for (const [fieldKey, weight] of Object.entries(FIELD_WEIGHTS)) {
        const tierFactor = matchFieldScore(term, doc.fields[fieldKey]);
        if (tierFactor > 0) {
          baseScore += (idf * weight * tierFactor) / lenNorm;
        }
      }
    }

    let finalScore = baseScore;
    if (baseScore > 0) {
      const pinBoost = doc.scrap.isPinned ? 0.15 : 0;
      const recencyBoost =
        doc.createdAtMs > 0 && nowMs - doc.createdAtMs <= THIRTY_DAYS_MS ? 0.1 : 0;
      finalScore = baseScore * (1 + pinBoost + recencyBoost);
    }

    return {
      ...doc,
      score: finalScore,
    };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Number(Boolean(b.scrap.isPinned)) - Number(Boolean(a.scrap.isPinned)) ||
      b.createdAtMs - a.createdAtMs ||
      a.idx - b.idx
  );

  const matchedCount = scored.filter((item) => item.score > 0).length;
  const topCandidates = scored.slice(0, maxScraps);

  // Adaptive Context Packing: Rank 1~20 (1000/300), 21~60 (350/150), 61~120 (120/0)
  const selected = [];
  let estimatedTotalChars = 0;

  for (let rankIdx = 0; rankIdx < topCandidates.length; rankIdx += 1) {
    const { scrap, createdDate } = topCandidates[rankIdx];
    const summaryCap = rankIdx < 20 ? 1000 : rankIdx < 60 ? 350 : 120;
    const noteCap = rankIdx < 20 ? 300 : rankIdx < 60 ? 150 : 0;

    const title = String(scrap.title || "Untitled").slice(0, 120);
    const tags = Array.isArray(scrap.tags) ? scrap.tags.slice(0, 5) : [];
    const summary = String(scrap.fullSummary || "").slice(0, summaryCap);
    const userNote = noteCap > 0 ? String(scrap.userNote || "").slice(0, noteCap) : "";
    const contentType = scrap.contentType || "general";
    const date = createdDate ? createdDate.toISOString().slice(0, 10) : "";

    const headerLen = 16 + String(scrap.id || "").length + date.length + contentType.length + title.length;
    const tagsLen = tags.length > 0 ? 7 + tags.join(", ").length : 0;
    const summaryLen = summary ? 10 + summary.length : 0;
    const noteLen = userNote ? 7 + userNote.length : 0;
    const entryEstimatedChars = headerLen + tagsLen + summaryLen + noteLen + 10;

    if (selected.length > 0 && estimatedTotalChars + entryEstimatedChars > maxTotalChars) {
      break;
    }

    selected.push({
      id: scrap.id,
      title,
      tags,
      summary,
      userNote,
      contentType,
      date,
    });
    estimatedTotalChars += entryEstimatedChars;
  }

  return {
    selected,
    scopedCount: scopedScraps.length,
    matchedCount,
  };
};
