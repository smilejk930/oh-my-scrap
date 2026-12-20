import React, { useEffect, useRef } from "react";
import {
  Layers,
  Inbox,
  Pin,
  Plus,
  Sparkles,
  Pencil,
  Search,
  SlidersHorizontal,
  List,
  LayoutGrid,
  Hash,
  ChevronRight,
} from "lucide-react";
import { useSpaces } from "../context/SpaceContext";
import { useTranslation } from "../i18n/useTranslation";
import SpaceIcon from "./SpaceIcon";
import { MAX_SPACES, getSpaceColorTheme } from "../utils/spaceMeta";

const MobileSpaceDrawer = ({
  isOpen,
  onClose,
  counts,
  totalPinnedCount,
  tagCount = 0,
  selectedTag = null,
  statusFilter,
  onSelectAll,
  onSelectInbox,
  onSelectPinned,
  onOpenTags,
  onSelectSpace,
  onOpenCreateSpace,
  onEditSpace,
  onOpenAutoOrganize,
  onOpenSearch,
  onOpenAskAi,
  onOpenTools,
  viewMode,
  setViewMode,
}) => {
  const { spaces, activeSpaceFilter } = useSpaces();
  const { t } = useTranslation();
  const touchStartRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (
        document.querySelector(".dialog-overlay") ||
        document.querySelector(".mobile-search-overlay") ||
        document.querySelector(".tag-browser-overlay") ||
        document.querySelector(".scrap-detail-overlay")
      ) {
        return;
      }
      onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const handleTouchStart = (e) => {
    if (!isOpen || e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || !isOpen || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (dx < -48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      onClose();
    }
  };

  const isAllActive = activeSpaceFilter === "all" && statusFilter !== "pinned";
  const isInboxActive = activeSpaceFilter === "inbox";
  const isPinnedActive = activeSpaceFilter === "all" && statusFilter === "pinned";

  return (
    <aside
      className={`mobile-space-drawer ${isOpen ? "is-open" : ""}`}
      aria-label={t("space.railTitle")}
      aria-hidden={!isOpen}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="mobile-drawer-head">
        <div className="brand-lockup">
          <img src="/icon-oh-my-scrap.png" alt="" className="brand-logo-mark" />
          <span className="mobile-drawer-brand">Oh My Scrap</span>
        </div>
      </div>

      <div className="mobile-drawer-top-nav">
        <div className="mobile-drawer-primary">
          <button
            type="button"
            className={`mobile-drawer-item ${isAllActive ? "is-active" : ""}`}
            onClick={onSelectAll}
          >
            <Layers size={17} className="mobile-drawer-item-icon" aria-hidden="true" />
            <span className="mobile-drawer-item-label">{t("space.allArchive")}</span>
            <span className="mobile-drawer-count">{counts.total}</span>
          </button>

          <button
            type="button"
            className={`mobile-drawer-item ${isInboxActive ? "is-active" : ""}`}
            onClick={onSelectInbox}
          >
            <Inbox size={17} className="mobile-drawer-item-icon" aria-hidden="true" />
            <span className="mobile-drawer-item-label">{t("space.inbox")}</span>
            <span className="mobile-drawer-count">{counts.inbox}</span>
          </button>

          <button
            type="button"
            className={`mobile-drawer-item ${isPinnedActive ? "is-active" : ""}`}
            onClick={onSelectPinned}
          >
            <Pin size={17} className="mobile-drawer-item-icon" aria-hidden="true" />
            <span className="mobile-drawer-item-label">{t("common.pinned")}</span>
            <span className="mobile-drawer-count">{totalPinnedCount}</span>
          </button>

          <button
            type="button"
            className={`mobile-drawer-item ${selectedTag ? "is-active" : ""}`}
            onClick={onOpenTags}
          >
            <Hash size={17} className="mobile-drawer-item-icon" aria-hidden="true" />
            <span className="mobile-drawer-item-label">{t("list.tagsTitle")}</span>
            {selectedTag ? (
              <span className="mobile-drawer-active-tag">#{selectedTag}</span>
            ) : (
              <span className="mobile-drawer-count">{tagCount}</span>
            )}
            <ChevronRight size={15} className="mobile-drawer-chevron" aria-hidden="true" />
          </button>
        </div>

        <div className="mobile-drawer-divider" />

        <div className="mobile-drawer-section-head" data-tour="spaces">
          <span className="mobile-drawer-section-title">{t("space.railTitle")}</span>

          <div className="mobile-drawer-section-actions">
            <button
              type="button"
              className="mobile-drawer-head-ai-btn"
              onClick={onOpenAutoOrganize}
              disabled={counts.inbox === 0}
              title={t("space.organizeBtn")}
            >
              <Sparkles size={12} aria-hidden="true" />
              <span>{t("space.organizeShort")}</span>
              {counts.inbox > 0 && (
                <span className="mobile-drawer-head-ai-badge">{counts.inbox}</span>
              )}
            </button>

            <button
              type="button"
              className="mobile-drawer-head-add-btn"
              onClick={onOpenCreateSpace}
              disabled={spaces.length >= MAX_SPACES}
              title={
                spaces.length >= MAX_SPACES
                  ? t("space.limitReached", { max: MAX_SPACES })
                  : t("space.createAction")
              }
              aria-label={t("space.createAction")}
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="mobile-drawer-space-scroll">
        <div className="mobile-drawer-space-list">
          {spaces.length === 0 ? (
            <p className="mobile-drawer-empty">{t("space.emptyList")}</p>
          ) : (
            spaces.map((sp) => {
              const isActive = activeSpaceFilter === sp.id;
              const theme = getSpaceColorTheme(sp.color);
              const itemCount = counts.bySpaceId.get(sp.id) || 0;
              return (
                <div
                  key={sp.id}
                  className={`mobile-drawer-space-row ${isActive ? "is-active" : ""}`}
                >
                  <button
                    type="button"
                    className={`mobile-drawer-item ${isActive ? "is-active" : ""}`}
                    onClick={() => onSelectSpace(sp.id)}
                  >
                    <span
                      className="mobile-drawer-color-icon"
                      style={{
                        background: theme.bg,
                        color: theme.fg,
                      }}
                    >
                      <SpaceIcon iconKey={sp.icon} size={14} />
                    </span>
                    <span className="mobile-drawer-item-label">{sp.name}</span>
                    <span className="mobile-drawer-count">{itemCount}</span>
                  </button>
                  <button
                    type="button"
                    className="mobile-drawer-edit-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditSpace(sp);
                    }}
                    title={t("space.editTitle")}
                    aria-label={t("space.editTitle")}
                  >
                    <Pencil size={13} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="mobile-drawer-footer">
        <div className="mobile-drawer-utility-row">
          <button
            type="button"
            className="mobile-drawer-search-pill"
            onClick={onOpenSearch}
          >
            <Search size={16} aria-hidden="true" />
            <span>{t("list.searchShort")}</span>
          </button>

          <button
            type="button"
            className="mobile-drawer-ask-btn"
            data-tour="ask"
            onClick={onOpenAskAi}
            title={t("list.askAiTitle")}
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>{t("list.askAi")}</span>
          </button>
        </div>

        <div className="mobile-drawer-meta-row">
          <button
            type="button"
            className="mobile-drawer-tools-btn"
            onClick={onOpenTools}
            title={t("nav.toolsMobileTitle")}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>{t("nav.tools")}</span>
          </button>

          <div
            className="language-toggle mobile-drawer-view-toggle"
            role="group"
            aria-label={t("nav.viewMode")}
          >
            <button
              type="button"
              className={`lang-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => {
                setViewMode("list");
                onClose();
              }}
              title={t("nav.listView")}
              aria-label={t("nav.listView")}
              aria-pressed={viewMode === "list"}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              className={`lang-btn ${viewMode === "card" ? "active" : ""}`}
              onClick={() => {
                setViewMode("card");
                onClose();
              }}
              title={t("nav.cardView")}
              aria-label={t("nav.cardView")}
              aria-pressed={viewMode === "card"}
            >
              <LayoutGrid size={14} />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default MobileSpaceDrawer;
