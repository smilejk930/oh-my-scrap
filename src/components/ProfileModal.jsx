import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { X, Camera, Upload, Trash2, Mail, LogOut, Loader2, AlertCircle, Sparkles, AlertTriangle, FileText, ShieldCheck, Shield, Bot } from "lucide-react";
import { AiPausedNote, ProNotifyButton } from "./AiCredits";
import { useAuth } from "../context/AuthContext";
import { useSignOut } from "../context/useSignOut";
import { useScraps } from "../context/ScrapContext";
import { useTranslation } from "../i18n/useTranslation";
import { formatResetTimeLocal } from "../services/gemini";
import { ACCOUNT_DELETION_REASONS } from "../services/accountDeletion";
import UserAvatar from "./UserAvatar";
import {
  compressProfileImage,
  PROFILE_DISPLAY_NAME_MAX_LENGTH,
} from "../utils/profileImage";

const scrollDialogToDangerPanel = (dialogEl, panelEl, { onlyIfClipped = false } = {}) => {
  if (!dialogEl || !panelEl) return;

  const maxScrollTop = Math.max(0, dialogEl.scrollHeight - dialogEl.clientHeight);
  if (maxScrollTop <= 0) return;

  const dialogRect = dialogEl.getBoundingClientRect();
  const panelRect = panelEl.getBoundingClientRect();

  let targetTop = maxScrollTop;
  if (onlyIfClipped) {
    if (panelRect.bottom <= dialogRect.bottom - 12) return;
  } else {
    const panelTop = dialogEl.scrollTop + (panelRect.top - dialogRect.top);
    targetTop = Math.min(maxScrollTop, Math.max(0, panelTop - 16));
  }

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  dialogEl.scrollTo({
    top: targetTop,
    behavior: prefersReducedMotion ? "auto" : "smooth",
  });
};

const ProfileModal = ({ onClose, onOpenLegal, onOpenAdmin, initialShowDelete = false }) => {
  const { profile, isAdmin, updateUserProfile, aiQuota, refreshAiQuota, deleteAccount } = useAuth();
  const signOutSafely = useSignOut();
  const { scraps } = useScraps();
  const { language, t } = useTranslation();

  const initialName = (profile.displayName || "").trim().slice(0, PROFILE_DISPLAY_NAME_MAX_LENGTH);
  const initialPhoto = profile.photoDataUrl || null;

  const [draftName, setDraftName] = useState(initialName);
  const [draftPhoto, setDraftPhoto] = useState(initialPhoto);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [showDeletePanel, setShowDeletePanel] = useState(initialShowDelete);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteStage, setDeleteStage] = useState("");
  const [showReauthCancelHint, setShowReauthCancelHint] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteErrorMsg, setDeleteErrorMsg] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutErrorMsg, setSignOutErrorMsg] = useState("");
  const fileInputRef = useRef(null);
  const deleteAbortRef = useRef(null);
  const dialogRef = useRef(null);
  const deletePanelRef = useRef(null);

  const deletingAccount = deleteStage !== "";
  const isReauthenticating = deleteStage === "reauthenticating";
  const isDeleteLocked = deletingAccount && !isReauthenticating;
  const isBusy = saving || processingPhoto || deletingAccount || signingOut;
  const isCloseLocked = saving || processingPhoto || isDeleteLocked || signingOut;
  const deleteProgressMsg =
    deleteStage === "reauthenticating"
      ? t("account.deletingReauth")
      : deleteStage === "deletingData"
        ? t("account.deletingData")
        : deleteStage === "deletingAccount"
          ? t("account.deletingAccount")
          : "";
  const trimmedName = draftName.trim();
  const isNameValid = trimmedName.length >= 1 && trimmedName.length <= PROFILE_DISPLAY_NAME_MAX_LENGTH;
  const isNameChanged = trimmedName !== initialName;
  const isPhotoChanged = draftPhoto !== initialPhoto;
  const hasChanges = isNameChanged || isPhotoChanged;

  const handleClose = useCallback(() => {
    if (isCloseLocked) return;
    const controller = deleteAbortRef.current;
    deleteAbortRef.current = null;
    controller?.abort();
    onClose();
  }, [isCloseLocked, onClose]);

  useEffect(() => {
    refreshAiQuota();
  }, [refreshAiQuota]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !isCloseLocked) {
        handleClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isCloseLocked, handleClose]);

  useEffect(() => {
    return () => {
      const controller = deleteAbortRef.current;
      deleteAbortRef.current = null;
      controller?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isReauthenticating) return;

    let hintTimerId = null;
    const scheduleHint = () => {
      if (hintTimerId !== null) return;
      hintTimerId = window.setTimeout(() => {
        setShowReauthCancelHint(true);
      }, 1200);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        scheduleHint();
      }
    };

    window.addEventListener("focus", scheduleHint);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("focus", scheduleHint);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (hintTimerId !== null) {
        window.clearTimeout(hintTimerId);
      }
    };
  }, [isReauthenticating]);

  useEffect(() => {
    if (!showDeletePanel) return;

    const frameId = window.requestAnimationFrame(() => {
      scrollDialogToDangerPanel(dialogRef.current, deletePanelRef.current);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [showDeletePanel]);

  useEffect(() => {
    if (!showDeletePanel || (!deleteProgressMsg && !showReauthCancelHint && !deleteErrorMsg)) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      scrollDialogToDangerPanel(dialogRef.current, deletePanelRef.current, { onlyIfClipped: true });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [showDeletePanel, deleteProgressMsg, showReauthCancelHint, deleteErrorMsg]);

  const processSelectedFile = async (file) => {
    if (!file || isBusy) return;
    setErrorMsg("");
    setProcessingPhoto(true);
    try {
      const compressed = await compressProfileImage(file);
      setDraftPhoto(compressed);
    } catch (err) {
      switch (err?.code) {
        case "INVALID_TYPE":
          setErrorMsg(t("profile.errorInvalidImageType"));
          break;
        case "FILE_TOO_LARGE":
          setErrorMsg(t("profile.errorFileTooLarge"));
          break;
        case "COMPRESS_FAILED":
          setErrorMsg(t("profile.errorImageCompress"));
          break;
        default:
          setErrorMsg(t("profile.errorImageLoad"));
          break;
      }
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      processSelectedFile(file);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!isBusy) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (isBusy) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  const handleRemovePhoto = () => {
    if (isBusy) return;
    setErrorMsg("");
    setDraftPhoto(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isBusy) return;

    if (!isNameValid) {
      setErrorMsg(t("profile.errorEmptyName"));
      return;
    }

    if (!hasChanges) return;

    setSaving(true);
    setErrorMsg("");
    try {
      const updates = {};
      if (isNameChanged) {
        updates.displayName = trimmedName;
      }
      if (isPhotoChanged) {
        updates.photoDataUrl = draftPhoto;
      }
      await updateUserProfile(updates);
      onClose();
    } catch (error) {
      console.error("Failed to update profile:", error);
      setErrorMsg(t("profile.saveError"));
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deleteConfirmed || isBusy) return;
    const controller = new AbortController();
    deleteAbortRef.current = controller;
    setDeleteStage("reauthenticating");
    setShowReauthCancelHint(false);
    setDeleteErrorMsg("");

    try {
      await deleteAccount({
        signal: controller.signal,
        reason: deleteReason,
        onProgress: (stage) => {
          if (deleteAbortRef.current !== controller) return;
          setDeleteStage(stage);
          if (stage !== "reauthenticating") {
            setShowReauthCancelHint(false);
          }
        },
      });
      if (deleteAbortRef.current !== controller) return;
      deleteAbortRef.current = null;
      onClose();
    } catch (error) {
      if (deleteAbortRef.current !== controller) return;
      deleteAbortRef.current = null;
      const code = error?.code || "";
      if (code !== "auth/reauth-cancelled") {
        console.error("Failed to delete account:", error);
      }
      if (
        code === "auth/reauth-cancelled" ||
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request" ||
        code === "auth/popup-blocked"
      ) {
        setDeleteErrorMsg(t("account.deleteErrorCancelled"));
      } else if (code === "auth/user-mismatch") {
        setDeleteErrorMsg(t("account.deleteErrorMismatch"));
      } else if (code === "auth/requires-recent-login") {
        setDeleteErrorMsg(t("account.deleteErrorSignInAgain"));
      } else if (code === "ACCOUNT_CLEANUP_INCOMPLETE") {
        setDeleteErrorMsg(t("account.deleteErrorCleanup"));
      } else {
        setDeleteErrorMsg(t("account.deleteErrorGeneric"));
      }
      setDeleteStage("");
      setShowReauthCancelHint(false);
    }
  };

  const handleCancelDelete = () => {
    if (isDeleteLocked) return;
    if (isReauthenticating && deleteAbortRef.current) {
      deleteAbortRef.current.abort();
      return;
    }
    setShowDeletePanel(false);
    setDeleteConfirmed(false);
    setDeleteErrorMsg("");
  };

  const handleSignOut = async () => {
    if (isBusy) return;
    setSigningOut(true);
    setSignOutErrorMsg("");
    try {
      if (await signOutSafely()) {
        onClose();
      } else {
        setSigningOut(false);
      }
    } catch (error) {
      console.error("Failed to sign out:", error);
      setSignOutErrorMsg(t("auth.signOutError"));
      setSigningOut(false);
    }
  };

  const resetTimeLabel = aiQuota?.resetAt
    ? formatResetTimeLocal(aiQuota.resetAt, language) || "22:00 UTC"
    : "";

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isCloseLocked) handleClose();
      }}
    >
      <motion.div
        ref={dialogRef}
        className="dialog-box profile-dialog-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <h2 id="profile-modal-title">{t("profile.modalTitle")}</h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={isCloseLocked}
            className="icon-circle-btn"
            style={{
              cursor: isCloseLocked ? "default" : "pointer",
              opacity: isCloseLocked ? 0.4 : 1,
            }}
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>

        <form className="profile-form" onSubmit={handleSubmit}>
          {/* Photo upload & preview card */}
          <div
            className={`profile-photo-card ${isDragging ? "is-dragging" : ""}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              onChange={handleFileChange}
              disabled={isBusy}
              style={{ display: "none" }}
            />
            <button
              type="button"
              className="profile-avatar-trigger"
              onClick={() => fileInputRef.current?.click()}
              disabled={isBusy}
              aria-label={t("profile.changePhoto")}
              title={t("profile.changePhoto")}
            >
              <UserAvatar
                displayName={trimmedName || profile.displayName}
                email={profile.email}
                photoDataUrl={draftPhoto}
                size={84}
              />
              <span className="profile-avatar-badge" aria-hidden="true">
                {processingPhoto ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Camera size={13} />
                )}
              </span>
            </button>

            <div className="profile-photo-meta">
              <div className="profile-photo-actions">
                <button
                  type="button"
                  className="tool-action-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isBusy}
                >
                  {processingPhoto ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>{t("profile.processingPhoto")}</span>
                    </>
                  ) : (
                    <>
                      <Upload size={13} />
                      <span>{t("profile.changePhoto")}</span>
                    </>
                  )}
                </button>
                {draftPhoto && (
                  <button
                    type="button"
                    className="tool-action-btn profile-remove-btn"
                    onClick={handleRemovePhoto}
                    disabled={isBusy}
                  >
                    <Trash2 size={13} />
                    <span>{t("profile.removePhoto")}</span>
                  </button>
                )}
              </div>
              <p className="profile-photo-hint">{t("profile.photoHint")}</p>
            </div>
          </div>

          {/* Display name input */}
          <div className="profile-field">
            <div className="profile-field-header">
              <label htmlFor="profile-display-name" className="profile-field-label">
                {t("profile.nameLabel")}
              </label>
              <span className="profile-char-count">
                {draftName.length}/{PROFILE_DISPLAY_NAME_MAX_LENGTH}
              </span>
            </div>
            <input
              id="profile-display-name"
              type="text"
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              maxLength={PROFILE_DISPLAY_NAME_MAX_LENGTH}
              placeholder={t("profile.namePlaceholder")}
              autoComplete="name"
              disabled={saving || deletingAccount || signingOut}
            />
          </div>

          {/* Inline validation/save error */}
          {errorMsg && (
            <div className="profile-error-banner" role="alert">
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer actions */}
          <div className="profile-dialog-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleClose}
              disabled={isBusy}
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="btn profile-save-btn"
              disabled={!hasChanges || !isNameValid || isBusy}
            >
              {saving ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>{t("common.saving")}</span>
                </>
              ) : (
                t("common.save")
              )}
            </button>
          </div>
        </form>

        {/* Connected Google Account & Sign Out */}
        <div className="profile-account-section">
          <div className="profile-account-row">
            <div className="profile-account-info">
              <span className="profile-account-meta">
                <Mail size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span className="profile-account-label">{t("profile.accountEmail")}</span>
              </span>
              {profile.email && (
                <span className="profile-account-email" title={profile.email}>
                  {profile.email}
                </span>
              )}
            </div>
            <button
              type="button"
              className="tool-action-btn profile-signout-btn"
              onClick={handleSignOut}
              disabled={isBusy}
              title={t("auth.signOut")}
              aria-label={t("auth.signOut")}
            >
              {signingOut ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <LogOut size={13} aria-hidden="true" />
              )}
              <span>{t("auth.signOut")}</span>
            </button>
          </div>
          {signOutErrorMsg && (
            <div className="profile-error-banner" role="alert">
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{signOutErrorMsg}</span>
            </div>
          )}
        </div>

        {/* 남은 AI 크레딧: 배지·안내 창과 같은 remaining 기준으로 보여줍니다 */}
        {aiQuota && (
          <div className="profile-quota-card">
            <div className="profile-quota-header">
              <span className="profile-quota-title">
                <Sparkles size={13} aria-hidden="true" />
                <span>{t("quota.sectionTitle")}</span>
              </span>
              <span className={`profile-plan-badge ${aiQuota.plan === "pro" ? "pro" : ""}`}>
                {aiQuota.plan === "pro" ? t("quota.planPro") : t("quota.planFree")}
              </span>
            </div>
            <div className="profile-quota-grid">
              <div className="profile-quota-item">
                <span className="profile-quota-label">{t("quota.leftToday")}</span>
                <span className="profile-quota-value">
                  {aiQuota.remaining?.credits ?? 0}/{aiQuota.limits?.credits ?? 0}
                </span>
              </div>
              <div className="profile-quota-item">
                <span className="profile-quota-label">{t("quota.leftMonth")}</span>
                <span className="profile-quota-value">
                  {aiQuota.remaining?.monthlyCredits ?? 0}/{aiQuota.limits?.monthlyCredits ?? 0}
                </span>
              </div>
              <div className="profile-quota-item">
                <span className="profile-quota-label">{t("quota.leftVideo")}</span>
                <span className="profile-quota-value">
                  {aiQuota.remaining?.videoMultimodal ?? 0}/{aiQuota.limits?.videoMultimodal ?? 0}
                </span>
              </div>
            </div>
            {resetTimeLabel && (
              <p className="profile-quota-reset">
                {t("quota.resetsAt", { time: resetTimeLabel })}
              </p>
            )}
            {aiQuota.serviceMode === "paid_only" && aiQuota.plan !== "pro" && (
              <p className="profile-quota-blocked-note">{t("quota.planRequired")}</p>
            )}
            <AiPausedNote />
            {(aiQuota.proNotify || aiQuota.remaining?.credits === 0) && <ProNotifyButton />}
          </div>
        )}

        {/* Admin Policy Console Shortcut (visible to ADMIN_EMAILS only) */}
        {isAdmin && onOpenAdmin && (
          <div className="profile-admin-row">
            <button
              type="button"
              className="profile-admin-btn"
              onClick={() => onOpenAdmin()}
              disabled={isBusy}
            >
              <span className="profile-admin-btn-copy">
                <span className="profile-admin-btn-title">
                  <Shield size={13} aria-hidden="true" />
                  <span>{t("profile.adminConsole")}</span>
                </span>
                <span className="profile-admin-btn-hint">{t("profile.adminConsoleHint")}</span>
              </span>
              <span className="profile-admin-badge">{t("admin.badge")}</span>
            </button>
          </div>
        )}

        {/* Legal Links */}
        {onOpenLegal && (
          <div className="profile-legal-row">
            <button
              type="button"
              className="legal-inline-link"
              onClick={() => onOpenLegal("terms")}
              disabled={isBusy}
            >
              <FileText size={12} aria-hidden="true" />
              <span>{t("legal.terms")}</span>
            </button>
            <button
              type="button"
              className="legal-inline-link"
              onClick={() => onOpenLegal("privacy")}
              disabled={isBusy}
            >
              <ShieldCheck size={12} aria-hidden="true" />
              <span>{t("legal.privacy")}</span>
            </button>
            <button
              type="button"
              className="legal-inline-link"
              onClick={() => onOpenLegal("bot")}
              disabled={isBusy}
            >
              <Bot size={12} aria-hidden="true" />
              <span>{t("legal.botPolicy")}</span>
            </button>
          </div>
        )}

        {/* Account Deletion Danger Zone */}
        <div className="profile-danger-section">
          {!showDeletePanel ? (
            <button
              type="button"
              className="profile-danger-toggle"
              onClick={() => {
                setShowDeletePanel(true);
                setDeleteConfirmed(false);
                setDeleteErrorMsg("");
              }}
              disabled={isBusy}
            >
              <Trash2 size={13} />
              <span>{t("account.deleteTrigger")}</span>
            </button>
          ) : (
            <div ref={deletePanelRef} className="profile-danger-box">
              <div className="profile-danger-heading">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>{t("account.deleteHeading")}</span>
              </div>
              <p className="profile-danger-intro">{t("account.deleteWarningIntro")}</p>
              <ul className="profile-danger-list">
                <li>{t("account.deleteWarningScraps", { count: scraps.length })}</li>
                <li>{t("account.deleteWarningProfile")}</li>
                <li>{t("account.deleteWarningAuth")}</li>
              </ul>
              <p className="profile-danger-note">{t("account.deleteRetentionNotice")}</p>
              <p className="profile-danger-note">{t("account.deleteSubscriptionNotice")}</p>

              <label className="profile-danger-reason">
                <span>{t("account.deleteReasonLabel")}</span>
                <select
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  disabled={deletingAccount}
                >
                  <option value="">{t("account.deleteReason_none")}</option>
                  {ACCOUNT_DELETION_REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {t(`account.deleteReason_${reason}`)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="profile-danger-check">
                <input
                  type="checkbox"
                  checked={deleteConfirmed}
                  onChange={(e) => {
                    setDeleteConfirmed(e.target.checked);
                    if (deleteErrorMsg) setDeleteErrorMsg("");
                  }}
                  disabled={deletingAccount}
                />
                <span>{t("account.deleteConfirmCheckbox")}</span>
              </label>

              <p className="profile-danger-reauth-hint">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>{t("account.deleteReauthNotice")}</span>
              </p>

              {deleteProgressMsg && (
                <div className="profile-danger-progress-wrap" role="status">
                  <div className="profile-danger-progress">
                    <Loader2 size={14} className="animate-spin" />
                    <span>{deleteProgressMsg}</span>
                  </div>
                  {isReauthenticating && showReauthCancelHint && (
                    <p className="profile-danger-cancel-hint">
                      {t("account.deletingReauthCancelHint")}
                    </p>
                  )}
                </div>
              )}

              {deleteErrorMsg && (
                <div className="profile-error-banner" role="alert">
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                  <span>{deleteErrorMsg}</span>
                </div>
              )}

              <div className="profile-danger-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCancelDelete}
                  disabled={isDeleteLocked}
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  className="profile-danger-btn"
                  onClick={handleDeleteAccount}
                  disabled={!deleteConfirmed || isBusy}
                >
                  {deletingAccount ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>{t("account.deleteConfirmBtn")}</span>
                    </>
                  ) : (
                    t("account.deleteConfirmBtn")
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

export default ProfileModal;
