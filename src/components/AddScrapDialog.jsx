import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { useScraps } from "../context/ScrapContext";
import { useSpaces } from "../context/SpaceContext";
import { useFeedback } from "../context/FeedbackContext";
import { buildAvailableSpacesPayload } from "../utils/spaceMeta";
import {
  applyRequiredTags,
  buildPendingScrapPayload,
  generateBasicTags,
  extractSharePayload,
  sanitizeHttpUrl,
  getSiteMetadata,
} from "../services/scraper";
import {
  ingestScrap,
  isAiQuotaError,
  formatAiQuotaErrorMessage,
} from "../services/gemini";
import { processScrapImage } from "../utils/scrapImage";
import { trackEvent } from "../services/telemetry";
import { useTranslation } from "../i18n/useTranslation";
import ReAnalyzeDialog from "./ReAnalyzeDialog";
import {
  X,
  Clipboard,
  Send,
  Loader2,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Link2,
  ImagePlus,
  Sparkles,
} from "lucide-react";
import { motion as Motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";
import { getScrapThumbnailSrc } from "../utils/scrapThumbnail";
import { readClipboardText } from "../utils/clipboard";

const extractImageFileFromClipboardData = (clipboardData) => {
  const items = clipboardData?.items;
  if (!items) return null;
  for (const item of items) {
    if (
      item.kind === "file" &&
      typeof item.type === "string" &&
      item.type.startsWith("image/") &&
      item.type !== "image/svg+xml"
    ) {
      return item.getAsFile();
    }
  }
  return null;
};

const AddScrapDialog = ({
  onClose,
  initialUrl = "",
  initialShareMeta = null,
  initialSharedImage = null,
  onViewExisting,
}) => {
  const { user, preferredLanguage, useAi, updateUseAi, aiQuota, refreshAiQuota, syncAiQuotaAfterError } = useAuth();
  const { scraps, findDuplicateScrap, createScrap, updateScrap } = useScraps();
  const { spaces } = useSpaces();
  const { toast } = useFeedback();
  const { t } = useTranslation();

  const [manualSpaceChoice, setManualSpaceChoice] = useState(null);

  const [inputMode, setInputMode] = useState(() => (initialSharedImage ? "image" : "url"));
  const [url, setUrl] = useState(initialUrl);
  const [shareMeta, setShareMeta] = useState(() => ({
    title: initialShareMeta?.title || "",
    text: initialShareMeta?.text || "",
  }));
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [reAnalyzeTarget, setReAnalyzeTarget] = useState(null);

  const [selectedImage, setSelectedImage] = useState(null);
  const [isProcessingImage, setIsProcessingImage] = useState(() => Boolean(initialSharedImage));
  const [isDragOver, setIsDragOver] = useState(false);
  const [imageTitle, setImageTitle] = useState(() => initialShareMeta?.title || "");
  const [imageNote, setImageNote] = useState(() => initialShareMeta?.text || "");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const isMountedRef = useRef(true);
  const mainFileInputRef = useRef(null);

  useEffect(() => {
    refreshAiQuota();
  }, [refreshAiQuota]);

  const getImageErrorMessage = useCallback(
    (err) => {
      switch (err?.code) {
        case "INVALID_TYPE":
          return t("dialog.imageErrorInvalidType");
        case "FILE_TOO_LARGE":
          return t("dialog.imageErrorTooLarge");
        case "LOAD_FAILED":
          return t("dialog.imageErrorLoad");
        case "COMPRESS_FAILED":
          return t("dialog.imageErrorCompress");
        default:
          return err?.message || t("dialog.imageErrorLoad");
      }
    },
    [t]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // PWA Share Target으로부터 전달된 이미지 처리
  useEffect(() => {
    if (!initialSharedImage) return undefined;
    let cancelled = false;
    processScrapImage(initialSharedImage)
      .then((processed) => {
        if (cancelled || !isMountedRef.current) return;
        setSelectedImage(processed);
        setIsProcessingImage(false);
      })
      .catch((err) => {
        if (cancelled || !isMountedRef.current) return;
        setErrorMsg(getImageErrorMessage(err));
        setIsProcessingImage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialSharedImage, getImageErrorMessage]);

  const handleSelectImageFile = useCallback(
    async (file) => {
      if (!file) return;
      setIsProcessingImage(true);
      setErrorMsg("");

      try {
        const processed = await processScrapImage(file);
        if (!isMountedRef.current) return;
        setSelectedImage(processed);
      } catch (err) {
        if (isMountedRef.current) {
          setErrorMsg(getImageErrorMessage(err));
        }
      } finally {
        if (isMountedRef.current) {
          setIsProcessingImage(false);
        }
      }
    },
    [getImageErrorMessage]
  );

  // Escape 키 및 모달 내 명시적 Ctrl+V URL/이미지 붙여넣기 핸들러 (자동 클립보드 읽기 없음)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !loading && !isProcessingImage && !reAnalyzeTarget) {
        onClose();
      }
    };
    const handlePasteEvent = (e) => {
      if (loading || reAnalyzeTarget || isProcessingImage) return;

      const pastedImage = extractImageFileFromClipboardData(e.clipboardData);
      if (pastedImage) {
        e.preventDefault();
        setInputMode("image");
        setErrorMsg("");
        handleSelectImageFile(pastedImage);
        return;
      }

      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const text = e.clipboardData?.getData("text");
      const payload = extractSharePayload({ text });
      if (payload.url) {
        e.preventDefault();
        setUrl(payload.url);
        setAllowDuplicate(false);
        if (payload.title || payload.text) {
          setShareMeta({ title: payload.title, text: payload.text });
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("paste", handlePasteEvent);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("paste", handlePasteEvent);
    };
  }, [loading, reAnalyzeTarget, isProcessingImage, handleSelectImageFile, onClose]);

  const normalizedUrlCandidate = useMemo(() => {
    const extracted = extractSharePayload({ text: url }).url;
    return extracted || url.trim();
  }, [url]);

  const duplicateScrap = useMemo(
    () => (normalizedUrlCandidate ? findDuplicateScrap(normalizedUrlCandidate) : null),
    [findDuplicateScrap, normalizedUrlCandidate]
  );

  const autoClassifySpaces = useMemo(
    () => buildAvailableSpacesPayload(spaces, { autoOnly: true }),
    [spaces]
  );
  const resolvedSpaceChoice = useMemo(() => {
    const defaultChoice = useAi && autoClassifySpaces.length > 0 ? "__auto__" : "__none__";
    const choice = manualSpaceChoice === null ? defaultChoice : manualSpaceChoice;
    if (choice === "__auto__" && (!useAi || autoClassifySpaces.length === 0)) {
      return "__none__";
    }
    return choice;
  }, [manualSpaceChoice, useAi, autoClassifySpaces.length]);

  const targetSpaceId =
    resolvedSpaceChoice !== "__auto__" && resolvedSpaceChoice !== "__none__"
      ? resolvedSpaceChoice
      : null;
  const shouldAutoMatchSpace =
    resolvedSpaceChoice === "__auto__" && useAi && autoClassifySpaces.length > 0;

  const canSubmitUrl = Boolean(
    url.trim() && !loading && (!duplicateScrap || allowDuplicate)
  );
  const canSubmitImage = Boolean(
    selectedImage && !loading && !isProcessingImage && (!duplicateScrap || allowDuplicate)
  );

  const handleUrlChange = (nextUrl) => {
    setUrl(nextUrl);
    setAllowDuplicate(false);
    if (errorMsg) setErrorMsg("");
  };

  const handleUrlInputPaste = (e) => {
    const pastedImage = extractImageFileFromClipboardData(e.clipboardData);
    if (pastedImage) {
      e.preventDefault();
      setInputMode("image");
      setErrorMsg("");
      handleSelectImageFile(pastedImage);
      return;
    }

    const rawText = e.clipboardData?.getData("text") || "";
    if (rawText && /\s/.test(rawText.trim())) {
      const payload = extractSharePayload({ text: rawText });
      if (payload.url) {
        e.preventDefault();
        handleUrlChange(payload.url);
        if (payload.title || payload.text) {
          setShareMeta({ title: payload.title, text: payload.text });
        }
      }
    }
  };

  const handlePaste = async () => {
    try {
      const text = await readClipboardText();
      if (text) {
        const payload = extractSharePayload({ text });
        handleUrlChange(payload.url || text.trim());
        if (payload.title || payload.text) {
          setShareMeta({ title: payload.title, text: payload.text });
        }
      }
    } catch {
      toast.info(t("tools.clipboardDenied"));
    }
  };

  const formatIngestError = (error) => {
    syncAiQuotaAfterError(error);
    return isAiQuotaError(error)
      ? formatAiQuotaErrorMessage(error, preferredLanguage)
      : error?.message || t("detail.analyzeError");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!url.trim() || loading) return;
    if (duplicateScrap && !allowDuplicate) return;

    const extracted = extractSharePayload({ text: url });
    const targetUrl = sanitizeHttpUrl(extracted.url || url.trim());
    if (!targetUrl) {
      setErrorMsg(t("service.invalidUrlFormat"));
      return;
    }

    const effectiveShareMeta = {
      title: shareMeta.title || extracted.title || "",
      text: shareMeta.text || extracted.text || "",
    };

    setLoading(true);
    setErrorMsg("");

    let createdId = null;
    try {
      const cleanNote = effectiveShareMeta.text ? effectiveShareMeta.text.slice(0, 5000) : "";
      const pendingDoc = buildPendingScrapPayload({
        userId: user.uid,
        sourceType: "url",
        url: targetUrl,
        shareContext: effectiveShareMeta,
        note: cleanNote,
        language: preferredLanguage,
        spaceId: targetSpaceId,
      });

      const created = await createScrap(pendingDoc);
      createdId = created.id;

      await ingestScrap({
        scrapId: createdId,
        sourceType: "url",
        url: targetUrl,
        shareContext: effectiveShareMeta,
        language: preferredLanguage,
        useAi,
        note: cleanNote,
        spaceId: targetSpaceId,
        ...(shouldAutoMatchSpace ? { availableSpaces: autoClassifySpaces } : {}),
        mode: "create",
      });

      toast.success(useAi ? t("dialog.toastQueuedAi") : t("dialog.toastQueuedBasic"));
      onClose();
    } catch (error) {
      console.error(error);
      const message = formatIngestError(error);
      if (createdId) {
        await updateScrap(createdId, {
          status: "failed",
          errorMessage: String(message).slice(0, 500),
        }).catch(() => {});
        toast.error(message);
        onClose();
        return;
      }
      if (isMountedRef.current) {
        setErrorMsg(message);
        setLoading(false);
      }
    }
  };

  const handleImageSubmit = async (e) => {
    e.preventDefault();
    if (!selectedImage || loading || isProcessingImage) return;
    if (duplicateScrap && !allowDuplicate) return;

    const rawSourceUrl = url.trim();
    let safeSourceUrl = "";
    if (rawSourceUrl) {
      const extracted = extractSharePayload({ text: rawSourceUrl }).url || rawSourceUrl;
      safeSourceUrl = sanitizeHttpUrl(extracted) || "";
      if (!safeSourceUrl) {
        setErrorMsg(t("service.invalidUrlFormat"));
        return;
      }
    }

    const cleanNote = imageNote.trim().slice(0, 5000);
    const cleanTitleInput = imageTitle.trim().slice(0, 500);
    const contentTypeHint = safeSourceUrl ? getSiteMetadata(safeSourceUrl)?.contentTypeHint || null : null;

    setLoading(true);
    setErrorMsg("");

    let createdId = null;
    try {
      if (!useAi) {
        const finalTitle = cleanTitleInput || t("dialog.screenshotDefaultTitle");
        const finalTags = safeSourceUrl
          ? applyRequiredTags(generateBasicTags(safeSourceUrl, false), safeSourceUrl, false)
          : [t("dialog.screenshotDefaultTag")];

        await createScrap({
          userId: user.uid,
          sourceType: "image",
          url: safeSourceUrl,
          title: finalTitle.slice(0, 500),
          originalTitle: finalTitle.slice(0, 500),
          thumbnail: selectedImage.thumbnailDataUrl,
          tags: finalTags,
          contentType: contentTypeHint || "general",
          fullSummary: cleanNote.slice(0, 15000),
          ...(cleanNote ? { userNote: cleanNote } : {}),
          ...(targetSpaceId ? { spaceId: targetSpaceId } : {}),
          isPinned: false,
          isRead: false,
          status: "ready",
          errorMessage: null,
        });
        toast.success(t("dialog.savedSuccess"));
        trackEvent("scrap_added_manual", { subKey: "image" });
        onClose();
        return;
      }

      const pendingDoc = buildPendingScrapPayload({
        userId: user.uid,
        sourceType: "image",
        url: safeSourceUrl,
        titleHint: cleanTitleInput,
        note: cleanNote,
        thumbnail: selectedImage.thumbnailDataUrl,
        language: preferredLanguage,
        spaceId: targetSpaceId,
      });

      const created = await createScrap(pendingDoc);
      createdId = created.id;

      await ingestScrap({
        scrapId: createdId,
        sourceType: "image",
        url: safeSourceUrl,
        titleHint: cleanTitleInput,
        note: cleanNote,
        language: preferredLanguage,
        useAi: true,
        spaceId: targetSpaceId,
        ...(shouldAutoMatchSpace ? { availableSpaces: autoClassifySpaces } : {}),
        image: selectedImage.analysisImage,
        mode: "create",
      });

      toast.success(t("dialog.toastQueuedAi"));
      onClose();
    } catch (error) {
      console.error(error);
      const message = formatIngestError(error);
      if (createdId) {
        await updateScrap(createdId, {
          status: "failed",
          errorMessage: String(message).slice(0, 500),
        }).catch(() => {});
        toast.error(message);
        onClose();
        return;
      }
      if (isMountedRef.current) {
        setErrorMsg(message);
        setLoading(false);
      }
    }
  };

  const hasCapturedShareMeta = Boolean(shareMeta.title || shareMeta.text);

  return (
    <>
      <Motion.div
        className="dialog-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={(e) => {
          if (e.target === e.currentTarget && !loading && !isProcessingImage) {
            onClose();
          }
        }}
      >
        <Motion.div
          className="dialog-box add-scrap-dialog-box"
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
            <h2>{t("dialog.addScrapTitle")}</h2>
            <button
              type="button"
              onClick={onClose}
              disabled={loading || isProcessingImage}
              className="icon-circle-btn"
              style={{
                cursor: loading || isProcessingImage ? "default" : "pointer",
                opacity: loading || isProcessingImage ? 0.4 : 1,
              }}
              aria-label={t("common.close")}
            >
              <X size={16} />
            </button>
          </div>

          {/* Controls: Input Mode toggle + AI toggle + Quota */}
          <div className="dialog-controls">
            <div className="language-toggle" role="tablist" aria-label={t("dialog.addScrapTitle")}>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "url"}
                className={`lang-btn ${inputMode === "url" ? "active" : ""}`}
                onClick={() => {
                  setInputMode("url");
                  setErrorMsg("");
                }}
                disabled={loading || isProcessingImage}
                style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
              >
                <Link2 size={13} aria-hidden="true" />
                <span>{t("dialog.modeLink")}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "image"}
                className={`lang-btn ${inputMode === "image" ? "active" : ""}`}
                onClick={() => {
                  setInputMode("image");
                  setErrorMsg("");
                }}
                disabled={loading || isProcessingImage}
                style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
              >
                <ImagePlus size={13} aria-hidden="true" />
                <span>{t("dialog.modeScreenshot")}</span>
              </button>
            </div>

            <div className="language-toggle" title={t("dialog.aiToggleTooltip")}>
              <button
                type="button"
                className={`lang-btn ${!useAi ? "active" : ""}`}
                onClick={() => {
                  updateUseAi(false);
                  if (errorMsg) setErrorMsg("");
                }}
                disabled={loading}
              >
                OFF
              </button>
              <button
                type="button"
                className={`lang-btn ${useAi ? "active" : ""}`}
                onClick={() => {
                  updateUseAi(true);
                  if (errorMsg) setErrorMsg("");
                }}
                disabled={loading}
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
          </div>

          {!useAi && scraps.length === 0 && (
            <div className="first-ai-hint">
              <span>{t("welcome.aiOffHint")}</span>
              <button type="button" className="dup-btn" onClick={() => updateUseAi(true)} disabled={loading}>
                {t("welcome.aiOnBtn")}
              </button>
            </div>
          )}

          {useAi && <p className="ai-disclaimer-note">{t("legal.aiDisclosureHint")}</p>}

          {spaces.length > 0 && (
            <div className="dialog-space-row">
              <label htmlFor="add-scrap-space-select" className="dialog-space-label">
                {t("space.dialogLabel")}
              </label>
              <select
                id="add-scrap-space-select"
                className="dialog-space-select"
                value={resolvedSpaceChoice}
                onChange={(e) => setManualSpaceChoice(e.target.value)}
                disabled={loading}
              >
                {useAi && autoClassifySpaces.length > 0 && (
                  <option value="__auto__">{t("space.dialogAutoOption")}</option>
                )}
                <option value="__none__">{t("space.dialogInboxOption")}</option>
                {spaces.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {errorMsg && (
            <div className="dialog-error-banner" role="alert">
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Captured OS Share Title/Text indicator */}
          {inputMode === "url" && hasCapturedShareMeta && !loading && (
            <div className="share-meta-chip">
              <div className="share-meta-chip-body">
                <span className="share-meta-chip-label">{t("dialog.sharedContextLabel")}</span>
                <span className="share-meta-chip-text">
                  {[shareMeta.title, shareMeta.text].filter(Boolean).join(" — ")}
                </span>
              </div>
              <button
                type="button"
                className="share-meta-clear-btn"
                onClick={() => setShareMeta({ title: "", text: "" })}
                title={t("dialog.clearSharedContext")}
                aria-label={t("dialog.clearSharedContext")}
              >
                <X size={13} />
              </button>
            </div>
          )}

          {/* Duplicate URL detection banner */}
          {duplicateScrap && !allowDuplicate && !loading && (
            <div className="duplicate-banner">
              <div className="duplicate-banner-top">
                <AlertCircle size={16} style={{ flexShrink: 0, color: "var(--warning-color)" }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="duplicate-banner-heading">
                    {duplicateScrap.createdAt?.toDate
                      ? t("dialog.alreadySavedOn", {
                          date: format(duplicateScrap.createdAt.toDate(), "yy.MM.dd"),
                        })
                      : t("dialog.alreadySavedArchive")}
                  </div>
                  <div className="duplicate-banner-title">
                    {duplicateScrap.title || duplicateScrap.url}
                  </div>
                </div>
                <img
                  src={getScrapThumbnailSrc(duplicateScrap.thumbnail)}
                  alt=""
                  className="duplicate-banner-thumb"
                  onError={(e) => {
                    e.target.src = "/placeholder.svg";
                  }}
                />
              </div>
              <div className="duplicate-banner-actions">
                <button
                  type="button"
                  className="dup-btn primary"
                  onClick={() => {
                    onViewExisting?.(duplicateScrap);
                    onClose();
                  }}
                >
                  <ExternalLink size={12} />
                  <span>{t("dialog.viewExisting")}</span>
                </button>
                <button
                  type="button"
                  className="dup-btn"
                  onClick={() => setReAnalyzeTarget(duplicateScrap)}
                >
                  <RefreshCw size={12} />
                  <span>{t("common.reAnalyze")}</span>
                </button>
                <button
                  type="button"
                  className="dup-btn"
                  onClick={() => setAllowDuplicate(true)}
                >
                  {t("dialog.saveAnyway")}
                </button>
              </div>
            </div>
          )}

          {/* Mode A: URL Input Row */}
          {inputMode === "url" && (
            <form className="dialog-url-row" onSubmit={handleSubmit}>
              <input
                type="text"
                inputMode="url"
                autoComplete="url"
                placeholder="https://example.com"
                value={url}
                onChange={(e) => handleUrlChange(e.target.value)}
                onPaste={handleUrlInputPaste}
                onContextMenu={(e) => e.stopPropagation()}
                disabled={loading}
                required
                style={{ flex: 1, margin: 0 }}
              />
              <button
                type="button"
                onClick={handlePaste}
                disabled={loading}
                title={t("dialog.pasteFromClipboard")}
                className="dialog-paste-btn"
              >
                <Clipboard size={18} />
              </button>
              <Motion.button
                type="submit"
                disabled={!canSubmitUrl}
                whileHover={canSubmitUrl ? { scale: 1.06 } : {}}
                whileTap={canSubmitUrl ? { scale: 0.93 } : {}}
                className={`dialog-submit-btn ${canSubmitUrl ? "ready" : ""}`}
              >
                {loading ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
              </Motion.button>
            </form>
          )}

          {/* Mode B: Screenshot / Image Multimodal Form */}
          {inputMode === "image" && (
            <form className="screenshot-form" onSubmit={handleImageSubmit}>
              <input
                ref={mainFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) handleSelectImageFile(file);
                }}
              />

              {selectedImage ? (
                <div className="screenshot-preview-frame">
                  <img
                    src={selectedImage.thumbnailDataUrl}
                    alt={selectedImage.fileName || "screenshot preview"}
                    className="screenshot-preview-img"
                  />
                  <div className="screenshot-preview-bar">
                    <span className="screenshot-preview-meta">
                      {selectedImage.fileName ? `${selectedImage.fileName} · ` : ""}
                      {selectedImage.width}×{selectedImage.height}
                    </span>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        type="button"
                        className="dup-btn"
                        disabled={loading || isProcessingImage}
                        onClick={() => mainFileInputRef.current?.click()}
                      >
                        {t("dialog.screenshotReplace")}
                      </button>
                      <button
                        type="button"
                        className="dup-btn"
                        disabled={loading || isProcessingImage}
                        onClick={() => setSelectedImage(null)}
                      >
                        {t("dialog.screenshotRemove")}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className={`screenshot-dropzone ${isDragOver ? "is-dragover" : ""}`}
                  disabled={loading || isProcessingImage}
                  onClick={() => mainFileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!loading && !isProcessingImage) setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                    if (loading || isProcessingImage) return;
                    const droppedFile = e.dataTransfer?.files?.[0];
                    if (droppedFile) handleSelectImageFile(droppedFile);
                  }}
                >
                  {isProcessingImage ? (
                    <>
                      <Loader2 className="animate-spin" size={22} color="var(--accent-color)" />
                      <span className="screenshot-dropzone-title">
                        {t("dialog.screenshotProcessing")}
                      </span>
                    </>
                  ) : (
                    <>
                      <ImagePlus size={22} color="var(--accent-color)" />
                      <span className="screenshot-dropzone-title">
                        {t("dialog.screenshotDropPrompt")}
                      </span>
                      <span className="screenshot-dropzone-hint">
                        {t("dialog.screenshotDropHint")}
                      </span>
                    </>
                  )}
                </button>
              )}

              <label className="edit-field-label">
                {t("dialog.screenshotSourceUrlLabel")}
                <input
                  type="text"
                  inputMode="url"
                  placeholder={t("dialog.screenshotSourceUrlPlaceholder")}
                  value={url}
                  onChange={(e) => handleUrlChange(e.target.value)}
                  disabled={loading}
                />
              </label>

              {!useAi && (
                <>
                  <label className="edit-field-label">
                    {t("dialog.screenshotTitleLabel")}
                    <input
                      type="text"
                      placeholder={t("dialog.screenshotTitlePlaceholder")}
                      value={imageTitle}
                      onChange={(e) => setImageTitle(e.target.value)}
                      maxLength={500}
                      disabled={loading}
                    />
                  </label>
                  <p className="screenshot-ai-off-hint">{t("dialog.screenshotAiOffHint")}</p>
                </>
              )}

              <label className="edit-field-label">
                {t("dialog.screenshotNoteLabel")}
                <textarea
                  className="screenshot-textarea"
                  rows={2}
                  placeholder={t("dialog.screenshotNotePlaceholder")}
                  value={imageNote}
                  onChange={(e) => setImageNote(e.target.value)}
                  maxLength={5000}
                  disabled={loading}
                />
              </label>

              <button
                type="submit"
                className="btn screenshot-submit-btn"
                disabled={!canSubmitImage}
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    <span>{t("dialog.analyzing")}</span>
                  </>
                ) : (
                  <>
                    {useAi ? <Sparkles size={15} /> : <CheckCircle size={15} />}
                    <span>
                      {useAi ? t("dialog.screenshotAnalyzeSave") : t("dialog.screenshotSaveOnly")}
                    </span>
                  </>
                )}
              </button>
            </form>
          )}
        </Motion.div>
      </Motion.div>

      <AnimatePresence>
        {reAnalyzeTarget && (
          <ReAnalyzeDialog
            scrap={reAnalyzeTarget}
            onClose={() => setReAnalyzeTarget(null)}
            onSuccess={() => {
              onViewExisting?.(reAnalyzeTarget);
              setReAnalyzeTarget(null);
              onClose();
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
};

export default AddScrapDialog;
