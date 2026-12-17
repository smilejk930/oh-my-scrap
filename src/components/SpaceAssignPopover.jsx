import React, { useEffect, useRef, useState } from "react";
import { Check, X, ChevronDown, Folder, Plus, Sparkles } from "lucide-react";
import { useSpaces } from "../context/SpaceContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import SpaceIcon from "./SpaceIcon";
import { MAX_SPACES, getSpaceColorTheme } from "../utils/spaceMeta";

const SpaceAssignPopover = ({ scrap, compact = false, onOpenCreateSpace }) => {
  const {
    spaces,
    spaceMap,
    assignScrapToSpace,
    acceptSuggestedSpace,
    dismissSuggestedSpace,
  } = useSpaces();
  const { toast } = useFeedback();
  const { t } = useTranslation();

  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handlePointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        // 상세 오버레이 안에서 열려도 팝오버만 닫습니다.
        e.stopPropagation();
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isOpen]);

  const currentSpace = scrap?.spaceId ? spaceMap.get(scrap.spaceId) || null : null;
  const suggestedSpace =
    !currentSpace && scrap?.suggestedSpaceId ? spaceMap.get(scrap.suggestedSpaceId) || null : null;

  const currentTheme = currentSpace ? getSpaceColorTheme(currentSpace.color) : null;

  const handleAssign = async (targetSpaceId) => {
    if (!scrap?.id || busy) return;
    setBusy(true);
    try {
      await assignScrapToSpace(scrap.id, targetSpaceId);
      setIsOpen(false);
    } catch (error) {
      console.error(error);
      toast.error(t("detail.updateError"));
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptSuggestion = async (e) => {
    e.stopPropagation();
    if (busy || !suggestedSpace) return;
    setBusy(true);
    try {
      await acceptSuggestedSpace(scrap);
      toast.success(t("space.suggestionAcceptedToast", { name: suggestedSpace.name }));
    } catch (error) {
      console.error(error);
      toast.error(t("detail.updateError"));
    } finally {
      setBusy(false);
    }
  };

  const handleDismissSuggestion = async (e) => {
    e.stopPropagation();
    if (busy || !suggestedSpace) return;
    setBusy(true);
    try {
      await dismissSuggestedSpace(scrap);
    } catch (error) {
      console.error(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`space-assign-row ${compact ? "is-compact" : ""}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="space-popover-anchor">
        <button
          type="button"
          className={`space-badge-btn ${currentSpace ? "has-space" : ""}`}
          style={
            currentTheme
              ? {
                  background: currentTheme.bg,
                  color: currentTheme.fg,
                  borderColor: currentTheme.border,
                }
              : undefined
          }
          onClick={() => setIsOpen((prev) => !prev)}
          disabled={busy}
          aria-expanded={isOpen}
          title={t("space.assignTooltip")}
        >
          {currentSpace ? (
            <SpaceIcon iconKey={currentSpace.icon} size={12} />
          ) : (
            <Folder size={12} aria-hidden="true" />
          )}
          <span>{currentSpace ? currentSpace.name : t("space.inboxShort")}</span>
          <ChevronDown size={11} aria-hidden="true" />
        </button>

        {isOpen && (
          <div className="space-popover-menu" role="menu">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!currentSpace}
              className={`space-popover-item ${!currentSpace ? "is-active" : ""}`}
              onClick={() => void handleAssign(null)}
              disabled={busy}
            >
              <Folder size={13} aria-hidden="true" />
              <span className="space-popover-item-name">{t("space.inbox")}</span>
              {!currentSpace && <Check size={13} className="space-popover-check" />}
            </button>

            {spaces.length > 0 && <div className="space-popover-divider" />}

            <div className="space-popover-list">
              {spaces.map((sp) => {
                const isSelected = currentSpace?.id === sp.id;
                const theme = getSpaceColorTheme(sp.color);
                return (
                  <button
                    key={sp.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    className={`space-popover-item ${isSelected ? "is-active" : ""}`}
                    onClick={() => void handleAssign(sp.id)}
                    disabled={busy}
                  >
                    <span
                      className="space-popover-dot"
                      style={{ background: theme.bg, color: theme.fg }}
                    >
                      <SpaceIcon iconKey={sp.icon} size={11} />
                    </span>
                    <span className="space-popover-item-name">{sp.name}</span>
                    {isSelected && <Check size={13} className="space-popover-check" />}
                  </button>
                );
              })}
            </div>

            {onOpenCreateSpace && spaces.length < MAX_SPACES && (
              <>
                <div className="space-popover-divider" />
                <button
                  type="button"
                  className="space-popover-item is-create"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenCreateSpace();
                  }}
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>{t("space.createAction")}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {suggestedSpace && (
        <span className="space-ai-suggestion">
          <Sparkles size={11} aria-hidden="true" />
          <span className="space-ai-suggestion-text">
            {t("space.aiSuggested", { name: suggestedSpace.name })}
          </span>
          <button
            type="button"
            className="space-ai-suggestion-btn accept"
            onClick={(e) => void handleAcceptSuggestion(e)}
            disabled={busy}
            title={t("space.acceptSuggestion")}
            aria-label={t("space.acceptSuggestion")}
          >
            <Check size={11} />
          </button>
          <button
            type="button"
            className="space-ai-suggestion-btn dismiss"
            onClick={(e) => void handleDismissSuggestion(e)}
            disabled={busy}
            title={t("space.dismissSuggestion")}
            aria-label={t("space.dismissSuggestion")}
          >
            <X size={11} />
          </button>
        </span>
      )}
    </div>
  );
};

export default SpaceAssignPopover;
