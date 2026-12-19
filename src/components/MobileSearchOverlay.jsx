import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { format } from "date-fns";
import { Search, SlidersHorizontal, Sparkles, X, Pin } from "lucide-react";
import { useScrollTopOnChange } from "../utils/useScrollTopOnChange";
import { useTranslation } from "../i18n/useTranslation";
import { sanitizeHttpUrl } from "../services/scraper";
import { trackEvent } from "../services/telemetry";
import {
  buildScrapSearchEntry,
  extractMatchSnippet,
  hasSearchMatchInText,
  matchScrapSearch,
  parseSearchQuery,
  splitHighlightSegments,
} from "../utils/scrapSearch";
import { getSpaceColorTheme } from "../utils/spaceMeta";
import SpaceIcon from "./SpaceIcon";
import ScrapDetailOverlay from "./ScrapDetailOverlay";
import { getScrapThumbnailSrc } from "../utils/scrapThumbnail";

const SAFE_THUMB_DATA_URL_RE = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/i;

const readVisualViewportRect = () => {
  if (typeof window === "undefined" || !window.visualViewport) return null;
  const vv = window.visualViewport;
  return {
    top: Math.max(0, Math.round(vv.offsetTop)),
    height: Math.max(240, Math.round(vv.height)),
  };
};

const resolveSafeThumbSrc = (raw) => {
  if (typeof raw !== "string" || !raw) return "";
  const http = sanitizeHttpUrl(raw);
  if (http) return http;
  return SAFE_THUMB_DATA_URL_RE.test(raw) ? raw : "";
};

const HighlightedSegments = ({ text, parsedQuery, isTagField = false }) => {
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

const MobileSearchOverlay = ({
  scraps,
  activeSpaceFilter,
  activeSpaceObj,
  spaceMap,
  onClose,
  onAskAiWithQuery,
  onOpenTools,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState(() => (activeSpaceFilter !== "all" ? "current" : "all"));
  const [viewportRect, setViewportRect] = useState(readVisualViewportRect);
  const [previewScrapId, setPreviewScrapId] = useState(null);
  const inputRef = useRef(null);
  const lastTrackedQueryRef = useRef("");
  const bodyRef = useRef(null);
  useScrollTopOnChange(`${scope}:${query}`, bodyRef);

  const hasScopedContext = activeSpaceFilter !== "all";
  const effectiveScope = hasScopedContext ? scope : "all";
  const activeScopeLabel =
    activeSpaceFilter === "inbox"
      ? t("space.inboxShort")
      : activeSpaceObj?.name || "";

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const vv = window.visualViewport;
    if (!vv) return undefined;

    const syncViewport = () => {
      setViewportRect(readVisualViewportRect());
    };

    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (
        previewScrapId ||
        document.querySelector(".dialog-overlay") ||
        document.querySelector(".scrap-detail-overlay")
      ) {
        return;
      }
      onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, previewScrapId]);

  useEffect(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      lastTrackedQueryRef.current = "";
      return undefined;
    }
    if (normalized === lastTrackedQueryRef.current) {
      return undefined;
    }
    const timer = setTimeout(() => {
      lastTrackedQueryRef.current = normalized;
      trackEvent("archive_searched", { subKey: "mobile_overlay" });
    }, 1500);
    return () => clearTimeout(timer);
  }, [query]);

  const scopedScraps = useMemo(() => {
    if (effectiveScope === "current") {
      if (activeSpaceFilter === "inbox") {
        return scraps.filter((s) => !s.spaceId || !spaceMap?.has(s.spaceId));
      }
      if (activeSpaceObj) {
        return scraps.filter((s) => s.spaceId === activeSpaceObj.id);
      }
    }
    return scraps;
  }, [scraps, effectiveScope, activeSpaceFilter, activeSpaceObj, spaceMap]);

  const indexedScraps = useMemo(
    () =>
      scopedScraps.map((scrap, index) => ({
        scrap,
        index,
        searchEntry: buildScrapSearchEntry(scrap),
      })),
    [scopedScraps]
  );

  const parsedQuery = useMemo(() => parseSearchQuery(query), [query]);

  const results = useMemo(() => {
    if (!parsedQuery) return [];
    const matched = [];
    for (const item of indexedScraps) {
      const match = matchScrapSearch(item.searchEntry, parsedQuery);
      if (!match) continue;
      matched.push({ scrap: item.scrap, index: item.index, score: match.score });
    }
    matched.sort((a, b) => {
      const pinDiff = (b.scrap.isPinned ? 1 : 0) - (a.scrap.isPinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    });
    return matched.map((m) => m.scrap);
  }, [indexedScraps, parsedQuery]);

  const previewIndex = useMemo(
    () => (previewScrapId ? results.findIndex((s) => s.id === previewScrapId) : -1),
    [previewScrapId, results]
  );

  const previewScrap = useMemo(() => {
    if (!previewScrapId) return null;
    if (previewIndex >= 0) return results[previewIndex];
    return scraps.find((s) => s.id === previewScrapId) || null;
  }, [previewScrapId, previewIndex, results, scraps]);

  const trimmedQuery = query.trim();

  const handleDetailTagClick = (tag) => {
    setPreviewScrapId(null);
    setQuery(`#${tag}`);
  };

  return (
    <motion.div
      className="mobile-search-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("list.searchShort")}
      style={
        viewportRect
          ? { top: `${viewportRect.top}px`, height: `${viewportRect.height}px` }
          : undefined
      }
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="mobile-search-head">
        <div className="mobile-search-head-row">
          <h2 className="mobile-search-title">{t("list.searchShort")}</h2>

          {hasScopedContext && activeScopeLabel && (
            <div className="mobile-search-scope-toggle" role="group">
              <button
                type="button"
                className={`mobile-search-scope-btn ${effectiveScope === "current" ? "is-active" : ""}`}
                onClick={() => setScope("current")}
                aria-pressed={effectiveScope === "current"}
              >
                {t("list.searchScopeCurrent", { name: activeScopeLabel })}
              </button>
              <button
                type="button"
                className={`mobile-search-scope-btn ${effectiveScope === "all" ? "is-active" : ""}`}
                onClick={() => setScope("all")}
                aria-pressed={effectiveScope === "all"}
              >
                {t("list.searchScopeAll")}
              </button>
            </div>
          )}
        </div>

        {parsedQuery && (
          <div className="mobile-search-count-bar">
            <span>{t("list.searchResultsCount", { count: results.length })}</span>
          </div>
        )}
      </div>

      <div ref={bodyRef} className="mobile-search-body">
        {!trimmedQuery ? (
          <div className="mobile-search-idle">
            <Search size={42} strokeWidth={1.6} aria-hidden="true" />
            <p>{t("list.mobileSearchPrompt")}</p>
          </div>
        ) : results.length === 0 ? (
          <div className="mobile-search-empty">
            <p>{t("list.noSearchResults")}</p>
            <button
              type="button"
              className="ask-ai-btn"
              onClick={() => onAskAiWithQuery(trimmedQuery)}
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>{t("list.askAiInstead")}</span>
            </button>
          </div>
        ) : (
          <div className="mobile-search-results">
            {results.map((scrap) => {
              const thumbSrc = resolveSafeThumbSrc(getScrapThumbnailSrc(scrap.thumbnail));
              const createdAt = scrap.createdAt?.toDate ? scrap.createdAt.toDate() : null;
              const dateStr = createdAt ? format(createdAt, "yy.MM.dd") : t("common.justNow");
              const assignedSpace = scrap.spaceId ? spaceMap?.get(scrap.spaceId) || null : null;
              const visibleTags = (scrap.tags || [])
                .map((tag) => tag?.trim())
                .filter(Boolean);

              const orderedTags =
                parsedQuery && visibleTags.length > 1
                  ? [
                      ...visibleTags.filter((tag) =>
                        hasSearchMatchInText(tag, parsedQuery, { isTagField: true })
                      ),
                      ...visibleTags.filter(
                        (tag) => !hasSearchMatchInText(tag, parsedQuery, { isTagField: true })
                      ),
                    ]
                  : visibleTags;

              const displayedTags = orderedTags.slice(0, 3);
              const titleMatched = Boolean(
                scrap.title && hasSearchMatchInText(scrap.title, parsedQuery)
              );
              const visibleTagMatched = displayedTags.some((tag) =>
                hasSearchMatchInText(tag, parsedQuery, { isTagField: true })
              );
              const matchSnippet =
                parsedQuery && !titleMatched && !visibleTagMatched
                  ? extractMatchSnippet(scrap, parsedQuery)
                  : null;

              const spaceTheme = assignedSpace ? getSpaceColorTheme(assignedSpace.color) : null;

              return (
                <button
                  key={scrap.id}
                  type="button"
                  className="mobile-search-result-card"
                  onClick={() => {
                    inputRef.current?.blur();
                    setPreviewScrapId(scrap.id);
                  }}
                >
                  {thumbSrc && (
                    <img
                      src={thumbSrc}
                      alt=""
                      className={`mobile-search-result-thumb ${
                        scrap.sourceType === "image" ? "is-screenshot" : ""
                      }`}
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                  <div className="mobile-search-result-content">
                    <div className="mobile-search-result-title-row">
                      {scrap.isPinned && (
                        <Pin
                          size={12}
                          className="mobile-search-pin-icon"
                          aria-label={t("common.pinned")}
                        />
                      )}
                      <span className="mobile-search-result-title">
                        {scrap.title ? (
                          <HighlightedSegments text={scrap.title} parsedQuery={parsedQuery} />
                        ) : (
                          t("common.unanalyzedScrap")
                        )}
                      </span>
                    </div>

                    {matchSnippet && (
                      <div className="scrap-match-snippet">
                        <span className="scrap-match-field-badge">
                          {t(`list.matchField.${matchSnippet.field}`)}
                        </span>
                        <span className="scrap-match-snippet-text">
                          <HighlightedSegments
                            text={matchSnippet.text}
                            parsedQuery={parsedQuery}
                          />
                        </span>
                      </div>
                    )}

                    <div className="mobile-search-result-meta">
                      <span className="mobile-search-result-date">{dateStr}</span>
                      {assignedSpace && spaceTheme && (
                        <span
                          className="space-badge is-mini"
                          style={{
                            background: spaceTheme.bg,
                            color: spaceTheme.fg,
                            borderColor: spaceTheme.border,
                          }}
                        >
                          <SpaceIcon iconKey={assignedSpace.icon} size={10} />
                          <span className="space-badge-name">{assignedSpace.name}</span>
                        </span>
                      )}
                      {displayedTags.map((tag, idx) => (
                        <span key={`${tag}-${idx}`} className="item-tag-pill static">
                          #<HighlightedSegments text={tag} parsedQuery={parsedQuery} isTagField />
                        </span>
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="mobile-search-bottom-bar">
        <button
          type="button"
          className="mobile-search-circle-btn"
          onClick={onOpenTools}
          title={t("nav.toolsMobileTitle")}
          aria-label={t("nav.toolsMobileTitle")}
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
        </button>

        <form
          className="mobile-search-input-pill"
          onSubmit={(e) => {
            e.preventDefault();
            inputRef.current?.blur();
          }}
        >
          <Search size={17} className="mobile-search-pill-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("list.searchShort")}
            aria-label={t("list.searchPlaceholder")}
          />
          {query && (
            <button
              type="button"
              className="mobile-search-clear-btn"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus({ preventScroll: true });
              }}
              title={t("list.clearSearch")}
              aria-label={t("list.clearSearch")}
            >
              <X size={14} />
            </button>
          )}
        </form>

        <button
          type="button"
          className="mobile-search-circle-btn"
          onClick={onClose}
          title={t("common.close")}
          aria-label={t("common.close")}
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <AnimatePresence>
        {previewScrap && (
          <ScrapDetailOverlay
            scrap={previewScrap}
            onClose={() => setPreviewScrapId(null)}
            onTagClick={handleDetailTagClick}
            hasPrev={previewIndex > 0}
            hasNext={previewIndex >= 0 && previewIndex < results.length - 1}
            onPrev={() => {
              if (previewIndex > 0) setPreviewScrapId(results[previewIndex - 1].id);
            }}
            onNext={() => {
              if (previewIndex >= 0 && previewIndex < results.length - 1) {
                setPreviewScrapId(results[previewIndex + 1].id);
              }
            }}
            currentIndex={previewIndex}
            totalCount={results.length}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default MobileSearchOverlay;
