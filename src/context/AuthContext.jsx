import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { auth, googleProvider, db } from "../firebase/firebase";
import {
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  deleteUser,
  GoogleAuthProvider,
  updateProfile as updateAuthProfile,
} from "firebase/auth";
import {
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  waitForPendingWrites,
} from "firebase/firestore";
import { normalizeLanguage, resolveInitialLanguage, SUPPORTED_LANGUAGES } from "../i18n/translations";
import { isValidProfilePhotoDataUrl, PROFILE_DISPLAY_NAME_MAX_LENGTH } from "../utils/profileImage";
import { deleteAccountQuota, fetchAiQuota, reportAccountDeleted } from "../services/gemini";
import {
  deleteOwnedDocuments,
  getAccountTenureBucket,
  runAccountDeletion,
} from "../services/accountDeletion";
import {
  isRecentSignIn,
  isReviewSession,
  requestReviewIdToken,
  setReviewSession,
} from "../services/reviewLogin";
import { getConsentStatus, TERMS_VERSION } from "../services/consent";
import { decideUserSettingsAction } from "../services/userSettings";
import {
  APP_OPENED_STORAGE_PREFIX,
  SCRAP_SYNC_STORAGE_PREFIX,
  canPersistUserData,
  isLeavingSession,
  leaveSession,
  markUserPresent,
  settleWithin,
} from "../services/localUserData";
import { resolveCuratorName } from "../utils/curatorName";
import {
  clearTelemetryQueue,
  flushTelemetry,
  setTelemetryAuthToken,
  trackEvent,
} from "../services/telemetry";
import { clearAllScrapChatSessions } from "../utils/scrapChatSession";
import { isNativePlatform } from "../utils/externalLink";
import { TUTORIAL_SEEN_KEY } from "../utils/appTour";

const LANGUAGE_STORAGE_KEY = "oms_language";
const REDISCOVER_DISMISSED_KEY = "oms_rediscover_dismissed";
const AI_PAUSED_DISMISSED_KEY = "oms_ai_paused_dismissed";
const SETTINGS_LOADING_TIMEOUT_MS = 5000;
const SIGN_OUT_SYNC_TIMEOUT_MS = 4000;
const CONSENT_SAVE_TIMEOUT_MS = 10000;
// Worker는 실패 응답을 보낸 뒤 환불을 마칠 수 있어, 바로 조회하면 환불 전 값이 보입니다.
const QUOTA_RECHECK_DELAY_MS = 1000;
const QUOTA_RESET_JITTER_MS = 30 * 1000;
const QUOTA_RESET_RETRY_MS = 60 * 1000;
// setTimeout은 약 24.8일을 넘기면 바로 실행되므로 그보다 짧게 자르고, 일찍 깨면 다시 예약합니다.
const MAX_TIMER_DELAY_MS = 24 * 60 * 60 * 1000;

// 앱의 WebView에서는 Google이 팝업 로그인을 막으므로 휴대폰의 계정 선택 창을 씁니다.
const signInWithGoogle = async () => {
  if (!isNativePlatform()) return signInWithPopup(auth, googleProvider);
  const { getNativeGoogleCredential } = await import("../native/nativeAuth");
  return signInWithCredential(auth, await getNativeGoogleCredential());
};

const reauthenticateWithGoogle = async (currentUser, signal) => {
  // 심사자는 Google 계정 창을 통과할 수 없으므로, 방금 로그인했는지로 대신 확인합니다.
  if (isReviewSession()) {
    if (isRecentSignIn(currentUser.metadata?.lastSignInTime)) return null;
    const error = new Error("Sign in again before deleting the account");
    error.code = "auth/requires-recent-login";
    throw error;
  }
  if (!isNativePlatform()) return reauthenticateWithPopup(currentUser, googleProvider);
  const { getNativeGoogleCredential } = await import("../native/nativeAuth");
  const credential = await getNativeGoogleCredential();
  if (signal?.aborted) return null;
  return reauthenticateWithCredential(currentUser, credential);
};

const clearAppOpenedMeta = (uid) => {
  if (typeof window === "undefined" || !uid) return;
  try {
    window.localStorage.removeItem(`${APP_OPENED_STORAGE_PREFIX}${uid}`);
  } catch {
    // ignore storage failures
  }
};

const clearScrapSyncMeta = (uid) => {
  if (typeof window === "undefined" || !uid) return;
  try {
    window.localStorage.removeItem(`${SCRAP_SYNC_STORAGE_PREFIX}${uid}`);
  } catch {
    // ignore storage failures
  }
};

// 저장된 선택이 없으면 브라우저 언어를 따릅니다. 감지한 언어는 사용자의 선택이 아니므로 저장하지 않습니다.
const readInitialLanguage = () => {
  if (typeof window === "undefined") return "en";
  let stored = null;
  try {
    stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    // storage unavailable: fall back to the browser language
  }
  const { languages, language } = window.navigator;
  return resolveInitialLanguage(stored, languages?.length ? languages : [language]);
};

const writeCachedLanguage = (lang) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, normalizeLanguage(lang));
  } catch {
    // ignore storage failures
  }
};

const AuthContext = createContext();

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cachedLanguage, setCachedLanguage] = useState(() => readInitialLanguage());
  const [aiQuota, setAiQuota] = useState(null);
  const unsubscribeSettingsRef = useRef(null);
  const isDeletingAccountRef = useRef(false);
  const lastAppOpenedDayRef = useRef({ uid: "", day: "" });

  const refreshAiQuota = useCallback(async () => {
    if (!auth.currentUser) {
      setAiQuota(null);
      return null;
    }
    const quota = await fetchAiQuota();
    if (quota) {
      setAiQuota(quota);
    }
    return quota;
  }, []);

  const updateAiQuota = useCallback((nextQuota) => {
    if (nextQuota && typeof nextQuota === "object") {
      setAiQuota((prev) => ({
        ...nextQuota,
        isAdmin:
          typeof nextQuota.isAdmin === "boolean"
            ? nextQuota.isAdmin
            : Boolean(prev?.isAdmin),
      }));
    }
  }, []);

  /**
   * AI 요청이 실패한 뒤 남은 횟수를 서버와 맞춥니다. 실패해도 환불되지 않을 수 있습니다.
   */
  const syncAiQuotaAfterError = useCallback(
    (error) => {
      updateAiQuota(error?.quota);
      setTimeout(() => void refreshAiQuota(), QUOTA_RECHECK_DELAY_MS);
    },
    [refreshAiQuota, updateAiQuota]
  );

  // 하루 크레딧이 초기화되면 앱을 켜 둔 채여도 배지·안내 창·내 정보의 남은 크레딧을 새로 받습니다.
  // 휴대폰이 잠들면 타이머가 멈추므로, 화면이 다시 보일 때도 초기화 시각이 지났는지 확인합니다.
  const dailyResetAt = aiQuota?.resetAt || "";
  useEffect(() => {
    const resetMs = Date.parse(dailyResetAt);
    if (!Number.isFinite(resetMs)) return undefined;
    let busy = false;
    let active = true;
    let timer = null;
    const schedule = (delay) => {
      clearTimeout(timer);
      if (!active) return;
      timer = setTimeout(refreshIfReset, Math.min(Math.max(0, delay), MAX_TIMER_DELAY_MS));
    };
    // 화면 이벤트(event 있음)는 초기화 전이면 무시하고, 타이머가 너무 일찍 깨면 다시 예약합니다.
    function refreshIfReset(event) {
      if (Date.now() < resetMs) {
        if (!event) schedule(resetMs - Date.now());
        return;
      }
      if (busy || document.visibilityState === "hidden") return;
      busy = true;
      refreshAiQuota()
        .catch(() => null)
        .then((quota) => {
          busy = false;
          // 요청이 실패했거나 기기 시계가 서버보다 빨라 아직 초기화 전이면 잠시 뒤 다시 확인합니다.
          if (!quota || quota.resetAt === dailyResetAt) schedule(QUOTA_RESET_RETRY_MS);
        });
    }
    // 모든 사용자가 같은 순간에 요청하지 않도록 최대 30초 늦춥니다.
    schedule(resetMs - Date.now() + Math.floor(Math.random() * QUOTA_RESET_JITTER_MS));
    document.addEventListener("visibilitychange", refreshIfReset);
    window.addEventListener("focus", refreshIfReset);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshIfReset);
      window.removeEventListener("focus", refreshIfReset);
    };
  }, [dailyResetAt, refreshAiQuota]);

  useEffect(() => {
    let cancelled = false;
    const unsubscribeToken = onIdTokenChanged(auth, (authUser) => {
      if (!authUser) {
        setTelemetryAuthToken(null, 0);
        return;
      }
      authUser
        .getIdTokenResult()
        .then((res) => {
          if (cancelled || auth.currentUser?.uid !== authUser.uid) return;
          const expMs = Date.parse(res?.expirationTime || "");
          setTelemetryAuthToken(res?.token || null, Number.isFinite(expMs) ? expMs : 0);
        })
        .catch(() => {});
    });

    return () => {
      cancelled = true;
      unsubscribeToken();
    };
  }, []);

  // Firestore에서 유저 설정 실시간 감시 (언어 등)
  const subscribeUserSettings = useCallback((uid) => {
    unsubscribeSettingsRef.current?.();

    let seenBefore = false;
    let confirmed = false;
    let isNewAccount = false;
    let lastSerialized = null;
    const applySettings = (settings) =>
      setUser((prev) =>
        prev?.uid === uid
          ? { ...prev, settings, settingsConfirmed: confirmed, isNewAccount }
          : prev
      );

    // 연결이 느려 첫 스냅샷이 늦어져도 로딩 화면에 머물지 않게 합니다.
    const loadingTimer = setTimeout(() => setLoading(false), SETTINGS_LOADING_TIMEOUT_MS);
    const finishLoading = () => {
      clearTimeout(loadingTimer);
      setLoading(false);
    };

    const unsubscribe = onSnapshot(
      doc(db, "users", uid),
      // 캐시의 "문서 없음"이 서버에서 확정되는 시점도 받아야 신규 계정을 생성할 수 있습니다.
      { includeMetadataChanges: true },
      (docSnap) => {
        if (isDeletingAccountRef.current) return;
        if (!docSnap.metadata.fromCache) confirmed = true;
        const action = decideUserSettingsAction({
          exists: docSnap.exists(),
          fromCache: docSnap.metadata.fromCache,
          seenBefore,
        });
        if (action === "apply") {
          seenBefore = true;
          const data = docSnap.data();
          const serialized = JSON.stringify([data, confirmed]);
          if (serialized !== lastSerialized) {
            lastSerialized = serialized;
            if (SUPPORTED_LANGUAGES.includes(data?.language)) {
              writeCachedLanguage(data.language);
              setCachedLanguage(data.language);
            }
            applySettings(data);
          }
        } else if (action === "new") {
          // 약관에 동의하기 전에는 아무것도 저장하지 않습니다.
          isNewAccount = true;
          applySettings({});
        }
        finishLoading();
      },
      (error) => {
        console.error("Failed to subscribe user settings:", error);
        finishLoading();
      }
    );

    unsubscribeSettingsRef.current = () => {
      clearTimeout(loadingTimer);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let hadUser = false;
    const unsubscribeAuth = onAuthStateChanged(auth, (authUser) => {
      if (authUser) {
        hadUser = true;
        markUserPresent();
        if (unsubscribeSettingsRef.current) {
          unsubscribeSettingsRef.current();
          unsubscribeSettingsRef.current = undefined;
        }
        // 기본 유저 정보 설정
        setUser(authUser);

        subscribeUserSettings(authUser.uid);
      } else {
        setUser(null);
        setAiQuota(null);
        if (unsubscribeSettingsRef.current) {
          unsubscribeSettingsRef.current();
          unsubscribeSettingsRef.current = undefined;
        }
        setLoading(false);
        // 로그아웃, 탈퇴, 다른 탭의 로그아웃, 세션 만료가 모두 이 경로로 들어옵니다.
        if (hadUser) {
          hadUser = false;
          lastAppOpenedDayRef.current = { uid: "", day: "" };
          clearAllScrapChatSessions();
          clearTelemetryQueue();
          void leaveSession();
        }
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSettingsRef.current) {
        unsubscribeSettingsRef.current();
        unsubscribeSettingsRef.current = undefined;
      }
    };
  }, [subscribeUserSettings]);

  const uid = user?.uid;
  const consentStatus = getConsentStatus({
    settings: user?.settings,
    confirmed: user?.settingsConfirmed,
  });
  const hasConsent = Boolean(uid) && consentStatus === "accepted";

  // 이용 기록과 서버의 사용자 목록 등록은 약관 동의가 확인된 뒤에만 시작합니다.
  useEffect(() => {
    if (!hasConsent) return undefined;
    const todayUtc = new Date().toISOString().slice(0, 10);
    let lastOpenedDay =
      lastAppOpenedDayRef.current.uid === uid ? lastAppOpenedDayRef.current.day : "";
    try {
      const storedDay = window.localStorage.getItem(`${APP_OPENED_STORAGE_PREFIX}${uid}`) || "";
      if (storedDay) lastOpenedDay = storedDay;
    } catch {
      // private mode fallback uses lastAppOpenedDayRef
    }
    if (lastOpenedDay !== todayUtc) {
      lastAppOpenedDayRef.current = { uid, day: todayUtc };
      if (canPersistUserData()) {
        try {
          window.localStorage.setItem(`${APP_OPENED_STORAGE_PREFIX}${uid}`, todayUtc);
        } catch {
          // ignore storage failures
        }
      }
      trackEvent("app_opened");
    }

    let cancelled = false;
    fetchAiQuota()
      .then((quota) => {
        if (!cancelled && quota) setAiQuota(quota);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [uid, hasConsent]);

  const preferredLanguage = normalizeLanguage(user?.settings?.language || cachedLanguage);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = preferredLanguage === "zh" ? "zh-CN" : preferredLanguage;
    }
  }, [preferredLanguage]);

  const login = async () => {
    // 로그아웃 정리로 Firestore가 닫힌 페이지에서는 로그인해도 쓸 수 없으므로 먼저 새로고침합니다.
    if (isLeavingSession()) {
      window.location.reload();
      return;
    }
    await signInWithGoogle();
    setReviewSession(false);
  };

  /** 스토어 심사 전용 로그인입니다. Worker가 확인한 심사용 Google 계정 하나로만 로그인합니다. */
  const loginForReview = async (credentials) => {
    if (isLeavingSession()) {
      window.location.reload();
      return;
    }
    const idToken = await requestReviewIdToken(credentials);
    await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
    setReviewSession(true);
  };

  /**
   * 로그아웃하고 이 브라우저의 사용자 데이터를 지운 뒤 새로고침합니다.
   * 캐시를 지우면 서버에 올라가지 않은 변경도 사라지므로, 남아 있으면 `confirmDiscard`로 확인합니다.
   */
  const logout = async ({ confirmDiscard }) => {
    const waitForSync = async () => {
      await waitForPendingWrites(db);
      return true;
    };
    const synced = await settleWithin(waitForSync(), SIGN_OUT_SYNC_TIMEOUT_MS);
    if (!synced && !(await confirmDiscard())) return false;
    clearTelemetryQueue();
    await signOut(auth);
    if (isNativePlatform()) {
      const { clearNativeGoogleSession } = await import("../native/nativeAuth");
      await clearNativeGoogleSession();
    }
    await leaveSession();
    return true;
  };

  const updateLanguage = async (lang) => {
    const normalized = normalizeLanguage(lang);
    writeCachedLanguage(normalized);
    setCachedLanguage(normalized);
    // 동의 전에는 이 브라우저에만 반영하고, 동의할 때 함께 저장합니다.
    if (!hasConsent) {
      setUser((prev) =>
        prev?.settings ? { ...prev, settings: { ...prev.settings, language: normalized } } : prev
      );
      return;
    }
    setUser((prev) =>
      prev ? { ...prev, settings: { ...(prev.settings || {}), language: normalized } } : prev
    );
    try {
      const userDocRef = doc(db, "users", user.uid);
      await setDoc(userDocRef, { language: normalized }, { merge: true });
    } catch (error) {
      console.error("Failed to save language preference:", error);
    }
  };

  const updateUseAi = async (val) => {
    if (!user) return;
    const userDocRef = doc(db, "users", user.uid);
    await setDoc(userDocRef, { useAi: val }, { merge: true });
  };

  /**
   * 이용약관 동의와 만 18세 이상 확인을 함께 저장합니다. 신규 계정은 이때 문서가 만들어져 가입이 완료됩니다.
   * 서버에 저장된 것이 확인되어야 앱이 열리므로, 제때 저장되지 않으면 오류를 던집니다.
   */
  const acceptTerms = async () => {
    if (!user) return;
    const isSignup = Boolean(user.isNewAccount);
    const save = setDoc(
      doc(db, "users", user.uid),
      {
        language: preferredLanguage,
        // 신규 가입자는 첫 저장부터 AI 요약을 받습니다. 기존 사용자의 설정은 바꾸지 않습니다.
        ...(isSignup ? { useAi: true } : {}),
        termsVersion: TERMS_VERSION,
        ageConfirmed: true,
        termsAgreedAt: serverTimestamp(),
      },
      { merge: true }
    ).then(() => {
      if (isSignup) {
        // 탈퇴 후 재가입처럼 이 휴대폰에 이전 기록이 있어도 튜토리얼을 다시 보여줍니다.
        try {
          window.localStorage.removeItem(TUTORIAL_SEEN_KEY);
        } catch {
          // ignore storage failures
        }
        trackEvent("signup_completed");
        void flushTelemetry();
      }
      return true;
    });
    if (!(await settleWithin(save, CONSENT_SAVE_TIMEOUT_MS))) {
      throw new Error("Consent was not saved");
    }
  };

  /**
   * 동의하지 않은 신규 사용자의 가입을 취소합니다. 로그인하면서 만들어진 Auth 계정도 삭제합니다.
   * 로그인한 지 오래되어 삭제할 수 없으면 로그아웃만 합니다(저장된 데이터는 없음).
   */
  const cancelSignup = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    try {
      await deleteUser(currentUser);
    } catch (error) {
      console.warn("Failed to delete the unfinished account:", error?.code);
      await signOut(auth);
    }
    if (isNativePlatform()) {
      const { clearNativeGoogleSession } = await import("../native/nativeAuth");
      await clearNativeGoogleSession();
    }
    await leaveSession();
  };

  const updateUserProfile = async ({ displayName, photoDataUrl }) => {
    if (!user?.uid) return;

    const payload = {};

    if (displayName !== undefined) {
      const trimmed = typeof displayName === "string" ? displayName.trim() : "";
      if (!trimmed || trimmed.length > PROFILE_DISPLAY_NAME_MAX_LENGTH) {
        const err = new Error("Invalid display name");
        err.code = "INVALID_DISPLAY_NAME";
        throw err;
      }
      payload.displayName = trimmed;
    }

    if (photoDataUrl !== undefined) {
      if (photoDataUrl === null || photoDataUrl === "") {
        payload.photoDataUrl = null;
      } else if (isValidProfilePhotoDataUrl(photoDataUrl)) {
        payload.photoDataUrl = photoDataUrl;
      } else {
        const err = new Error("Invalid profile photo");
        err.code = "INVALID_PHOTO";
        throw err;
      }
    }

    if (Object.keys(payload).length === 0) return;

    const userDocRef = doc(db, "users", user.uid);
    await setDoc(userDocRef, payload, { merge: true });

    if (payload.displayName && auth.currentUser) {
      try {
        await updateAuthProfile(auth.currentUser, { displayName: payload.displayName });
      } catch (authError) {
        console.warn("Failed to sync displayName to Firebase Auth:", authError);
      }
    }

    setUser((prev) =>
      prev
        ? {
            ...prev,
            ...(payload.displayName ? { displayName: payload.displayName } : {}),
            settings: { ...(prev.settings || {}), ...payload },
          }
        : prev
    );
  };

  const deleteAccount = async ({ onProgress, signal, reason } = {}) => {
    const createAbortError = () => {
      const err = new Error("Re-authentication cancelled by user");
      err.code = "auth/reauth-cancelled";
      return err;
    };

    const currentUser = auth.currentUser;
    if (!currentUser?.uid) {
      throw new Error("No authenticated user");
    }

    if (signal?.aborted) {
      throw createAbortError();
    }

    onProgress?.("reauthenticating");
    const reauthPromise = reauthenticateWithGoogle(currentUser, signal);
    // Prevent UnhandledPromiseRejection if user aborts before Firebase's 8s popup-close timer fires
    reauthPromise.catch(() => {});

    if (signal) {
      await new Promise((resolve, reject) => {
        const onAbort = () => {
          signal.removeEventListener("abort", onAbort);
          reject(createAbortError());
        };
        signal.addEventListener("abort", onAbort, { once: true });
        reauthPromise.then(
          (res) => {
            signal.removeEventListener("abort", onAbort);
            resolve(res);
          },
          (err) => {
            signal.removeEventListener("abort", onAbort);
            reject(err);
          }
        );
      });
    } else {
      await reauthPromise;
    }

    if (signal?.aborted) {
      throw createAbortError();
    }

    isDeletingAccountRef.current = true;
    if (unsubscribeSettingsRef.current) {
      unsubscribeSettingsRef.current();
      unsubscribeSettingsRef.current = undefined;
    }

    const uid = currentUser.uid;
    const deletionReport = {
      tenure: getAccountTenureBucket(currentUser.metadata?.creationTime),
      plan: aiQuota?.plan === "pro" ? "pro" : "free",
      reason,
    };
    let profileDeleted = false;
    try {
      onProgress?.("deletingData");
      await runAccountDeletion({
        deleteDocuments: () => deleteOwnedDocuments(db, uid),
        cleanupServer: async () => {
          clearTelemetryQueue();
          clearAppOpenedMeta(uid);
          lastAppOpenedDayRef.current = { uid: "", day: "" };
          await deleteAccountQuota();
        },
        deleteProfile: async () => {
          await deleteDoc(doc(db, "users", uid));
          profileDeleted = true;
          clearTelemetryQueue();
          try {
            localStorage.removeItem(REDISCOVER_DISMISSED_KEY);
            localStorage.removeItem(AI_PAUSED_DISMISSED_KEY);
          } catch {
            // ignore storage failures
          }
          onProgress?.("deletingAccount");
        },
        deleteAuthUser: async () => {
          const idToken = await currentUser.getIdToken().catch(() => null);
          await deleteUser(currentUser);
          void reportAccountDeleted(idToken, deletionReport);
        },
      });
      setAiQuota(null);
    } catch (error) {
      // 이미 삭제한 스크랩이 로컬 캐시 목록으로 남지 않도록 다음 실행에서 전체 동기화합니다.
      clearScrapSyncMeta(uid);
      if (!profileDeleted && auth.currentUser?.uid === uid) {
        subscribeUserSettings(uid);
      }
      throw error;
    } finally {
      isDeletingAccountRef.current = false;
    }
  };

  const profileDisplayName =
    (typeof user?.settings?.displayName === "string" && user.settings.displayName.trim()) ||
    (typeof user?.displayName === "string" && user.displayName.trim()) ||
    user?.email ||
    "";

  const profile = {
    displayName: profileDisplayName,
    // 공개 공유용 이름. displayName과 달리 이메일로 대체하지 않습니다.
    curatorName: resolveCuratorName({
      settingsName: user?.settings?.displayName,
      authName: user?.displayName,
      email: user?.email,
    }),
    photoDataUrl: isValidProfilePhotoDataUrl(user?.settings?.photoDataUrl)
      ? user.settings.photoDataUrl
      : null,
    email: user?.email || "",
  };

  const value = {
    user,
    profile,
    isAdmin: Boolean(aiQuota?.isAdmin),
    login,
    loginForReview,
    logout,
    updateLanguage,
    updateUseAi,
    consentStatus,
    hasConsent,
    isNewAccount: Boolean(user?.isNewAccount),
    acceptTerms,
    cancelSignup,
    updateUserProfile,
    deleteAccount,
    aiQuota,
    refreshAiQuota,
    updateAiQuota,
    syncAiQuotaAfterError,
    preferredLanguage,
    useAi: user?.settings?.useAi ?? false,
    loading,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
