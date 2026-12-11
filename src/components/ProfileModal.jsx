import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { X, Camera, Upload, Trash2, Mail, Loader2, AlertCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "../i18n/useTranslation";
import UserAvatar from "./UserAvatar";
import {
  compressProfileImage,
  PROFILE_DISPLAY_NAME_MAX_LENGTH,
} from "../utils/profileImage";

const ProfileModal = ({ onClose }) => {
  const { profile, updateUserProfile } = useAuth();
  const { t } = useTranslation();

  const initialName = (profile.displayName || "").trim().slice(0, PROFILE_DISPLAY_NAME_MAX_LENGTH);
  const initialPhoto = profile.photoDataUrl || null;

  const [draftName, setDraftName] = useState(initialName);
  const [draftPhoto, setDraftPhoto] = useState(initialPhoto);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const isBusy = saving || processingPhoto;
  const trimmedName = draftName.trim();
  const isNameValid = trimmedName.length >= 1 && trimmedName.length <= PROFILE_DISPLAY_NAME_MAX_LENGTH;
  const isNameChanged = trimmedName !== initialName;
  const isPhotoChanged = draftPhoto !== initialPhoto;
  const hasChanges = isNameChanged || isPhotoChanged;

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !isBusy) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isBusy, onClose]);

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

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
    >
      <motion.div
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
            onClick={onClose}
            disabled={isBusy}
            className="icon-circle-btn"
            style={{
              cursor: isBusy ? "default" : "pointer",
              opacity: isBusy ? 0.4 : 1,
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
              disabled={saving}
            />
          </div>

          {/* Read-only Google account email */}
          {profile.email && (
            <div className="profile-account-row">
              <Mail size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="profile-account-label">{t("profile.accountEmail")}</span>
              <span className="profile-account-email" title={profile.email}>
                {profile.email}
              </span>
            </div>
          )}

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
              onClick={onClose}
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
      </motion.div>
    </motion.div>
  );
};

export default ProfileModal;
