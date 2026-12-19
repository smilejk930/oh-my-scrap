const PLACEHOLDER_THUMBNAIL = "/placeholder.svg";
const GOOGLE_FAVICON_PREFIX = "https://www.google.com/s2/favicons";

/**
 * 스크랩 썸네일의 표시 주소를 반환합니다.
 * 예전에 저장된 Google 파비콘 주소는 사이트 도메인과 IP가 Google로 전송되므로 불러오지 않습니다.
 */
export const getScrapThumbnailSrc = (thumbnail) =>
  !thumbnail || thumbnail.startsWith(GOOGLE_FAVICON_PREFIX) ? PLACEHOLDER_THUMBNAIL : thumbnail;

/** 자리표시 이미지가 아닌 실제 썸네일이 있는지 확인합니다. */
export const hasScrapThumbnail = (thumbnail) => getScrapThumbnailSrc(thumbnail) !== PLACEHOLDER_THUMBNAIL;
