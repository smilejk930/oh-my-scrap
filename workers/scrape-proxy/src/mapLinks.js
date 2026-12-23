/**
 * 네이버 지도·카카오맵 주소에서 장소와 길찾기 정보를 읽습니다.
 * 지도 화면은 스크립트로만 그려져 본문이 없으므로, 장소는 정보가 있는 주소로 바꿔 읽고 길찾기는 주소에 적힌 내용만 씁니다.
 */

const NAVER_PLACE_PAGE_HOST = "pcmap.place.naver.com";
const KAKAO_PLACE_PAGE_HOST = "place.map.kakao.com";
const NAVER_HOSTS = new Set(["map.naver.com", "m.map.naver.com", "m.place.naver.com", NAVER_PLACE_PAGE_HOST]);
const KAKAO_HOSTS = new Set(["map.kakao.com", "m.map.kakao.com", "applink.map.kakao.com", KAKAO_PLACE_PAGE_HOST]);

const PLACE_ID_REGEX = /^\d{1,20}$/;
const NAVER_ROUTE_MODES = { 1: "car", 2: "transit", 4: "walk", car: "car", transit: "transit", walk: "walk" };
const KAKAO_ROUTE_MODES = { car: "car", traffic: "transit", walk: "walk" };
/** 장소 이름 대신 서비스 이름만 온 제목 */
const SERVICE_TITLE_REGEX = /^(?:네이버\s*(?:지도|플레이스)?|naver(?:\s*map)?|카카오\s*맵|kakao\s*map)$/i;
const TITLE_SUFFIX_REGEX = /\s*(?::\s*네이버|\|\s*카카오맵)$/;

const cleanText = (value) =>
  String(value || "").replace(/\p{Cc}+/gu, " ").replace(/\s+/g, " ").trim();

const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const placeOrOther = (service, placeId) =>
  PLACE_ID_REGEX.test(placeId || "") ? { service, kind: "place", placeId } : { service, kind: "other" };

const routeOrOther = (service, from, to, mode) => {
  const destination = cleanText(to);
  return destination
    ? { service, kind: "route", from: cleanText(from), to: destination, mode: mode || null }
    : { service, kind: "other" };
};

const parseNaverMap = (url) => {
  const params = url.searchParams;
  const segments = url.pathname.split("/").filter(Boolean);
  if (url.hostname.endsWith("place.naver.com")) {
    return placeOrOther("naver", segments.find((part) => PLACE_ID_REGEX.test(part)) || params.get("id"));
  }
  if (params.get("eText")) {
    return routeOrOther("naver", params.get("sText"), params.get("eText"), NAVER_ROUTE_MODES[params.get("routeType")]);
  }
  const directionsAt = segments.indexOf("directions");
  if (directionsAt >= 0) {
    // /p/directions/{x,y,이름,…}/{x,y,이름,…}/{경유지 또는 -}/{이동 수단}
    const [start = "", goal = "", , mode] = segments.slice(directionsAt + 1);
    const nameOf = (point) => safeDecode(point.split(",")[2] || "");
    return routeOrOther("naver", nameOf(start), nameOf(goal), NAVER_ROUTE_MODES[mode]);
  }
  const placeAt = segments.indexOf("place");
  return placeOrOther("naver", placeAt >= 0 ? segments[placeAt + 1] : params.get("pinId"));
};

const parseKakaoMap = (url) => {
  const params = url.searchParams;
  const segments = url.pathname.split("/").filter(Boolean);
  if (url.hostname === KAKAO_PLACE_PAGE_HOST) {
    return placeOrOther("kakao", segments.find((part) => PLACE_ID_REGEX.test(part)));
  }
  // rt1은 출발지, 번호가 가장 큰 값이 도착지입니다. 그 사이는 경유지입니다.
  const lastStop = Math.max(0, ...[...params.keys()].map((key) => Number(key.match(/^rt(\d{1,2})$/)?.[1] || 0)));
  if (lastStop >= 2) {
    return routeOrOther("kakao", params.get("rt1"), params.get(`rt${lastStop}`), KAKAO_ROUTE_MODES[params.get("target")]);
  }
  return placeOrOther("kakao", segments[0] === "place" ? params.get("id") : params.get("itemId"));
};

/** 지도 주소가 아니면 null을 반환합니다. */
export const parseMapLink = (rawUrl) => {
  try {
    const url = new URL(rawUrl);
    if (NAVER_HOSTS.has(url.hostname)) return parseNaverMap(url);
    if (KAKAO_HOSTS.has(url.hostname)) return parseKakaoMap(url);
    return null;
  } catch {
    return null;
  }
};

/** 장소 정보가 있는 주소. 이미 그 사이트의 주소이면 사이트가 옮겨 주는 대로 따르도록 바꾸지 않습니다. */
export const getMapPlacePageUrl = (rawUrl) => {
  const link = parseMapLink(rawUrl);
  if (link?.kind !== "place") return null;
  const pageHost = link.service === "naver" ? NAVER_PLACE_PAGE_HOST : KAKAO_PLACE_PAGE_HOST;
  if (new URL(rawUrl).hostname === pageHost) return null;
  return link.service === "naver"
    ? `https://${pageHost}/place/${link.placeId}/home`
    : `https://${pageHost}/${link.placeId}`;
};

/** 장소 페이지 제목에서 상호만 남깁니다. 서비스 이름뿐이면 빈 문자열입니다. */
export const cleanMapPlaceName = (title) => {
  const name = cleanText(title).replace(TITLE_SUFFIX_REGEX, "").trim();
  return SERVICE_TITLE_REGEX.test(name) ? "" : name;
};

/** 지도 앱이 보낸 공유 문구에서 주소(URL)와 앱 이름을 빼고 첫 줄을 제목, 나머지를 설명으로 나눕니다. */
export const parseMapShareText = (shareContext) => {
  const lines = [shareContext?.title, shareContext?.text]
    .filter((value) => typeof value === "string")
    .join("\n")
    .replace(/https?:\/\/[^\s<>"']+/gi, "")
    .split("\n")
    .map((line) => cleanText(line.replace(/^\s*\[(?:네이버\s*지도|카카오\s*맵)\]/, "")))
    .filter((line, index, all) => line && !SERVICE_TITLE_REGEX.test(line) && all.indexOf(line) === index);
  return { title: lines[0] || "", description: lines.slice(1).join("\n") };
};
