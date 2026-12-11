import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, X, Globe, ChevronDown, AlertCircle } from "lucide-react";
import { sanitizeHttpUrl } from "../services/scraper";
import {
  ingestScrap,
  isAiQuotaError,
  formatAiQuotaErrorMessage,
} from "../services/gemini";
import { useAuth } from "../context/AuthContext";
import { useScraps } from "../context/ScrapContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { getOrderedLanguageOptions } from "../i18n/translations";

const ReAnalyzeDialog = ({ scrap, onClose, onSuccess }) => {
  const { preferredLanguage, aiQuota, refreshAiQuota, updateAiQuota } = useAuth();
  const { updateScrap } = useScraps();
  const { toast } = useFeedback();
  const { t } = useTranslation();
  const [localUseAi, setLocalUseAi] = useState(true);
  const [localLang, setLocalLang] = useState(preferredLanguage);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    refreshAiQuota();
  }, [refreshAiQuota]);

  // Escape key — only when not analyzing
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !analyzing) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [analyzing, onClose]);

  const handleAnalyze = async () => {
    if (analyzing || !sanitizeHttpUrl(scrap?.url)) return;
    setAnalyzing(true);
    setErrorMsg("");

    try {
      await updateScrap(scrap.id, {
        status: "processing",
        errorMessage: null,
      });

      await ingestScrap({
        scrapId: scrap.id,
        sourceType: "url",
        url: scrap.url,
        language: localLang,
        useAi: localUseAi,
        mode: "reanalyze",
      });

      toast.success(t("dialog.toastReanalyzing"));
      if (onSuccess) {
        onSuccess();
      } else {
        onClose();
      }
    } catch (error) {
      console.error(error);
      if (error?.quota) {
        updateAiQuota(error.quota);
      }
      const message = isAiQuotaError(error)
        ? formatAiQuotaErrorMessage(error, localLang)
        : error?.message || t("detail.analyzeError");
      await updateScrap(scrap.id, {
        status: "failed",
        errorMessage: String(message).slice(0, 500),
      }).catch(() => {});
      setErrorMsg(message);
      setAnalyzing(false);
    }
  };

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !analyzing) onClose();
      }}
    >
      <motion.div
        className="dialog-box"
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 40 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="dialog-header">
          <h2>{t("dialog.reAnalyzeTitle")}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={analyzing}
            className="icon-circle-btn"
            style={{
              cursor: analyzing ? "default" : "pointer",
              opacity: analyzing ? 0.4 : 1,
            }}
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>

        {/* URL display */}
        <p className="reanalyze-url-pill" title={scrap.url}>
          {scrap.url}
        </p>

        {/* Controls: AI toggle + Language toggle + Quota */}
        <div className="dialog-controls">
          <div className="language-toggle" title={t("dialog.aiToggleTooltip")}>
            <button
              type="button"
              className={`lang-btn ${!localUseAi ? "active" : ""}`}
              onClick={() => {
                setLocalUseAi(false);
                if (errorMsg) setErrorMsg("");
              }}
              disabled={analyzing}
            >
              OFF
            </button>
            <button
              type="button"
              className={`lang-btn ${localUseAi ? "active" : ""}`}
              onClick={() => {
                setLocalUseAi(true);
                if (errorMsg) setErrorMsg("");
              }}
              disabled={analyzing}
            >
              AI
            </button>
          </div>
          {aiQuota && (
            <span
              className={`quota-pill ${(aiQuota.remaining?.analyze ?? 0) === 0 ? "exhausted" : ""}`}
              title={t("quota.sectionTitle")}
            >
              {t("quota.remainingBadge", {
                remaining: aiQuota.remaining?.analyze ?? 0,
                limit: aiQuota.limits?.analyze ?? 0,
              })}
            </span>
          )}
          <AnimatePresence initial={false}>
            {localUseAi && (
              <motion.div
                key="reanalyze-lang-select"
                className="lang-select-pill"
                title={t("dialog.aiLangTooltip")}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -6 }}
                transition={{ duration: 0.16 }}
              >
                <Globe size={14} className="lang-select-icon" aria-hidden="true" />
                <select
                  className="lang-select-native"
                  value={localLang}
                  onChange={(e) => setLocalLang(e.target.value)}
                  disabled={analyzing}
                  aria-label={t("dialog.aiLangTooltip")}
                >
                  {getOrderedLanguageOptions(localLang).map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="lang-select-chevron" aria-hidden="true" />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {localUseAi && (
          <p className="ai-disclaimer-note">{t("legal.aiDisclosureHint")}</p>
        )}

        {errorMsg && (
          <div className="dialog-error-banner" role="alert">
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Analyze button */}
        <button
          type="button"
          className="btn"
          onClick={handleAnalyze}
          disabled={analyzing}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            padding: "14px",
            opacity: analyzing ? 0.7 : 1,
            cursor: analyzing ? "default" : "pointer",
          }}
        >
          {analyzing ? (
            <>
              <Loader2 className="animate-spin" size={18} />
              {t("dialog.analyzing")}
            </>
          ) : (
            t("dialog.analyze")
          )}
        </button>
      </motion.div>
    </motion.div>
  );
};

export default ReAnalyzeDialog;
