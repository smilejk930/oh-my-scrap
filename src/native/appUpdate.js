import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { AppUpdate, AppUpdateAvailability } from "@capawesome/capacitor-app-update";
import { fetchWithTimeout, getProxyBaseUrl } from "../services/scraper";
import { sanitizeHttpUrl } from "../utils/externalLink";
import { IOS_APP_STORE_ID } from "./appStore";
import { hasOpenOverlay } from "./backButton";

const UPDATE_PROMPTED_KEY = "oms_update_prompted_at";
const UPDATE_PROMPT_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;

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

/** 앱을 열 때와 다시 돌아올 때 확인합니다. 확인에 실패하면 이전 상태를 유지해 오프라인 사용을 막지 않습니다. */
const subscribeOnResume = (checkVersion, onResult) => {
  let active = true;
  const check = async () => {
    try {
      const result = await checkVersion();
      if (active) onResult(result);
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

export const subscribeRequiredUpdate = (onChange) => subscribeOnResume(checkRequiredUpdate, onChange);

const wasPromptedRecently = () => {
  try {
    const elapsed = Date.now() - Number(window.localStorage.getItem(UPDATE_PROMPTED_KEY));
    return elapsed >= 0 && elapsed < UPDATE_PROMPT_INTERVAL_MS;
  } catch {
    return false;
  }
};

/** 안내에 답하면 3일 동안 다시 묻지 않습니다. */
export const markUpdatePrompted = () => {
  try {
    window.localStorage.setItem(UPDATE_PROMPTED_KEY, String(Date.now()));
  } catch {
    // ignore storage failures
  }
};

const isIos = () => Capacitor.getPlatform() === "ios";

/**
 * 스토어(Google Play, App Store)에 이 사용자가 받을 수 있는 새 버전이 있으면 알립니다.
 * Play에서 설치하지 않은 앱(App Distribution)은 확인에 실패하므로 알리지 않습니다.
 */
export const subscribeAvailableUpdate = (onAvailable) => {
  // App Store에 출시하기 전에는 확인할 버전도, 열 페이지도 없습니다.
  if (isIos() && !IOS_APP_STORE_ID) return () => {};
  return subscribeOnResume(
    async () => {
      const { updateAvailability } = await AppUpdate.getAppUpdateInfo();
      return updateAvailability === AppUpdateAvailability.UPDATE_AVAILABLE && !wasPromptedRecently();
    },
    (available) => {
      if (available) onAvailable();
    }
  );
};

/** 안내에 쓰는 문구의 번역 키입니다. 플랫폼마다 스토어 이름이 다릅니다. */
export const getUpdateTextKeys = () =>
  isIos()
    ? { message: "update.availableMessageIos", openError: "update.openErrorIos" }
    : { message: "update.availableMessage", openError: "update.openError" };

/** 다른 창이 열려 있거나 글을 쓰는 중이면 안내로 방해하지 않습니다. */
export const canShowUpdatePrompt = () =>
  !hasOpenOverlay() && !document.activeElement?.matches("input, textarea, [contenteditable]");

/** 이 앱의 Play 스토어 또는 App Store 페이지를 엽니다. */
export const openAppStore = () => AppUpdate.openAppStore(isIos() ? { appId: IOS_APP_STORE_ID } : undefined);

/** 앱 밖 주소로 이동하면 Capacitor가 운영체제에 넘기므로, 앱 내 브라우저가 아닌 스토어 앱이 열립니다. */
export const openUpdatePage = (url) => {
  const safeUrl = sanitizeHttpUrl(url);
  if (safeUrl) window.location.assign(safeUrl);
};
