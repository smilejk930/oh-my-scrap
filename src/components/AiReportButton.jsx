import React, { useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "framer-motion";
import { Flag } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "../i18n/useTranslation";
import { AI_REPORT_REASONS, sendAiReport } from "../services/aiReports";
import ReportDialog from "./ReportDialog";

/**
 * AI 결과 신고 버튼. 로그인하고 약관에 동의한 사용자에게만 보입니다.
 * 다른 결과로 바뀌면 신고 상태가 초기화되도록 `key`를 지정합니다.
 */
const AiReportButton = ({ surface, content, className = "ai-report-link", iconSize = 11 }) => {
  const { hasConsent } = useAuth();
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [isSent, setIsSent] = useState(false);

  if (!hasConsent || !content?.trim()) return null;

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={isSent}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(true);
        }}
      >
        <Flag size={iconSize} aria-hidden="true" />
        <span>{t(isSent ? "report.sentBtn" : "report.btn")}</span>
      </button>
      {createPortal(
        <AnimatePresence>
          {isOpen && (
            <ReportDialog
              title={t("report.title")}
              reasons={AI_REPORT_REASONS}
              privacyNote={t("report.privacyNote")}
              onSubmit={(report) => sendAiReport({ surface, content, ...report })}
              onClose={() => setIsOpen(false)}
              onSent={() => {
                setIsSent(true);
                setIsOpen(false);
              }}
            />
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
};

export default AiReportButton;
