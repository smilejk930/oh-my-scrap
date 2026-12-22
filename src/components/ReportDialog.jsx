import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, Loader2, X } from "lucide-react";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { REPORT_NOTE_MAX_LENGTH } from "../services/aiReports";

const stopPropagation = (e) => e.stopPropagation();

/**
 * AI 결과와 공유 공간 신고가 함께 쓰는 창입니다.
 * `onSubmit({ reason, note })`이 실패하면 창을 닫지 않고 오류를 보여줍니다.
 */
const ReportDialog = ({ title, reasons, privacyNote, onSubmit, onClose, onSent }) => {
  const { toast } = useFeedback();
  const { t } = useTranslation();
  const [reason, setReason] = useState(reasons[0]);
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
      await onSubmit({ reason, note });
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
        aria-label={title}
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onSubmit={handleSubmit}
      >
        <div className="dialog-header">
          <h2>{title}</h2>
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
          {reasons.map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="report-reason"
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
          maxLength={REPORT_NOTE_MAX_LENGTH}
          placeholder={t("report.notePlaceholder")}
          aria-label={t("report.notePlaceholder")}
          disabled={sending}
        />
        <p className="ai-disclaimer-note">{privacyNote}</p>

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

export default ReportDialog;
