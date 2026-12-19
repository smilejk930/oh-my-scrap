import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { useTranslation } from "../i18n/useTranslation";
import ScrapDetailPane from "./ScrapDetailPane";

const hasBlockingNestedDialog = () =>
  Boolean(
    document.querySelector(
      ".scrap-detail-overlay .dialog-overlay, .confirm-dialog-overlay, [role='alertdialog']"
    )
  );

const ScrapDetailOverlay = ({
  scrap,
  onClose,
  onTagClick = null,
  activeTag = null,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  currentIndex = -1,
  totalCount = 0,
  revealChat = false,
  onChatRevealed,
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!scrap) return undefined;

    const handleKeyDown = (e) => {
      if (hasBlockingNestedDialog()) return;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      const tag = active?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        active?.isContentEditable
      ) {
        return;
      }

      if (e.key === "ArrowUp" && hasPrev) {
        e.preventDefault();
        onPrev?.();
      } else if (e.key === "ArrowDown" && hasNext) {
        e.preventDefault();
        onNext?.();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [scrap, onClose, hasPrev, hasNext, onPrev, onNext]);

  if (!scrap || typeof document === "undefined") return null;

  return createPortal(
    <motion.div
      className="scrap-detail-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={scrap.title || t("common.unanalyzedScrap")}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="scrap-detail-overlay-sheet"
        initial={{ opacity: 0, y: 20, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.985 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        <ScrapDetailPane
          key={scrap.id}
          scrap={scrap}
          onClose={onClose}
          onTagClick={onTagClick}
          activeTag={activeTag}
          hasPrev={hasPrev}
          hasNext={hasNext}
          onPrev={onPrev}
          onNext={onNext}
          currentIndex={currentIndex}
          totalCount={totalCount}
          revealChat={revealChat}
          onChatRevealed={onChatRevealed}
        />
      </motion.div>
    </motion.div>,
    document.body
  );
};

export default ScrapDetailOverlay;
