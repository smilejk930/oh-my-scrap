import React, { useState, useEffect, useEffectEvent, useCallback, useMemo, useRef } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { FeedbackProvider, useFeedback } from "./context/FeedbackContext";
import { ScrapProvider } from "./context/ScrapContext";
import { SpaceProvider } from "./context/SpaceContext";
import ScrapList from "./components/ScrapList";
import AddScrapDialog from "./components/AddScrapDialog";
import QuickToolsModal from "./components/QuickToolsModal";
import AppTour from "./components/AppTour";
import ProfileModal from "./components/ProfileModal";
import AdminPage from "./components/AdminPage";
import PublicSpacePage from "./components/PublicSpacePage";
import CloneSpaceModal from "./components/CloneSpaceModal";
import LoginOnboardingPreview from "./components/LoginOnboardingPreview";
import ReviewLoginForm from "./components/ReviewLoginForm";
import ConsentGate, { ConsentChecking } from "./components/ConsentGate";
import UpdateGate from "./components/UpdateGate";
import { LegalPage, LegalModal } from "./components/LegalModal";
import UserAvatar from "./components/UserAvatar";
import { extractSharePayload } from "./services/scraper";
import { CLONE_STORAGE_KEY, SHARE_ID_REGEX } from "./utils/sharedSpaceSnapshot";
import { SlidersHorizontal, Share2, CopyPlus } from "lucide-react";
import { AnimatePresence } from "framer-motion";
import { useTranslation } from "./i18n/useTranslation";
import { getOrderedLanguageOptions } from "./i18n/translations";
import { useScrollTopOnChange } from "./utils/useScrollTopOnChange";
import { isNativePlatform } from "./utils/externalLink";
import { TOUR_STEPS, TUTORIAL_SEEN_KEY, getTourSample } from "./utils/appTour";

const SHARE_STORAGE_KEY = "oms_pending_share_url";
const SHARE_META_STORAGE_KEY = "oms_pending_share_meta";
const SHARE_IMAGE_FLAG_KEY = "oms_pending_share_image";
const SHARE_CACHE_NAME = "oms-share-target-v1";
const SHARED_IMAGE_CACHE_PATH = "/__oms_shared_image__";

// 앱은 이 휴대폰에서 처음 열 때 튜토리얼을 보여줍니다. 웹은 새로 가입했을 때만 보여줍니다(기존 웹 사용자에게는 기록이 없음).
// 사용자가 계정 선택 창(앱)이나 로그인 팝업(웹)을 직접 닫은 경우는 오류로 알리지 않습니다.
const LOGIN_CANCEL_CODES = new Set(["auth/popup-closed-by-user", "auth/cancelled-popup-request"]);
const isLoginCancelled = (error) => LOGIN_CANCEL_CODES.has(error?.code);

const shouldShowTutorial = () => {
  if (!isNativePlatform()) return false;
  try {
    return window.localStorage.getItem(TUTORIAL_SEEN_KEY) === null;
  } catch {
    return false;
  }
};

const getLegalRouteFromPath = () => {
  if (typeof window === "undefined") return null;
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/privacy") return "privacy";
  if (path === "/terms") return "terms";
  if (path === "/bot") return "bot";
  return null;
};

const isAdminPath = () => {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return path === "/admin";
};

const getPublicShareIdFromPath = () => {
  if (typeof window === "undefined") return null;
  const match = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]{16,64})\/?$/);
  return match && SHARE_ID_REGEX.test(match[1]) ? match[1] : null;
};

const readStoredCloneShareId = () => {
  try {
    const raw = sessionStorage.getItem(CLONE_STORAGE_KEY) || "";
    return SHARE_ID_REGEX.test(raw) ? raw : null;
  } catch {
    return null;
  }
};

const readStoredShareMeta = () => {
  try {
    const raw = sessionStorage.getItem(SHARE_META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const title = typeof parsed?.title === "string" ? parsed.title : "";
    const text = typeof parsed?.text === "string" ? parsed.text : "";
    return title || text ? { title, text } : null;
  } catch {
    return null;
  }
};

const getInitialPendingShare = () => {
  if (typeof window === "undefined") {
    return { url: "", meta: null, hasSharedImage: false, cameFromUrlParams: false };
  }
  const params = new URLSearchParams(window.location.search);
  const hasSharedImageParam = params.get("sharedImage") === "1";
  const hasShareRoute =
    window.location.pathname === "/share-target" ||
    params.has("addUrl") ||
    params.has("url") ||
    params.has("text") ||
    params.has("title") ||
    hasSharedImageParam;

  const payload = extractSharePayload({
    addUrl: params.get("addUrl") || "",
    url: params.get("url") || "",
    text: params.get("text") || "",
    title: params.get("title") || "",
  });
  const nextMeta = payload.title || payload.text ? { title: payload.title, text: payload.text } : null;

  if (payload.url || hasSharedImageParam || nextMeta) {
    try {
      if (payload.url) {
        sessionStorage.setItem(SHARE_STORAGE_KEY, payload.url);
      } else {
        sessionStorage.removeItem(SHARE_STORAGE_KEY);
      }
      if (nextMeta) {
        sessionStorage.setItem(SHARE_META_STORAGE_KEY, JSON.stringify(nextMeta));
      } else {
        sessionStorage.removeItem(SHARE_META_STORAGE_KEY);
      }
      if (hasSharedImageParam) {
        sessionStorage.setItem(SHARE_IMAGE_FLAG_KEY, "1");
      } else {
        sessionStorage.removeItem(SHARE_IMAGE_FLAG_KEY);
      }
    } catch {
      // ignore storage failure
    }
    return {
      url: payload.url,
      meta: nextMeta,
      hasSharedImage: hasSharedImageParam,
      cameFromUrlParams: hasShareRoute,
    };
  }

  try {
    const savedUrl = sessionStorage.getItem(SHARE_STORAGE_KEY) || "";
    const savedMeta = readStoredShareMeta();
    const savedImageFlag = sessionStorage.getItem(SHARE_IMAGE_FLAG_KEY) === "1";
    return {
      url: savedUrl,
      meta: savedMeta,
      hasSharedImage: savedImageFlag,
      cameFromUrlParams: hasShareRoute,
    };
  } catch {
    return { url: "", meta: null, hasSharedImage: false, cameFromUrlParams: hasShareRoute };
  }
};

const MainApp = () => {
  const { user, profile, login, consentStatus, isNewAccount, refreshAiQuota } = useAuth();
  const { toast, confirm } = useFeedback();
  const { language, setLanguage, t } = useTranslation();
  const [viewMode, setViewMode] = useState("list");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isFirstTutorial] = useState(shouldShowTutorial);
  const [isTutorialClosed, setIsTutorialClosed] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [legalRoute, setLegalRoute] = useState(() => getLegalRouteFromPath());
  const [publicShareId, setPublicShareId] = useState(() => getPublicShareIdFromPath());
  const [isAdminRoute, setIsAdminRoute] = useState(() => isAdminPath());
  const [pendingCloneShareId, setPendingCloneShareId] = useState(() => readStoredCloneShareId());
  const [preloadedCloneSpace, setPreloadedCloneSpace] = useState(null);
  const [legalModalDoc, setLegalModalDoc] = useState(null);
  const [selectedScrapId, setSelectedScrapId] = useState(null);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const mainContentRef = useRef(null);
  const [requiredUpdateUrl, setRequiredUpdateUrl] = useState("");
  const [updateOffer, setUpdateOffer] = useState(null);

  const [shareInit] = useState(() => getInitialPendingShare());
  const [pendingShareUrl, setPendingShareUrl] = useState(shareInit.url);
  const [pendingShareMeta, setPendingShareMeta] = useState(shareInit.meta);
  const [pendingSharedImageFlag, setPendingSharedImageFlag] = useState(shareInit.hasSharedImage);
  const [nativeShareCount, setNativeShareCount] = useState(0);
  const [sharedImageState, setSharedImageState] = useState(() => ({
    resolved: !shareInit.hasSharedImage,
    file: null,
  }));

  useEffect(() => {
    if (!pendingSharedImageFlag) return undefined;
    let cancelled = false;
    if (typeof caches === "undefined") {
      Promise.resolve().then(() => {
        if (cancelled) return;
        setPendingSharedImageFlag(false);
        setSharedImageState({ resolved: true, file: null });
      });
      return () => {
        cancelled = true;
      };
    }

    caches
      .open(SHARE_CACHE_NAME)
      .then((cache) => cache.match(SHARED_IMAGE_CACHE_PATH))
      .then(async (res) => {
        if (!res) {
          throw new Error("Shared image not found in cache");
        }
        const blob = await res.blob();
        const encodedName = res.headers.get("X-Share-Filename") || "";
        let fileName = "shared-screenshot.png";
        try {
          if (encodedName) {
            fileName = decodeURIComponent(encodedName) || fileName;
          }
        } catch {
          // keep default filename
        }
        const file = new File([blob], fileName, {
          type: blob.type || res.headers.get("Content-Type") || "image/png",
        });
        if (!cancelled) {
          setSharedImageState({ resolved: true, file });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPendingSharedImageFlag(false);
          setSharedImageState({ resolved: true, file: null });
          try {
            sessionStorage.removeItem(SHARE_IMAGE_FLAG_KEY);
          } catch {
            // ignore
          }
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pendingSharedImageFlag]);

  useEffect(() => {
    const handlePopState = () => {
      setLegalRoute(getLegalRouteFromPath());
      setPublicShareId(getPublicShareIdFromPath());
      setIsAdminRoute(isAdminPath());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigateToLegalPage = useCallback((docType) => {
    const resolvedDoc =
      docType === "terms" ? "terms" : docType === "bot" ? "bot" : "privacy";
    const nextPath = `/${resolvedDoc}`;
    if (typeof window !== "undefined" && window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
    }
    setIsAdminRoute(false);
    setPublicShareId(null);
    setLegalRoute(resolvedDoc);
  }, []);

  const closeLegalPage = useCallback(() => {
    if (typeof window !== "undefined" && window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
    setLegalRoute(null);
  }, []);

  const navigateToAdminPage = useCallback(() => {
    setIsProfileOpen(false);
    setLegalRoute(null);
    setPublicShareId(null);
    if (typeof window !== "undefined" && window.location.pathname !== "/admin") {
      window.history.pushState({}, "", "/admin");
    }
    setIsAdminRoute(true);
  }, []);

  const closeAdminPage = useCallback(() => {
    if (typeof window !== "undefined" && window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
    setIsAdminRoute(false);
    refreshAiQuota();
  }, [refreshAiQuota]);

  const closePublicSharePage = useCallback(() => {
    if (typeof window !== "undefined" && window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
    setPublicShareId(null);
  }, []);

  const clearPendingClone = useCallback(() => {
    setPendingCloneShareId(null);
    setPreloadedCloneSpace(null);
    try {
      sessionStorage.removeItem(CLONE_STORAGE_KEY);
    } catch {
      // ignore storage failures
    }
  }, []);

  const handleRequestCloneFromPublic = useCallback(
    async (sharedSpace) => {
      const targetId = sharedSpace?.id || publicShareId;
      if (!targetId || !SHARE_ID_REGEX.test(targetId)) return;
      try {
        sessionStorage.setItem(CLONE_STORAGE_KEY, targetId);
      } catch {
        // ignore storage failures
      }
      setPendingCloneShareId(targetId);
      setPreloadedCloneSpace(sharedSpace || null);
      closePublicSharePage();

      if (!user) {
        try {
          await login();
        } catch (error) {
          if (isLoginCancelled(error)) return;
          console.error("Login failed during clone flow:", error);
          toast.error(t("auth.loginError"));
        }
      }
    },
    [publicShareId, closePublicSharePage, user, login, toast, t]
  );

  const handleClonedSpace = useCallback(() => {
    clearPendingClone();
    setSelectedScrapId(null);
  }, [clearPendingClone]);

  // Share Target 또는 북마클릿으로 유입된 URL 쿼리 파라미터 정리
  useEffect(() => {
    if (shareInit.cameFromUrlParams && typeof window !== "undefined") {
      window.history.replaceState({}, "", "/");
    }
  }, [shareInit.cameFromUrlParams]);

  // PWA 설치 프롬프트 이벤트 캡처
  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const clearPendingShare = useCallback(() => {
    setPendingShareUrl("");
    setPendingShareMeta(null);
    setPendingSharedImageFlag(false);
    setSharedImageState({ resolved: true, file: null });
    try {
      sessionStorage.removeItem(SHARE_STORAGE_KEY);
      sessionStorage.removeItem(SHARE_META_STORAGE_KEY);
      sessionStorage.removeItem(SHARE_IMAGE_FLAG_KEY);
    } catch {
      // ignore storage failure
    }
    if (typeof caches !== "undefined") {
      caches
        .open(SHARE_CACHE_NAME)
        .then((cache) => cache.delete(SHARED_IMAGE_CACHE_PATH))
        .catch(() => {});
    }
  }, []);

  // Android 앱: 다른 앱의 공유 시트로 받은 링크·이미지를 추가 창에 채웁니다.
  const receiveNativeShare = useEffectEvent(({ title, text, image }) => {
    const payload = extractSharePayload({ title, text });
    const meta = payload.title || payload.text ? { title: payload.title, text: payload.text } : null;
    if (!payload.url && !image) {
      toast.info(t("dialog.shareUnsupported"));
      return;
    }
    clearPendingShare();
    setPendingShareUrl(payload.url);
    setPendingShareMeta(meta);
    setSharedImageState({ resolved: true, file: image });
    setNativeShareCount((count) => count + 1);
    try {
      if (payload.url) sessionStorage.setItem(SHARE_STORAGE_KEY, payload.url);
      if (meta) sessionStorage.setItem(SHARE_META_STORAGE_KEY, JSON.stringify(meta));
    } catch {
      // ignore storage failure
    }
  });

  useEffect(() => {
    if (!isNativePlatform()) return undefined;
    let cancelled = false;
    let unsubscribe = () => {};
    import("./native/shareIntent")
      .then(({ subscribeNativeShare }) => {
        if (cancelled) return;
        unsubscribe = subscribeNativeShare((share) => receiveNativeShare(share));
      })
      .catch((error) => console.error("Failed to initialize share intent:", error));
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // 앱: 서버가 지원을 끝낸 버전인지, Google Play에 새 버전이 있는지 확인합니다.
  useEffect(() => {
    if (!isNativePlatform()) return undefined;
    let cancelled = false;
    let unsubscribe = () => {};
    import("./native/appUpdate")
      .then(({ subscribeRequiredUpdate, subscribeAvailableUpdate }) => {
        if (cancelled) return;
        const unsubscribeRequired = subscribeRequiredUpdate(setRequiredUpdateUrl);
        // 매번 새 객체를 넣어, 다른 창 때문에 보여주지 못한 안내를 앱에 돌아올 때 다시 시도합니다.
        const unsubscribeAvailable = subscribeAvailableUpdate(() => setUpdateOffer({}));
        unsubscribe = () => {
          unsubscribeRequired();
          unsubscribeAvailable();
        };
      })
      .catch((error) => console.error("Failed to initialize the version check:", error));
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const handleInstallPwa = useCallback(async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch {
      // ignore
    }
    setDeferredPrompt(null);
  }, [deferredPrompt]);

  const pendingSharedImageFile = sharedImageState.file;
  const hasPendingSharedImage = pendingSharedImageFlag || Boolean(pendingSharedImageFile);
  const effectiveDialogOpen =
    isDialogOpen ||
    Boolean(user && sharedImageState.resolved && (pendingShareUrl || pendingSharedImageFile));
  const effectiveInitialUrl = user && pendingShareUrl ? pendingShareUrl : "";
  const effectiveInitialShareMeta = user && pendingShareMeta ? pendingShareMeta : null;
  const effectiveInitialSharedImage = user && pendingSharedImageFile ? pendingSharedImageFile : null;

  const handleCloseAddDialog = useCallback(() => {
    setIsDialogOpen(false);
    clearPendingShare();
  }, [clearPendingShare]);

  // 튜토리얼: 방금 가입했거나 앱을 이 휴대폰에서 처음 열면 자동으로, "사용법"을 누르면 다시 보여줍니다.
  // 공유·복제로 들어온 작업이 있으면 끝난 뒤에 나옵니다.
  const isTourActive =
    (isGuideOpen || ((isFirstTutorial || isNewAccount) && !isTutorialClosed)) &&
    !effectiveDialogOpen &&
    !pendingCloneShareId;
  const tourScene = isTourActive ? TOUR_STEPS[tourStep].scene : null;
  const tour = useMemo(
    () => (tourScene ? { scene: tourScene, ...getTourSample(language) } : null),
    [tourScene, language]
  );

  const handleCloseTutorial = useCallback(() => {
    setIsGuideOpen(false);
    setIsTutorialClosed(true);
    setTourStep(0);
    window.scrollTo(0, 0);
    try {
      window.localStorage.setItem(TUTORIAL_SEEN_KEY, "1");
    } catch {
      // ignore storage failures
    }
  }, []);

  // 앱: 새 버전 안내는 보관함 화면에서만, 하던 작업(공유 저장·튜토리얼 등)이 끝난 뒤에 보여줍니다.
  const canOfferUpdate =
    Boolean(user) &&
    consentStatus === "accepted" &&
    !requiredUpdateUrl &&
    !legalRoute &&
    !publicShareId &&
    !isAdminRoute &&
    !effectiveDialogOpen &&
    !isTourActive &&
    !pendingCloneShareId &&
    !isToolsOpen &&
    !isProfileOpen &&
    !legalModalDoc;
  const offerUpdate = useEffectEvent(async () => {
    const { canShowUpdatePrompt, markUpdatePrompted, openAppStore } = await import("./native/appUpdate");
    if (!canShowUpdatePrompt()) return;
    const accepted = await confirm({
      title: t("update.availableTitle"),
      message: t("update.availableMessage"),
      confirmLabel: t("update.action"),
      cancelLabel: t("update.later"),
    });
    markUpdatePrompted();
    setUpdateOffer(null);
    if (!accepted) return;
    try {
      await openAppStore();
    } catch (error) {
      console.error("Failed to open the app store:", error);
      toast.error(t("update.openError"));
    }
  });
  useEffect(() => {
    if (!updateOffer || !canOfferUpdate) return undefined;
    // 방금 닫은 창이 사라지는 동작이 끝난 뒤에 확인합니다.
    const timer = setTimeout(() => void offerUpdate(), 600);
    return () => clearTimeout(timer);
  }, [updateOffer, canOfferUpdate]);

  // 페이지가 바뀌면 이전 페이지의 스크롤 위치를 물려받지 않게 합니다.
  useScrollTopOnChange(
    (requiredUpdateUrl && "update") ||
      (legalRoute && `legal:${legalRoute}`) ||
      (publicShareId && `share:${publicShareId}`) ||
      (!user && "login") ||
      (consentStatus !== "accepted" && "consent") ||
      (isAdminRoute ? "admin" : "app")
  );

  if (requiredUpdateUrl) {
    return (
      <UpdateGate
        onUpdate={async () => {
          const { openUpdatePage } = await import("./native/appUpdate");
          openUpdatePage(requiredUpdateUrl);
        }}
      />
    );
  }

  // Public Legal Pages (/terms, /privacy) accessible before login
  if (legalRoute) {
    return (
      <LegalPage
        docType={legalRoute}
        onSwitchDoc={navigateToLegalPage}
        onBack={closeLegalPage}
      />
    );
  }

  // Public Shared Space Page (/s/:shareId) accessible before login
  if (publicShareId) {
    return (
      <PublicSpacePage
        shareId={publicShareId}
        user={user}
        onRequestClone={handleRequestCloneFromPublic}
        onGoHome={closePublicSharePage}
      />
    );
  }

  // Login screen
  if (!user) {
    return (
      <div className="login-shell">
        <main className="login-main">
          <div className="login-layout">
            <div className="login-signin-card">
              <img
                src="/icon-oh-my-scrap.png"
                alt="Oh My Scrap"
                className="login-brand-mark"
              />
              <h1 className="login-title">Oh My Scrap</h1>
              <p className="login-tagline">{t("auth.tagline")}</p>

              {(pendingShareUrl || hasPendingSharedImage) && (
                <div className="login-share-notice">
                  <Share2 size={14} style={{ flexShrink: 0, color: "var(--accent-color)" }} />
                  <span>
                    {hasPendingSharedImage ? t("auth.sharedImageReady") : t("auth.sharedLinkReady")}
                  </span>
                </div>
              )}

              {!(pendingShareUrl || hasPendingSharedImage) && pendingCloneShareId && (
                <div className="login-share-notice">
                  <CopyPlus size={14} style={{ flexShrink: 0, color: "var(--accent-color)" }} />
                  <span>{t("clone.loginReadyNotice")}</span>
                </div>
              )}

              <div className="login-cta-wrap">
                <button
                  type="button"
                  className="login-google-btn"
                  onClick={async () => {
                    try {
                      await login();
                    } catch (error) {
                      if (isLoginCancelled(error)) return;
                      console.error("Login failed:", error);
                      toast.error(t("auth.loginError"));
                    }
                  }}
                >
                  <span className="login-google-icon-wrap" aria-hidden="true">
                    <svg height="15" viewBox="0 0 24 24" width="15" xmlns="http://www.w3.org/2000/svg">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.66l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                    </svg>
                  </span>
                  <span>{t("auth.signInGoogle")}</span>
                </button>
                <p className="login-privacy-note">{t("consent.loginNotice")}</p>
                {isNativePlatform() && <ReviewLoginForm />}
              </div>
            </div>

            <LoginOnboardingPreview />

            <footer className="login-footer">
              <div
                className="language-toggle login-lang-toggle"
                role="group"
                aria-label={t("tools.languageTitle")}
              >
                {getOrderedLanguageOptions(language).map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    className={`lang-btn ${language === opt.code ? "active" : ""}`}
                    aria-pressed={language === opt.code}
                    onClick={() => setLanguage(opt.code)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <nav className="login-legal-links" aria-label={t("legal.sectionTitle")}>
                <a
                  href="/terms"
                  className="login-legal-link"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigateToLegalPage("terms");
                    }
                  }}
                >
                  {t("legal.terms")}
                </a>
                <span className="login-legal-dot" aria-hidden="true">·</span>
                <a
                  href="/privacy"
                  className="login-legal-link"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigateToLegalPage("privacy");
                    }
                  }}
                >
                  {t("legal.privacy")}
                </a>
                <span className="login-legal-dot" aria-hidden="true">·</span>
                <a
                  href="/bot"
                  className="login-legal-link"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigateToLegalPage("bot");
                    }
                  }}
                >
                  {t("legal.botPolicy")}
                </a>
              </nav>
              <p className="login-legal">Created by smilejk930</p>
            </footer>
          </div>
        </main>
      </div>
    );
  }

  if (consentStatus === "checking") {
    return <ConsentChecking />;
  }

  if (consentStatus === "required") {
    const hasPendingShare = pendingShareUrl || pendingShareMeta || hasPendingSharedImage;
    return (
      <ConsentGate pendingAction={hasPendingShare ? "share" : pendingCloneShareId ? "clone" : ""} />
    );
  }

  if (isAdminRoute) {
    return <AdminPage onBack={closeAdminPage} />;
  }

  const desktopHeaderActions = (
    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexShrink: 0 }}>
      <button
        type="button"
        className="desktop-top-action-btn"
        onClick={() => setIsToolsOpen(true)}
        title={t("nav.toolsDesktopTitle")}
        aria-label={t("nav.toolsDesktopTitle")}
      >
        <SlidersHorizontal size={15} />
        <span className="desktop-action-label">{t("nav.tools")}</span>
      </button>
      <button
        type="button"
        className="desktop-profile-btn"
        onClick={() => setIsProfileOpen(true)}
        title={t("nav.editProfileTitle", { name: profile.displayName || profile.email })}
        aria-label={t("nav.editProfile")}
      >
        <UserAvatar
          displayName={profile.displayName}
          email={profile.email}
          photoDataUrl={profile.photoDataUrl}
          size={26}
        />
        {profile.displayName && (
          <span className="desktop-profile-name">{profile.displayName}</span>
        )}
      </button>
    </div>
  );

  return (
    <div className="app-layout">
      {/* --- Main Content Area --- */}
      <main ref={mainContentRef} className="main-content">
        <div className={`container ${selectedScrapId ? "has-detail" : ""}`}>
          <ScrapList
            viewMode={viewMode}
            setViewMode={setViewMode}
            onAddClick={() => setIsDialogOpen(true)}
            selectedScrapId={selectedScrapId}
            setSelectedScrapId={setSelectedScrapId}
            desktopHeaderActions={desktopHeaderActions}
            profile={profile}
            onOpenTools={() => setIsToolsOpen(true)}
            onOpenProfile={() => setIsProfileOpen(true)}
            onOpenPrivacy={() => setLegalModalDoc("privacy")}
            onOpenGuide={() => setIsGuideOpen(true)}
            tour={tour}
          />
        </div>
      </main>

      {/* Add Scrap Dialog */}
      <AnimatePresence>
        {effectiveDialogOpen && (
          <AddScrapDialog
            key={`add-scrap-dialog-${nativeShareCount}-${effectiveInitialUrl || (effectiveInitialSharedImage ? "shared-image" : "manual")}`}
            initialUrl={effectiveInitialUrl}
            initialShareMeta={effectiveInitialShareMeta}
            initialSharedImage={effectiveInitialSharedImage}
            onClose={handleCloseAddDialog}
            onViewExisting={(existing) => {
              if (existing?.id) {
                setSelectedScrapId(existing.id);
              }
            }}
          />
        )}
        {tourScene === "add" && <AddScrapDialog key="tour" onClose={handleCloseTutorial} />}
      </AnimatePresence>

      {/* Quick Tools & PWA Modal */}
      <AnimatePresence>
        {isToolsOpen && (
          <QuickToolsModal
            onClose={() => setIsToolsOpen(false)}
            deferredPrompt={deferredPrompt}
            onInstallPwa={handleInstallPwa}
            onOpenGuide={() => {
              setIsToolsOpen(false);
              setIsGuideOpen(true);
            }}
            onOpenLegal={(docType) => setLegalModalDoc(docType)}
          />
        )}
      </AnimatePresence>

      {isTourActive && (
        <AppTour step={tourStep} onStepChange={setTourStep} onClose={handleCloseTutorial} />
      )}

      {/* Profile Edit Modal */}
      <AnimatePresence>
        {isProfileOpen && (
          <ProfileModal
            onClose={() => setIsProfileOpen(false)}
            onOpenLegal={(docType) => setLegalModalDoc(docType)}
            onOpenAdmin={navigateToAdminPage}
          />
        )}
      </AnimatePresence>

      {/* Legal Modal */}
      <AnimatePresence>
        {legalModalDoc && (
          <LegalModal
            docType={legalModalDoc}
            onSwitchDoc={(docType) => setLegalModalDoc(docType)}
            onClose={() => setLegalModalDoc(null)}
          />
        )}
      </AnimatePresence>

      {/* Clone Shared Space Modal */}
      <AnimatePresence>
        {pendingCloneShareId && (
          <CloneSpaceModal
            shareId={pendingCloneShareId}
            preloadedSpace={preloadedCloneSpace}
            onClose={clearPendingClone}
            onCloned={handleClonedSpace}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

function App() {
  return (
    <AuthProvider>
      <FeedbackProvider>
        <ScrapProvider>
          <SpaceProvider>
            <MainApp />
          </SpaceProvider>
        </ScrapProvider>
      </FeedbackProvider>
    </AuthProvider>
  );
}

export default App;
