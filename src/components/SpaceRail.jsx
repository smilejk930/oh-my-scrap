import React, { useEffect, useRef, useState } from "react";
import {
  Layers,
  Inbox,
  Plus,
  Sparkles,
  Pencil,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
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

export default SpaceRail;
