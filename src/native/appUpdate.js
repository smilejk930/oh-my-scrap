import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { fetchWithTimeout, getProxyBaseUrl } from "../services/scraper";
import { sanitizeHttpUrl } from "../utils/externalLink";

/** 서버가 정한 최소 버전보다 낮으면 업데이트 주소를, 아니면 빈 문자열을 반환합니다. */
export const getRequiredUpdateUrl = (build, policy) => {
  const current = Number(build);
  const minimum = Number(policy?.minVersionCode);
  if (!(current > 0) || !(minimum > 0) || current >= minimum) return "";
  return sanitizeHttpUrl(policy.updateUrl) || "";
};

const checkRequiredUpdate = async () => {
  const [{ build }, response] = await Promise.all([
    App.getInfo(),
    fetchWithTimeout(`${getProxyBaseUrl()}/health`, { cache: "no-store" }),
  ]);
  if (!response.ok) throw new Error(`Version check failed: ${response.status}`);
  const { app } = await response.json();
  return getRequiredUpdateUrl(build, app?.[Capacitor.getPlatform()]);
};

/**
 * 앱을 열 때와 다시 돌아올 때 확인합니다. 확인에 실패하면 이전 상태를 유지해 오프라인 사용을 막지 않습니다.
 */
export const subscribeRequiredUpdate = (onChange) => {
  let active = true;
  const check = async () => {
    try {
      const url = await checkRequiredUpdate();
      if (active) onChange(url);
    } catch (error) {
      console.warn("Failed to check the app version:", error);
    }
  };
  void check();
  const listener = App.addListener("resume", check);
  return () => {
    active = false;
    void listener.then((handle) => handle.remove());
  };
};

/** 앱 밖 주소로 이동하면 Capacitor가 Android에 넘기므로, 앱 내 브라우저가 아닌 Play 스토어 앱이 열립니다. */
export const openUpdatePage = (url) => {
  const safeUrl = sanitizeHttpUrl(url);
  if (safeUrl) window.location.assign(safeUrl);
};
