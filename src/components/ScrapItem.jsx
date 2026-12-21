import React, { useEffect, useState, useMemo, useRef } from "react";
import {
  ExternalLink,
  ChevronDown,
  Trash2,
  RefreshCw,
  RotateCw,
  Pin,
  Pencil,
  StickyNote,
  Check,
  X,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { format } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import {
  openSafeUrl,
  sanitizeHttpUrl,
} from "../services/scraper";
import {
  ingestScrap,
  isAiQuotaError,
  formatAiQuotaErrorMessage,
} from "../services/gemini";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { useScraps } from "../context/ScrapContext";
import { useSpaces } from "../context/SpaceContext";
import { useTranslation } from "../i18n/useTranslation";
import ReAnalyzeDialog from "./ReAnalyzeDialog";
import SmartSummaryView from "./SmartSummaryView";
import ScrapChatPanel from "./ScrapChatPanel";
import MarkdownContent from "./MarkdownContent";
import SpaceIcon from "./SpaceIcon";
import SpaceAssignPopover from "./SpaceAssignPopover";
import { getSpaceColorTheme } from "../utils/spaceMeta";
import { getScrapStatusFlags } from "../utils/scrapStatus";
import { hasMarkdownTable } from "../utils/markdown";
import { trackEvent } from "../services/telemetry";
import {
  splitHighlightSegments,
  hasSearchMatchInText,
  extractMatchSnippet,
} from "../utils/scrapSearch";
import { TOUR_SCRAP_ID } from "../utils/appTour";
import { getScrapThumbnailSrc } from "../utils/scrapThumbnail";

const HighlightedText = ({ text, parsedQuery, isTagField = false }) => {
  if (!parsedQuery || !text) return text;
  const segments = splitHighlightSegments(text, parsedQuery, { isTagField });
  return segments.map((seg, idx) =>
    seg.match ? (
      <mark key={idx} className="search-highlight">
        {seg.text}
      </mark>
    ) : (
      seg.text
    )
  );
};

const ScrapItem = ({
  scrap,
  mode,
  isDesktop,
  isCompactSplit = false,
  isSelected,
  onSelect,
  onDelete,
  onTagClick,
  activeTag = null,
  parsedSearchQuery = null,
  isMobileExpanded = false,
  onToggleMobileExpand,
  onOpenCreateSpace,
}) => {
  const { preferredLanguage, useAi, syncAiQuotaAfterError } = useAuth();
  const { toast, confirm } = useFeedback();
  const { togglePin, saveUserNote, updateScrap, deleteScrap } = useScraps();
  const { spaceMap, acceptSuggestedSpace, dismissSuggestedSpace } = useSpaces();
  const { t } = useTranslation();

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isReAnalyzeOpen, setIsReAnalyzeOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // 모바일 인라인 편집 상태
  const [isEditingMobile, setIsEditingMobile] = useState(false);
  const [editTitle, setEditTitle] = useState(scrap.title || "");
  const [editTags, setEditTags] = useState(Array.isArray(scrap.tags) ? scrap.tags : []);
  const [tagInput, setTagInput] = useState("");
  const [editSummary, setEditSummary] = useState(scrap.fullSummary || "");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // 모바일 개인 메모 상태
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(scrap.userNote || "");
  const [isSavingNote, setIsSavingNote] = useState(false);
  const prevMobileExpandedRef = useRef(false);

  useEffect(() => {
    const currentlyExpanded = !isDesktop && Boolean(isMobileExpanded);
    const wasExpanded = prevMobileExpandedRef.current;
    prevMobileExpandedRef.current = currentlyExpanded;
    if (!wasExpanded && currentlyExpanded && scrap?.id && scrap.id !== TOUR_SCRAP_ID) {
      trackEvent("scrap_detail_opened", { subKey: scrap.contentType || "general" });
    }
  }, [isDesktop, isMobileExpanded, scrap?.id, scrap?.contentType]);

  const createdAt = scrap.createdAt?.toDate ? scrap.createdAt.toDate() : null;
  const dateStr = createdAt ? format(createdAt, "yy.MM.dd") : t("common.justNow");
  const isPinned = Boolean(scrap.isPinned);
  const hasOriginalUrl = Boolean(sanitizeHttpUrl(scrap.url));
  const isImageScrap = scrap.sourceType === "image";
  const canReAnalyze = hasOriginalUrl || isImageScrap;
  const { status, isProcessing, isFailed, isStalePending } = getScrapStatusFlags(scrap, nowMs);

  useEffect(() => {
    if (!isProcessing) return undefined;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, [isProcessing]);

  const handleDelete = async (e) => {
    e.stopPropagation();
    const confirmed = await confirm({
      title: t("detail.deleteTitle"),
      message: t("detail.confirmDelete"),
      confirmLabel: t("common.delete"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await deleteScrap(scrap.id);
      if (onDelete) onDelete(scrap.id);
    } catch (error) {
      console.error(error);
      toast.error(t("detail.deleteError"));
    }
  };

  // 텔레그램 등을 통해 들어온 분석 안된 데이터 처리
  const handleDelayedAnalysis = async (e) => {
    e.stopPropagation();
    if (isAnalyzing || !hasOriginalUrl) return;

    setIsAnalyzing(true);
    try {
      await updateScrap(scrap.id, {
        status: "processing",
        errorMessage: null,
      });

      await ingestScrap({
        scrapId: scrap.id,
        sourceType: "url",
        url: scrap.url,
        language: preferredLanguage,
        useAi: true,
        mode: "reanalyze",
      });

      toast.success(t("dialog.toastReanalyzing"));
    } catch (error) {
      console.error(error);
      syncAiQuotaAfterError(error);
      const message = isAiQuotaError(error)
        ? formatAiQuotaErrorMessage(error, preferredLanguage)
        : error?.message || t("detail.analyzeError");
      await updateScrap(scrap.id, {
        status: "failed",
        errorMessage: String(message).slice(0, 500),
      }).catch(() => {});
      toast.error(message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRetryIngest = async (e) => {
    e?.stopPropagation();
    if (isRetrying || !hasOriginalUrl) return;

    setIsRetrying(true);
    try {
      await updateScrap(scrap.id, {
        status: "pending",
        errorMessage: null,
      });

      await ingestScrap({
        scrapId: scrap.id,
        sourceType: "url",
        url: scrap.url,
        language: preferredLanguage,
        useAi,
        mode: "reanalyze",
      });

      toast.info(t("dialog.toastRetrying"));
    } catch (error) {
      console.error(error);
      syncAiQuotaAfterError(error);
      const message = isAiQuotaError(error)
        ? formatAiQuotaErrorMessage(error, preferredLanguage)
        : error?.message || t("detail.analyzeError");
      await updateScrap(scrap.id, {
        status: "failed",
        errorMessage: String(message).slice(0, 500),
      }).catch(() => {});
      toast.error(message);
    } finally {
      setIsRetrying(false);
    }
  };

  const handleOpen = (e) => {
    e?.stopPropagation();
    openSafeUrl(scrap.url);
  };

  const handleStartMobileEdit = (e) => {
    e.stopPropagation();
    setEditTitle(scrap.title || "");
    setEditTags(Array.isArray(scrap.tags) ? scrap.tags : []);
    setTagInput("");
    setEditSummary(scrap.fullSummary || "");
    setIsEditingMobile(true);
  };

  const handleSaveMobileEdit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSavingEdit) return;
    setIsSavingEdit(true);
    try {
      const pendingTag = tagInput.replace(/^#/, "").trim();
      const finalTags =
        pendingTag && editTags.length < 10 && !editTags.some((tag) => tag.toLowerCase() === pendingTag.toLowerCase())
          ? [...editTags, pendingTag]
          : editTags;

      await updateScrap(scrap.id, {
        title: editTitle.trim() || scrap.title || t("common.untitled"),
        tags: finalTags,
        fullSummary: editSummary,
      });
      setTagInput("");
      setIsEditingMobile(false);
    } catch (err) {
      console.error(err);
      toast.error(t("detail.updateError"));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleSaveMobileNote = async (e) => {
    e?.stopPropagation();
    if (isSavingNote) return;
    const trimmedNote = noteDraft.trim();
    if (trimmedNote.length > 5000) {
      toast.error(t("chat.noteLimitExceeded"));
      return;
    }
    setIsSavingNote(true);
    try {
      await saveUserNote(scrap.id, trimmedNote);
      setIsEditingNote(false);
    } catch (err) {
      console.error(err);
      toast.error(t("detail.saveNoteError"));
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleRequestEditNoteFromChat = (mergedDraft) => {
    setNoteDraft(mergedDraft);
    setIsEditingNote(true);
  };

  const noteHasTable = Boolean(scrap.userNote) && hasMarkdownTable(scrap.userNote);

  const handleNoteBodyClick = (e) => {
    if (e.target?.closest?.(".md-table-wrap, pre, button, a")) return;
    if (typeof window !== "undefined" && window.getSelection?.()?.toString().trim()) return;
    setNoteDraft(scrap.userNote || "");
    setIsEditingNote(true);
  };

  const visibleTags = useMemo(
    () => (scrap.tags || []).filter((tag) => tag && tag.trim()),
    [scrap.tags]
  );

  const orderedVisibleTags = useMemo(() => {
    if (!parsedSearchQuery || visibleTags.length <= 1) return visibleTags;
    const matched = [];
    const rest = [];
    for (const tag of visibleTags) {
      if (hasSearchMatchInText(tag, parsedSearchQuery, { isTagField: true })) {
        matched.push(tag);
      } else {
        rest.push(tag);
      }
    }
    return matched.length > 0 ? [...matched, ...rest] : visibleTags;
  }, [visibleTags, parsedSearchQuery]);

  const assignedSpace = scrap.spaceId ? spaceMap.get(scrap.spaceId) || null : null;
  const suggestedSpace =
    !assignedSpace && scrap.suggestedSpaceId ? spaceMap.get(scrap.suggestedSpaceId) || null : null;
  const hasInlineSpacePill = Boolean(assignedSpace || suggestedSpace);
  const hideInlineTagsForSpace =
    hasInlineSpacePill && (!isDesktop || isCompactSplit || mode === "card");

  const displayedTags = useMemo(() => {
    if (hideInlineTagsForSpace) return [];
    if (mode === "card") return orderedVisibleTags.slice(0, 3);
    return isCompactSplit || !isDesktop
      ? orderedVisibleTags.slice(0, 2)
      : orderedVisibleTags;
  }, [hideInlineTagsForSpace, mode, isCompactSplit, isDesktop, orderedVisibleTags]);

  const matchSnippet = useMemo(() => {
    if (!parsedSearchQuery) return null;
    const titleMatched = Boolean(
      scrap.title && hasSearchMatchInText(scrap.title, parsedSearchQuery)
    );
    if (titleMatched) return null;
    const visibleTagMatched = displayedTags.some((tag) =>
      hasSearchMatchInText(tag, parsedSearchQuery, { isTagField: true })
    );
    if (visibleTagMatched) return null;
    return extractMatchSnippet(scrap, parsedSearchQuery);
  }, [scrap, parsedSearchQuery, displayedTags]);

  const statusBadge = isProcessing ? (
    <span className="status-pill pending" title={t(status === "processing" ? "status.processing" : "status.pending")}>
      <Loader2 size={10} className="animate-spin" aria-hidden="true" />
      <span>{t(status === "processing" ? "status.processing" : "status.pending")}</span>
    </span>
  ) : isFailed ? (
    <span className="status-pill failed" title={scrap.errorMessage || t("status.failed")}>
      <AlertCircle size={10} aria-hidden="true" />
      <span>{t("status.failed")}</span>
    </span>
  ) : null;

  const showRetryButton = (isFailed || isStalePending) && hasOriginalUrl;

  const inlineSpacePill = assignedSpace ? (() => {
    const theme = getSpaceColorTheme(assignedSpace.color);
    return (
      <span
        className={`space-badge is-mini ${hideInlineTagsForSpace ? "is-full-row" : ""}`.trim()}
        style={{
          background: theme.bg,
          color: theme.fg,
          borderColor: theme.border,
        }}
        title={assignedSpace.name}
      >
        <SpaceIcon iconKey={assignedSpace.icon} size={10} />
        <span className="space-badge-name">{assignedSpace.name}</span>
      </span>
    );
  })() : suggestedSpace ? (
    <span
      className={`space-ai-suggestion is-mini ${hideInlineTagsForSpace ? "is-full-row" : ""}`.trim()}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="space-ai-suggestion-text">
        {t("space.aiSuggestedShort", { name: suggestedSpace.name })}
      </span>
      <button
        type="button"
        className="space-ai-suggestion-btn accept"
        onClick={(e) => {
          e.stopPropagation();
          void acceptSuggestedSpace(scrap);
        }}
        title={t("space.acceptSuggestion")}
        aria-label={t("space.acceptSuggestion")}
      >
        <Check size={10} />
      </button>
      <button
        type="button"
        className="space-ai-suggestion-btn dismiss"
        onClick={(e) => {
          e.stopPropagation();
          void dismissSuggestedSpace(scrap);
        }}
        title={t("space.dismissSuggestion")}
        aria-label={t("space.dismissSuggestion")}
      >
        <X size={10} />
      </button>
    </span>
  ) : null;

  if (mode === "card") {
    return (
      <>
        <div
          id={`scrap-item-${scrap.id}`}
          className={`card scrap-card-item ${isSelected ? "selected" : ""}`}
          style={{
            padding: "0",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            cursor: "pointer",
          }}
          onClick={() =>
            isDesktop
              ? onSelect?.(scrap.id)
              : hasOriginalUrl
                ? handleOpen()
                : onToggleMobileExpand?.(scrap.id)
          }
        >
          <div className="card-thumb-wrap">
            <img
              src={getScrapThumbnailSrc(scrap.thumbnail)}
              alt="thumb"
              className={isImageScrap ? "is-screenshot" : undefined}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                ...(isImageScrap ? { objectPosition: "top center" } : {}),
              }}
              onError={(e) => {
                e.target.src = "/placeholder.svg";
              }}
            />
            {isPinned && (
              <span className="pin-badge card-pin" title={t("common.pinned")}>
                <Pin size={12} />
              </span>
            )}
            <div style={{ position: "absolute", top: "10px", right: "10px", display: "flex", gap: "6px" }}>
              <button
                type="button"
                className={`card-overlay-btn ${isPinned ? "is-pinned" : ""}`}
                title={isPinned ? t("common.unpin") : t("common.pinToTop")}
                onClick={(e) => {
                  e.stopPropagation();
                  togglePin(scrap);
                }}
              >
                <Pin size={15} />
              </button>
              {canReAnalyze && (
                <button
                  type="button"
                  className="card-overlay-btn is-accent"
                  title={t("common.reAnalyze")}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsReAnalyzeOpen(true);
                  }}
                >
                  <RefreshCw size={15} />
                </button>
              )}
              <button
                type="button"
                className="card-overlay-btn is-danger"
                title={t("common.delete")}
                onClick={handleDelete}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
          <div style={{ padding: "15px" }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: "6px", marginBottom: matchSnippet ? "4px" : "8px" }}>
              <h3 className="scrap-title" style={{ fontSize: "var(--fs-17)", whiteSpace: "normal", margin: 0, flex: 1 }}>
                {scrap.title ? (
                  <HighlightedText text={scrap.title} parsedQuery={parsedSearchQuery} />
                ) : (
                  t("common.unanalyzedScrap")
                )}
              </h3>
            </div>
            {(statusBadge || showRetryButton) && (
              <div className="scrap-status-row" style={{ marginBottom: "8px" }}>
                {statusBadge}
                {showRetryButton && (
                  <button
                    type="button"
                    className="status-retry-btn"
                    onClick={handleRetryIngest}
                    disabled={isRetrying}
                  >
                    {isRetrying ? (
                      <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCw size={11} aria-hidden="true" />
                    )}
                    <span>{t("detail.retry")}</span>
                  </button>
                )}
              </div>
            )}
            {matchSnippet && (
              <div className="scrap-match-snippet" style={{ marginBottom: "8px" }}>
                <span className="scrap-match-field-badge">
                  {t(`list.matchField.${matchSnippet.field}`)}
                </span>
                <span className="scrap-match-snippet-text">
                  <HighlightedText text={matchSnippet.text} parsedQuery={parsedSearchQuery} />
                </span>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", overflow: "hidden", flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: "var(--fs-12)", color: "var(--text-subtle)", whiteSpace: "nowrap" }}>{dateStr}</span>
                {inlineSpacePill}
                {displayedTags.length > 0 && (
                  <div className="scrap-row-meta is-card">
                    {displayedTags.map((tag, index) => (
                      isDesktop ? (
                        <button
                          key={`${tag}-${index}`}
                          type="button"
                          className="item-tag-pill"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTagClick?.(tag);
                          }}
                        >
                          #<HighlightedText text={tag} parsedQuery={parsedSearchQuery} isTagField />
                        </button>
                      ) : (
                        <span
                          key={`${tag}-${index}`}
                          className="item-tag-pill static"
                        >
                          #<HighlightedText text={tag} parsedQuery={parsedSearchQuery} isTagField />
                        </span>
                      )
                    ))}
                  </div>
                )}
              </div>
              {!scrap.title && hasOriginalUrl && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: "var(--fs-11)", padding: "4px 10px", marginLeft: "10px", whiteSpace: "nowrap" }}
                  onClick={handleDelayedAnalysis}
                  disabled={isAnalyzing}
                >
                  {isAnalyzing ? t("dialog.analyzing") : t("detail.analyzeWithAi")}
                </button>
              )}
            </div>
            {!isDesktop && !hasOriginalUrl && isMobileExpanded && (
              <div
                className="card-mobile-expanded"
                onClick={(e) => e.stopPropagation()}
              >
                <SmartSummaryView scrap={scrap} compact />
              </div>
            )}
          </div>
        </div>
        <AnimatePresence>
          {isReAnalyzeOpen && (
            <ReAnalyzeDialog scrap={scrap} onClose={() => setIsReAnalyzeOpen(false)} />
          )}
        </AnimatePresence>
      </>
    );
  }

  // List Mode
  const desktopActionButtons = isDesktop ? (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          togglePin(scrap);
        }}
        title={isPinned ? t("common.unpin") : t("common.pinToTop")}
        className={`list-action-btn ${isPinned ? "is-pinned" : ""}`}
      >
        <Pin size={15} />
      </button>
      {canReAnalyze && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsReAnalyzeOpen(true);
          }}
          title={t("common.reAnalyze")}
          className="list-action-btn is-accent"
        >
          <RefreshCw size={15} />
        </button>
      )}
      <button
        type="button"
        onClick={handleDelete}
        title={t("common.delete")}
        className="list-action-btn is-danger"
      >
        <Trash2 size={16} />
      </button>
    </>
  ) : null;

  return (
    <>
      <div
        id={`scrap-item-${scrap.id}`}
        className={`card scrap-card-item ${isCompactSplit ? "scrap-item-compact" : ""} ${isSelected ? "selected" : ""} ${!isDesktop && isMobileExpanded ? "is-expanded" : ""}`}
        style={{
          padding: isCompactSplit ? "10px 12px" : "12px",
          marginBottom: "0",
          cursor: "pointer",
        }}
        onClick={() => (isDesktop ? onSelect?.(scrap.id) : onToggleMobileExpand?.(scrap.id))}
      >
        <div className="scrap-item-row">
          <img
            src={getScrapThumbnailSrc(scrap.thumbnail)}
            alt="thumb"
            className={`scrap-thumbnail ${isCompactSplit ? "compact" : ""} ${isImageScrap ? "is-screenshot" : ""}`}
            onError={(e) => {
              e.target.src = "/placeholder.svg";
            }}
          />
          <div className="scrap-content">
            <div style={{ display: "flex", alignItems: isCompactSplit ? "flex-start" : "center", gap: "6px", minWidth: 0 }}>
              {isPinned && (
                <span className="pin-badge" style={isCompactSplit ? { marginTop: "3px" } : undefined} title={t("common.pinned")}>
                  <Pin size={11} />
                </span>
              )}
              <h3 className={`scrap-title ${isCompactSplit ? "compact-clamp" : ""}`}>
                {scrap.title ? (
                  <HighlightedText text={scrap.title} parsedQuery={parsedSearchQuery} />
                ) : (
                  t("common.unanalyzedScrap")
                )}
              </h3>
            </div>
            {matchSnippet && (
              <div className="scrap-match-snippet">
                <span className="scrap-match-field-badge">
                  {t(`list.matchField.${matchSnippet.field}`)}
                </span>
                <span className="scrap-match-snippet-text">
                  <HighlightedText text={matchSnippet.text} parsedQuery={parsedSearchQuery} />
                </span>
              </div>
            )}
            <div className="flex-between" style={{ marginTop: isCompactSplit ? "6px" : "4px", gap: "8px" }}>
              <div className="scrap-row-meta">
                {statusBadge}
                {showRetryButton && (
                  <button
                    type="button"
                    className="status-retry-btn"
                    onClick={handleRetryIngest}
                    disabled={isRetrying}
                  >
                    {isRetrying ? (
                      <Loader2 size={10} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCw size={10} aria-hidden="true" />
                    )}
                    <span>{t("detail.retry")}</span>
                  </button>
                )}
                {inlineSpacePill}
                {displayedTags.map((tag, index) => (
                  isDesktop ? (
                    <button
                      key={`${tag}-${index}`}
                      type="button"
                      className="item-tag-pill small"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTagClick?.(tag);
                      }}
                    >
                      #<HighlightedText text={tag} parsedQuery={parsedSearchQuery} isTagField />
                    </button>
                  ) : (
                    <span
                      key={`${tag}-${index}`}
                      className="item-tag-pill small static"
                    >
                      #<HighlightedText text={tag} parsedQuery={parsedSearchQuery} isTagField />
                    </span>
                  )
                ))}
              </div>
              {/* 모바일에서는 좁은 폭에 "다시 시도"가 잘리지 않도록 날짜를 숨깁니다. */}
              {(isDesktop || !showRetryButton) && (
                <span style={{ fontSize: "var(--fs-11)", color: "var(--text-subtle)", marginLeft: "6px", flexShrink: 0 }}>
                  {dateStr}
                </span>
              )}
            </div>
          </div>
          {(!isCompactSplit || (!scrap.title && hasOriginalUrl)) && (
            <div style={{ display: "flex", gap: "4px", alignItems: "center", flexShrink: 0 }}>
              {!scrap.title && hasOriginalUrl ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: "6px 12px", fontSize: "var(--fs-12)" }}
                  onClick={handleDelayedAnalysis}
                  disabled={isAnalyzing}
                >
                  {isAnalyzing ? "..." : t("detail.analyzeShort")}
                </button>
              ) : (
                !isDesktop && (
                  <button
                    type="button"
                    className={`scrap-expand-chevron ${isMobileExpanded ? "is-expanded" : ""}`}
                    aria-label={t("detail.toggleDetails")}
                    aria-expanded={isMobileExpanded}
                  >
                    <ChevronDown size={20} />
                  </button>
                )
              )}
              {!isCompactSplit && desktopActionButtons}
              {!isDesktop && !scrap.title && hasOriginalUrl && (
                <button
                  type="button"
                  onClick={handleDelete}
                  title={t("common.delete")}
                  className="list-action-btn is-danger"
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* 모바일 확장 영역 */}
        {!isDesktop && isMobileExpanded && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
            className="scrap-mobile-expanded"
            onClick={(e) => e.stopPropagation()}
          >
            {isEditingMobile ? (
              <form className="inline-edit-form" onSubmit={handleSaveMobileEdit}>
                <label className="edit-field-label">
                  {t("detail.titleLabel")}
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    maxLength={500}
                    required
                  />
                </label>
                <div className="edit-field-label">
                  {t("detail.tagsLabel", { count: editTags.length })}
                  <div className="edit-tags-container">
                    {editTags.map((tag, idx) => (
                      <span key={`${tag}-${idx}`} className="edit-tag-pill">
                        #{tag}
                        <button
                          type="button"
                          onClick={() => setEditTags((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={t("detail.removeTag", { tag })}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                    {editTags.length < 10 && (
                      <input
                        type="text"
                        className="edit-tag-input"
                        placeholder={t("detail.addTagPlaceholder")}
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === ",") {
                            e.preventDefault();
                            const clean = tagInput.replace(/^#/, "").trim();
                            if (clean && !editTags.some((tag) => tag.toLowerCase() === clean.toLowerCase())) {
                              setEditTags((prev) => [...prev, clean]);
                            }
                            setTagInput("");
                          }
                        }}
                      />
                    )}
                  </div>
                </div>
                <label className="edit-field-label">
                  {t("detail.summaryLabel")}
                  <textarea
                    className="edit-summary-textarea"
                    rows={5}
                    value={editSummary}
                    onChange={(e) => setEditSummary(e.target.value)}
                    maxLength={15000}
                  />
                </label>
                <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: "8px 14px", fontSize: "var(--fs-13)" }}
                    onClick={() => setIsEditingMobile(false)}
                    disabled={isSavingEdit}
                  >
                    {t("common.cancel")}
                  </button>
                  <button
                    type="submit"
                    className="btn"
                    style={{ padding: "8px 16px", fontSize: "var(--fs-13)", display: "inline-flex", alignItems: "center", gap: "5px" }}
                    disabled={isSavingEdit}
                  >
                    <Check size={14} />
                    <span>{isSavingEdit ? t("common.saving") : t("common.save")}</span>
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="mobile-expanded-space-row">
                  <SpaceAssignPopover
                    scrap={scrap}
                    compact
                    onOpenCreateSpace={onOpenCreateSpace}
                  />
                </div>
                {visibleTags.length > 0 && (
                  <div className="mobile-expanded-tags">
                    {visibleTags.map((tag, index) => {
                      const isTagActive = Boolean(
                        activeTag && activeTag.toLowerCase() === tag.toLowerCase()
                      );
                      return (
                        <button
                          key={`${tag}-${index}`}
                          type="button"
                          className={`detail-tag-chip ${isTagActive ? "active" : ""}`}
                          onClick={() => onTagClick?.(tag)}
                          title={
                            isTagActive
                              ? t("list.clearTagFilter", { tag })
                              : t("detail.filterByTag", { tag })
                          }
                          aria-pressed={isTagActive}
                        >
                          <span>#{tag}</span>
                          {isTagActive && <X size={11} aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                <SmartSummaryView scrap={scrap} compact />

                {/* 모바일 내 메모 */}
                <div
                  className={`user-note-box ${noteHasTable ? "has-table" : ""}`}
                  style={{ marginTop: "12px", marginBottom: "14px" }}
                >
                  <div className="user-note-header">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      <StickyNote size={13} />
                      <span>{t("detail.myNote")}</span>
                    </span>
                    {!isEditingNote && (
                      <button
                        type="button"
                        className="user-note-action-btn"
                        onClick={() => {
                          setNoteDraft(scrap.userNote || "");
                          setIsEditingNote(true);
                        }}
                      >
                        {scrap.userNote ? t("common.edit") : t("detail.addNoteBtn")}
                      </button>
                    )}
                  </div>
                  {isEditingNote ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      <textarea
                        className="user-note-textarea"
                        placeholder={t("detail.notePlaceholder")}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        rows={Math.min(10, Math.max(3, (noteDraft.match(/\n/g)?.length || 0) + 2))}
                        maxLength={5000}
                      />
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>
                        <button
                          type="button"
                          className="user-note-cancel-btn"
                          onClick={() => setIsEditingNote(false)}
                          disabled={isSavingNote}
                        >
                          {t("common.cancel")}
                        </button>
                        <button
                          type="button"
                          className="user-note-save-btn"
                          onClick={handleSaveMobileNote}
                          disabled={isSavingNote}
                        >
                          {isSavingNote ? t("common.saving") : t("detail.saveNote")}
                        </button>
                      </div>
                    </div>
                  ) : scrap.userNote ? (
                    <div
                      className="user-note-text user-note-markdown"
                      onClick={handleNoteBodyClick}
                    >
                      <MarkdownContent
                        content={scrap.userNote}
                        variant="note"
                        preserveLineBreaks
                      />
                    </div>
                  ) : (
                    <p
                      className="user-note-placeholder"
                      onClick={() => {
                        setNoteDraft("");
                        setIsEditingNote(true);
                      }}
                    >
                      {t("detail.noteEmptyMobile")}
                    </p>
                  )}
                </div>

                <ScrapChatPanel
                  key={scrap.id}
                  scrap={scrap}
                  compact
                  onRequestEditNote={handleRequestEditNoteFromChat}
                />

                {/* 모바일 하단 액션 행 */}
                <div
                  className="mobile-action-row"
                  style={{ justifyContent: hasOriginalUrl ? undefined : "flex-end" }}
                >
                  {hasOriginalUrl && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{
                        flex: "1 0 auto",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        padding: "10px 6px",
                        whiteSpace: "nowrap",
                        fontSize: "var(--fs-14)",
                      }}
                      onClick={handleOpen}
                    >
                      <ExternalLink size={15} />
                      {t("common.viewOriginal")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => togglePin(scrap)}
                    title={isPinned ? t("common.unpin") : t("common.pin")}
                    className={`mobile-action-square ${isPinned ? "active" : ""}`}
                  >
                    <Pin size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={handleStartMobileEdit}
                    title={t("common.edit")}
                    className="mobile-action-square"
                  >
                    <Pencil size={15} />
                  </button>
                  {showRetryButton && (
                    <button
                      type="button"
                      onClick={handleRetryIngest}
                      disabled={isRetrying}
                      title={t("detail.retry")}
                      className="mobile-action-square is-accent"
                    >
                      {isRetrying ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <RotateCw size={15} />
                      )}
                    </button>
                  )}
                  {canReAnalyze && (
                    <button
                      type="button"
                      onClick={() => setIsReAnalyzeOpen(true)}
                      title={t("common.reAnalyze")}
                      className="mobile-action-square is-accent"
                    >
                      <RefreshCw size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDelete}
                    title={t("common.delete")}
                    className="mobile-action-square is-danger"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </>
            )}
          </motion.div>
        )}
      </div>
      <AnimatePresence>
        {isReAnalyzeOpen && (
          <ReAnalyzeDialog scrap={scrap} onClose={() => setIsReAnalyzeOpen(false)} />
        )}
      </AnimatePresence>
    </>
  );
};

export default React.memo(ScrapItem);
