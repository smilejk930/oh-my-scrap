import { SPACE_COLOR_KEYS, SPACE_ICON_KEYS } from "./spaceMeta.js";
import { truncateMarkdownSafely } from "./markdown.js";
import { replaceCitations } from "./citations.js";

export const SHARE_ID_REGEX = /^[A-Za-z0-9_-]{16,64}$/;
export const MAX_SHARED_ITEMS = 50;
export const MAX_SHARED_ARTIFACTS = 5;
export const MAX_ARTIFACT_SOURCES = 50;
export const MAX_SHARED_NOTE_LENGTH = 1500;
export const CLONE_STORAGE_KEY = "oms_pending_clone_share_id";

const BASE62_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ALLOWED_ICONS = new Set(SPACE_ICON_KEYS);
const ALLOWED_COLORS = new Set(SPACE_COLOR_KEYS);
const ALLOWED_CONTENT_TYPES = new Set(["general", "recipe", "tech", "video", "place", "product"]);
const ALLOWED_PRESET_TYPES = new Set([
  "comparison_table",
  "action_itinerary",
  "executive_briefing",
  "draft_outline",
  "custom_prompt",
]);

const toMillis = (val) => {
  if (!val) return 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.toDate === "function") return val.toDate().getTime();
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "object" && typeof val.seconds === "number") {
    return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1e6);
  }
  return 0;
};

/**
 * http(s):// 스킴만 허용하고 data:/javascript: URL을 차단합니다.
 */
export const sanitizeSnapshotHttpUrl = (rawUrl, maxLength = 2048) => {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > maxLength || !/^https?:\/\/\S+$/i.test(trimmed)) {
    return "";
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return trimmed;
  } catch {
    return "";
  }
};

/**
 * 128-bit 엔트로피의 22자 URL-safe Base62 공개 ID를 무편향 샘플링으로 생성합니다.
 */
export const generateShareId = (length = 22) => {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("Secure random generator is unavailable");
  }

  const alphabetLen = BASE62_ALPHABET.length; // 62
  const maxUnbiasedByte = 256 - (256 % alphabetLen); // 248 (= 4 * 62)
  let out = "";

  while (out.length < length) {
    const buf = new Uint8Array(Math.max(32, (length - out.length) * 2));
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < length; i += 1) {
      if (buf[i] < maxUnbiasedByte) {
        out += BASE62_ALPHABET[buf[i] % alphabetLen];
      }
    }
  }

  return out;
};

/**
 * 공개 스냅샷 포함 가능 스크랩만 선별합니다:
 * - 스크린샷(sourceType === "image") 제외
 * - 유효한 http(s) URL 보유 및 분석 완료(ready) 상태만 허용
 * - 핀 고정 우선 + 최신 생성순 정렬
 */
export const filterShareableScraps = (scraps = []) => {
  const eligible = [];
  for (const scrap of Array.isArray(scraps) ? scraps : []) {
    if (!scrap || typeof scrap !== "object") continue;
    if (scrap.sourceType === "image") continue;
    if (scrap.status && scrap.status !== "ready") continue;
    const safeUrl = sanitizeSnapshotHttpUrl(scrap.url, 2048);
    if (!safeUrl) continue;
    eligible.push(scrap);
  }

  eligible.sort(
    (a, b) =>
      Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) ||
      toMillis(b.createdAt) - toMillis(a.createdAt)
  );

  return eligible;
};

/**
 * Firestore `sharedSpaces/{shareId}` 규칙과 프라이버시 기본값(개인 메모 기본 제외, 이미지 URL만 허용)에 맞는 스냅샷을 구성합니다.
 * 누구나 읽는 문서이므로 소유자 식별 정보(`userId`, `sourceSpaceId`)는 넣지 않습니다.
 * 인사이트의 출처는 스크랩 ID 대신 `sourceRefs`(출처 번호 순서대로 `items` 위치, 공유에 없으면 -1)로 남깁니다.
 */
export const buildSharedSpaceSnapshot = ({
  space,
  scraps = [],
  artifacts = [],
  curatorName = null,
  includeNotes = false,
}) => {
  const rawTitle = typeof space?.name === "string" ? space.name.replace(/\s+/g, " ").trim() : "";
  const title = (rawTitle || "Shared Space").slice(0, 80);
  const description =
    typeof space?.description === "string"
      ? space.description.trim().slice(0, 300)
      : "";
  const icon = ALLOWED_ICONS.has(space?.icon) ? space.icon : "folder";
  const color = ALLOWED_COLORS.has(space?.color) ? space.color : "teal";
  const cleanCurator =
    typeof curatorName === "string" && curatorName.trim()
      ? curatorName.trim().slice(0, 50)
      : null;
  const allowNotes = Boolean(includeNotes);

  const shareableScraps = filterShareableScraps(scraps).slice(0, MAX_SHARED_ITEMS);
  const items = shareableScraps.map((scrap) => {
    const cleanUrl = sanitizeSnapshotHttpUrl(scrap.url, 2048);
    const cleanThumb = sanitizeSnapshotHttpUrl(scrap.thumbnail, 500) || null;
    const itemTitle =
      typeof scrap.title === "string" && scrap.title.trim()
        ? scrap.title.replace(/\s+/g, " ").trim().slice(0, 200)
        : "Untitled";
    const tags = Array.isArray(scrap.tags)
      ? scrap.tags
          .map((t) => (typeof t === "string" ? t.trim().slice(0, 30) : ""))
          .filter(Boolean)
          .slice(0, 5)
      : [];
    const contentType = ALLOWED_CONTENT_TYPES.has(scrap.contentType)
      ? scrap.contentType
      : "general";
    const fullSummary =
      typeof scrap.fullSummary === "string" ? scrap.fullSummary.trim().slice(0, 2000) : "";
    const cleanNote =
      allowNotes && typeof scrap.userNote === "string"
        ? truncateMarkdownSafely(scrap.userNote, MAX_SHARED_NOTE_LENGTH)
        : "";

    return {
      title: itemTitle,
      url: cleanUrl,
      thumbnail: cleanThumb,
      tags,
      contentType,
      fullSummary,
      ...(cleanNote ? { userNote: cleanNote } : {}),
    };
  });

  const itemIndexById = new Map(shareableScraps.map((scrap, idx) => [scrap.id, idx]));
  const cleanArtifacts = [];
  for (const art of Array.isArray(artifacts) ? artifacts : []) {
    if (cleanArtifacts.length >= MAX_SHARED_ARTIFACTS) break;
    if (!art || typeof art !== "object") continue;
    const artTitle =
      typeof art.title === "string" ? art.title.replace(/\s+/g, " ").trim().slice(0, 200) : "";
    const sourceIds = (Array.isArray(art.sourceScrapIds) ? art.sourceScrapIds : [])
      .filter((id) => typeof id === "string" && id)
      .slice(0, MAX_ARTIFACT_SOURCES);
    const artContent =
      typeof art.content === "string"
        ? replaceCitations(art.content, ({ id, raw }) => {
            if (!id) return raw;
            const position = sourceIds.indexOf(id) + 1;
            return position > 0 ? `[Source ${position}]` : "";
          })
            .trim()
            .slice(0, 10000)
        : "";
    if (!artTitle || !artContent) continue;
    cleanArtifacts.push({
      presetType: ALLOWED_PRESET_TYPES.has(art.presetType)
        ? art.presetType
        : "executive_briefing",
      title: artTitle,
      content: artContent,
      sourceRefs: sourceIds.map((id) => itemIndexById.get(id) ?? -1),
    });
  }

  return {
    title,
    description,
    icon,
    color,
    curatorName: cleanCurator,
    includeNotes: allowNotes,
    itemCount: items.length,
    items,
    artifacts: cleanArtifacts,
  };
};
