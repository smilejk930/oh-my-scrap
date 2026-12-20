import { auth } from "../firebase/firebase";
import { getAppCheckHeaders } from "../firebase/appCheck";
import { sendWithAppCheckRetry } from "./appCheckCore";
import { translate } from "../i18n/translations";
import { sanitizeHttpUrl, openExternalUrl } from "../utils/externalLink";

export { sanitizeHttpUrl };

const YT_ID_REGEX = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
const REQUEST_TIMEOUT_MS = 5000;
const DEFAULT_CUSTOM_PROXY_URL = "https://api.ohmyscrap.app";
const TRACKING_QUERY_PARAMS = new Set([
  "fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid",
  "si", "igshid", "ref", "ref_src", "feature", "s", "spm",
]);

export const extractYoutubeVideoId = (url) => {
  if (!url || typeof url !== "string") return null;
  const match = url.match(YT_ID_REGEX);
  return match ? match[1] : null;
};

export const extractFirstUrl = (text) => {
  if (!text || typeof text !== "string") return null;
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  let candidate = match[0].replace(/[.,!?;:'"<>]+$/, "");
  if (candidate.endsWith(")") && !candidate.includes("(")) {
    candidate = candidate.slice(0, -1);
  }
  return sanitizeHttpUrl(candidate);
};

export const normalizeUrlForDedup = (rawUrl) => {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe) return null;

  const ytId = extractYoutubeVideoId(safe);
  if (ytId) {
    return `https://www.youtube.com/watch?v=${ytId}`;
  }

  try {
    const u = new URL(safe);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const cleanParams = [];
    for (const [key, val] of u.searchParams.entries()) {
      const lowerKey = key.toLowerCase();
      if (lowerKey.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lowerKey)) {
        continue;
      }
      cleanParams.push([key, val]);
    }
    cleanParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const search = cleanParams.length > 0
      ? `?${new URLSearchParams(cleanParams).toString()}`
      : "";
    const pathname = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
    const hash = u.hash && u.hash.startsWith("#/") ? u.hash : "";
    return `${u.protocol}//${host}${u.port ? `:${u.port}` : ""}${pathname}${search}${hash}`;
  } catch {
    return safe;
  }
};

export const getProxyBaseUrl = () =>
  (import.meta.env.VITE_SCRAPE_PROXY_URL || DEFAULT_CUSTOM_PROXY_URL).trim().replace(/\/+$/, "");

export const getAuthHeaders = async () => {
  const token = await auth.currentUser?.getIdToken();
  if (!token) return {};
  return { Authorization: `Bearer ${token}`, ...(await getAppCheckHeaders()) };
};

export const openSafeUrl = (rawUrl) => {
  void openExternalUrl(rawUrl);
};

// 도메인별 태그·표시명·콘텐츠 타입 힌트(호스트 길이/구체성 우선 매칭을 위해 구체적 서브도메인을 상단에 배치)
const KNOWN_SITE_RULES = [
  { host: "search.shopping.naver.com", tag: "Naver", label: "Naver Shopping", contentTypeHint: "product" },
  { host: "shopping.naver.com", tag: "Naver", label: "Naver Shopping", contentTypeHint: "product" },
  { host: "smartstore.naver.com", tag: "Naver", label: "Naver Shopping", contentTypeHint: "product" },
  { host: "brand.naver.com", tag: "Naver", label: "Naver Shopping", contentTypeHint: "product" },
  { host: "map.naver.com", tag: "Place", label: "Naver Map", contentTypeHint: "place" },
  { host: "place.map.kakao.com", tag: "Place", label: "KakaoMap", contentTypeHint: "place" },
  { host: "oliveyoung.co.kr", tag: "OliveYoung", label: "OliveYoung", contentTypeHint: "product" },
  { host: "musinsa.com", tag: "Musinsa", label: "Musinsa", contentTypeHint: "product" },
  { host: "coupang.com", tag: "Coupang", label: "Coupang", contentTypeHint: "product" },
  { host: "daangn.com", tag: "Karrot", label: "Karrot", contentTypeHint: "product" },
  { host: "29cm.co.kr", tag: "29CM", label: "29CM", contentTypeHint: "product" },
  { host: "kream.co.kr", tag: "KREAM", label: "KREAM", contentTypeHint: "product" },
  { host: "amazon.co.jp", tag: "Amazon", label: "Amazon", contentTypeHint: "product" },
  { host: "amazon.com", tag: "Amazon", label: "Amazon", contentTypeHint: "product" },
  { host: "amzn.to", tag: "Amazon", label: "Amazon", contentTypeHint: "product" },
  { host: "threads.net", tag: "Threads", label: "Threads", contentTypeHint: null },
  { host: "threads.com", tag: "Threads", label: "Threads", contentTypeHint: null },
  { host: "instagram.com", tag: "Instagram", label: "Instagram", contentTypeHint: null },
  { host: "github.com", tag: "GitHub", label: "GitHub", contentTypeHint: "tech" },
  { host: "medium.com", tag: "Medium", label: "Medium", contentTypeHint: null },
  { host: "twitter.com", tag: "Twitter", label: "Twitter", contentTypeHint: null },
  { host: "x.com", tag: "X", label: "X", contentTypeHint: null },
  { host: "reddit.com", tag: "Reddit", label: "Reddit", contentTypeHint: null },
  { host: "linkedin.com", tag: "LinkedIn", label: "LinkedIn", contentTypeHint: null },
  { host: "notion.so", tag: "Notion", label: "Notion", contentTypeHint: null },
  { host: "velog.io", tag: "Velog", label: "Velog", contentTypeHint: "tech" },
  { host: "tistory.com", tag: "Tistory", label: "Tistory", contentTypeHint: null },
  { host: "naver.com", tag: "Naver", label: "Naver", contentTypeHint: null },
];

export const getSiteMetadata = (url) => {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    for (const rule of KNOWN_SITE_RULES) {
      if (hostname === rule.host || hostname.endsWith(`.${rule.host}`)) {
        if (hostname === "search.shopping.naver.com" && parsed.pathname.startsWith("/book/")) {
          return { ...rule, label: "Naver Book" };
        }
        return { tag: rule.tag, label: rule.label, contentTypeHint: rule.contentTypeHint };
      }
    }
    return null;
  } catch {
    return null;
  }
};

const stripUrlsFromShareText = (raw) => {
  if (typeof raw !== "string" || !raw.trim()) return "";
  return raw
    .replace(/https?:\/\/[^\s<>"']+/gi, " ")
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
};

/**
 * OS 공유 인텐트, PWA Share Target, 클립보드 다중 행 텍스트에서 URL과 동반 제목·설명 텍스트를 분리·보존합니다.
 */
export const extractSharePayload = ({ addUrl = "", url = "", text = "", title = "" } = {}) => {
  const extractedUrl =
    extractFirstUrl(addUrl) ||
    extractFirstUrl(url) ||
    extractFirstUrl(text) ||
    extractFirstUrl(title) ||
    "";

  let cleanTitle = stripUrlsFromShareText(title).replace(/\s+/g, " ").trim().slice(0, 300);
  let cleanText = stripUrlsFromShareText(text).slice(0, 2000);

  if (!cleanTitle && cleanText) {
    const lines = cleanText.split("\n").map((l) => l.trim()).filter(Boolean);
    const candidate = lines.find((line) => !/^\d+$/.test(line) && line.length >= 2);
    if (candidate) {
      cleanTitle = candidate.slice(0, 120);
      if (lines.length === 1 && cleanText === cleanTitle) {
        cleanText = "";
      }
    }
  }

  if (cleanTitle && cleanText && cleanText === cleanTitle) {
    cleanText = "";
  }

  return {
    url: extractedUrl,
    title: cleanTitle,
    text: cleanText,
  };
};

// AI/비-AI 경로와 무관하게 호스트네임만으로 태그를 강제하고 싶은 사이트.
// 도메인에서 추출한 도메인 파트("Hada")가 사이트의 통용 명칭("GeekNews")과 다른 경우에 사용.
export const FORCED_SITE_TAGS = {
  "news.hada.io": "GeekNews",
};

export const getForcedSiteTag = (url) => {
  try {
    return FORCED_SITE_TAGS[new URL(url).hostname.replace(/^www\./, "")] || null;
  } catch {
    return null;
  }
};

export const applyRequiredTags = (tags = [], url, isYoutubeVideo = false) => {
  const result = [];
  const seen = new Set();
  const pushUnique = (tag) => {
    const clean = typeof tag === "string" ? tag.trim() : "";
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };

  const forcedTag = getForcedSiteTag(url);
  if (forcedTag) pushUnique(forcedTag);
  if (isYoutubeVideo) pushUnique("YouTube");
  for (const tag of Array.isArray(tags) ? tags : []) {
    pushUnique(tag);
  }
  return result.slice(0, 3);
};

export const generateBasicTags = (url, isYoutubeVideo) => {
  if (isYoutubeVideo) return ["YouTube", "Video"];
  const forced = getForcedSiteTag(url);
  if (forced) return [forced];
  const siteMeta = getSiteMetadata(url);
  if (siteMeta?.tag) return [siteMeta.tag];
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, "");
    const parts = hostname.split(".");
    const meaningless = new Set(["blog", "www", "app", "m", "news", "shop"]);
    const fallbackIdx = parts.length >= 2 ? parts.length - 2 : 0;
    const domainPart = meaningless.has(parts[0]) ? (parts[1] ?? parts[0]) : parts[fallbackIdx];
    return [domainPart.charAt(0).toUpperCase() + domainPart.slice(1)];
  } catch {
    return ["Web"];
  }
};

const fetchOnceWithTimeout = async (url, options, timeoutMs) => {
  const externalSignal = options?.signal;
  if (
    !externalSignal &&
    typeof AbortSignal !== "undefined" &&
    typeof AbortSignal.timeout === "function"
  ) {
    return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  }

  const controller = new AbortController();
  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
  }, timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
};

/** 제한 시간은 시도마다 따로 적용합니다. App Check 거절은 토큰을 다시 받아 한 번 재시도합니다. */
export const fetchWithTimeout = (url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) =>
  sendWithAppCheckRetry({
    send: (headers) => fetchOnceWithTimeout(url, { ...options, headers }, timeoutMs),
    headers: options?.headers,
    getAppCheckHeaders,
  });

// Notion publish 페이지(*.notion.site)는 URL slug의 마지막 32자 hex가
// page id이고 그 앞이 dash로 연결된 페이지 제목이라 이를 복원해 사용한다.
const NOTION_PAGE_ID_REGEX = /-?[0-9a-f]{32}$/i;

const extractNotionPageTitle = (url) => {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith(".notion.site")) return null;
    const segment = u.pathname.split("/").filter(Boolean).pop() || "";
    const withoutId = segment.replace(NOTION_PAGE_ID_REGEX, "");
    if (!withoutId) return null;
    return decodeURIComponent(withoutId).replace(/-/g, " ").trim() || null;
  } catch {
    return null;
  }
};

const GITHUB_RESERVED_SEGMENTS = new Set([
  "orgs", "topics", "trending", "settings", "search", "explore",
  "marketplace", "sponsors", "notifications", "login", "signup",
  "features", "pricing", "about", "collections", "events",
  "codespaces", "pulls", "issues"
]);

const extractGithubOwnerRepo = (url) => {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host !== "github.com") return null;
    const segments = u.pathname.split("/").filter(Boolean);
    if (segments.length < 2) return null;
    const [owner, rawRepo] = segments;
    if (GITHUB_RESERVED_SEGMENTS.has(owner.toLowerCase())) return null;
    const repo = rawRepo.replace(/\.git$/i, "");
    if (!owner || !repo) return null;
    return { owner, repo };
  } catch {
    return null;
  }
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERIC_PATH_SEGMENTS = new Set([
  "product", "products", "goods", "item", "items", "catalog", "detail", "details",
  "view", "index", "main", "home", "p", "dp", "vp", "app", "mobile", "m", "web",
  "share", "post", "posts", "reel", "reels", "status", "watch", "book", "books",
  "shop", "store",
]);
const QUERY_HINT_KEYS = [
  "query", "q", "keyword", "search", "searchkeyword", "k", "title", "name", "itemname", "goodsname",
];

const isMeaninglessPathSegment = (segment) => {
  const clean = typeof segment === "string" ? segment.trim() : "";
  if (!clean || clean.length < 2) return true;
  if (/^\d+$/.test(clean)) return true;
  if (/^[0-9a-f]{16,}$/i.test(clean) || UUID_REGEX.test(clean)) return true;
  if (GENERIC_PATH_SEGMENTS.has(clean.toLowerCase())) return true;
  return false;
};

const extractQueryTitleHint = (urlObj) => {
  try {
    const paramMap = new Map();
    for (const [key, val] of urlObj.searchParams.entries()) {
      const lower = key.toLowerCase();
      if (!paramMap.has(lower) && val) {
        paramMap.set(lower, val);
      }
    }
    for (const key of QUERY_HINT_KEYS) {
      const raw = paramMap.get(key);
      if (!raw) continue;
      const cleaned = raw.replace(/\s+/g, " ").trim();
      if (
        cleaned.length >= 2 &&
        !/^\d+$/.test(cleaned) &&
        !/^https?:\/\//i.test(cleaned)
      ) {
        return cleaned.slice(0, 120);
      }
    }
    return null;
  } catch {
    return null;
  }
};

const findMeaningfulPathSegment = (urlObj) => {
  try {
    const segments = urlObj.pathname.split("/").filter(Boolean);
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      let decoded = segments[i];
      try {
        decoded = decodeURIComponent(segments[i]);
      } catch {
        // keep original on malformed percent-encoding
      }
      const cleaned = decoded
        .replace(/\.(?:html?|php|aspx?|jsp)$/i, "")
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!isMeaninglessPathSegment(cleaned)) {
        return cleaned.slice(0, 120);
      }
    }
    return null;
  } catch {
    return null;
  }
};

// 3단계: 모든 본문 추출이 차단/실패했을 때 공유 텍스트와 URL 메타에서 최소 정보를 복원해 저장을 보장한다.
const buildFallbackScrap = (url, language = "en", shareContext = null) => {
  const isYoutube = url.includes("youtube.com") || url.includes("youtu.be");
  const ytMatch = url.match(YT_ID_REGEX);
  const ghRepo = extractGithubOwnerRepo(url);
  const notionTitle = extractNotionPageTitle(url);
  const siteMeta = getSiteMetadata(url);

  let hostname = "";
  let queryHint = null;
  let meaningfulSegment = null;
  try {
    const u = new URL(url);
    hostname = u.hostname.replace(/^www\./, "");
    queryHint = extractQueryTitleHint(u);
    meaningfulSegment = findMeaningfulPathSegment(u);
  } catch {
    hostname = "";
  }

  const siteLabel = siteMeta?.label || hostname || translate(language, "common.untitled");
  const rawShareTitle =
    typeof shareContext?.title === "string"
      ? shareContext.title.replace(/https?:\/\/[^\s<>"']+/gi, "").replace(/\s+/g, " ").trim()
      : "";
  const shareTitle =
    rawShareTitle && !/^\d+$/.test(rawShareTitle) ? rawShareTitle.slice(0, 300) : "";
  const shareText =
    typeof shareContext?.text === "string"
      ? shareContext.text.replace(/https?:\/\/[^\s<>"']+/gi, " ").replace(/\s+/g, " ").trim().slice(0, 2000)
      : "";

  let title = translate(language, "service.fallbackSiteTitle", { site: siteLabel });
  let hasMeaningfulTitle = false;
  if (shareTitle) {
    title = shareTitle;
    hasMeaningfulTitle = true;
  } else if (notionTitle) {
    title = notionTitle;
    hasMeaningfulTitle = true;
  } else if (ghRepo) {
    title = `${ghRepo.owner}/${ghRepo.repo}`;
    hasMeaningfulTitle = true;
  } else if (queryHint) {
    title = queryHint;
    hasMeaningfulTitle = true;
  } else if (meaningfulSegment) {
    title = meaningfulSegment;
    hasMeaningfulTitle = true;
  }

  let thumbnail = null;
  if (ytMatch?.[1]) {
    thumbnail = `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`;
  } else if (ghRepo) {
    thumbnail = `https://opengraph.githubassets.com/1/${ghRepo.owner}/${ghRepo.repo}`;
  }

  const combinedParts = [];
  if (shareTitle) combinedParts.push(shareTitle);
  if (shareText && shareText !== shareTitle) combinedParts.push(shareText);
  const combinedShareText = combinedParts.join("\n").trim();

  if (!isYoutube && combinedShareText.length >= 40) {
    const content = [
      siteLabel ? `Site: ${siteLabel}` : "",
      `URL: ${url}`,
      `Title: ${title}`,
      "",
      combinedShareText,
    ]
      .filter((line) => line !== "")
      .join("\n");

    return {
      title,
      thumbnail,
      content,
      description: shareText || shareTitle || "",
      skipAi: false,
      skipReason: "",
      contentRestricted: true,
      usedShareText: true,
      fallbackSiteLabel: siteLabel,
      hasMeaningfulTitle,
      isYoutubeVideo: false,
      useVideoMultimodal: false,
      lowResVideo: false,
      contentTypeHint: siteMeta?.contentTypeHint || null,
    };
  }

  return {
    title,
    thumbnail,
    content: title,
    description: shareText || "",
    skipAi: true,
    skipReason: translate(language, "service.contentRestrictedSkip"),
    contentRestricted: true,
    usedShareText: false,
    fallbackSiteLabel: siteLabel,
    hasMeaningfulTitle,
    isYoutubeVideo: isYoutube,
    useVideoMultimodal: false,
    lowResVideo: false,
    contentTypeHint: isYoutube ? "video" : siteMeta?.contentTypeHint || null,
  };
};

/**
 * 비동기 즉시 저장(status: 'pending')용 초기 Firestore 스크랩 문서를 구성합니다.
 */
export const buildPendingScrapPayload = ({
  userId,
  sourceType = "url",
  url = "",
  shareContext = null,
  titleHint = "",
  note = "",
  thumbnail = null,
  language = "en",
  spaceId = null,
}) => {
  const safeSpaceId =
    typeof spaceId === "string" && spaceId.trim() ? spaceId.trim().slice(0, 128) : null;
  if (sourceType === "image") {
    const safeUrl = sanitizeHttpUrl(url) || "";
    const siteMeta = safeUrl ? getSiteMetadata(safeUrl) : null;
    const cleanTitle = (
      titleHint ||
      shareContext?.title ||
      translate(language, "dialog.screenshotDefaultTitle")
    )
      .trim()
      .slice(0, 500);
    const cleanNote = String(note || shareContext?.text || "")
      .trim()
      .slice(0, 5000);
    const tags = safeUrl
      ? applyRequiredTags(generateBasicTags(safeUrl, false), safeUrl, false)
      : [translate(language, "dialog.screenshotDefaultTag")];

    return {
      userId,
      sourceType: "image",
      url: safeUrl,
      title: cleanTitle,
      originalTitle: cleanTitle,
      thumbnail: thumbnail || null,
      tags,
      contentType: siteMeta?.contentTypeHint || "general",
      fullSummary: "",
      ...(cleanNote ? { userNote: cleanNote } : {}),
      ...(safeSpaceId ? { spaceId: safeSpaceId } : {}),
      isPinned: false,
      isRead: false,
      status: "pending",
      errorMessage: null,
    };
  }

  const fallback = buildFallbackScrap(url, language, shareContext);
  const initialTitle = (
    titleHint ||
    fallback.title ||
    translate(language, "common.untitled")
  )
    .trim()
    .slice(0, 500);
  const cleanNote = String(note || shareContext?.text || "")
    .trim()
    .slice(0, 5000);
  const tags = applyRequiredTags(
    generateBasicTags(url, fallback.isYoutubeVideo),
    url,
    fallback.isYoutubeVideo
  );

  return {
    userId,
    sourceType: "url",
    url,
    title: initialTitle,
    originalTitle: initialTitle,
    thumbnail: thumbnail || fallback.thumbnail || null,
    tags,
    contentType: fallback.contentTypeHint || (fallback.isYoutubeVideo ? "video" : "general"),
    fullSummary: "",
    ...(cleanNote ? { userNote: cleanNote } : {}),
    ...(safeSpaceId ? { spaceId: safeSpaceId } : {}),
    isPinned: false,
    isRead: false,
    status: "pending",
    errorMessage: null,
  };
};
