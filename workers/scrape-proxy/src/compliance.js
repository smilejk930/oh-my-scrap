export const BOT_NAME = "OhMyScrapBot";
export const BOT_USER_AGENT = "OhMyScrapBot/1.0 (+https://ohmyscrap.app/bot)";
export const MAX_BLOCKED_DOMAINS = 200;

const HOSTNAME_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

const AI_OPT_OUT_DIRECTIVES = new Set(["noai", "noimageai", "nosnippet", "none"]);
const MAX_SNIPPET_ZERO_REGEX = /^max-snippet\s*:\s*0$/i;
const X_ROBOTS_VALUE_DIRECTIVES = new Set([
  "max-snippet",
  "max-image-preview",
  "max-video-preview",
  "unavailable_after",
]);
const ALLOWED_SCRAPE_MIME_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "text/plain",
]);
const MAX_ROBOTS_RULES = 2000;

/**
 * 도메인 또는 URL 문자열을 정규화된 호스트명(소문자, www./선행 *./후행 . 제거)으로 변환합니다.
 */
export const normalizeDomainEntry = (raw) => {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;

  cleaned = cleaned
    .replace(/^https?:\/\//i, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/^\*\./, "")
    .replace(/^www\./, "")
    .replace(/\.+$/, "");

  if (!cleaned || cleaned.length > 253) return null;
  if (!HOSTNAME_REGEX.test(cleaned)) return null;
  return cleaned;
};

/**
 * 배열 또는 쉼표/줄바꿈 구분 문자열을 중복 제거·정렬된 도메인 목록으로 정규화합니다.
 */
export const normalizeBlockedDomains = (rawInput) => {
  let items = [];
  if (Array.isArray(rawInput)) {
    items = rawInput;
  } else if (typeof rawInput === "string") {
    items = rawInput.split(/[\r\n,]+/);
  } else {
    return [];
  }

  const seen = new Set();
  for (const item of items) {
    const normalized = normalizeDomainEntry(item);
    if (normalized) {
      seen.add(normalized);
    }
  }
  return Array.from(seen).sort().slice(0, MAX_BLOCKED_DOMAINS);
};

/**
 * 관리자 API(/admin/policy)에서 전달된 blockedDomains 배열을 엄격하게 검증합니다.
 */
export const validateBlockedDomainsInput = (rawList) => {
  if (rawList === undefined || rawList === null) {
    return { ok: true, domains: [] };
  }
  if (!Array.isArray(rawList)) {
    return {
      ok: false,
      error: "blockedDomains must be an array of domain strings.",
      invalidEntry: null,
    };
  }

  const seen = new Set();
  for (const item of rawList) {
    if (typeof item !== "string") {
      return {
        ok: false,
        error: "Each blocked domain entry must be a string.",
        invalidEntry: String(item),
      };
    }
    const trimmed = item.trim();
    if (!trimmed) continue;

    const normalized = normalizeDomainEntry(trimmed);
    if (!normalized) {
      return {
        ok: false,
        error: `Invalid domain format: ${trimmed}`,
        invalidEntry: trimmed,
      };
    }
    seen.add(normalized);
  }

  const domains = Array.from(seen).sort();
  if (domains.length > MAX_BLOCKED_DOMAINS) {
    return {
      ok: false,
      error: `At most ${MAX_BLOCKED_DOMAINS} blocked domains are allowed.`,
      invalidEntry: null,
    };
  }

  return { ok: true, domains };
};

/**
 * 대상 URL 또는 호스트명이 차단 목록(서브도메인 포함)에 해당하는지 확인합니다.
 */
export const isDomainBlocked = (hostnameOrUrl, blockedDomains = []) => {
  if (!hostnameOrUrl || !Array.isArray(blockedDomains) || blockedDomains.length === 0) {
    return false;
  }
  if (typeof hostnameOrUrl !== "string") return false;

  const trimmed = hostnameOrUrl.trim();
  if (!trimmed) return false;

  let rawHost = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      rawHost = new URL(trimmed).hostname;
    } catch {
      return false;
    }
  }

  const host = rawHost
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "")
    .replace(/^www\./, "");
  if (!host) return false;

  for (const entry of blockedDomains) {
    if (typeof entry !== "string") continue;
    const domain = entry.trim().toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");
    if (!domain) continue;
    if (host === domain || host.endsWith(`.${domain}`)) {
      return true;
    }
  }
  return false;
};

/**
 * HTML/텍스트 스크래핑에 허용된 Content-Type(빈 값, text/html, application/xhtml+xml, text/plain)인지 판별합니다.
 */
export const isAllowedScrapeContentType = (contentTypeHeader = "") => {
  if (typeof contentTypeHeader !== "string" || !contentTypeHeader.trim()) {
    return true;
  }
  const mime = contentTypeHeader.split(";")[0].trim().toLowerCase();
  if (!mime) return true;
  return ALLOWED_SCRAPE_MIME_TYPES.has(mime);
};

const isBotTargetMatch = (target) =>
  !target ||
  target === "*" ||
  target === "all" ||
  target === "ohmyscrapbot" ||
  target.startsWith("ohmyscrapbot/");

const matchesAiOptOutDirectiveList = (rawText, { applyTargetFilter = false, currentTarget = "" } = {}) => {
  const normalized = String(rawText || "")
    .trim()
    .toLowerCase()
    .replace(/:\s+/g, ":");
  if (!normalized) return false;

  if (MAX_SNIPPET_ZERO_REGEX.test(normalized)) {
    return !applyTargetFilter || isBotTargetMatch(currentTarget);
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    if (token === "noai" || token === "noimageai") {
      return true;
    }
    if (token === "nosnippet" || token === "none" || MAX_SNIPPET_ZERO_REGEX.test(token)) {
      if (!applyTargetFilter || isBotTargetMatch(currentTarget)) {
        return true;
      }
    }
  }
  return false;
};

/**
 * HTTP 응답 헤더(TDM-Reservation: 1, X-Robots-Tag)에 AI/발췌 거부 신호가 있는지 검사합니다.
 */
export const hasAiOptOutHeaders = (headers) => {
  if (!headers || typeof headers.get !== "function") return false;

  const tdmReservation = (headers.get("tdm-reservation") || "").trim();
  if (tdmReservation === "1") {
    return true;
  }

  const xRobotsTag = headers.get("x-robots-tag");
  if (!xRobotsTag) return false;

  let currentTarget = "";
  for (const rawPart of xRobotsTag.split(",")) {
    let part = rawPart.trim();
    if (!part) continue;

    const colonMatch = part.match(/^([a-z0-9_.*-]+(?:\/[a-z0-9_.*-]+)?)\s*:\s*(.*)$/i);
    if (colonMatch && !X_ROBOTS_VALUE_DIRECTIVES.has(colonMatch[1].toLowerCase())) {
      currentTarget = colonMatch[1].trim().toLowerCase();
      part = colonMatch[2].trim();
    }

    if (matchesAiOptOutDirectiveList(part, { applyTargetFilter: true, currentTarget })) {
      return true;
    }
  }

  return false;
};

/**
 * HTML <meta> 태그 목록(robots, ohmyscrapbot, ai, tdm-reservation)에서 AI/발췌 거부 신호를 검사합니다.
 */
export const hasAiOptOutMeta = (metaEntries = [], tdmReservationValue = "") => {
  if (String(tdmReservationValue || "").trim() === "1") {
    return true;
  }
  if (!Array.isArray(metaEntries) || metaEntries.length === 0) {
    return false;
  }

  for (const entry of metaEntries) {
    const name = String(entry?.name || "").trim().toLowerCase();
    if (name !== "robots" && name !== "ohmyscrapbot" && name !== "ai") {
      continue;
    }
    const content = String(entry?.content || "");
    for (const part of content.split(",")) {
      if (matchesAiOptOutDirectiveList(part)) {
        return true;
      }
      const normalized = part.trim().toLowerCase().replace(/:\s+/g, ":");
      for (const token of normalized.split(/\s+/).filter(Boolean)) {
        if (AI_OPT_OUT_DIRECTIVES.has(token) || MAX_SNIPPET_ZERO_REGEX.test(token)) {
          return true;
        }
      }
    }
  }

  return false;
};

const isOurBotAgent = (agent) => agent === "ohmyscrapbot" || agent.startsWith("ohmyscrapbot/");

/**
 * RFC 9309 호환 robots.txt 파서 (OhMyScrapBot 전용 규칙 및 User-agent: * 규칙 모두 추출)
 */
export const parseRobotsTxt = (text = "") => {
  const cleanedText = String(text || "").replace(/^\uFEFF/, "");
  const lines = cleanedText.split(/\r?\n/);

  let currentAgents = [];
  let sawDirectiveInGroup = false;
  let hasSpecificGroup = false;
  const specificRules = [];
  const wildcardRules = [];
  let ruleCount = 0;

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf("#");
    const line = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!line) continue;

    const match = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!match) continue;

    const field = match[1].toLowerCase();
    const value = match[2].trim();

    if (field === "user-agent") {
      if (sawDirectiveInGroup) {
        currentAgents = [];
        sawDirectiveInGroup = false;
      }
      const agent = value.toLowerCase();
      if (agent) {
        currentAgents.push(agent);
        if (isOurBotAgent(agent)) {
          hasSpecificGroup = true;
        }
      }
      continue;
    }

    if (field !== "allow" && field !== "disallow") {
      continue;
    }

    sawDirectiveInGroup = true;
    if (!value) {
      continue;
    }

    const pattern = value.startsWith("/") || value.startsWith("*") ? value : `/${value}`;
    const rule = { type: field, pattern };

    if (currentAgents.some(isOurBotAgent)) {
      specificRules.push(rule);
      ruleCount += 1;
    }
    if (currentAgents.includes("*")) {
      wildcardRules.push(rule);
      ruleCount += 1;
    }

    if (ruleCount >= MAX_ROBOTS_RULES) {
      break;
    }
  }

  return {
    hasSpecificGroup,
    specificRules,
    wildcardRules,
  };
};

/**
 * ReDoS 안전 선형 시간 robots.txt 경로 와일드카드(*, $) 매처
 */
export const matchRobotsPattern = (pattern, path) => {
  if (typeof pattern !== "string" || typeof path !== "string") return false;
  const collapsed = pattern.replace(/\*+/g, "*");
  const anchoredEnd = collapsed.endsWith("$");
  const core = anchoredEnd ? collapsed.slice(0, -1) : collapsed;
  const parts = core.split("*");

  if (!path.startsWith(parts[0])) {
    return false;
  }

  let pos = parts[0].length;
  if (parts.length === 1) {
    return anchoredEnd ? pos === path.length : true;
  }

  for (let i = 1; i < parts.length; i += 1) {
    const part = parts[i];
    const isLast = i === parts.length - 1;
    if (isLast && anchoredEnd) {
      if (!part) return true;
      return path.length - part.length >= pos && path.endsWith(part);
    }
    if (!part) continue;
    const foundIdx = path.indexOf(part, pos);
    if (foundIdx === -1) return false;
    pos = foundIdx + part.length;
  }

  return true;
};

/**
 * 파싱된 robots.txt 규칙으로 경로 허용 여부를 판정합니다.
 * - OhMyScrapBot 전용 그룹이 있으면 해당 그룹만, 없으면 User-agent: * 그룹을 평가합니다.
 * - 최장 패턴 일치 우선, 동률 시 Allow 우선(RFC 9309).
 */
export const isPathAllowedByRobots = (parsedRobots, pathnameAndSearch = "/") => {
  if (!parsedRobots) return true;
  const rules = parsedRobots.hasSpecificGroup
    ? parsedRobots.specificRules
    : parsedRobots.wildcardRules;
  if (!Array.isArray(rules) || rules.length === 0) {
    return true;
  }

  const targetPath =
    typeof pathnameAndSearch === "string" && pathnameAndSearch.startsWith("/")
      ? pathnameAndSearch
      : `/${String(pathnameAndSearch || "")}`;

  let bestMatch = null;
  for (const rule of rules) {
    if (!rule?.pattern) continue;
    if (!matchRobotsPattern(rule.pattern, targetPath)) continue;

    const specificity = rule.pattern.length;
    if (
      !bestMatch ||
      specificity > bestMatch.specificity ||
      (specificity === bestMatch.specificity && rule.type === "allow")
    ) {
      bestMatch = { type: rule.type, specificity };
    }
  }

  return bestMatch ? bestMatch.type === "allow" : true;
};
