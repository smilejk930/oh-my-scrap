import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, X, Globe, ChevronDown, AlertCircle } from "lucide-react";
import { extractYoutubeVideoId, sanitizeHttpUrl } from "../services/scraper";
import {
  ingestScrap,
  isAiQuotaError,
  formatAiQuotaErrorMessage,
} from "../services/gemini";
import {
  extractImageFileFromClipboardData,
  getScrapImageErrorMessage,
  processScrapImage,
} from "../utils/scrapImage";
import { CreditNotice, CreditPill } from "./AiCredits";
import ScreenshotPicker from "./ScreenshotPicker";
import { useAuth } from "../context/AuthContext";
import { useScraps } from "../context/ScrapContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { getOrderedLanguageOptions } from "../i18n/translations";
import { hasScrapThumbnail } from "../utils/scrapThumbnail";

const ReAnalyzeDialog = ({ scrap, onClose, onSuccess }) => {
  const { preferredLanguage, refreshAiQuota, syncAiQuotaAfterError } = useAuth();
  const { updateScrap } = useScraps();
  const { toast } = useFeedback();
  const { t } = useTranslation();
  const [localUseAi, setLocalUseAi] = useState(true);
  const [localLang, setLocalLang] = useState(preferredLanguage);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const isMountedRef = useRef(true);

  // 링크가 없는 스크린샷 스크랩은 다시 읽을 원문이 없어 새 이미지와 AI가 꼭 필요합니다.
  const safeUrl = sanitizeHttpUrl(scrap?.url) || "";
  const useAi = localUseAi || !safeUrl;
  const image = useAi ? selectedImage : null;
  const creditTask = !image && extractYoutubeVideoId(scrap.url) ? "video" : "summary";
  const canAnalyze = !analyzing && !isProcessingImage && Boolean(safeUrl || image);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleSelectImageFile = useCallback(
    async (file) => {
      setIsProcessingImage(true);
      setErrorMsg("");
      try {
        const processed = await processScrapImage(file);
        if (isMountedRef.current) setSelectedImage(processed);
      } catch (err) {
        if (isMountedRef.current) setErrorMsg(getScrapImageErrorMessage(err, t));
      } finally {
        if (isMountedRef.current) setIsProcessingImage(false);
      }
    },
    [t]
  );

  useEffect(() => {
    const handlePaste = (e) => {
      if (!useAi || analyzing || isProcessingImage) return;
      const pastedImage = extractImageFileFromClipboardData(e.clipboardData);
      if (!pastedImage) return;
      e.preventDefault();
      handleSelectImageFile(pastedImage);
    };
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [useAi, analyzing, isProcessingImage, handleSelectImageFile]);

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
    if (!canAnalyze) return;
    setAnalyzing(true);
    setErrorMsg("");

    try {
      await updateScrap(scrap.id, {
        status: "processing",
        errorMessage: null,
      });

      await ingestScrap({
        scrapId: scrap.id,
        sourceType: image ? "image" : "url",
        url: image ? safeUrl : scrap.url,
        language: localLang,
        useAi,
        mode: "reanalyze",
        ...(image ? { image: image.analysisImage } : {}),
        // 링크 스크랩의 기존 대표 이미지는 유지하고, 없을 때만 스크린샷으로 채웁니다.
        ...(image && (scrap.sourceType === "image" || !hasScrapThumbnail(scrap.thumbnail))
          ? { thumbnail: image.thumbnailDataUrl }
          : {}),
      });

      toast.success(t("dialog.toastReanalyzing"));
      if (onSuccess) {
        onSuccess();
      } else {
        onClose();
      }
    } catch (error) {
      console.error(error);
      syncAiQuotaAfterError(error);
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
        {safeUrl && (
          <p className="reanalyze-url-pill" title={scrap.url}>
            {scrap.url}
          </p>
        )}

        {/* Controls: AI toggle + Language toggle + Quota */}
        <div className="dialog-controls">
          {safeUrl && (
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
          )}
          <CreditPill task={creditTask} />
          <AnimatePresence initial={false}>
            {useAi && (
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

        {useAi && (
          <>
            <div className="screenshot-form">
              <p className="ai-disclaimer-note">
                {t(safeUrl ? "dialog.reAnalyzeImageHint" : "dialog.reAnalyzeImageRequired")}
              </p>
              <ScreenshotPicker
                image={selectedImage}
                isProcessing={isProcessingImage}
                disabled={analyzing}
                onSelectFile={handleSelectImageFile}
                onRemove={() => setSelectedImage(null)}
              />
            </div>
            <CreditNotice task={creditTask} />
            <p className="ai-disclaimer-note">{t("legal.aiDisclosureHint")}</p>
          </>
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
          disabled={!canAnalyze}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            padding: "14px",
            opacity: canAnalyze ? 1 : 0.7,
            cursor: canAnalyze ? "pointer" : "default",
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
