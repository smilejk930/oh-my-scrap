import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { useScraps } from "../context/ScrapContext";
import { db } from "../firebase/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import {
  scrapeUrl,
  applyRequiredTags,
  generateBasicTags,
  extractSharePayload,
  extractYoutubeVideoId,
  sanitizeHttpUrl,
  getSiteMetadata,
} from "../services/scraper";
import {
  analyzeContent,
  isAiQuotaError,
  formatAiQuotaErrorMessage,
} from "../services/gemini";
import { processScrapImage } from "../utils/scrapImage";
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
  Trash2,
} from "lucide-react";
import { motion as Motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";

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
  const { user, preferredLanguage, useAi, updateUseAi, aiQuota, refreshAiQuota, updateAiQuota } = useAuth();
  const { findDuplicateScrap } = useScraps();
  const { t } = useTranslation();

  const [inputMode, setInputMode] = useState(() => (initialSharedImage ? "image" : "url"));
  const [url, setUrl] = useState(initialUrl);
  const [shareMeta, setShareMeta] = useState(() => ({
    title: initialShareMeta?.title || "",
    text: initialShareMeta?.text || "",
  }));
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [clipboardSuggestion, setClipboardSuggestion] = useState(null);
  const [reAnalyzeTarget, setReAnalyzeTarget] = useState(null);

  const [selectedImage, setSelectedImage] = useState(null);
  const [isProcessingImage, setIsProcessingImage] = useState(() => Boolean(initialSharedImage));
  const [isDragOver, setIsDragOver] = useState(false);
  const [imageTitle, setImageTitle] = useState(() => initialShareMeta?.title || "");
  const [imageNote, setImageNote] = useState(() => initialShareMeta?.text || "");

  const [restrictedAssist, setRestrictedAssist] = useState(null);
  const [isProcessingAssistImage, setIsProcessingAssistImage] = useState(false);

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [preview, setPreview] = useState(null);

  const closeTimerRef = useRef(null);
  const isMountedRef = useRef(true);
  const mainFileInputRef = useRef(null);
  const assistFileInputRef = useRef(null);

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
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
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

  // 클립보드 읽기 권한이 이미 허용된 경우, 모달 오픈 시 URL 자동 제안
  useEffect(() => {
    if (initialUrl || initialSharedImage) return;
    let cancelled = false;
    if (navigator.permissions?.query && navigator.clipboard?.readText) {
      navigator.permissions
        .query({ name: "clipboard-read" })
        .then((perm) => {
          if (perm.state === "granted" && !cancelled) {
            return navigator.clipboard.readText();
          }
          return null;
        })
        .then((text) => {
          if (cancelled || !text) return;
          const payload = extractSharePayload({ text });
          if (payload.url) {
            setClipboardSuggestion(payload);
          }
        })
        .catch(() => {
          // 권한 API 미지원 또는 거부 시 조용히 무시
        });
    }
    return () => {
      cancelled = true;
    };
  }, [initialUrl, initialSharedImage]);

  const handleSelectImageFile = useCallback(
    async (file, target = "main") => {
      if (!file) return;
      if (target === "assist") {
        setIsProcessingAssistImage(true);
      } else {
        setIsProcessingImage(true);
      }
      setErrorMsg("");

      try {
        const processed = await processScrapImage(file);
        if (!isMountedRef.current) return;
        if (target === "assist") {
          setRestrictedAssist((prev) => (prev ? { ...prev, assistImage: processed } : prev));
        } else {
          setSelectedImage(processed);
        }
      } catch (err) {
        if (isMountedRef.current) {
          setErrorMsg(getImageErrorMessage(err));
        }
      } finally {
        if (isMountedRef.current) {
          if (target === "assist") {
            setIsProcessingAssistImage(false);
          } else {
            setIsProcessingImage(false);
          }
        }
      }
    },
    [getImageErrorMessage]
  );

  // Escape 키 및 모달 내 전역 Ctrl+V URL/이미지 붙여넣기 핸들러
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (
        e.key === "Escape" &&
        !loading &&
        !isProcessingImage &&
        !isProcessingAssistImage &&
        !reAnalyzeTarget
      ) {
        onClose();
      }
    };
    const handlePasteEvent = (e) => {
      if (loading || reAnalyzeTarget || isProcessingImage || isProcessingAssistImage) return;

      const pastedImage = extractImageFileFromClipboardData(e.clipboardData);
      if (pastedImage) {
        e.preventDefault();
        if (restrictedAssist) {
          handleSelectImageFile(pastedImage, "assist");
        } else {
          setInputMode("image");
          setErrorMsg("");
          handleSelectImageFile(pastedImage, "main");
        }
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
        setRestrictedAssist(null);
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
  }, [
    loading,
    reAnalyzeTarget,
    isProcessingImage,
    isProcessingAssistImage,
    restrictedAssist,
    handleSelectImageFile,
    onClose,
  ]);

  const normalizedUrlCandidate = useMemo(() => {
    const extracted = extractSharePayload({ text: url }).url;
    return extracted || url.trim();
  }, [url]);

  const duplicateScrap = useMemo(
    () => (normalizedUrlCandidate ? findDuplicateScrap(normalizedUrlCandidate) : null),
    [findDuplicateScrap, normalizedUrlCandidate]
  );

  const canSubmitUrl = Boolean(
    url.trim() && !loading && (!duplicateScrap || allowDuplicate)
  );
  const canSubmitImage = Boolean(
    selectedImage && !loading && !isProcessingImage && (!duplicateScrap || allowDuplicate)
  );

  const handleUrlChange = (nextUrl) => {
    setUrl(nextUrl);
    setAllowDuplicate(false);
    if (restrictedAssist) setRestrictedAssist(null);
    if (errorMsg) setErrorMsg("");
  };

  const handleUrlInputPaste = (e) => {
    const pastedImage = extractImageFileFromClipboardData(e.clipboardData);
    if (pastedImage) {
      e.preventDefault();
      setInputMode("image");
      setErrorMsg("");
      handleSelectImageFile(pastedImage, "main");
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
      const text = await navigator.clipboard.readText();
      if (text) {
        const payload = extractSharePayload({ text });
        handleUrlChange(payload.url || text.trim());
        if (payload.title || payload.text) {
          setShareMeta({ title: payload.title, text: payload.text });
        }
        setClipboardSuggestion(null);
      }
    } catch {
      // Silently fail if clipboard access is denied or unavailable
    }
  };

  const saveScrapAndClose = async (newScrap) => {
    setPreview(newScrap);
    setStatus(t("dialog.statusAnalysisComplete"));

    await addDoc(collection(db, "scraps"), newScrap);

    await new Promise((resolve) => {
      closeTimerRef.current = setTimeout(resolve, 1400);
    });
    if (isMountedRef.current) {
      onClose();
    }
  };

  const handleActionError = (error) => {
    console.error(error);
    if (error?.quota) {
      updateAiQuota(error.quota);
    }
    const message = isAiQuotaError(error)
      ? formatAiQuotaErrorMessage(error, preferredLanguage)
      : error?.message || t("detail.analyzeError");
    if (isMountedRef.current) {
      setErrorMsg(message);
      setLoading(false);
      setStatus("");
    }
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
    if (effectiveShareMeta.title !== shareMeta.title || effectiveShareMeta.text !== shareMeta.text) {
      setShareMeta(effectiveShareMeta);
    }
    if (targetUrl !== url) {
      setUrl(targetUrl);
    }

    setLoading(true);
    setPreview(null);
    setErrorMsg("");
    try {
      const isYoutubeInput = Boolean(extractYoutubeVideoId(targetUrl));
      setStatus(
        isYoutubeInput && useAi
          ? t("dialog.statusCheckingVideo")
          : t("dialog.statusFetchingUrl")
      );
      const scraped = await scrapeUrl(targetUrl, {
        checkDuration: useAi,
        language: preferredLanguage,
        shareContext: effectiveShareMeta,
      });

      const {
        title,
        thumbnail,
        content,
        description,
        skipAi,
        skipReason,
        contentRestricted,
        isYoutubeVideo,
        useVideoMultimodal,
        lowResVideo,
        contentTypeHint,
        fallbackSiteLabel,
      } = scraped;

      // 커머스/SNS 등 본문 접근이 제한되고 충분한 공유 텍스트가 없을 때 즉시 깨진 카드로 저장하지 않고 보완 UI로 안내
      if (contentRestricted && skipAi && !isYoutubeVideo && useAi) {
        if (!isMountedRef.current) return;
        setRestrictedAssist({
          url: targetUrl,
          thumbnail,
          title,
          note: effectiveShareMeta.text || "",
          contentTypeHint: contentTypeHint || null,
          skipReason,
          fallbackSiteLabel: fallbackSiteLabel || "",
          assistImage: null,
        });
        setLoading(false);
        setStatus("");
        return;
      }

      let analysis;
      if (!useAi) {
        analysis = {
          title,
          tags: generateBasicTags(targetUrl, isYoutubeVideo),
          contentType: contentTypeHint || (isYoutubeVideo ? "video" : "general"),
          fullSummary: description || effectiveShareMeta.text || "",
        };
      } else if (skipAi) {
        setStatus(
          isYoutubeVideo
            ? t("dialog.statusNoCaptions")
            : t("dialog.statusContentRestricted")
        );
        analysis = {
          title,
          tags: generateBasicTags(targetUrl, isYoutubeVideo),
          contentType: contentTypeHint || (isYoutubeVideo ? "video" : "general"),
          fullSummary: skipReason || (isYoutubeVideo ? t("dialog.statusSkippedAi") : ""),
        };
        await new Promise((resolve) => setTimeout(resolve, 800));
      } else {
        setStatus(
          useVideoMultimodal
            ? t("dialog.statusAiWatching")
            : isYoutubeVideo
              ? t("dialog.statusAiSummarizingTranscript")
              : t("dialog.statusAiAnalyzing")
        );
        analysis = await analyzeContent(
          content,
          preferredLanguage,
          useVideoMultimodal ? targetUrl : null,
          { contentTypeHint, lowResVideo }
        );
        if (analysis?.quota) {
          updateAiQuota(analysis.quota);
        }
      }

      analysis.tags = applyRequiredTags(analysis.tags, targetUrl, isYoutubeVideo);
      const cleanNote = effectiveShareMeta.text ? effectiveShareMeta.text.slice(0, 5000) : "";

      await saveScrapAndClose({
        userId: user.uid,
        sourceType: "url",
        url: targetUrl,
        title: (analysis.title || title).slice(0, 500),
        originalTitle: String(title || "").slice(0, 500),
        thumbnail,
        tags: analysis.tags,
        contentType: analysis.contentType || contentTypeHint || (isYoutubeVideo ? "video" : "general"),
        fullSummary: String(analysis.fullSummary || "").slice(0, 15000),
        ...(cleanNote ? { userNote: cleanNote } : {}),
        isPinned: false,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleActionError(error);
    }
  };

  const handleSaveRestricted = async (withAi) => {
    if (!restrictedAssist || loading || isProcessingAssistImage) return;
    const assistNote = restrictedAssist.note.trim().slice(0, 5000);
    const assistTitle =
      restrictedAssist.title.trim().slice(0, 500) ||
      restrictedAssist.fallbackSiteLabel ||
      t("common.untitled");
    const assistImage = restrictedAssist.assistImage;

    if (withAi && (!useAi || (!assistNote && !assistImage))) return;

    setLoading(true);
    setErrorMsg("");
    setPreview(null);

    try {
      const targetUrl = restrictedAssist.url;
      let analysis;

      if (withAi) {
        setStatus(
          assistImage ? t("dialog.statusAiAnalyzingImage") : t("dialog.statusAiAnalyzing")
        );
        const contextText = [
          `URL: ${targetUrl}`,
          assistTitle ? `Title: ${assistTitle}` : "",
          assistNote ? `Details:\n${assistNote}` : "",
        ]
          .filter(Boolean)
          .join("\n\n");

        analysis = await analyzeContent(contextText, preferredLanguage, null, {
          contentTypeHint: restrictedAssist.contentTypeHint,
          image: assistImage?.analysisImage || null,
          throwOnError: true,
        });
        if (analysis?.quota) {
          updateAiQuota(analysis.quota);
        }
      } else {
        analysis = {
          title: assistTitle,
          tags: generateBasicTags(targetUrl, false),
          contentType: restrictedAssist.contentTypeHint || "general",
          fullSummary: assistNote || restrictedAssist.skipReason,
        };
      }

      const finalTags = applyRequiredTags(analysis.tags, targetUrl, false);
      const finalThumb = assistImage?.thumbnailDataUrl || restrictedAssist.thumbnail;

      await saveScrapAndClose({
        userId: user.uid,
        sourceType: assistImage ? "image" : "url",
        url: targetUrl,
        title: (analysis.title || assistTitle).slice(0, 500),
        originalTitle: assistTitle,
        thumbnail: finalThumb,
        tags: finalTags,
        contentType: analysis.contentType || restrictedAssist.contentTypeHint || "general",
        fullSummary: String(analysis.fullSummary || "").slice(0, 15000),
        ...(assistNote ? { userNote: assistNote } : {}),
        isPinned: false,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleActionError(error);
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
    setPreview(null);

    try {
      let analysis;
      let finalTags;
      let finalTitle;

      if (useAi) {
        setStatus(t("dialog.statusAiAnalyzingImage"));
        const contextParts = [];
        if (safeSourceUrl) contextParts.push(`Source URL: ${safeSourceUrl}`);
        if (cleanTitleInput) contextParts.push(`Title hint: ${cleanTitleInput}`);
        if (cleanNote) contextParts.push(`User note: ${cleanNote}`);
        const contextText = contextParts.join("\n");

        analysis = await analyzeContent(contextText, preferredLanguage, null, {
          contentTypeHint,
          image: selectedImage.analysisImage,
          throwOnError: true,
        });
        if (analysis?.quota) {
          updateAiQuota(analysis.quota);
        }

        if (safeSourceUrl) {
          finalTags = applyRequiredTags(analysis.tags, safeSourceUrl, false);
        } else {
          finalTags = Array.isArray(analysis.tags)
            ? analysis.tags.map((tag) => String(tag).trim()).filter(Boolean).slice(0, 3)
            : [];
        }
        if (finalTags.length === 0) {
          finalTags = [t("dialog.screenshotDefaultTag")];
        }
        finalTitle = (
          analysis.title ||
          cleanTitleInput ||
          t("dialog.screenshotDefaultTitle")
        ).slice(0, 500);
      } else {
        finalTitle = cleanTitleInput || t("dialog.screenshotDefaultTitle");
        finalTags = safeSourceUrl
          ? generateBasicTags(safeSourceUrl, false)
          : [t("dialog.screenshotDefaultTag")];
        analysis = {
          title: finalTitle,
          tags: finalTags,
          contentType: contentTypeHint || "general",
          fullSummary: cleanNote,
        };
      }

      await saveScrapAndClose({
        userId: user.uid,
        sourceType: "image",
        url: safeSourceUrl,
        title: finalTitle,
        originalTitle: (cleanTitleInput || finalTitle).slice(0, 500),
        thumbnail: selectedImage.thumbnailDataUrl,
        tags: finalTags,
        contentType: analysis.contentType || contentTypeHint || "general",
        fullSummary: String(analysis.fullSummary || cleanNote || "").slice(0, 15000),
        ...(cleanNote ? { userNote: cleanNote } : {}),
        isPinned: false,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleActionError(error);
    }
  };

  const hasCapturedShareMeta = Boolean(shareMeta.title || shareMeta.text);
  const canAnalyzeAssist = Boolean(
    restrictedAssist &&
      useAi &&
      !loading &&
      !isProcessingAssistImage &&
      (restrictedAssist.note.trim().length > 0 || Boolean(restrictedAssist.assistImage))
  );

  return (
    <>
      <Motion.div
        className="dialog-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={(e) => {
          if (
            e.target === e.currentTarget &&
            !loading &&
            !isProcessingImage &&
            !isProcessingAssistImage
          ) {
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
              disabled={loading || isProcessingImage || isProcessingAssistImage}
              className="icon-circle-btn"
              style={{
                cursor:
                  loading || isProcessingImage || isProcessingAssistImage ? "default" : "pointer",
                opacity: loading || isProcessingImage || isProcessingAssistImage ? 0.4 : 1,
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
                disabled={loading || isProcessingImage || isProcessingAssistImage}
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
                  setRestrictedAssist(null);
                  setErrorMsg("");
                }}
                disabled={loading || isProcessingImage || isProcessingAssistImage}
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

          {useAi && <p className="ai-disclaimer-note">{t("legal.aiDisclosureHint")}</p>}

          {errorMsg && (
            <div className="dialog-error-banner" role="alert">
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Smart clipboard suggestion chip */}
          {inputMode === "url" &&
            !restrictedAssist &&
            clipboardSuggestion?.url &&
            clipboardSuggestion.url !== url &&
            !loading && (
              <button
                type="button"
                className="clipboard-chip"
                onClick={() => {
                  handleUrlChange(clipboardSuggestion.url);
                  if (clipboardSuggestion.title || clipboardSuggestion.text) {
                    setShareMeta({
                      title: clipboardSuggestion.title || "",
                      text: clipboardSuggestion.text || "",
                    });
                  }
                  setClipboardSuggestion(null);
                }}
              >
                <Clipboard size={13} style={{ flexShrink: 0 }} />
                <span className="clipboard-chip-text">
                  {t("dialog.fromClipboard", { url: clipboardSuggestion.url })}
                </span>
              </button>
            )}

          {/* Captured OS Share Title/Text indicator */}
          {inputMode === "url" && !restrictedAssist && hasCapturedShareMeta && !loading && (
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
          {duplicateScrap && !allowDuplicate && !restrictedAssist && !loading && (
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
                  src={duplicateScrap.thumbnail || "/placeholder.svg"}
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

          {/* Status text */}
          <AnimatePresence>
            {status && (
              <Motion.p
                key="status-text"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                style={{
                  fontSize: "14px",
                  fontWeight: "500",
                  color: "var(--accent-color)",
                  textAlign: "center",
                }}
              >
                {status}
              </Motion.p>
            )}
          </AnimatePresence>

          {/* Preview card */}
          <AnimatePresence>
            {preview && (
              <Motion.div
                key="preview-card"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="dialog-preview-card"
              >
                <div className="scrap-item-row">
                  <img
                    src={preview.thumbnail || "/placeholder.svg"}
                    alt="preview"
                    className={`scrap-thumbnail ${preview.sourceType === "image" ? "is-screenshot" : ""}`}
                    onError={(e) => {
                      e.target.src = "/placeholder.svg";
                    }}
                  />
                  <div className="scrap-content">
                    <h3
                      className="scrap-title"
                      style={{ fontSize: "15px", color: "var(--text-primary)" }}
                    >
                      {preview.title}
                    </h3>
                    <div style={{ display: "flex", gap: "5px", marginTop: "5px", flexWrap: "wrap" }}>
                      {preview.tags
                        ?.filter((tag) => tag && tag.trim())
                        .map((tag, index) => (
                          <span key={`${tag}-${index}`} className="item-tag-pill static">
                            #{tag}
                          </span>
                        ))}
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    marginTop: "10px",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                    color: "var(--positive)",
                  }}
                >
                  <CheckCircle size={16} />
                  <span style={{ fontSize: "13px", fontWeight: "500" }}>
                    {t("dialog.savedSuccess")}
                  </span>
                </div>
              </Motion.div>
            )}
          </AnimatePresence>

          {/* Restricted Content Manual Assist Card */}
          {inputMode === "url" && restrictedAssist && !preview && (
            <div className="restricted-assist-card">
              <div className="restricted-assist-banner">
                <AlertCircle size={16} style={{ flexShrink: 0, color: "var(--warning-color)" }} />
                <div>
                  <div className="restricted-assist-title">{t("dialog.restrictedTitle")}</div>
                  <p className="restricted-assist-desc">{t("dialog.restrictedDesc")}</p>
                </div>
              </div>

              <div className="restricted-assist-fields">
                <label className="edit-field-label">
                  {t("dialog.restrictedTitleLabel")}
                  <input
                    type="text"
                    value={restrictedAssist.title}
                    onChange={(e) =>
                      setRestrictedAssist((prev) =>
                        prev ? { ...prev, title: e.target.value } : prev
                      )
                    }
                    maxLength={500}
                    disabled={loading}
                  />
                </label>

                <label className="edit-field-label">
                  {t("dialog.restrictedNoteLabel")}
                  <textarea
                    className="screenshot-textarea"
                    rows={3}
                    placeholder={t("dialog.restrictedNotePlaceholder")}
                    value={restrictedAssist.note}
                    onChange={(e) =>
                      setRestrictedAssist((prev) =>
                        prev ? { ...prev, note: e.target.value } : prev
                      )
                    }
                    maxLength={5000}
                    disabled={loading}
                  />
                </label>

                <input
                  ref={assistFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) handleSelectImageFile(file, "assist");
                  }}
                />

                {restrictedAssist.assistImage ? (
                  <div className="screenshot-mini-attach">
                    <img
                      src={restrictedAssist.assistImage.thumbnailDataUrl}
                      alt=""
                      className="screenshot-mini-thumb"
                    />
                    <span className="screenshot-mini-meta">
                      {restrictedAssist.assistImage.fileName ||
                        `${restrictedAssist.assistImage.width}×${restrictedAssist.assistImage.height}`}
                    </span>
                    <button
                      type="button"
                      className="dup-btn"
                      disabled={loading || isProcessingAssistImage}
                      onClick={() =>
                        setRestrictedAssist((prev) =>
                          prev ? { ...prev, assistImage: null } : prev
                        )
                      }
                    >
                      <Trash2 size={12} />
                      <span>{t("dialog.screenshotRemove")}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="dup-btn"
                    style={{ alignSelf: "flex-start" }}
                    disabled={loading || isProcessingAssistImage}
                    onClick={() => assistFileInputRef.current?.click()}
                  >
                    {isProcessingAssistImage ? (
                      <Loader2 className="animate-spin" size={13} />
                    ) : (
                      <ImagePlus size={13} />
                    )}
                    <span>
                      {isProcessingAssistImage
                        ? t("dialog.screenshotProcessing")
                        : t("dialog.restrictedAttachImage")}
                    </span>
                  </button>
                )}
              </div>

              <div className="restricted-assist-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={loading || isProcessingAssistImage}
                  onClick={() => handleSaveRestricted(false)}
                >
                  {t("dialog.restrictedSaveBasic")}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={!canAnalyzeAssist}
                  onClick={() => handleSaveRestricted(true)}
                  style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}
                >
                  {loading ? (
                    <Loader2 className="animate-spin" size={14} />
                  ) : (
                    <Sparkles size={14} />
                  )}
                  <span>{t("dialog.restrictedAnalyzeSave")}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode A: URL Input Row */}
          {inputMode === "url" && !restrictedAssist && (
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
          {inputMode === "image" && !preview && (
            <form className="screenshot-form" onSubmit={handleImageSubmit}>
              <input
                ref={mainFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) handleSelectImageFile(file, "main");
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
                      {selectedImage.fileName
                        ? `${selectedImage.fileName} · `
                        : ""}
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
                    if (droppedFile) handleSelectImageFile(droppedFile, "main");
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
