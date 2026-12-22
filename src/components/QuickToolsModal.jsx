import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { X, Smartphone, Bookmark, Copy, Check, CircleHelp, Download, Globe, FileText, Mail, ShieldCheck, Bot } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import { useFeedback } from "../context/FeedbackContext";
import { getOrderedLanguageOptions } from "../i18n/translations";
import { getPublicOrigin, isNativePlatform } from "../utils/externalLink";
import { writeClipboardText } from "../utils/clipboard";
import { buildFeedbackMailto, SUPPORT_EMAIL } from "../utils/feedbackMail";

const QuickToolsModal = ({ onClose, deferredPrompt, onInstallPwa, onOpenGuide, onOpenLegal }) => {
  const { language, setLanguage, t } = useTranslation();
  const { toast } = useFeedback();
  const bookmarkletRef = useRef(null);
  const [copiedText, setCopiedText] = useState("");
  const [appVersion, setAppVersion] = useState("");
  const [isStandalone] = useState(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator?.standalone === true
    );
  });

  const bookmarkletCode = useMemo(() => {
    return `javascript:(function(){window.open('${getPublicOrigin()}/?addUrl='+encodeURIComponent(location.href)+'&title='+encodeURIComponent((document.title||'').slice(0,200)),'_blank');})();`;
  }, []);

  useEffect(() => {
    const el = bookmarkletRef.current;
    if (el) {
      el.setAttribute("href", bookmarkletCode);
    }
  }, [bookmarkletCode]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // 의견 메일에 넣을 앱 버전입니다. 읽지 못하면 버전 없이 보냅니다.
  useEffect(() => {
    if (!isNativePlatform()) return;
    import("@capacitor/app")
      .then(({ App }) => App.getInfo())
      .then(({ version, build }) => setAppVersion(`Android ${version} (${build})`))
      .catch(() => {});
  }, []);

  const handleCopy = async (text) => {
    try {
      await writeClipboardText(text);
      setCopiedText(text);
      setTimeout(() => setCopiedText(""), 1800);
    } catch {
      toast.error(t("tools.clipboardDenied"));
    }
  };

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="dialog-box tools-dialog-box"
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <h2>
            {t("tools.modalTitle")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="icon-circle-btn"
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>

        {/* 1. Language Setting (App UI & Default AI Language) */}
        <div className="tool-card">
          <div className="tool-card-header">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
              <span className="tool-icon-badge">
                <Globe size={16} />
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 className="tool-card-title">{t("tools.languageTitle")}</h3>
                <p className="tool-card-sub">{t("tools.languageSub")}</p>
              </div>
            </div>
            <div
              className="language-toggle"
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
          </div>
        </div>

        <div className="tool-card">
          <div className="tool-card-header">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
              <span className="tool-icon-badge">
                <CircleHelp size={16} />
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 className="tool-card-title">{t("tools.guideTitle")}</h3>
                <p className="tool-card-sub">{t("tools.guideSub")}</p>
              </div>
            </div>
            <button type="button" className="tool-action-btn" onClick={onOpenGuide}>
              {t("tools.guideOpenBtn")}
            </button>
          </div>
        </div>

        <div className="tool-card">
          <div className="tool-card-header">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
              <span className="tool-icon-badge">
                <Mail size={16} />
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 className="tool-card-title">{t("feedback.title")}</h3>
                <p className="tool-card-sub">{t("feedback.sub")}</p>
              </div>
            </div>
            <a
              className="tool-action-btn"
              href={buildFeedbackMailto({
                subject: t("feedback.mailSubject"),
                context: [appVersion || "Web", window.navigator.userAgent].join("\n"),
              })}
            >
              {t("feedback.open")}
            </a>
          </div>
          <button
            type="button"
            className="feedback-copy-btn"
            onClick={() => handleCopy(SUPPORT_EMAIL)}
          >
            {copiedText === SUPPORT_EMAIL ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedText === SUPPORT_EMAIL ? t("common.copied") : SUPPORT_EMAIL}</span>
          </button>
        </div>

        {/* PWA 설치와 북마클릿은 앱 안에서는 쓸 수 없으므로 웹에서만 보여줍니다. */}
        {!isNativePlatform() && (
          <>
            {/* 2. Mobile Share Sheet (PWA) */}
            <div className="tool-card">
              <div className="tool-card-header">
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span className="tool-icon-badge">
                    <Smartphone size={16} />
                  </span>
                  <div>
                    <h3 className="tool-card-title">{t("tools.pwaTitle")}</h3>
                    <p className="tool-card-sub">{t("tools.pwaSub")}</p>
                  </div>
                </div>
                {isStandalone ? (
                  <span className="tool-status-pill">{t("tools.pwaInstalled")}</span>
                ) : deferredPrompt ? (
                  <button type="button" className="tool-action-btn primary" onClick={onInstallPwa}>
                    <Download size={13} />
                    <span>{t("tools.pwaInstallBtn")}</span>
                  </button>
                ) : null}
              </div>
              <p className="tool-card-desc">
                {t("tools.pwaDescBefore")}
                <strong>{t("tools.pwaDescInstall")}</strong>
                {t("tools.pwaDescMiddle")}
                <strong>Oh My Scrap</strong>
                {t("tools.pwaDescAfter")}
              </p>
            </div>

            {/* 3. Desktop Bookmarklet */}
            <div className="tool-card">
              <div className="tool-card-header">
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span className="tool-icon-badge">
                    <Bookmark size={16} />
                  </span>
                  <div>
                    <h3 className="tool-card-title">{t("tools.bookmarkletTitle")}</h3>
                    <p className="tool-card-sub">{t("tools.bookmarkletSub")}</p>
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginTop: "10px" }}>
                <a
                  ref={bookmarkletRef}
                  onClick={(e) => {
                    e.preventDefault();
                    toast.info(t("tools.bookmarkletAlert"));
                  }}
                  className="bookmarklet-pill"
                  title={t("tools.bookmarkletDragTitle")}
                >
                  + Oh My Scrap
                </a>
                <button
                  type="button"
                  className="tool-action-btn"
                  onClick={() => handleCopy(bookmarkletCode)}
                >
                  {copiedText === bookmarkletCode ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedText === bookmarkletCode ? t("common.copied") : t("tools.copyCode")}</span>
                </button>
              </div>
            </div>

          </>
        )}

        {onOpenLegal && (
          <div className="tools-legal-footer">
            <button
              type="button"
              className="legal-inline-link"
              onClick={() => onOpenLegal("terms")}
            >
              <FileText size={12} aria-hidden="true" />
              <span>{t("legal.terms")}</span>
            </button>
            <button
              type="button"
              className="legal-inline-link"
              onClick={() => onOpenLegal("privacy")}
            >
              <ShieldCheck size={12} aria-hidden="true" />
              <span>{t("legal.privacy")}</span>
            </button>
            <button
              type="button"
              className="legal-inline-link"
              onClick={() => onOpenLegal("bot")}
            >
              <Bot size={12} aria-hidden="true" />
              <span>{t("legal.botPolicy")}</span>
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
};

export default QuickToolsModal;
