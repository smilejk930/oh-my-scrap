export const CURATOR_NAME_MAX_LENGTH = 50;

const toComparableName = (value) =>
  typeof value === "string"
    ? value.trim().slice(0, CURATOR_NAME_MAX_LENGTH).trim().toLowerCase()
    : "";

/**
 * 이름이 이메일 주소와 같은지 판별합니다. 공개 스냅샷은 이름을 50자로 자르므로 같은 길이로 비교합니다.
 */
export const isEmailAsName = (name, email) => {
  const comparable = toComparableName(name);
  return Boolean(comparable) && comparable === toComparableName(email);
};

/**
 * 공개 페이지에 게시해도 되는 이름만 반환합니다. 이메일로 대체하지 않으며, 이름이 없으면 빈 문자열입니다.
 */
export const resolveCuratorName = ({ settingsName, authName, email } = {}) => {
  for (const candidate of [settingsName, authName]) {
    const trimmed = typeof candidate === "string" ? candidate.trim() : "";
    if (trimmed && !isEmailAsName(trimmed, email)) return trimmed;
  }
  return "";
};
