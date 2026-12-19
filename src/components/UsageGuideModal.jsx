import React, { useEffect } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";
import OnboardingScenes from "./OnboardingScenes";

const UsageGuideModal = ({ onClose }) => {
  const { t } = useTranslation();

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="dialog-box tools-dialog-box usage-guide-box"
        role="dialog"
        aria-modal="true"
        aria-label={t("tools.guideTitle")}
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
      >
        <div className="dialog-header">
          <h2>{t("tools.guideTitle")}</h2>
          <button
            type="button"
            onClick={onClose}
            className="icon-circle-btn"
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>
        <OnboardingScenes />
      </motion.div>
    </motion.div>
  );
};

export default UsageGuideModal;
