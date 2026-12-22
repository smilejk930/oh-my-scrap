import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { X, CopyPlus, Loader2, Sparkles, CheckCircle2, AlertCircle } from "lucide-react";
import { useScraps } from "../context/ScrapContext";
import { useSpaces } from "../context/SpaceContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { getSharedSpace } from "../services/sharedSpaces";
import { normalizeUrlForDedup } from "../services/scraper";
import { sanitizeSnapshotHttpUrl } from "../utils/sharedSpaceSnapshot";
import { MAX_SPACES, getSpaceColorTheme } from "../utils/spaceMeta";
import SpaceIcon from "./SpaceIcon";
import { getRequestErrorKey } from "../utils/requestError";

const CloneSpaceModal = ({ shareId, preloadedSpace = null, onClose, onCloned }) => {
  const { findDuplicateScrap } = useScraps();
  const { spaces, cloneSharedSpace } = useSpaces();
  const { toast } = useFeedback();
  const { t } = useTranslation();

  const [fetchedState, setFetchedState] = useState(null); // { shareId, data, error }
  const [moveDuplicates, setMoveDuplicates] = useState(false);
  const [cloning, setCloning] = useState(false);

  useEffect(() => {
    if (preloadedSpace || !shareId) return undefined;
    let cancelled = false;
    getSharedSpace(shareId)
      .then((data) => {
        if (cancelled) return;
        setFetchedState({ shareId, data, error: false });
      })
      .catch((err) => {
        console.error("Failed to fetch sharedSpace for cloning:", err);
        if (cancelled) return;
        setFetchedState({ shareId, data: null, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [shareId, preloadedSpace]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !cloning) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [cloning, onClose]);

  const sharedSpace =
    preloadedSpace ||
    (fetchedState?.shareId === shareId ? fetchedState.data : null);
  const loading = !preloadedSpace && Boolean(shareId) && fetchedState?.shareId !== shareId;

  const stats = useMemo(() => {
    const items = Array.isArray(sharedSpace?.items) ? sharedSpace.items.slice(0, 50) : [];
    const artifacts = Array.isArray(sharedSpace?.artifacts) ? sharedSpace.artifacts : [];
    const seenNormUrls = new Set();
    let newCount = 0;
    let duplicateCount = 0;
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const safeUrl = sanitizeSnapshotHttpUrl(item.url, 2048);
      if (!safeUrl) continue;
      const normUrl = normalizeUrlForDedup(safeUrl) || safeUrl;
      if (seenNormUrls.has(normUrl)) continue;
      seenNormUrls.add(normUrl);
      if (findDuplicateScrap?.(safeUrl)) {
        duplicateCount += 1;
      } else {
        newCount += 1;
      }
    }
    return {
      totalItems: newCount + duplicateCount,
      artifactCount: artifacts.length,
      newCount,
      duplicateCount,
    };
  }, [sharedSpace, findDuplicateScrap]);

  const atSpaceLimit = spaces.length >= MAX_SPACES;
  const theme = getSpaceColorTheme(sharedSpace?.color);

  const handleConfirmClone = async () => {
    if (!sharedSpace || cloning || atSpaceLimit) return;
    setCloning(true);
    try {
      const result = await cloneSharedSpace(sharedSpace, {
        moveDuplicates,
        copySuffix: t("clone.copySuffix"),
      });
      toast.success(
        t("clone.successToast", {
          name: result.spaceName,
          created: result.createdCount,
          moved: result.movedCount,
        })
      );
      onCloned?.(result.spaceId);
      onClose();
    } catch (err) {
      console.error("Failed to clone shared space:", err);
      if (err?.code === "SPACE_LIMIT_REACHED") {
        toast.error(t("space.limitReached", { max: MAX_SPACES }));
      } else {
        toast.error(t(getRequestErrorKey(err, "clone.error")));
      }
    } finally {
      setCloning(false);
    }
  };

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !cloning) onClose();
      }}
    >
      <motion.div
        className="dialog-box clone-modal-box"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <CopyPlus size={18} color="var(--accent-color)" aria-hidden="true" />
            <h2 style={{ margin: 0 }}>{t("clone.modalTitle")}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={cloning}
            className="icon-circle-btn"
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>

        <div className="clone-modal-body">
          {loading ? (
            <div className="clone-loading-state">
              <Loader2 className="animate-spin" size={24} color="var(--accent-color)" />
              <span>{t("common.loading")}</span>
            </div>
          ) : !sharedSpace ? (
            <div className="clone-error-card">
              <AlertCircle size={20} color="var(--negative)" aria-hidden="true" />
              <p>{t("publicSpace.notFoundDesc")}</p>
            </div>
          ) : (
            <>
              <div className="clone-preview-card">
                <span
                  className="space-header-icon-box"
                  style={{
                    background: theme.bg,
                    color: theme.fg,
                    borderColor: theme.border,
                  }}
                >
                  <SpaceIcon iconKey={sharedSpace.icon} size={16} />
                </span>
                <div className="clone-preview-copy">
                  <h3 className="clone-preview-title">{sharedSpace.title}</h3>
                  {sharedSpace.description && (
                    <p className="clone-preview-desc">{sharedSpace.description}</p>
                  )}
                  <div className="clone-preview-meta">
                    <span>{t("publicSpace.statsScraps", { count: stats.totalItems })}</span>
                    {stats.artifactCount > 0 && (
                      <span>
                        {" "}
                        · {t("publicSpace.statsArtifacts", { count: stats.artifactCount })}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="clone-breakdown-box">
                <div className="clone-breakdown-row">
                  <CheckCircle2 size={14} color="var(--accent-color)" aria-hidden="true" />
                  <span>{t("clone.newCountLine", { count: stats.newCount })}</span>
                </div>
                {stats.duplicateCount > 0 && (
                  <div className="clone-breakdown-row is-warn">
                    <AlertCircle size={14} aria-hidden="true" />
                    <span>{t("clone.dupCountLine", { count: stats.duplicateCount })}</span>
                  </div>
                )}
              </div>

              {stats.duplicateCount > 0 && (
                <label className="share-toggle-row">
                  <div className="share-toggle-copy">
                    <span className="share-toggle-title">{t("clone.moveDuplicatesLabel")}</span>
                    <span className="share-toggle-desc">{t("clone.moveDuplicatesDesc")}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={moveDuplicates}
                    onChange={(e) => setMoveDuplicates(e.target.checked)}
                    disabled={cloning}
                  />
                </label>
              )}

              <div className="clone-zero-quota-pill">
                <Sparkles size={13} aria-hidden="true" />
                <span>{t("clone.zeroQuotaNote")}</span>
              </div>

              {atSpaceLimit && (
                <div className="synthesize-error-banner">
                  {t("space.limitReached", { max: MAX_SPACES })}
                </div>
              )}

              <div className="clone-modal-footer">
                <button
                  type="button"
                  className="share-refresh-subtle-btn"
                  onClick={onClose}
                  disabled={cloning}
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  className="share-publish-btn"
                  onClick={handleConfirmClone}
                  disabled={cloning || atSpaceLimit}
                >
                  {cloning ? (
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <CopyPlus size={15} aria-hidden="true" />
                  )}
                  <span>{t("clone.confirmBtn")}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

export default CloneSpaceModal;
