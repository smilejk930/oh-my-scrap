import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { X, Loader2, Trash2, Check, Sparkles } from "lucide-react";
import { useSpaces } from "../context/SpaceContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import SpaceIcon from "./SpaceIcon";
import { getRequestErrorKey } from "../utils/requestError";
import {
  MAX_SPACES,
  SPACE_COLOR_KEYS,
  SPACE_ICON_KEYS,
  getSpaceColorTheme,
} from "../utils/spaceMeta";

const SpaceModal = ({ space = null, onClose, onSaved }) => {
  const { spaces, createSpace, updateSpace, deleteSpace } = useSpaces();
  const { toast, confirm } = useFeedback();
  const { t } = useTranslation();

  const isEditMode = Boolean(space?.id);
  const [name, setName] = useState(() => space?.name || "");
  const [description, setDescription] = useState(() => space?.description || "");
  const [icon, setIcon] = useState(() => space?.icon || "folder");
  const [color, setColor] = useState(() => space?.color || "teal");
  const [autoClassify, setAutoClassify] = useState(() => space?.autoClassify !== false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !saving && !deleting) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [saving, deleting, onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || deleting) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg(t("space.errorNameRequired"));
      return;
    }
    if (!isEditMode && spaces.length >= MAX_SPACES) {
      setErrorMsg(t("space.limitReached", { max: MAX_SPACES }));
      return;
    }

    setSaving(true);
    setErrorMsg("");
    try {
      if (isEditMode) {
        await updateSpace(space.id, {
          name: cleanName,
          description: description.trim(),
          icon,
          color,
          autoClassify,
        });
        toast.success(t("space.updatedToast"));
        onSaved?.(space.id);
      } else {
        const res = await createSpace({
          name: cleanName,
          description: description.trim(),
          icon,
          color,
          autoClassify,
        });
        toast.success(t("space.createdToast"));
        onSaved?.(res?.id);
      }
      onClose();
    } catch (error) {
      console.error(error);
      if (error?.code === "SPACE_LIMIT_REACHED") {
        setErrorMsg(t("space.limitReached", { max: MAX_SPACES }));
      } else {
        setErrorMsg(t(getRequestErrorKey(error, "space.saveError")));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isEditMode || saving || deleting) return;
    const confirmed = await confirm({
      title: t("space.deleteTitle"),
      message: t("space.deleteConfirm", { name: space.name }),
      confirmLabel: t("common.delete"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      await deleteSpace(space.id);
      toast.success(t("space.deletedToast"));
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(t("space.deleteError"));
      setDeleting(false);
    }
  };

  const activeTheme = getSpaceColorTheme(color);

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving && !deleting) {
          onClose();
        }
      }}
    >
      <motion.div
        className="dialog-box space-modal-box"
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 32 }}
        transition={{ type: "spring", damping: 26, stiffness: 300 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              className="space-modal-preview-icon"
              style={{
                background: activeTheme.bg,
                color: activeTheme.fg,
                borderColor: activeTheme.border,
              }}
            >
              <SpaceIcon iconKey={icon} size={17} />
            </span>
            <h2>{isEditMode ? t("space.editTitle") : t("space.createTitle")}</h2>
          </div>
          <button
            type="button"
            className="icon-circle-btn"
            onClick={onClose}
            disabled={saving || deleting}
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>

        {errorMsg && (
          <div className="dialog-error-banner" role="alert">
            <span>{errorMsg}</span>
          </div>
        )}

        <form className="space-modal-form" onSubmit={handleSubmit}>
          <label className="edit-field-label">
            <span>{t("space.nameLabel")}</span>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              placeholder={t("space.namePlaceholder")}
              maxLength={60}
              disabled={saving || deleting}
              autoFocus
              required
            />
          </label>

          <label className="edit-field-label">
            <span>{t("space.descLabel")}</span>
            <textarea
              rows={2}
              className="screenshot-textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("space.descPlaceholder")}
              maxLength={300}
              disabled={saving || deleting}
            />
            <span className="space-modal-hint">{t("space.descHint")}</span>
          </label>

          <div className="edit-field-label">
            <span>{t("space.iconLabel")}</span>
            <div className="space-icon-grid">
              {SPACE_ICON_KEYS.map((iconKey) => (
                <button
                  key={iconKey}
                  type="button"
                  className={`space-icon-option ${icon === iconKey ? "is-selected" : ""}`}
                  onClick={() => setIcon(iconKey)}
                  disabled={saving || deleting}
                  aria-label={iconKey}
                  aria-pressed={icon === iconKey}
                >
                  <SpaceIcon iconKey={iconKey} size={15} />
                </button>
              ))}
            </div>
          </div>

          <div className="edit-field-label">
            <span>{t("space.colorLabel")}</span>
            <div className="space-color-row">
              {SPACE_COLOR_KEYS.map((colorKey) => {
                const theme = getSpaceColorTheme(colorKey);
                const selected = color === colorKey;
                return (
                  <button
                    key={colorKey}
                    type="button"
                    className={`space-color-swatch ${selected ? "is-selected" : ""}`}
                    style={{
                      background: theme.bg,
                      color: theme.fg,
                      borderColor: selected ? theme.fg : theme.border,
                    }}
                    onClick={() => setColor(colorKey)}
                    disabled={saving || deleting}
                    aria-label={colorKey}
                    aria-pressed={selected}
                  >
                    {selected && <Check size={13} />}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="space-auto-toggle-row">
            <input
              type="checkbox"
              checked={autoClassify}
              onChange={(e) => setAutoClassify(e.target.checked)}
              disabled={saving || deleting}
            />
            <div className="space-auto-toggle-copy">
              <span className="space-auto-toggle-title">
                <Sparkles size={13} aria-hidden="true" style={{ color: "var(--accent-color)" }} />
                <span>{t("space.autoClassifyLabel")}</span>
              </span>
              <span className="space-auto-toggle-desc">{t("space.autoClassifyDesc")}</span>
            </div>
          </label>

          <div className="space-modal-actions">
            <div>
              {isEditMode && (
                <button
                  type="button"
                  className="space-delete-btn"
                  onClick={handleDelete}
                  disabled={saving || deleting}
                >
                  {deleting ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Trash2 size={14} />
                  )}
                  <span>{t("common.delete")}</span>
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={saving || deleting}
              >
                {t("common.cancel")}
              </button>
              <button type="submit" className="btn" disabled={saving || deleting || !name.trim()}>
                {saving ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>{t("common.saving")}</span>
                  </>
                ) : (
                  <span>{isEditMode ? t("common.save") : t("space.createAction")}</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
};

export default SpaceModal;
