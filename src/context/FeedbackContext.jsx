import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useTranslation } from "../i18n/useTranslation";

const MAX_VISIBLE_TOASTS = 3;
const DEFAULT_TOAST_DURATION_MS = 3500;
const ERROR_TOAST_DURATION_MS = 5000;

const FeedbackContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export const useFeedback = () => useContext(FeedbackContext);

export const FeedbackProvider = ({ children }) => {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  const timersRef = useRef(new Map());
  const toastSeqRef = useRef(0);
  const confirmResolverRef = useRef(null);

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message, { variant = "info", duration } = {}) => {
      const text = typeof message === "string" ? message.trim() : String(message || "");
      if (!text) return null;

      const id = `toast-${Date.now()}-${++toastSeqRef.current}`;
      const effectiveDuration =
        typeof duration === "number"
          ? duration
          : variant === "error"
            ? ERROR_TOAST_DURATION_MS
            : DEFAULT_TOAST_DURATION_MS;

      setToasts((prev) => {
        const next = [...prev, { id, message: text, variant }];
        if (next.length <= MAX_VISIBLE_TOASTS) return next;
        const removed = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
        for (const oldItem of removed) {
          const oldTimer = timersRef.current.get(oldItem.id);
          if (oldTimer) {
            clearTimeout(oldTimer);
            timersRef.current.delete(oldItem.id);
          }
        }
        return next.slice(-MAX_VISIBLE_TOASTS);
      });

      if (effectiveDuration > 0) {
        const timer = setTimeout(() => {
          timersRef.current.delete(id);
          setToasts((prev) => prev.filter((item) => item.id !== id));
        }, effectiveDuration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    []
  );

  const toast = useMemo(
    () => ({
      show: (message, options) => showToast(message, options),
      info: (message, options) => showToast(message, { ...options, variant: "info" }),
      success: (message, options) => showToast(message, { ...options, variant: "success" }),
      error: (message, options) => showToast(message, { ...options, variant: "error" }),
      dismiss: dismissToast,
    }),
    [showToast, dismissToast]
  );

  const resolveConfirm = useCallback((accepted) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    if (resolver) {
      resolver(Boolean(accepted));
    }
  }, []);

  const confirm = useCallback(
    ({
      title = "",
      message = "",
      confirmLabel = "",
      cancelLabel = "",
      tone = "default",
    } = {}) => {
      if (confirmResolverRef.current) {
        confirmResolverRef.current(false);
        confirmResolverRef.current = null;
      }

      return new Promise((resolve) => {
        confirmResolverRef.current = resolve;
        setConfirmState({
          title: title || t("common.confirm"),
          message,
          confirmLabel: confirmLabel || t("common.confirm"),
          cancelLabel: cancelLabel || t("common.cancel"),
          tone,
        });
      });
    },
    [t]
  );

  useEffect(() => {
    if (!confirmState) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        // 아래에 열린 모달까지 함께 닫히지 않게 먼저 처리합니다.
        e.stopPropagation();
        resolveConfirm(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [confirmState, resolveConfirm]);

  useEffect(() => {
    const timersMap = timersRef.current;
    return () => {
      for (const timer of timersMap.values()) {
        clearTimeout(timer);
      }
      timersMap.clear();
      if (confirmResolverRef.current) {
        confirmResolverRef.current(false);
        confirmResolverRef.current = null;
      }
    };
  }, []);

  const value = useMemo(
    () => ({
      toast,
      confirm,
    }),
    [toast, confirm]
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {/* Top-center custom toast viewport */}
      <div className="toast-viewport" aria-live="polite" aria-atomic="false">
        <AnimatePresence initial={false}>
          {toasts.map((item) => {
            const Icon =
              item.variant === "success"
                ? CheckCircle2
                : item.variant === "error"
                  ? AlertCircle
                  : Info;
            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: -14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.96 }}
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                className={`toast-card is-${item.variant}`}
                role={item.variant === "error" ? "alert" : "status"}
              >
                <span className="toast-icon" aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className="toast-message">{item.message}</span>
                <button
                  type="button"
                  className="toast-close-btn"
                  onClick={() => dismissToast(item.id)}
                  aria-label={t("common.close")}
                >
                  <X size={14} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Custom confirm dialog */}
      <AnimatePresence>
        {confirmState && (
          <motion.div
            className="dialog-overlay confirm-dialog-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) resolveConfirm(false);
            }}
          >
            <motion.div
              className="dialog-box confirm-dialog-box"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="oms-confirm-title"
              aria-describedby="oms-confirm-desc"
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              transition={{ type: "spring", damping: 28, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="confirm-dialog-head">
                {confirmState.tone === "danger" && (
                  <span className="confirm-dialog-icon is-danger" aria-hidden="true">
                    <AlertTriangle size={18} />
                  </span>
                )}
                <h2 id="oms-confirm-title" className="confirm-dialog-title">
                  {confirmState.title}
                </h2>
              </div>

              {confirmState.message && (
                <p id="oms-confirm-desc" className="confirm-dialog-message">
                  {confirmState.message}
                </p>
              )}

              <div className="confirm-dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => resolveConfirm(false)}
                >
                  {confirmState.cancelLabel}
                </button>
                <button
                  type="button"
                  className={
                    confirmState.tone === "danger"
                      ? "confirm-danger-btn"
                      : "btn"
                  }
                  onClick={() => resolveConfirm(true)}
                  autoFocus
                >
                  {confirmState.confirmLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </FeedbackContext.Provider>
  );
};
