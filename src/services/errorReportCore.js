/**
 * 화면 오류를 집계용 키로 바꿉니다. 오류 문구에는 저장한 내용이나 주소가 섞일 수 있으므로
 * 오류 종류와 우리 코드의 위치(파일·줄·열)만 남깁니다.
 */
export const MAX_REPORTS_PER_PAGE = 5;

const FRAME_REGEX = /^\s*at\s|^[^\s@]*@/;
const LOCATION_REGEX = /([^/]+?)\.(?:jsx?|mjs)(?:\?[^:]*)?:(\d+):(\d+)/;
const BUILD_HASH_REGEX = /-[\w-]{8}$/;

const toKeyPart = (value, maxLength) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, maxLength);

/** 스택에서 우리 코드의 첫 위치를 `index-1-2345` 형식으로 찾습니다. 없으면 빈 문자열입니다. */
const findOwnLocation = (stack, origin) => {
  const frame = String(stack || "")
    .split("\n")
    .find((line) => FRAME_REGEX.test(line) && line.includes(`${origin}/`));
  const match = frame && LOCATION_REGEX.exec(frame);
  if (!match) return "";
  const file = toKeyPart(match[1].replace(BUILD_HASH_REGEX, ""), 12) || "file";
  return `${file}-${match[2].slice(-5)}-${match[3].slice(-7)}`;
};

/**
 * @param {"render" | "error" | "promise"} kind
 * @returns {string} 집계 키. 확장 프로그램처럼 우리 코드가 아닌 곳에서 난 오류면 빈 문자열
 */
export const describeError = (kind, error, origin) => {
  const location = findOwnLocation(error?.stack, origin);
  if (!location && kind !== "render") return "";
  const name = toKeyPart(error?.name, 10) || "unknown";
  return [kind.slice(0, 1), name, location].filter(Boolean).join("-").slice(0, 40);
};

/** 같은 오류는 페이지마다 한 번, 모두 합쳐 `MAX_REPORTS_PER_PAGE`번까지만 보냅니다. */
export const createErrorReporter = ({ send, origin }) => {
  const reported = new Set();
  return (kind, error) => {
    const key = describeError(kind, error, origin);
    if (!key || reported.has(key) || reported.size >= MAX_REPORTS_PER_PAGE) return;
    reported.add(key);
    send(key);
  };
};
