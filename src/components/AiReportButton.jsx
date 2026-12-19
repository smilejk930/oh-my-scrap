import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Flag, Loader2, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { AI_REPORT_NOTE_MAX_LENGTH, AI_REPORT_REASONS, sendAiReport } from "../services/aiReports";

const stopPropagation = (e) => e.stopPropagation();

const AiReportDialog = ({ surface, content, onClose, onSent }) => {
  const { toast } = useFeedback();
  const { t } = useTranslation();
  const [reason, setReason] = useState(AI_REPORT_REASONS[0]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // 상세 화면 등 아래에 열린 화면까지 닫히지 않도록 Escape를 먼저 처리합니다.
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!sending) onClose();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [sending, onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setErrorMsg("");
    try {
      await sendAiReport({ surface, reason, content, note });
      toast.success(t("report.sentToast"));
      onSent();
    } catch (error) {
      setErrorMsg(t(error?.code === "REPORT_LIMIT" ? "report.limitError" : "report.sendError"));
      setSending(false);
    }
  };

  return (
    <motion.div
      className="dialog-overlay ai-report-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !sending) onClose();
      }}
      onMouseDown={stopPropagation}
      onTouchStart={stopPropagation}
      onKeyDown={stopPropagation}
    >
      <motion.form
        className="dialog-box ai-report-box"
        role="dialog"
        aria-modal="true"
        aria-label={t("report.title")}
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onSubmit={handleSubmit}
      >
        <div className="dialog-header">
          <h2>{t("report.title")}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            className="icon-circle-btn"
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>

        <fieldset className="ai-report-reasons" disabled={sending}>
          <legend>{t("report.reasonLabel")}</legend>
          {AI_REPORT_REASONS.map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="ai-report-reason"
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
              />
              <span>{t(`report.reason_${value}`)}</span>
            </label>
          ))}
        </fieldset>

        <textarea
          className="screenshot-textarea"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={AI_REPORT_NOTE_MAX_LENGTH}
          placeholder={t("report.notePlaceholder")}
          aria-label={t("report.notePlaceholder")}
          disabled={sending}
        />
        <p className="ai-disclaimer-note">{t("report.privacyNote")}</p>

        {errorMsg && (
          <div className="dialog-error-banner" role="alert">
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        <button type="submit" className="btn ai-report-submit" disabled={sending}>
          {sending && <Loader2 className="animate-spin" size={16} aria-hidden="true" />}
          <span>{t("report.submit")}</span>
        </button>
      </motion.form>
    </motion.div>
  );
};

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
            <AiReportDialog
              surface={surface}
              content={content}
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
