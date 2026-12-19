import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { Check, Hash, Search, X } from "lucide-react";
import { useScrollTopOnChange } from "../utils/useScrollTopOnChange";
import { useTranslation } from "../i18n/useTranslation";
import {
  hasSearchMatchInText,
  parseSearchQuery,
  splitHighlightSegments,
} from "../utils/scrapSearch";

const HighlightedTagLabel = ({ label, parsedQuery }) => {
  if (!parsedQuery || !label) return label;
  const segments = splitHighlightSegments(label, parsedQuery, { isTagField: true });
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

const TagBrowserOverlay = ({
  scraps,
  activeSpaceFilter,
  activeSpaceObj,
  spaceMap,
  selectedTag,
  onSelectTag,
  onClose,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("count"); // "count" | "name"
  const [scope, setScope] = useState(() => (activeSpaceFilter !== "all" ? "current" : "all"));
  const inputRef = useRef(null);

  const bodyRef = useRef(null);
  useScrollTopOnChange(`${sortBy}:${scope}:${query}`, bodyRef);

  const hasScopedContext = activeSpaceFilter !== "all";
  const effectiveScope = hasScopedContext ? scope : "all";
  const activeScopeLabel =
    activeSpaceFilter === "inbox"
      ? t("space.inboxShort")
      : activeSpaceObj?.name || "";

  useEffect(() => {
    if (typeof window === "undefined" || window.innerWidth < 769) return undefined;
    const rafId = requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".dialog-overlay, .scrap-detail-overlay")) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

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

  const tagStats = useMemo(() => {
    const counts = new Map();
    for (const scrap of scopedScraps) {
      const seenInItem = new Set();
      for (const rawTag of scrap.tags || []) {
        const clean = rawTag?.trim();
        if (!clean) continue;
        const lower = clean.toLowerCase();
        if (seenInItem.has(lower)) continue;
        seenInItem.add(lower);

        const existing = counts.get(lower);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(lower, { label: clean, lower, count: 1 });
        }
      }
    }
    return [...counts.values()];
  }, [scopedScraps]);

  const parsedQuery = useMemo(() => parseSearchQuery(query), [query]);

  const visibleTags = useMemo(() => {
    const filtered = parsedQuery
      ? tagStats.filter((item) =>
          hasSearchMatchInText(item.label, parsedQuery, { isTagField: true })
        )
      : [...tagStats];

    filtered.sort((a, b) => {
      if (sortBy === "name") {
        return a.label.localeCompare(b.label);
      }
      return b.count - a.count || a.label.localeCompare(b.label);
    });

    return filtered;
  }, [tagStats, parsedQuery, sortBy]);

  if (typeof document === "undefined") return null;

  const trimmedQuery = query.trim();

  return createPortal(
    <motion.div
      className="tag-browser-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("list.tagsTitle")}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="tag-browser-sheet"
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.985 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tag-browser-head">
          <div className="tag-browser-head-title-group">
            <h2 className="tag-browser-title">{t("list.tagsTitle")}</h2>
            <span className="tag-browser-total-pill">{tagStats.length}</span>
          </div>

          <button
            type="button"
            className="tag-browser-close-btn"
            onClick={onClose}
            title={t("common.close")}
            aria-label={t("common.close")}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="tag-browser-controls">
          <div className="tag-browser-search-box">
            <Search size={16} className="tag-browser-search-icon" aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              inputMode="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("list.tagSearchPlaceholder")}
              aria-label={t("list.tagSearchPlaceholder")}
            />
            {query && (
              <button
                type="button"
                className="tag-browser-clear-btn"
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
          </div>

          <div className="tag-browser-controls-row">
            <div className="tag-browser-segmented" role="group">
              <button
                type="button"
                className={`tag-browser-seg-btn ${sortBy === "count" ? "is-active" : ""}`}
                onClick={() => setSortBy("count")}
                aria-pressed={sortBy === "count"}
              >
                {t("list.tagSortCount")}
              </button>
              <button
                type="button"
                className={`tag-browser-seg-btn ${sortBy === "name" ? "is-active" : ""}`}
                onClick={() => setSortBy("name")}
                aria-pressed={sortBy === "name"}
              >
                {t("list.tagSortName")}
              </button>
            </div>

            {hasScopedContext && activeScopeLabel && (
              <div className="tag-browser-segmented is-scope" role="group">
                <button
                  type="button"
                  className={`tag-browser-seg-btn ${effectiveScope === "current" ? "is-active" : ""}`}
                  onClick={() => setScope("current")}
                  aria-pressed={effectiveScope === "current"}
                >
                  {t("list.searchScopeCurrent", { name: activeScopeLabel })}
                </button>
                <button
                  type="button"
                  className={`tag-browser-seg-btn ${effectiveScope === "all" ? "is-active" : ""}`}
                  onClick={() => setScope("all")}
                  aria-pressed={effectiveScope === "all"}
                >
                  {t("list.searchScopeAll")}
                </button>
              </div>
            )}
          </div>
        </div>

        <div ref={bodyRef} className="tag-browser-body">
          {selectedTag && !trimmedQuery && (
            <button
              type="button"
              className="tag-browser-clear-row"
              onClick={() => onSelectTag(null, { switchToAllSpace: false })}
            >
              <span>{t("list.clearTagFilter", { tag: selectedTag })}</span>
              <X size={14} aria-hidden="true" />
            </button>
          )}

          {tagStats.length === 0 ? (
            <div className="tag-browser-empty">
              <Hash size={32} strokeWidth={1.6} aria-hidden="true" />
              <p>{t("list.noTags")}</p>
            </div>
          ) : visibleTags.length === 0 ? (
            <div className="tag-browser-empty">
              <p>{t("list.noMatchingTags")}</p>
            </div>
          ) : (
            <div className="tag-browser-list">
              {visibleTags.map((item) => {
                const isSelected = Boolean(
                  selectedTag && selectedTag.toLowerCase() === item.lower
                );
                return (
                  <button
                    key={item.lower}
                    type="button"
                    className={`tag-browser-row ${isSelected ? "is-active" : ""}`}
                    aria-pressed={isSelected}
                    onClick={() =>
                      onSelectTag(isSelected ? null : item.label, {
                        switchToAllSpace:
                          effectiveScope === "all" && activeSpaceFilter !== "all",
                      })
                    }
                  >
                    <Hash size={15} className="tag-browser-row-hash" aria-hidden="true" />
                    <span className="tag-browser-row-name">
                      <HighlightedTagLabel label={item.label} parsedQuery={parsedQuery} />
                    </span>
                    <span className="tag-browser-row-count">{item.count}</span>
                    {isSelected && (
                      <Check size={15} className="tag-browser-row-check" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
};

export default TagBrowserOverlay;
