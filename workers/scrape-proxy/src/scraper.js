import { createFirestoreTimestamp } from "./firestore.js";
import { BOT_USER_AGENT, hasAiOptOutMeta, isDomainBlocked } from "./compliance.js";
import {
  cleanMapPlaceName,
  getMapPlacePageUrl,
  parseMapShareText,
} from "./mapLinks.js";

const YT_ID_REGEX = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
const YOUTUBE_AI_MAX_SECONDS = 180;
const YOUTUBE_MULTIMODAL_FALLBACK_MAX_SECONDS = 1200;
const YOUTUBE_MIN_DESCRIPTION_CHARS = 80;
const NOTION_PAGE_ID_REGEX = /-?[0-9a-f]{32}$/i;
const NOTION_SHELL_TITLE_REGEX = /^Notion\s*\|/i;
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

const GITHUB_RESERVED_SEGMENTS = new Set([
  "orgs", "topics", "trending", "settings", "search", "explore",
  "marketplace", "sponsors", "notifications", "login", "signup",
  "features", "pricing", "about", "collections", "events",
  "codespaces", "pulls", "issues",
]);

const DEFAULT_BODY_CHARS = 15000;
const MIN_MAIN_TEXT_CHARS = 200;
const MIN_READABLE_BODY_CHARS = 40;

export const KNOWN_SITE_RULES = [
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

export const FORCED_SITE_TAGS = {
  "news.hada.io": "GeekNews",
};

const SERVER_MESSAGES = {
  en: {
    untitled: "Untitled",
    fallbackSiteTitle: "{{site}} Link",
    naverMap: "Naver Map",
    kakaoMap: "KakaoMap",
    mapRoute: "Directions to {{to}}",
    mapRouteCar: "Driving directions to {{to}}",
    mapRouteTransit: "Transit directions to {{to}}",
    mapRouteWalk: "Walking directions to {{to}}",
    screenshotDefaultTitle: "Screenshot Scrap",
    screenshotDefaultTag: "Screenshot",
    channelPrefix: "Channel: {{name}}",
    contentRestrictedSkip:
      "This page restricts automated content access. Please open the original link directly or edit the note.",
    robotsDisallowedSkip:
      "This site's robots.txt blocks Oh My Scrap, so the page was not read. Open the original link or add a note.",
    domainBlockedSkip:
      "Automated fetching is disabled for this domain at the publisher's or administrator's request. Saved basic link only.",
    aiOptOutSkip:
      "This page opted out of AI processing (noai / TDM policy). Saved basic bookmark info only.",
    longVideoBasicOnlySkip:
      "Long video ({{min}}m {{sec}}s) without an official description for text summary. Saved basic link info.",
    unknownDurationBasicOnlySkip:
      "Could not confirm this video's length (live stream or lookup failure) and no usable official description was found. Saved basic link info.",
    creditsExceeded:
      "Not enough AI credits left (needs {{cost}}, {{remaining}} left). Resets at {{resetTime}}.",
    savedWithoutAi: "Saved without a summary because you ran out of AI credits.",
    savedWithoutAiUrl:
      "Saved without a summary because you ran out of AI credits. You can re-analyze it once your credits reset.",
    aiPaused:
      "AI features are paused on the Free plan because this month's free AI budget is used up. They resume at {{resetTime}}.",
    savedWhilePaused:
      "Saved without a summary. AI is paused on the Free plan because this month's free AI budget is used up.",
    savedWhilePausedUrl:
      "Saved without a summary. AI is paused on the Free plan because this month's free AI budget is used up. You can re-analyze this once AI resumes.",
    dailyVideoExceeded:
      "Daily YouTube video AI limit ({{limit}}) reached. Resets at {{resetTime}}.",
    rateLimited:
      "Too many AI requests. Please retry in about {{seconds}}s.",
    planRequired:
      "Pro plan is required to run AI analysis right now.",
    analyzeFailed:
      "AI analysis failed. Please try again.",
  },
  ko: {
    untitled: "제목 없음",
    fallbackSiteTitle: "{{site}} 링크",
    naverMap: "네이버 지도",
    kakaoMap: "카카오맵",
    mapRoute: "{{to}} 길찾기",
    mapRouteCar: "{{to}} 자동차 길찾기",
    mapRouteTransit: "{{to}} 대중교통 길찾기",
    mapRouteWalk: "{{to}} 도보 길찾기",
    screenshotDefaultTitle: "스크린샷 스크랩",
    screenshotDefaultTag: "스크린샷",
    channelPrefix: "채널: {{name}}",
    contentRestrictedSkip:
      "이 페이지는 자동화된 본문 접근이 제한되어 있습니다. 원문 링크를 직접 열거나 메모를 편집해 보세요.",
    robotsDisallowedSkip:
      "이 사이트가 robots.txt에서 Oh My Scrap의 접근을 막아 본문을 읽지 않았습니다. 원문 링크를 직접 열거나 메모를 입력해 보세요.",
    domainBlockedSkip:
      "권리자 또는 관리자 요청으로 수집이 차단된 도메인입니다. 기본 북마크 정보만 저장되었습니다.",
    aiOptOutSkip:
      "이 페이지는 AI 요약 거부 신호(noai / TDM 정책)를 표시하여 본문을 분석하지 않고 기본 정보만 저장했습니다.",
    longVideoBasicOnlySkip:
      "요약에 활용할 공식 영상 설명이 없는 장시간 영상({{min}}분 {{sec}}초)이라 기본 정보만 저장했습니다.",
    unknownDurationBasicOnlySkip:
      "영상 길이를 확인할 수 없고(라이브 또는 조회 실패) 요약에 활용할 공식 영상 설명도 없어 기본 정보만 저장했습니다.",
    creditsExceeded:
      "남은 AI 크레딧이 부족합니다(필요 {{cost}}, 남음 {{remaining}}). {{resetTime}}에 다시 채워집니다.",
    savedWithoutAi: "남은 AI 크레딧이 부족해 요약 없이 저장했습니다.",
    savedWithoutAiUrl:
      "남은 AI 크레딧이 부족해 요약 없이 저장했습니다. 크레딧이 다시 채워지면 재분석할 수 있습니다.",
    aiPaused:
      "이번 달 무료 AI 예산을 모두 사용해 Free 플랜의 AI 기능을 잠시 멈췄습니다. {{resetTime}}에 다시 시작합니다.",
    savedWhilePaused:
      "이번 달 무료 AI 예산을 모두 사용해 Free 플랜의 AI 기능이 멈춰 있어 요약 없이 저장했습니다.",
    savedWhilePausedUrl:
      "이번 달 무료 AI 예산을 모두 사용해 Free 플랜의 AI 기능이 멈춰 있어 요약 없이 저장했습니다. AI가 다시 시작되면 재분석할 수 있습니다.",
    dailyVideoExceeded:
      "오늘의 YouTube 영상 AI 분석 한도({{limit}}회)를 모두 사용했습니다. {{resetTime}}에 초기화됩니다.",
    rateLimited:
      "요청이 너무 많습니다. 약 {{seconds}}초 후 다시 시도해 주세요.",
    planRequired:
      "현재 AI 분석 기능을 이용하려면 Pro 플랜이 필요합니다.",
    analyzeFailed:
      "AI 분석에 실패했습니다. 다시 시도해 주세요.",
  },
  ja: {
    untitled: "無題",
    fallbackSiteTitle: "{{site}} リンク",
    naverMap: "NAVERマップ",
    kakaoMap: "カカオマップ",
    mapRoute: "{{to}}への経路",
    mapRouteCar: "{{to}}への車ルート",
    mapRouteTransit: "{{to}}への公共交通ルート",
    mapRouteWalk: "{{to}}への徒歩ルート",
    screenshotDefaultTitle: "スクリーンショット",
    screenshotDefaultTag: "スクショ",
    channelPrefix: "チャンネル: {{name}}",
    contentRestrictedSkip:
      "このページは自動での本文取得が制限されています。元のリンクを直接開くか、メモを編集してください。",
    robotsDisallowedSkip:
      "このサイトは robots.txt で Oh My Scrap のアクセスを拒否しているため、本文を読み取りませんでした。元のリンクを開くか、メモを入力してください。",
    domainBlockedSkip:
      "権利者または管理者の要請により自動取得が停止されているドメインです。基本ブックマーク情報のみ保存しました。",
    aiOptOutSkip:
      "このページには AI 要約の拒否設定（noai / TDM ポリシー）があるため、本文を送信せず基本情報のみ保存しました。",
    longVideoBasicOnlySkip:
      "要約に利用できる公式説明文がない長尺動画（{{min}}分{{sec}}秒）のため、基本情報として保存しました。",
    unknownDurationBasicOnlySkip:
      "動画の長さを確認できず（ライブ配信または取得失敗）、要約に利用できる公式説明文もないため、基本情報として保存しました。",
    creditsExceeded:
      "AI クレジットが不足しています（必要 {{cost}}、残り {{remaining}}）。{{resetTime}} に補充されます。",
    savedWithoutAi: "AI クレジットが不足しているため、要約なしで保存しました。",
    savedWithoutAiUrl:
      "AI クレジットが不足しているため、要約なしで保存しました。補充後に再分析できます。",
    aiPaused:
      "今月の無料 AI 予算を使い切ったため、Free プランの AI 機能を一時停止しています。{{resetTime}} に再開します。",
    savedWhilePaused:
      "今月の無料 AI 予算を使い切り、Free プランの AI 機能を一時停止しているため、要約なしで保存しました。",
    savedWhilePausedUrl:
      "今月の無料 AI 予算を使い切り、Free プランの AI 機能を一時停止しているため、要約なしで保存しました。再開後に再分析できます。",
    dailyVideoExceeded:
      "本日のYouTube動画AI分析上限（{{limit}}回）に達しました。{{resetTime}}にリセットされます。",
    rateLimited:
      "リクエストが集中しています。約{{seconds}}秒後に再試行してください。",
    planRequired:
      "現在AI分析を利用するにはProプランが必要です。",
    analyzeFailed:
      "AI分析に失敗しました。もう一度お試しください。",
  },
  zh: {
    untitled: "无标题",
    fallbackSiteTitle: "{{site}} 链接",
    naverMap: "Naver 地图",
    kakaoMap: "KakaoMap",
    mapRoute: "前往{{to}}的路线",
    mapRouteCar: "前往{{to}}的驾车路线",
    mapRouteTransit: "前往{{to}}的公共交通路线",
    mapRouteWalk: "前往{{to}}的步行路线",
    screenshotDefaultTitle: "截图保存",
    screenshotDefaultTag: "截图",
    channelPrefix: "频道: {{name}}",
    contentRestrictedSkip:
      "该页面限制自动获取正文内容。请直接打开原链接查看或编辑备注。",
    robotsDisallowedSkip:
      "该网站在 robots.txt 中禁止 Oh My Scrap 访问，因此未读取正文。请直接打开原链接或添加备注。",
    domainBlockedSkip:
      "应版权方或管理员要求，已停止抓取该域名。仅保存基础链接信息。",
    aiOptOutSkip:
      "该页面声明拒绝 AI 摘要/文本挖掘（noai / TDM），未发送正文分析，仅保存基础信息。",
    longVideoBasicOnlySkip:
      "长视频（{{min}}分{{sec}}秒）缺少可用于摘要的官方简介，已保存基础信息。",
    unknownDurationBasicOnlySkip:
      "无法确认视频时长（直播或查询失败），且缺少可用于摘要的官方简介，已保存基础信息。",
    creditsExceeded:
      "剩余 AI 积分不足（需要 {{cost}}，剩余 {{remaining}}），将于 {{resetTime}} 重新发放。",
    savedWithoutAi: "AI 积分不足，已保存但未生成摘要。",
    savedWithoutAiUrl:
      "AI 积分不足，已保存但未生成摘要。积分重新发放后可重新分析。",
    aiPaused:
      "本月免费 AI 预算已用完，Free 方案的 AI 功能已暂停，将于 {{resetTime}} 恢复。",
    savedWhilePaused:
      "本月免费 AI 预算已用完，Free 方案的 AI 功能暂停中，已保存但未生成摘要。",
    savedWhilePausedUrl:
      "本月免费 AI 预算已用完，Free 方案的 AI 功能暂停中，已保存但未生成摘要。恢复后可重新分析。",
    dailyVideoExceeded:
      "今日 YouTube 视频 AI 额度（{{limit}}次）已用完，将于 {{resetTime}} 重置。",
    rateLimited:
      "请求过于频繁，请在约 {{seconds}} 秒后重试。",
    planRequired:
      "当前需要 Pro 套餐才能使用 AI 分析功能。",
    analyzeFailed:
      "AI 分析失败，请重试。",
  },
};

const getMessage = (language, key, vars = {}) => {
  const dict = SERVER_MESSAGES[language] || SERVER_MESSAGES.en;
  let template = dict[key] || SERVER_MESSAGES.en[key] || key;
  for (const [varKey, varVal] of Object.entries(vars)) {
    template = template.replaceAll(`{{${varKey}}}`, String(varVal ?? ""));
  }
  return template;
};

const NOTICE_KEYS = [
  "contentRestrictedSkip",
  "robotsDisallowedSkip",
  "domainBlockedSkip",
  "aiOptOutSkip",
  "longVideoBasicOnlySkip",
  "unknownDurationBasicOnlySkip",
  "savedWithoutAi",
  "savedWithoutAiUrl",
  "savedWhilePaused",
  "savedWhilePausedUrl",
];
// 예전에 저장된 스크랩에 남아 있는, 지금은 쓰지 않는 안내 문구
const RETIRED_NOTICES = [
  "This site's robots.txt policy restricts automated fetching. Saved basic bookmark link—open the original page or add notes directly.",
  "이 사이트의 robots.txt 정책에 따라 자동 본문 수집을 건너뛰었습니다. 원문 링크를 직접 열거나 메모를 입력해 보세요.",
  "このサイトの robots.txt ポリシーにより自動取得をスキップしました。元のリンクを開くか、メモを直接入力してください。",
  "根据该网站的 robots.txt 策略已跳过自动抓取。已保存基础书签信息，可直接打开原链接或编辑备注。",
];
const NOTICE_TEXTS = new Set([
  ...RETIRED_NOTICES,
  ...Object.values(SERVER_MESSAGES).flatMap((dict) => NOTICE_KEYS.map((key) => dict[key])),
]);

/**
 * 예전에는 요약을 만들지 못한 이유를 fullSummary에 저장했습니다. 그 안내 문구인지 확인합니다.
 * 영상 길이가 들어간 문구는 숫자를 자리표시자로 되돌려 비교합니다.
 */
export const isSkipNotice = (text) => {
  const clean = String(text || "").trim();
  if (NOTICE_TEXTS.has(clean)) return true;
  const values = ["{{min}}", "{{sec}}"];
  return NOTICE_TEXTS.has(clean.replace(/\d+/g, (num) => values.shift() || num));
};

export const getServerMessage = getMessage;

export const formatServerWorkerErrorMessage = (errResult, language = "en") => {
  const code = errResult?.code || "";
  const resetIso = String(errResult?.resetAt || "");
  // 하루 넘게 남았으면(월 한도) 날짜도 함께 적습니다.
  const isLaterThanDay = Date.parse(resetIso) - Date.now() > 24 * 60 * 60 * 1000;
  const resetAt = `${isLaterThanDay ? `${resetIso.slice(0, 10)} ` : ""}${resetIso.slice(11, 16) || "22:00"} UTC`;
  if (code === "DAILY_LIMIT_EXCEEDED") {
    if (errResult.quotaType === "free_budget") {
      return getMessage(language, "aiPaused", { resetTime: resetAt });
    }
    return errResult.quotaType === "video_multimodal"
      ? getMessage(language, "dailyVideoExceeded", { limit: errResult.limit ?? 0, resetTime: resetAt })
      : getMessage(language, "creditsExceeded", {
          cost: errResult.cost ?? 0,
          remaining: errResult.quota?.remaining?.credits ?? 0,
          resetTime: resetAt,
        });
  }
  if (code === "RATE_LIMITED") {
    return getMessage(language, "rateLimited", { seconds: errResult.retryAfterSeconds || 60 });
  }
  if (code === "PLAN_REQUIRED") {
    return getMessage(language, "planRequired");
  }
  // `error`는 영어 원문이나 Gemini 내부 오류라서 화면에 쓰지 않습니다.
  return getMessage(language, "analyzeFailed");
};

export const sanitizeHttpUrl = (rawUrl, baseUrl = undefined) => {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
};

const INSTAGRAM_HOST_REGEX = /^(?:www\.|m\.)?instagram\.com$/;
/** `/p/ID`, `/reel/ID`, `/계정/reel/ID` 등. `/share/reel/…`의 값은 게시물 ID가 아니므로 제외합니다. */
const INSTAGRAM_POST_PATH_REGEX = /^\/(?:(?!share\/)[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)\/?$/;

/**
 * 같은 글을 더 잘 읽을 수 있는 주소로 바꿉니다. 요청할 때만 쓰며 저장하는 주소는 바꾸지 않습니다.
 * - 네이버 블로그: PC 주소는 본문이 없는 틀(iframe)만 보내므로 모바일 주소로 읽습니다.
 * - 네이버 지도·카카오맵 장소: 지도 화면은 스크립트로만 그려지므로 상호와 사진이 있는 장소 페이지로 읽습니다.
 * - 인스타그램: `/p/`·`/reel/`은 요청 제한으로 자주 로그인 화면에 보내지므로, 사진 게시물도 열리는 `/reels/`로 읽습니다.
 */
export const toReadablePageUrl = (rawUrl) => {
  const url = new URL(rawUrl);
  if (INSTAGRAM_HOST_REGEX.test(url.hostname)) {
    const postId = url.pathname.match(INSTAGRAM_POST_PATH_REGEX)?.[1];
    return postId ? `https://www.instagram.com/reels/${postId}/` : rawUrl;
  }
  const mapPlacePageUrl = getMapPlacePageUrl(rawUrl);
  if (mapPlacePageUrl) return mapPlacePageUrl;
  if (url.hostname !== "blog.naver.com") return rawUrl;
  const [pathBlogId, pathLogNo] = url.pathname.split("/").filter(Boolean);
  const blogId = url.searchParams.get("blogId") || pathBlogId || "";
  const logNo = url.searchParams.get("logNo") || pathLogNo || "";
  return /^[\w-]+$/.test(blogId) && /^\d+$/.test(logNo)
    ? `https://m.blog.naver.com/${blogId}/${logNo}`
    : rawUrl;
};

/**
 * 읽을 주소가 로그인 화면으로 보내졌을 때 이어서 시도할 같은 글의 다른 주소들입니다.
 * 인스타그램은 요청 제한이 주소 형태(`/reels/`·`/p/`)별로 따로 걸려, 한쪽이 막혀도 다른 쪽은 열리는 경우가 많습니다.
 */
export const getAlternatePageUrls = (rawUrl) => {
  const url = new URL(rawUrl);
  if (!INSTAGRAM_HOST_REGEX.test(url.hostname)) return [];
  const postId = url.pathname.match(INSTAGRAM_POST_PATH_REGEX)?.[1];
  return postId ? [`https://www.instagram.com/p/${postId}/`] : [];
};

export const extractYoutubeVideoId = (url) => {
  if (!url || typeof url !== "string") return null;
  const match = url.match(YT_ID_REGEX);
  return match ? match[1] : null;
};

/**
 * YouTube 영상 분석 방식을 공식 메타데이터만으로 판정합니다(/analyze와 /scraps/ingest 공용).
 * 길이를 모르거나 0(라이브 등)이면 영상 자체는 분석하지 않습니다.
 */
export const resolveYoutubeAnalysisPlan = (meta) => {
  const seconds = Number.isFinite(meta?.seconds) && meta.seconds > 0 ? meta.seconds : null;
  if (seconds !== null && seconds <= YOUTUBE_MULTIMODAL_FALLBACK_MAX_SECONDS) {
    return { mode: "video", lowResVideo: seconds > YOUTUBE_AI_MAX_SECONDS, seconds };
  }
  const description = typeof meta?.description === "string" ? meta.description.trim() : "";
  return {
    mode: description.length >= YOUTUBE_MIN_DESCRIPTION_CHARS ? "text" : "skip",
    lowResVideo: false,
    seconds,
  };
};

/**
 * 공식 YouTube 메타데이터(제목·채널·길이·태그·설명)를 AI 입력 텍스트로 구성합니다.
 */
export const buildYoutubeMetadataContent = ({ title, channel, seconds, tags, description }) => {
  const lines = [title ? `Title: ${title}` : "", channel ? `Channel: ${channel}` : ""];
  if (seconds) {
    lines.push(`Duration: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
  }
  if (Array.isArray(tags) && tags.length > 0) {
    lines.push(`Tags: ${tags.slice(0, 10).join(", ")}`);
  }
  const header = lines.filter(Boolean).join("\n");
  const desc = typeof description === "string" ? description.trim() : "";
  return desc ? `${header}\n\n[Official Video Description]\n${desc.slice(0, 6000)}` : header;
};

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

export const generateBasicTags = (url, isYoutubeVideo = false) => {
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

const parseGithubRepoUrl = (url) => {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host !== "github.com") return null;
    const match = u.pathname.match(/^\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/(?:tree\/[^/]+)?)?\/?$/);
    if (!match) return null;
    const [, owner, repo] = match;
    if (GITHUB_RESERVED_SEGMENTS.has(owner.toLowerCase())) return null;
    return { owner, repo };
  } catch {
    return null;
  }
};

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

export const decodeHtmlEntities = (text = "") =>
  String(text)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0?39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = Number(dec);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    });

/**
 * Parses HTML metadata and readable body text using Cloudflare Workers' streaming HTMLRewriter
 * (with a regex fallback for non-Workers test environments).
 */
export const parseHtmlWithRewriter = async (html, targetUrl, maxBodyChars = DEFAULT_BODY_CHARS) => {
  if (typeof globalThis.HTMLRewriter !== "function") {
    const rawTitleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const ogTitleMatch = html.match(/<meta[^>]+(?:property|name)=["']og:title["'][^>]+content=["']([^"']*)["']/i);
    const ogDescMatch = html.match(/<meta[^>]+(?:property|name)=["'](?:og:)?description["'][^>]+content=["']([^"']*)["']/i);
    const ogImgMatch = html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']*)["']/i);
    const robotsMetaEntries = [];
    let tdmReservation = "";
    const metaTagRegex = /<meta\b[^>]*>/gi;
    for (const tagMatch of html.matchAll(metaTagRegex)) {
      const tag = tagMatch[0];
      const nameMatch = tag.match(/\bname=["']([^"']*)["']/i);
      const contentMatch = tag.match(/\bcontent=["']([^"']*)["']/i);
      if (!nameMatch || !contentMatch) continue;
      const metaName = nameMatch[1].trim().toLowerCase();
      const metaVal = decodeHtmlEntities(contentMatch[1]).trim();
      if (metaName === "tdm-reservation") {
        tdmReservation = metaVal;
      } else if (metaName === "robots" || metaName === "ohmyscrapbot" || metaName === "ai") {
        robotsMetaEntries.push({ name: metaName, content: metaVal });
      }
    }
    const stripped = html
      .replace(/<(script|style|noscript|template|svg)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ");
    return {
      metaTitle: decodeHtmlEntities((ogTitleMatch?.[1] || "").trim()),
      docTitle: decodeHtmlEntities((rawTitleMatch?.[1] || "").trim()),
      description: decodeHtmlEntities((ogDescMatch?.[1] || "").trim()),
      ogImage: sanitizeHttpUrl(decodeHtmlEntities(ogImgMatch?.[1] || ""), targetUrl),
      iconHref: null,
      bodyText: decodeHtmlEntities(stripped).replace(/\s+/g, " ").trim().slice(0, maxBodyChars),
      aiOptOut: hasAiOptOutMeta(robotsMetaEntries, tdmReservation),
    };
  }

  let ogTitle = "";
  let twitterTitle = "";
  let docTitle = "";
  let ogDesc = "";
  let metaDesc = "";
  let twitterDesc = "";
  let ogImageRaw = "";
  let twitterImageRaw = "";
  let appleIconRaw = "";
  let pngIconRaw = "";
  let genericIconRaw = "";
  const robotsMetaEntries = [];
  let tdmReservation = "";
  // all: 본문 전체, main: 사이트 메뉴·머리글·바닥글을 뺀 본문
  const createBuffer = () => ({ chunks: [], length: 0 });
  const preferred = { all: createBuffer(), main: createBuffer() };
  const fallback = { all: createBuffer(), main: createBuffer() };

  let inTitle = false;
  let ignoredDepth = 0;
  let captureDepth = 0;
  let contentDepth = 0;
  let chromeDepth = 0;

  const append = (buffer, text) => {
    if (!text || buffer.length >= maxBodyChars) return;
    buffer.chunks.push(text);
    buffer.length += text.length;
  };
  const push = (buffers, text) => {
    append(buffers.all, text);
    if (chromeDepth === 0) append(buffers.main, text);
  };
  const pushPreferred = (text) => push(preferred, text);
  const pushFallback = (text) => push(fallback, text);
  const enterChrome = (el) => {
    if (el.selfClosing) return;
    chromeDepth += 1;
    el.onEndTag(() => {
      chromeDepth = Math.max(0, chromeDepth - 1);
    });
  };

  const rewriter = new globalThis.HTMLRewriter()
    .on("meta", {
      element(el) {
        const prop = (el.getAttribute("property") || el.getAttribute("name") || "").toLowerCase();
        const content = el.getAttribute("content") || "";
        if (!prop || !content) return;
        if (prop === "og:title" && !ogTitle) ogTitle = content;
        else if (prop === "twitter:title" && !twitterTitle) twitterTitle = content;
        else if (prop === "og:description" && !ogDesc) ogDesc = content;
        else if (prop === "description" && !metaDesc) metaDesc = content;
        else if (prop === "twitter:description" && !twitterDesc) twitterDesc = content;
        else if (prop === "og:image" && !ogImageRaw) ogImageRaw = content;
        else if (prop === "twitter:image" && !twitterImageRaw) twitterImageRaw = content;
        else if (prop === "tdm-reservation" && !tdmReservation) tdmReservation = content;
        else if (prop === "robots" || prop === "ohmyscrapbot" || prop === "ai") {
          robotsMetaEntries.push({ name: prop, content: decodeHtmlEntities(content) });
        }
      },
    })
    .on("link", {
      element(el) {
        const rel = (el.getAttribute("rel") || "").toLowerCase();
        const href = el.getAttribute("href") || "";
        if (!rel || !href) return;
        if (rel.includes("apple-touch-icon") && !appleIconRaw) {
          appleIconRaw = href;
        } else if (rel.includes("icon") && (el.getAttribute("type") || "").toLowerCase() === "image/png" && !pngIconRaw) {
          pngIconRaw = href;
        } else if (rel.includes("icon") && !genericIconRaw) {
          genericIconRaw = href;
        }
      },
    })
    .on("title", {
      element(el) {
        if (el.selfClosing) return;
        inTitle = true;
        el.onEndTag(() => {
          inTitle = false;
        });
      },
      text(chunk) {
        if (inTitle && docTitle.length < 500) {
          docTitle += chunk.text;
        }
      },
    })
    .on("script, style, noscript, template, svg", {
      element(el) {
        if (el.selfClosing) return;
        ignoredDepth += 1;
        el.onEndTag(() => {
          ignoredDepth = Math.max(0, ignoredDepth - 1);
        });
      },
    })
    .on("main, article", {
      element(el) {
        if (el.selfClosing) return;
        contentDepth += 1;
        el.onEndTag(() => {
          contentDepth = Math.max(0, contentDepth - 1);
        });
      },
    })
    .on("nav", { element: enterChrome })
    .on("header, footer", {
      element(el) {
        // 글 안의 머리글에는 제목이나 요약이 있으므로 남깁니다.
        if (contentDepth === 0) enterChrome(el);
      },
    })
    .on("p, h1, h2, h3, li, blockquote, article", {
      element(el) {
        if (el.selfClosing || ignoredDepth > 0) return;
        captureDepth += 1;
        el.onEndTag(() => {
          captureDepth = Math.max(0, captureDepth - 1);
          pushPreferred(" ");
          if (ignoredDepth === 0) {
            pushFallback(" ");
          }
        });
      },
    })
    .on("div, section", {
      element(el) {
        if (el.selfClosing) return;
        el.onEndTag(() => {
          if (ignoredDepth === 0) {
            pushFallback(" ");
          }
        });
      },
    })
    .on("br", {
      element() {
        if (ignoredDepth > 0) return;
        if (captureDepth > 0) pushPreferred(" ");
        pushFallback(" ");
      },
    })
    .on("body", {
      text(chunk) {
        if (ignoredDepth > 0 || !chunk.text) return;
        if (captureDepth > 0) {
          pushPreferred(chunk.text);
        }
        pushFallback(chunk.text);
      },
    });

  const transformed = rewriter.transform(
    new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
  );
  await transformed.text();

  const metaTitle = decodeHtmlEntities((ogTitle || twitterTitle).trim());
  const cleanDocTitle = decodeHtmlEntities(docTitle.trim());
  const description = decodeHtmlEntities((ogDesc || metaDesc || twitterDesc).trim());
  const ogImage = sanitizeHttpUrl(decodeHtmlEntities((ogImageRaw || twitterImageRaw).trim()), targetUrl);
  const iconHref =
    sanitizeHttpUrl(decodeHtmlEntities((appleIconRaw || pngIconRaw || genericIconRaw).trim()), targetUrl) ||
    null;
  const toText = ({ chunks }) => decodeHtmlEntities(chunks.join("")).replace(/\s+/g, " ").trim();
  const pickText = (key) => {
    const preferredText = toText(preferred[key]);
    return preferredText.length >= 40 ? preferredText : toText(fallback[key]) || preferredText;
  };
  const allText = pickText("all");
  const mainText = pickText("main");
  // 본문을 header 등에 넣은 사이트에서 내용을 잃지 않도록, 너무 적게 남으면 전체를 씁니다.
  const isMainTextEnough = mainText.length >= Math.max(MIN_MAIN_TEXT_CHARS, allText.length * 0.1);
  const bodyText = (isMainTextEnough ? mainText : allText).slice(0, maxBodyChars);

  return {
    metaTitle,
    docTitle: cleanDocTitle,
    description,
    ogImage,
    iconHref,
    bodyText,
    aiOptOut: hasAiOptOutMeta(robotsMetaEntries, tdmReservation),
  };
};

/**
 * 제목 말고 읽을 내용이 있는지 봅니다. 앱 설치 안내나 스크립트로만 그리는 화면은 제목만 옵니다.
 * 장소 소개나 짧은 글처럼 본문이 비어 있어도 설명이 따로 있으면 내용이 있는 것으로 봅니다.
 */
const hasReadableContent = ({ metaTitle, docTitle, description, bodyText }) => {
  const titles = [metaTitle, docTitle].filter(Boolean);
  if (description && !titles.includes(description)) return true;
  const body = titles.reduce((text, title) => text.split(title).join(" "), bodyText || "");
  return body.replace(/\s+/g, " ").trim().length >= MIN_READABLE_BODY_CHARS;
};

/**
 * 원문을 읽지 못한 링크의 저장 정보를 만듭니다.
 * pageTitle: 본문은 없었지만 페이지가 알려준 제목
 * allowUrlContext: 구글이 대신 읽어도 되는지 여부. 사이트가 거부 의사를 밝힌 경우에는 켜지 않습니다.
 */
export const buildFallbackScrapOnServer = (url, language = "en", shareContext = null, options = {}) => {
  const {
    skipCode = "CONTENT_RESTRICTED",
    skipReasonKey = "contentRestrictedSkip",
    allowShareTextAi = true,
    pageTitle = "",
    allowUrlContext = false,
  } = options || {};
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

  const siteLabel = siteMeta?.label || hostname || getMessage(language, "untitled");
  const rawShareTitle =
    typeof shareContext?.title === "string"
      ? shareContext.title.replace(/https?:\/\/[^\s<>"']+/gi, "").replace(/\s+/g, " ").trim()
      : "";
  const shareTitle =
    rawShareTitle && !/^\d+$/.test(rawShareTitle) ? rawShareTitle.slice(0, 300) : "";
  const shareText =
    typeof shareContext?.text === "string"
      ? shareContext.text.replace(/https?:\/\/[^\s<>"']+/gi, "").replace(/\s+/g, " ").trim().slice(0, 2000)
      : "";

  let title = getMessage(language, "fallbackSiteTitle", { site: siteLabel });
  let hasMeaningfulTitle = false;
  if (shareTitle) {
    title = shareTitle;
    hasMeaningfulTitle = true;
  } else if (pageTitle) {
    title = pageTitle;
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

  if (allowShareTextAi && !isYoutube && combinedShareText.length >= 40) {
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
      allowUrlContext,
      fallbackSiteLabel: siteLabel,
      titleMissing: !hasMeaningfulTitle,
      isYoutubeVideo: false,
      useVideoMultimodal: false,
      lowResVideo: false,
      skipCode: null,
      contentTypeHint: siteMeta?.contentTypeHint || null,
    };
  }

  return {
    title,
    thumbnail,
    content: title,
    description: shareText || "",
    skipAi: true,
    skipReason: getMessage(language, skipReasonKey),
    skipCode,
    contentRestricted: true,
    usedShareText: false,
    allowUrlContext,
    fallbackSiteLabel: siteLabel,
    titleMissing: !hasMeaningfulTitle,
    isYoutubeVideo: isYoutube,
    useVideoMultimodal: false,
    lowResVideo: false,
    contentTypeHint: isYoutube ? "video" : siteMeta?.contentTypeHint || null,
  };
};

export const buildInitialPendingScrap = ({
  uid,
  sourceType = "url",
  url = "",
  shareContext = null,
  titleHint = "",
  note = "",
  thumbnail = null,
  language = "en",
  spaceId = null,
}) => {
  const nowTs = createFirestoreTimestamp();
  const safeSpaceId =
    typeof spaceId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(spaceId.trim())
      ? spaceId.trim()
      : null;

  if (sourceType === "image") {
    const safeUrl = sanitizeHttpUrl(url) || "";
    const siteMeta = safeUrl ? getSiteMetadata(safeUrl) : null;
    const cleanTitle = (
      titleHint ||
      shareContext?.title ||
      getMessage(language, "screenshotDefaultTitle")
    ).slice(0, 500);
    const cleanNote = String(note || shareContext?.text || "").trim().slice(0, 5000);
    const baseTags = safeUrl
      ? generateBasicTags(safeUrl, false)
      : [getMessage(language, "screenshotDefaultTag")];

    return {
      userId: uid,
      sourceType: "image",
      url: safeUrl,
      title: cleanTitle,
      originalTitle: cleanTitle,
      thumbnail: thumbnail || null,
      tags: baseTags.slice(0, 10),
      contentType: siteMeta?.contentTypeHint || "general",
      fullSummary: "",
      ...(cleanNote ? { userNote: cleanNote } : {}),
      ...(safeSpaceId ? { spaceId: safeSpaceId } : {}),
      isPinned: false,
      isRead: false,
      status: "pending",
      errorMessage: null,
      createdAt: nowTs,
      updatedAt: nowTs,
    };
  }

  const fallback = buildFallbackScrapOnServer(url, language, shareContext);
  const initialTitle = (titleHint || fallback.title || getMessage(language, "untitled")).slice(0, 500);
  const cleanNote = String(note || shareContext?.text || "").trim().slice(0, 5000);
  const baseTags = applyRequiredTags(
    generateBasicTags(url, fallback.isYoutubeVideo),
    url,
    fallback.isYoutubeVideo
  );

  return {
    userId: uid,
    sourceType: "url",
    url,
    title: initialTitle,
    originalTitle: initialTitle,
    thumbnail: thumbnail || fallback.thumbnail || null,
    tags: baseTags,
    contentType: fallback.contentTypeHint || (fallback.isYoutubeVideo ? "video" : "general"),
    fullSummary: "",
    ...(cleanNote ? { userNote: cleanNote } : {}),
    ...(safeSpaceId ? { spaceId: safeSpaceId } : {}),
    isPinned: false,
    isRead: false,
    status: "pending",
    errorMessage: null,
    createdAt: nowTs,
    updatedAt: nowTs,
  };
};

const scrapeGithubOnServer = async (
  url,
  { owner, repo },
  language = "en",
  shareContext = null,
  maxReadmeChars = 10000
) => {
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}`;
  const rawReadmeUrl = `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/README.md`;

  const [apiResult, readmeResult] = await Promise.allSettled([
    (async () => {
      const res = await fetch(apiUrl, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": BOT_USER_AGENT,
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
      return res.json();
    })(),
    (async () => {
      const res = await fetch(rawReadmeUrl, {
        headers: { "User-Agent": BOT_USER_AGENT },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`GitHub Raw README HTTP ${res.status}`);
      const text = await res.text();
      return text.substring(0, maxReadmeChars);
    })(),
  ]);

  const repoData = apiResult.status === "fulfilled" ? apiResult.value : null;
  const readmeText = readmeResult.status === "fulfilled" ? readmeResult.value : "";

  if (!repoData && !readmeText.trim()) {
    return buildFallbackScrapOnServer(url, language, shareContext);
  }

  const title = repoData?.full_name || `${owner}/${repo}`;
  const description = repoData?.description || "";
  const topicsText =
    Array.isArray(repoData?.topics) && repoData.topics.length > 0
      ? `Topics: ${repoData.topics.join(", ")}`
      : "";
  const content =
    [title, description, topicsText, readmeText]
      .map((s) => (s || "").trim())
      .filter(Boolean)
      .join("\n\n") || title;

  return {
    title,
    thumbnail: `https://opengraph.githubassets.com/1/${owner}/${repo}`,
    content,
    description,
    skipAi: false,
    skipReason: "",
    contentRestricted: false,
    isYoutubeVideo: false,
    useVideoMultimodal: false,
    lowResVideo: false,
    skipCode: null,
    contentTypeHint: "tech",
  };
};

const MAP_ROUTE_MESSAGE_KEYS = { car: "mapRouteCar", transit: "mapRouteTransit", walk: "mapRouteWalk" };

/**
 * 지도 링크의 저장 정보를 만듭니다. AI에는 보내지 않고(`basicOnly`) 장소 페이지의 소개 태그, 길찾기 주소, 공유 문구만 씁니다.
 * 출발지는 집 주소일 수 있어 제목에는 넣지 않습니다.
 */
const buildMapScrap = ({ mapLink, parsed = null, language, shareContext }) => {
  const shared = parseMapShareText(shareContext);
  let title = shared.title;
  let description = shared.description;
  let thumbnail = null;
  const placeName = cleanMapPlaceName(parsed?.metaTitle);

  if (mapLink.kind === "route") {
    title = getMessage(language, MAP_ROUTE_MESSAGE_KEYS[mapLink.mode] || "mapRoute", { to: mapLink.to });
    description = [mapLink.from, mapLink.to].filter(Boolean).join(" → ");
  } else if (placeName) {
    title = placeName;
    description = parsed.description || shared.description;
    thumbnail = parsed.ogImage || null;
  }

  const hasInfo = Boolean(title);
  const site = getMessage(language, mapLink.service === "naver" ? "naverMap" : "kakaoMap");
  const finalTitle = title || getMessage(language, "fallbackSiteTitle", { site });
  return {
    title: finalTitle,
    titleMissing: !hasInfo,
    thumbnail,
    content: finalTitle,
    description,
    basicOnly: hasInfo,
    basicTags: ["Place"],
    skipAi: true,
    skipReason: hasInfo ? "" : getMessage(language, "contentRestrictedSkip"),
    skipCode: hasInfo ? "MAP_LINK" : "CONTENT_RESTRICTED",
    contentRestricted: !hasInfo,
    usedShareText: false,
    allowUrlContext: false,
    isYoutubeVideo: false,
    useVideoMultimodal: false,
    lowResVideo: false,
    contentTypeHint: "place",
  };
};

export const scrapeUrlOnServer = async ({
  url,
  checkDuration = true,
  language = "en",
  shareContext = null,
  blockedDomains = [],
  maxBodyChars = DEFAULT_BODY_CHARS,
  helpers,
}) => {
  // 0: 권리자·관리자 도메인 차단 목록 확인 (외부 요청 전 차단)
  if (isDomainBlocked(url, blockedDomains)) {
    return buildFallbackScrapOnServer(url, language, shareContext, {
      skipCode: "DOMAIN_BLOCKED",
      skipReasonKey: "domainBlockedSkip",
      allowShareTextAi: false,
    });
  }

  const isYoutube = url.includes("youtube.com") || url.includes("youtu.be");

  // 1A: YouTube (공식 oEmbed + 공식 YouTube Data API v3 메타데이터 + Gemini 공식 영상 이해)
  if (isYoutube) {
    // YouTube Data API 응답은 30일 넘게 보관할 수 없으므로 길이 판정과 AI 입력에만 쓰고,
    // 저장하는 제목·썸네일은 oEmbed, 공유 제목, 영상 ID에서만 가져옵니다.
    const fallback = buildFallbackScrapOnServer(url, language, shareContext);
    try {
      const videoId = extractYoutubeVideoId(url);
      let ytTitle = "";
      let ytChannel = "";
      let ytThumbnail = "";

      try {
        const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
        const response = await fetch(oembedUrl, {
          headers: { "User-Agent": BOT_USER_AGENT },
          signal: AbortSignal.timeout(5000),
        });
        if (response.ok) {
          const data = await response.json();
          ytTitle = data?.title || "";
          ytChannel = data?.author_name || "";
          ytThumbnail = data?.thumbnail_url || "";
        }
      } catch {
        // 제목 없이 진행합니다.
      }

      let ytMeta = null;
      if (checkDuration && videoId && typeof helpers?.fetchYoutubeMetadata === "function") {
        ytMeta = await helpers.fetchYoutubeMetadata(videoId);
      }

      if (!ytTitle && !ytMeta?.title) return fallback;

      const plan = resolveYoutubeAnalysisPlan(ytMeta);
      const skipAi = checkDuration && plan.mode === "skip";
      let skipReason = "";
      let skipCode = null;
      if (skipAi && plan.seconds === null) {
        skipCode = "VIDEO_DURATION_UNKNOWN";
        skipReason = getMessage(language, "unknownDurationBasicOnlySkip");
      } else if (skipAi) {
        skipCode = "LONG_VIDEO_NO_DESCRIPTION";
        skipReason = getMessage(language, "longVideoBasicOnlySkip", {
          min: Math.floor(plan.seconds / 60),
          sec: plan.seconds % 60,
        });
      }

      const content = buildYoutubeMetadataContent({
        title: ytTitle || ytMeta.title,
        channel: ytChannel || ytMeta?.channelTitle,
        seconds: plan.seconds,
        tags: ytMeta?.tags,
        description: ytMeta?.description,
      });

      return {
        title: ytTitle || fallback.title,
        titleMissing: !ytTitle && fallback.titleMissing,
        thumbnail: ytThumbnail || fallback.thumbnail,
        content,
        description: ytChannel ? getMessage(language, "channelPrefix", { name: ytChannel }) : "",
        skipAi,
        skipReason,
        skipCode,
        contentRestricted: false,
        isYoutubeVideo: true,
        useVideoMultimodal: plan.mode === "video",
        lowResVideo: plan.lowResVideo,
        contentTypeHint: "video",
      };
    } catch {
      return fallback;
    }
  }

  // 1B: GitHub repository root / branch tree
  const githubRepo = parseGithubRepoUrl(url);
  if (githubRepo) {
    const ghResult = await scrapeGithubOnServer(
      url,
      githubRepo,
      language,
      shareContext,
      maxBodyChars > DEFAULT_BODY_CHARS ? maxBodyChars : undefined
    );
    if (ghResult.skipAi) {
      return buildFallbackScrapOnServer(url, language, shareContext);
    }
    return ghResult;
  }

  // 2: Worker HTML fetch + HTMLRewriter parse
  try {
    const htmlResult = await helpers.fetchTargetHtml(url);
    if (!htmlResult?.ok || !htmlResult.html) {
      if (htmlResult?.reason === "domain_blocked") {
        return buildFallbackScrapOnServer(url, language, shareContext, {
          skipCode: "DOMAIN_BLOCKED",
          skipReasonKey: "domainBlockedSkip",
          allowShareTextAi: false,
        });
      }
      if (htmlResult?.reason === "robots_disallowed") {
        return buildFallbackScrapOnServer(url, language, shareContext, {
          skipCode: "ROBOTS_DISALLOWED",
          skipReasonKey: "robotsDisallowedSkip",
          allowShareTextAi: true,
        });
      }
      if (htmlResult?.reason === "ai_opt_out") {
        return buildFallbackScrapOnServer(url, language, shareContext, {
          skipCode: "AI_OPT_OUT",
          skipReasonKey: "aiOptOutSkip",
          allowShareTextAi: false,
        });
      }
      if (htmlResult?.mapLink) {
        return buildMapScrap({ mapLink: htmlResult.mapLink, language, shareContext });
      }
      return buildFallbackScrapOnServer(url, language, shareContext, {
        allowUrlContext: Boolean(htmlResult?.ok || htmlResult?.allowUrlContext),
      });
    }

    const parsed = await parseHtmlWithRewriter(htmlResult.html, url, maxBodyChars);
    const rawMetaTitle = parsed.metaTitle || parsed.docTitle || "";
    const shareTitleFallback =
      typeof shareContext?.title === "string" ? shareContext.title.trim() : "";
    let title = rawMetaTitle || shareTitleFallback || getMessage(language, "untitled");
    let description = parsed.description || "";

    const notionPageTitle = extractNotionPageTitle(url);
    const isNotionShell = NOTION_SHELL_TITLE_REGEX.test(title);
    if (notionPageTitle && isNotionShell) {
      title = notionPageTitle;
      description = "";
    }

    const thumbnail = parsed.ogImage || parsed.iconHref || null;
    const siteMeta = getSiteMetadata(url);

    if (parsed.aiOptOut) {
      const safeTitle = title || getMessage(language, "untitled");
      return {
        title: safeTitle,
        thumbnail,
        content: safeTitle,
        description: "",
        skipAi: true,
        skipReason: getMessage(language, "aiOptOutSkip"),
        skipCode: "AI_OPT_OUT",
        contentRestricted: true,
        usedShareText: false,
        isYoutubeVideo: false,
        useVideoMultimodal: false,
        lowResVideo: false,
        contentTypeHint: siteMeta?.contentTypeHint || null,
      };
    }

    if (htmlResult.mapLink) {
      return buildMapScrap({ mapLink: htmlResult.mapLink, parsed, language, shareContext });
    }

    // 제목만으로 요약하면 내용 없는 결과에 크레딧을 차감하게 되므로, 읽지 못한 페이지로 다룹니다.
    if ((isNotionShell && !notionPageTitle) || !hasReadableContent({ ...parsed, description })) {
      const isSiteName = rawMetaTitle.toLowerCase() === siteMeta?.label.toLowerCase();
      return {
        ...buildFallbackScrapOnServer(url, language, shareContext, {
          pageTitle: isNotionShell || isSiteName ? "" : rawMetaTitle,
          allowUrlContext: true,
        }),
        thumbnail,
      };
    }

    const content =
      [title, description, parsed.bodyText]
        .map((s) => (s || "").trim())
        .filter(Boolean)
        .filter((s, i, arr) => arr.indexOf(s) === i)
        .join("\n\n") || title;

    return {
      title,
      thumbnail,
      content,
      description,
      skipAi: false,
      skipReason: "",
      skipCode: null,
      contentRestricted: false,
      isYoutubeVideo: false,
      useVideoMultimodal: false,
      lowResVideo: false,
      contentTypeHint: siteMeta?.contentTypeHint || null,
    };
  } catch {
    return buildFallbackScrapOnServer(url, language, shareContext);
  }
};
