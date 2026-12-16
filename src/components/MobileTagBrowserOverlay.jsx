import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Hash, Search, X } from "lucide-react";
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

const MobileTagBrowserOverlay = ({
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

  const hasScopedContext = activeSpaceFilter !== "all";
  const effectiveScope = hasScopedContext ? scope : "all";
  const activeScopeLabel =
    activeSpaceFilter === "inbox"
      ? t("space.inboxShort")
      : activeSpaceObj?.name || "";

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".dialog-overlay")) return;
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

  const trimmedQuery = query.trim();

  return (
    <motion.div
      className="mobile-tag-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("list.tagsTitle")}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="mobile-tag-head">
        <div className="mobile-tag-head-title-group">
          <h2 className="mobile-tag-title">{t("list.tagsTitle")}</h2>
          <span className="mobile-tag-total-pill">{tagStats.length}</span>
        </div>

        <button
          type="button"
          className="mobile-search-circle-btn"
          onClick={onClose}
          title={t("common.close")}
          aria-label={t("common.close")}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="mobile-tag-controls">
        <div className="mobile-tag-search-box">
          <Search size={16} className="mobile-search-pill-icon" aria-hidden="true" />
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
        </div>

        <div className="mobile-tag-controls-row">
          <div className="mobile-tag-segmented" role="group">
            <button
              type="button"
              className={`mobile-tag-seg-btn ${sortBy === "count" ? "is-active" : ""}`}
              onClick={() => setSortBy("count")}
              aria-pressed={sortBy === "count"}
            >
              {t("list.tagSortCount")}
            </button>
            <button
              type="button"
              className={`mobile-tag-seg-btn ${sortBy === "name" ? "is-active" : ""}`}
              onClick={() => setSortBy("name")}
              aria-pressed={sortBy === "name"}
            >
              {t("list.tagSortName")}
            </button>
          </div>

          {hasScopedContext && activeScopeLabel && (
            <div className="mobile-tag-segmented is-scope" role="group">
              <button
                type="button"
                className={`mobile-tag-seg-btn ${effectiveScope === "current" ? "is-active" : ""}`}
                onClick={() => setScope("current")}
                aria-pressed={effectiveScope === "current"}
              >
                {t("list.searchScopeCurrent", { name: activeScopeLabel })}
              </button>
              <button
                type="button"
                className={`mobile-tag-seg-btn ${effectiveScope === "all" ? "is-active" : ""}`}
                onClick={() => setScope("all")}
                aria-pressed={effectiveScope === "all"}
              >
                {t("list.searchScopeAll")}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mobile-tag-body">
        {selectedTag && !trimmedQuery && (
          <button
            type="button"
            className="mobile-tag-clear-row"
            onClick={() => onSelectTag(null, { switchToAllSpace: false })}
          >
            <span>{t("list.clearTagFilter", { tag: selectedTag })}</span>
            <X size={14} aria-hidden="true" />
          </button>
        )}

        {tagStats.length === 0 ? (
          <div className="mobile-tag-empty">
            <Hash size={32} strokeWidth={1.6} aria-hidden="true" />
            <p>{t("list.noTags")}</p>
          </div>
        ) : visibleTags.length === 0 ? (
          <div className="mobile-tag-empty">
            <p>{t("list.noMatchingTags")}</p>
          </div>
        ) : (
          <div className="mobile-tag-list">
            {visibleTags.map((item) => {
              const isSelected = Boolean(
                selectedTag && selectedTag.toLowerCase() === item.lower
              );
              return (
                <button
                  key={item.lower}
                  type="button"
                  className={`mobile-tag-row ${isSelected ? "is-active" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() =>
                    onSelectTag(isSelected ? null : item.label, {
                      switchToAllSpace:
                        effectiveScope === "all" && activeSpaceFilter !== "all",
                    })
                  }
                >
                  <Hash size={15} className="mobile-tag-row-hash" aria-hidden="true" />
                  <span className="mobile-tag-row-name">
                    <HighlightedTagLabel label={item.label} parsedQuery={parsedQuery} />
                  </span>
                  <span className="mobile-tag-row-count">{item.count}</span>
                  {isSelected && (
                    <Check size={15} className="mobile-tag-row-check" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default MobileTagBrowserOverlay;
