import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { auth, googleProvider, db } from "../firebase/firebase";
import {
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
  reauthenticateWithPopup,
  deleteUser,
  updateProfile as updateAuthProfile,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { normalizeLanguage, SUPPORTED_LANGUAGES } from "../i18n/translations";
import { isValidProfilePhotoDataUrl, PROFILE_DISPLAY_NAME_MAX_LENGTH } from "../utils/profileImage";
import { deleteAccountQuota, fetchAiQuota } from "../services/gemini";
import { clearTelemetryQueue, setTelemetryAuthToken, trackEvent } from "../services/telemetry";
import { clearAllScrapChatSessions } from "../utils/scrapChatSession";

const LANGUAGE_STORAGE_KEY = "oms_language";
const SHARE_STORAGE_KEY = "oms_pending_share_url";
const REDISCOVER_DISMISSED_KEY = "oms_rediscover_dismissed";
const SCRAP_SYNC_STORAGE_PREFIX = "oms_scrap_sync_v1:";
const APP_OPENED_STORAGE_PREFIX = "oms_last_app_opened_day:";
const DELETE_BATCH_LIMIT = 400;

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

const readCachedLanguage = () => {
  if (typeof window === "undefined") return "en";
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return "en";
  }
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
  const [cachedLanguage, setCachedLanguage] = useState(() => readCachedLanguage());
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

  useEffect(() => {
    let cancelled = false;
    const unsubscribeAuth = onAuthStateChanged(auth, async (authUser) => {
      if (authUser) {
        if (unsubscribeSettingsRef.current) {
          unsubscribeSettingsRef.current();
          unsubscribeSettingsRef.current = undefined;
        }
        // 기본 유저 정보 설정
        setUser(authUser);

        const todayUtc = new Date().toISOString().slice(0, 10);
        let lastOpenedDay =
          lastAppOpenedDayRef.current.uid === authUser.uid ? lastAppOpenedDayRef.current.day : "";
        try {
          const storedDay =
            window.localStorage.getItem(`${APP_OPENED_STORAGE_PREFIX}${authUser.uid}`) || "";
          if (storedDay) lastOpenedDay = storedDay;
        } catch {
          // private mode fallback uses lastAppOpenedDayRef
        }
        if (lastOpenedDay !== todayUtc) {
          lastAppOpenedDayRef.current = { uid: authUser.uid, day: todayUtc };
          try {
            window.localStorage.setItem(`${APP_OPENED_STORAGE_PREFIX}${authUser.uid}`, todayUtc);
          } catch {
            // ignore storage failures
          }
          trackEvent("app_opened");
        }

        fetchAiQuota()
          .then((quota) => {
            if (!cancelled && quota) {
              setAiQuota(quota);
            }
          })
          .catch(() => {});

        // Firestore에서 유저 설정 실시간 감시 (언어 등)
        const userDocRef = doc(db, "users", authUser.uid);
        unsubscribeSettingsRef.current = onSnapshot(
          userDocRef,
          (docSnap) => {
            if (isDeletingAccountRef.current) return;
            if (docSnap.exists()) {
              const data = docSnap.data();
              if (SUPPORTED_LANGUAGES.includes(data?.language)) {
                writeCachedLanguage(data.language);
                setCachedLanguage(data.language);
              }
              setUser((prev) => (prev ? { ...prev, settings: data } : prev));
            } else {
              // 초기 설정 생성 (캐시된 언어 우선, 기본값: 영어)
              const initialSettings = { language: readCachedLanguage(), useAi: false };
              setDoc(userDocRef, initialSettings);
              setUser((prev) => (prev ? { ...prev, settings: initialSettings } : prev));
            }
            setLoading(false);
          },
          (error) => {
            console.error("Failed to subscribe user settings:", error);
            setLoading(false);
          }
        );
      } else {
        setUser(null);
        setAiQuota(null);
        if (unsubscribeSettingsRef.current) {
          unsubscribeSettingsRef.current();
          unsubscribeSettingsRef.current = undefined;
        }
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      unsubscribeAuth();
      if (unsubscribeSettingsRef.current) {
        unsubscribeSettingsRef.current();
        unsubscribeSettingsRef.current = undefined;
      }
    };
  }, []);

  const preferredLanguage = normalizeLanguage(user?.settings?.language || cachedLanguage);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = preferredLanguage === "zh" ? "zh-CN" : preferredLanguage;
    }
  }, [preferredLanguage]);

  const login = () => signInWithPopup(auth, googleProvider);
  const logout = () => {
    const activeUid = auth.currentUser?.uid || user?.uid;
    clearScrapSyncMeta(activeUid);
    clearAppOpenedMeta(activeUid);
    lastAppOpenedDayRef.current = { uid: "", day: "" };
    clearAllScrapChatSessions();
    clearTelemetryQueue();
    try {
      sessionStorage.removeItem("oms_pending_clone_share_id");
    } catch {
      // ignore storage failures
    }
    return signOut(auth);
  };

  const updateLanguage = async (lang) => {
    const normalized = normalizeLanguage(lang);
    writeCachedLanguage(normalized);
    setCachedLanguage(normalized);
    if (!user) return;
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

  const deleteAccount = async ({ onProgress, signal } = {}) => {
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
    const reauthPromise = reauthenticateWithPopup(currentUser, googleProvider);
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

    try {
      onProgress?.("deletingData");
      const uid = currentUser.uid;
      while (true) {
        const snap = await getDocs(
          query(collection(db, "scraps"), where("userId", "==", uid), limit(DELETE_BATCH_LIMIT))
        );
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }

      while (true) {
        const spaceSnap = await getDocs(
          query(collection(db, "spaces"), where("userId", "==", uid), limit(DELETE_BATCH_LIMIT))
        );
        if (spaceSnap.empty) break;
        const batch = writeBatch(db);
        spaceSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }

      while (true) {
        const artifactSnap = await getDocs(
          query(collection(db, "spaceArtifacts"), where("userId", "==", uid), limit(DELETE_BATCH_LIMIT))
        );
        if (artifactSnap.empty) break;
        const batch = writeBatch(db);
        artifactSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }

      while (true) {
        const sharedSnap = await getDocs(
          query(collection(db, "sharedSpaces"), where("userId", "==", uid), limit(DELETE_BATCH_LIMIT))
        );
        if (sharedSnap.empty) break;
        const batch = writeBatch(db);
        sharedSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }

      clearTelemetryQueue();
      clearAppOpenedMeta(uid);
      lastAppOpenedDayRef.current = { uid: "", day: "" };

      await deleteAccountQuota();
      await deleteDoc(doc(db, "users", uid));

      try {
        sessionStorage.removeItem(SHARE_STORAGE_KEY);
        sessionStorage.removeItem("oms_pending_clone_share_id");
        localStorage.removeItem(REDISCOVER_DISMISSED_KEY);
        clearScrapSyncMeta(uid);
        clearAppOpenedMeta(uid);
        clearAllScrapChatSessions();
        clearTelemetryQueue();
      } catch {
        // ignore storage failures
      }

      onProgress?.("deletingAccount");
      await deleteUser(currentUser);
      setAiQuota(null);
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
    logout,
    updateLanguage,
    updateUseAi,
    updateUserProfile,
    deleteAccount,
    aiQuota,
    refreshAiQuota,
    updateAiQuota,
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
