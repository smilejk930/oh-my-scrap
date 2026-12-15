import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Layers,
  Inbox,
  Plus,
  Sparkles,
  Pencil,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  FolderCog,
  FolderPlus,
  X,
  Check,
} from "lucide-react";
import { useSpaces } from "../context/SpaceContext";
import { useTranslation } from "../i18n/useTranslation";
import SpaceIcon from "./SpaceIcon";
import {
  MAX_SPACES,
  getSpaceColorTheme,
  readRailCollapsed,
  writeRailCollapsed,
} from "../utils/spaceMeta";

const SpaceRail = ({
  counts,
  collapsed: controlledCollapsed,
  onToggleCollapse,
  onOpenCreateSpace,
  onEditSpace,
  onOpenAutoOrganize,
}) => {
  const { spaces, activeSpaceFilter, setActiveSpaceFilter } = useSpaces();
  const { t } = useTranslation();
  const [internalCollapsed, setInternalCollapsed] = useState(readRailCollapsed);
  const collapsed =
    typeof controlledCollapsed === "boolean" ? controlledCollapsed : internalCollapsed;

  const toggleCollapse = () => {
    if (typeof onToggleCollapse === "function") {
      onToggleCollapse();
      return;
    }
    setInternalCollapsed((prev) => {
      const next = !prev;
      writeRailCollapsed(next);
      return next;
    });
  };

  return (
    <aside
      className={`space-rail ${collapsed ? "is-collapsed" : ""}`}
      aria-label={t("space.railTitle")}
    >
      <div className="space-rail-head">
        {!collapsed && (
          <div className="brand-lockup space-rail-brand">
            <img src="/icon-oh-my-scrap.png" alt="" className="brand-logo-mark" />
            <h1 className="desktop-brand-title space-rail-brand-title">Oh My Scrap</h1>
          </div>
        )}
        <button
          type="button"
          className="space-rail-collapse-btn"
          onClick={toggleCollapse}
          title={collapsed ? t("space.expandRail") : t("space.collapseRail")}
          aria-label={collapsed ? t("space.expandRail") : t("space.collapseRail")}
          aria-expanded={!collapsed}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      <div className="space-rail-nav">
        <div className="space-rail-primary">
          <button
            type="button"
            className={`space-rail-item ${activeSpaceFilter === "all" ? "is-active" : ""}`}
            onClick={() => setActiveSpaceFilter("all")}
            title={t("space.allArchive")}
          >
            <Layers size={16} className="space-rail-item-icon" aria-hidden="true" />
            {!collapsed && (
              <>
                <span className="space-rail-item-label">{t("space.allArchive")}</span>
                <span className="space-rail-count">{counts.total}</span>
              </>
            )}
          </button>

          <button
            type="button"
            className={`space-rail-item ${activeSpaceFilter === "inbox" ? "is-active" : ""}`}
            onClick={() => setActiveSpaceFilter("inbox")}
            title={t("space.inbox")}
          >
            <Inbox size={16} className="space-rail-item-icon" aria-hidden="true" />
            {!collapsed && (
              <>
                <span className="space-rail-item-label">{t("space.inbox")}</span>
                <span className="space-rail-count">{counts.inbox}</span>
              </>
            )}
          </button>
        </div>

        <div className="space-rail-divider" />

        {!collapsed && (
          <div className="space-rail-section-head">
            <span className="space-rail-title">{t("space.railTitle")}</span>
          </div>
        )}

        <div className="space-rail-list">
          {spaces.length === 0 && !collapsed ? (
            <p className="space-rail-empty">{t("space.emptyList")}</p>
          ) : (
            spaces.map((sp) => {
              const isActive = activeSpaceFilter === sp.id;
              const theme = getSpaceColorTheme(sp.color);
              const itemCount = counts.bySpaceId.get(sp.id) || 0;
              return (
                <div
                  key={sp.id}
                  className={`space-rail-item-row ${isActive ? "is-active" : ""}`}
                >
                  <button
                    type="button"
                    className={`space-rail-item ${isActive ? "is-active" : ""}`}
                    onClick={() => setActiveSpaceFilter(sp.id)}
                    title={sp.name}
                  >
                    <span
                      className="space-rail-color-icon"
                      style={{
                        background: theme.bg,
                        color: theme.fg,
                      }}
                    >
                      <SpaceIcon iconKey={sp.icon} size={13} />
                    </span>
                    {!collapsed && (
                      <>
                        <span className="space-rail-item-label">{sp.name}</span>
                        <span className="space-rail-count">{itemCount}</span>
                      </>
                    )}
                  </button>
                  {!collapsed && (
                    <button
                      type="button"
                      className="space-rail-edit-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditSpace(sp);
                      }}
                      title={t("space.editTitle")}
                      aria-label={t("space.editTitle")}
                    >
                      <Pencil size={12} />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="space-rail-footer">
        <button
          type="button"
          className="space-rail-action-btn"
          onClick={onOpenCreateSpace}
          disabled={spaces.length >= MAX_SPACES}
          title={
            spaces.length >= MAX_SPACES
              ? t("space.limitReached", { max: MAX_SPACES })
              : t("space.createAction")
          }
        >
          <Plus size={15} aria-hidden="true" />
          {!collapsed && <span className="space-rail-item-label">{t("space.createAction")}</span>}
        </button>

        <button
          type="button"
          className="space-rail-action-btn is-tonal"
          onClick={onOpenAutoOrganize}
          disabled={counts.inbox === 0}
          title={t("space.organizeBtn")}
        >
          <Sparkles size={15} className="space-rail-action-sparkle" aria-hidden="true" />
          {!collapsed && (
            <>
              <span className="space-rail-item-label">{t("space.organizeBtn")}</span>
              {counts.inbox > 0 && (
                <span className="space-rail-action-badge">{counts.inbox}</span>
              )}
            </>
          )}
        </button>
      </div>
    </aside>
  );
};

export const SpaceFilterDropdown = ({
  counts,
  onOpenCreateSpace,
  onEditSpace,
  onOpenAutoOrganize,
}) => {
  const { spaces, spaceMap, activeSpaceFilter, setActiveSpaceFilter } = useSpaces();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const activeSpace =
    activeSpaceFilter !== "all" && activeSpaceFilter !== "inbox"
      ? spaceMap.get(activeSpaceFilter) || null
      : null;

  const activeLabel =
    activeSpaceFilter === "inbox"
      ? t("space.inbox")
      : activeSpace
        ? activeSpace.name
        : t("space.allArchive");

  const activeCount =
    activeSpaceFilter === "inbox"
      ? counts.inbox
      : activeSpace
        ? counts.bySpaceId.get(activeSpace.id) || 0
        : counts.total;

  return (
    <div ref={wrapRef} className="space-filter-dropdown-wrap">
      <button
        type="button"
        className={`space-filter-dropdown-btn ${activeSpaceFilter !== "all" ? "is-filtered" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        {activeSpace ? (
          <SpaceIcon iconKey={activeSpace.icon} size={13} />
        ) : activeSpaceFilter === "inbox" ? (
          <Inbox size={13} aria-hidden="true" />
        ) : (
          <Layers size={13} aria-hidden="true" />
        )}
        <span className="space-filter-dropdown-label">{activeLabel}</span>
        <span className="pill-count">{activeCount}</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>

      {open && (
        <div className="space-popover-menu space-filter-dropdown-menu" role="menu">
          <button
            type="button"
            className={`space-popover-item ${activeSpaceFilter === "all" ? "is-active" : ""}`}
            onClick={() => {
              setActiveSpaceFilter("all");
              setOpen(false);
            }}
          >
            <Layers size={13} aria-hidden="true" />
            <span className="space-popover-item-name">{t("space.allArchive")}</span>
            <span className="space-rail-count">{counts.total}</span>
          </button>

          <button
            type="button"
            className={`space-popover-item ${activeSpaceFilter === "inbox" ? "is-active" : ""}`}
            onClick={() => {
              setActiveSpaceFilter("inbox");
              setOpen(false);
            }}
          >
            <Inbox size={13} aria-hidden="true" />
            <span className="space-popover-item-name">{t("space.inbox")}</span>
            <span className="space-rail-count">{counts.inbox}</span>
          </button>

          {spaces.length > 0 && <div className="space-popover-divider" />}

          <div className="space-popover-list">
            {spaces.map((sp) => {
              const isSelected = activeSpaceFilter === sp.id;
              const theme = getSpaceColorTheme(sp.color);
              return (
                <div key={sp.id} className="space-dropdown-row">
                  <button
                    type="button"
                    className={`space-popover-item ${isSelected ? "is-active" : ""}`}
                    onClick={() => {
                      setActiveSpaceFilter(sp.id);
                      setOpen(false);
                    }}
                  >
                    <span
                      className="space-popover-dot"
                      style={{ background: theme.bg, color: theme.fg }}
                    >
                      <SpaceIcon iconKey={sp.icon} size={11} />
                    </span>
                    <span className="space-popover-item-name">{sp.name}</span>
                    <span className="space-rail-count">{counts.bySpaceId.get(sp.id) || 0}</span>
                  </button>
                  <button
                    type="button"
                    className="space-rail-edit-btn"
                    onClick={() => {
                      setOpen(false);
                      onEditSpace(sp);
                    }}
                    title={t("space.editTitle")}
                    aria-label={t("space.editTitle")}
                  >
                    <Pencil size={12} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="space-popover-divider" />

          <button
            type="button"
            className="space-popover-item is-create"
            disabled={spaces.length >= MAX_SPACES}
            onClick={() => {
              setOpen(false);
              onOpenCreateSpace();
            }}
          >
            <Plus size={13} aria-hidden="true" />
            <span>{t("space.createAction")}</span>
          </button>

          <button
            type="button"
            className="space-popover-item is-create"
            disabled={counts.inbox === 0}
            onClick={() => {
              setOpen(false);
              onOpenAutoOrganize();
            }}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{t("space.organizeBtn")}</span>
            {counts.inbox > 0 && <span className="space-rail-count">{counts.inbox}</span>}
          </button>
        </div>
      )}
    </div>
  );
};

export const SpaceMobileBar = ({
  counts,
  onOpenCreateSpace,
  onEditSpace,
  onOpenAutoOrganize,
}) => {
  const { spaces, activeSpaceFilter, setActiveSpaceFilter } = useSpaces();
  const { t } = useTranslation();
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <>
      <div className="space-mobile-bar" role="navigation" aria-label={t("space.railTitle")}>
        <button
          type="button"
          className={`space-mobile-pill ${activeSpaceFilter === "all" ? "is-active" : ""}`}
          onClick={() => setActiveSpaceFilter("all")}
        >
          <Layers size={12} aria-hidden="true" />
          <span>{t("space.allShort")}</span>
          <span className="space-mobile-pill-count">{counts.total}</span>
        </button>

        <button
          type="button"
          className={`space-mobile-pill ${activeSpaceFilter === "inbox" ? "is-active" : ""}`}
          onClick={() => setActiveSpaceFilter("inbox")}
        >
          <Inbox size={12} aria-hidden="true" />
          <span>{t("space.inboxShort")}</span>
          <span className="space-mobile-pill-count">{counts.inbox}</span>
        </button>

        {spaces.map((sp) => {
          const isActive = activeSpaceFilter === sp.id;
          const theme = getSpaceColorTheme(sp.color);
          return (
            <button
              key={sp.id}
              type="button"
              className={`space-mobile-pill ${isActive ? "is-active" : ""}`}
              style={
                isActive
                  ? undefined
                  : {
                      borderColor: theme.border,
                    }
              }
              onClick={() => setActiveSpaceFilter(sp.id)}
            >
              <SpaceIcon iconKey={sp.icon} size={12} />
              <span>{sp.name}</span>
              <span className="space-mobile-pill-count">
                {counts.bySpaceId.get(sp.id) || 0}
              </span>
            </button>
          );
        })}

        {spaces.length === 0 ? (
          <>
            <button
              type="button"
              className="space-mobile-pill is-manage"
              onClick={onOpenCreateSpace}
            >
              <FolderPlus size={12} aria-hidden="true" />
              <span>{t("space.createAction")}</span>
            </button>
            {counts.inbox > 0 && (
              <button
                type="button"
                className="space-mobile-pill is-ai-organize"
                onClick={onOpenAutoOrganize}
              >
                <Sparkles size={12} className="space-mobile-pill-sparkle" aria-hidden="true" />
                <span>{t("space.organizeShort")}</span>
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            className="space-mobile-pill is-manage"
            onClick={() => setSheetOpen(true)}
          >
            <FolderCog size={12} aria-hidden="true" />
            <span>{t("space.manageBtn")}</span>
          </button>
        )}
      </div>

      <AnimatePresence>
        {sheetOpen && (
          <motion.div
            className="dialog-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSheetOpen(false);
            }}
          >
            <motion.div
              className="dialog-box space-manage-sheet"
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 40 }}
              transition={{ type: "spring", damping: 28, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="dialog-header">
                <h2>{t("space.railTitle")}</h2>
                <button
                  type="button"
                  className="icon-circle-btn"
                  onClick={() => setSheetOpen(false)}
                  aria-label={t("common.close")}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-manage-sheet-actions">
                <button
                  type="button"
                  className="btn"
                  style={{ flex: 1 }}
                  disabled={spaces.length >= MAX_SPACES}
                  onClick={() => {
                    setSheetOpen(false);
                    onOpenCreateSpace();
                  }}
                >
                  <Plus size={14} />
                  <span>{t("space.createAction")}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  disabled={counts.inbox === 0}
                  onClick={() => {
                    setSheetOpen(false);
                    onOpenAutoOrganize();
                  }}
                >
                  <Sparkles size={14} />
                  <span>
                    {t("space.organizeBtn")} ({counts.inbox})
                  </span>
                </button>
              </div>

              {spaces.length === 0 ? (
                <p className="space-organize-empty" style={{ padding: "18px 8px" }}>
                  {t("space.emptyList")}
                </p>
              ) : (
                <div className="space-manage-sheet-list">
                  {spaces.map((sp) => {
                    const isSelected = activeSpaceFilter === sp.id;
                    const theme = getSpaceColorTheme(sp.color);
                    return (
                      <div key={sp.id} className="space-manage-sheet-row">
                        <button
                          type="button"
                          className={`space-manage-sheet-select ${isSelected ? "is-active" : ""}`}
                          onClick={() => {
                            setActiveSpaceFilter(sp.id);
                            setSheetOpen(false);
                          }}
                        >
                          <span
                            className="space-popover-dot"
                            style={{ background: theme.bg, color: theme.fg }}
                          >
                            <SpaceIcon iconKey={sp.icon} size={13} />
                          </span>
                          <span className="space-manage-sheet-name">{sp.name}</span>
                          <span className="space-rail-count">
                            {counts.bySpaceId.get(sp.id) || 0}
                          </span>
                          {isSelected && <Check size={14} style={{ color: "var(--accent-color)" }} />}
                        </button>
                        <button
                          type="button"
                          className="space-rail-edit-btn is-visible"
                          onClick={() => {
                            setSheetOpen(false);
                            onEditSpace(sp);
                          }}
                          aria-label={t("space.editTitle")}
                        >
                          <Pencil size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default SpaceRail;
