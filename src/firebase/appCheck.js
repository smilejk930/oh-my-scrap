import { firebaseConfig, useEmulators } from "./firebase";
import { APP_CHECK_HEADER, createAppCheckTokenSource } from "../services/appCheckCore";
import { isNativePlatform } from "../utils/externalLink";

const RECAPTCHA_SITE_KEY = (import.meta.env.VITE_RECAPTCHA_SITE_KEY || "").trim();

/** 앱: Play Integrity. 키가 필요 없으며, Firebase 콘솔에 등록하기 전에는 토큰을 받지 못합니다. */
const createNativeLoader = async () => {
  const { FirebaseAppCheck } = await import("@capacitor-firebase/app-check");
  await FirebaseAppCheck.initialize({ isTokenAutoRefreshEnabled: true });
  return async (forceRefresh) => (await FirebaseAppCheck.getToken({ forceRefresh })).token;
};

/**
 * 웹: reCAPTCHA Enterprise. 로그인·Firestore가 쓰는 기본 앱과 분리된 인스턴스에서 실행해,
 * reCAPTCHA가 느리거나 차단돼도 로그인과 데이터 동기화에는 영향이 없게 합니다.
 */
const createWebLoader = async () => {
  const [{ initializeApp }, { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider }] =
    await Promise.all([import("firebase/app"), import("firebase/app-check")]);
  const appCheck = initializeAppCheck(initializeApp(firebaseConfig, "app-check"), {
    provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  });
  return async (forceRefresh) => (await getToken(appCheck, forceRefresh)).token;
};

/** 관리자가 구버전 앱인지 확인할 수 있도록 함께 보내는 앱 빌드 번호입니다. */
const loadAppBuild = async () => {
  try {
    const { App } = await import("@capacitor/app");
    return (await App.getInfo()).build;
  } catch {
    return "";
  }
};

let appBuildPromise = null;
let loaderPromise = null;

const getTokenSafely = createAppCheckTokenSource({
  loadToken: async ({ forceRefresh }) => {
    loaderPromise ??= (isNativePlatform() ? createNativeLoader() : createWebLoader()).catch(
      (error) => {
        loaderPromise = null;
        throw error;
      }
    );
    return (await loaderPromise)(forceRefresh);
  },
});

// 개발 서버와 자동 화면 점검에서는 쓰지 않습니다(운영용 reCAPTCHA 키는 localhost를 허용하지 않음).
const isEnabled = () =>
  !useEmulators && !import.meta.env.DEV && (isNativePlatform() || Boolean(RECAPTCHA_SITE_KEY));

/** Worker 요청에 붙일 App Check 헤더. 토큰을 받지 못하면 원인만 담습니다. */
export const getAppCheckHeaders = async (options) => {
  if (!isEnabled()) return {};
  if (isNativePlatform()) appBuildPromise ??= loadAppBuild();
  const [{ token, reason }, build] = await Promise.all([getTokenSafely(options), appBuildPromise]);
  return {
    "X-App-Check-Status": `${reason || "ok"}${build ? `;${build}` : ""}`,
    ...(token ? { [APP_CHECK_HEADER]: token } : {}),
  };
};
