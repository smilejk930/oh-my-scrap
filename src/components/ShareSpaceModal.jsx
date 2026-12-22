import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  X,
  Share2,
  Copy,
  RefreshCw,
  Trash2,
  ExternalLink,
  Loader2,
  Lock,
  User,
  AlertCircle,
  Check,
  FileText,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useSpaces } from "../context/SpaceContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import { getSharedSpace } from "../services/sharedSpaces";
import { openSafeUrl } from "../services/scraper";
import {
  MAX_SHARED_ARTIFACTS,
  MAX_SHARED_ITEMS,
  filterShareableScraps,
} from "../utils/sharedSpaceSnapshot";
import { getSpaceColorTheme } from "../utils/spaceMeta";
import { getPublicOrigin } from "../utils/externalLink";
import SpaceIcon from "./SpaceIcon";
import { getRequestErrorKey } from "../utils/requestError";
import { writeClipboardText } from "../utils/clipboard";

const toMillis = (val) => {
  if (!val) return 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.toDate === "function") return val.toDate().getTime();
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "object" && typeof val.seconds === "number") {
    return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1e6);
  }
  return 0;
};

const formatDateTime = (val) => {
  const ms = toMillis(val);
  if (!ms) return "";
  try {
    return new Date(ms).toLocaleString(undefined, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
};

const ShareSpaceModal = ({
  space,
  spaceScraps = [],
  savedArtifacts = [],
  preselectedArtifactId = null,
  onClose,
}) => {
  const { profile } = useAuth();
  const { publishSpaceShare, refreshSpaceShare, revokeSpaceShare } = useSpaces();
  const { toast, confirm } = useFeedback();
  const { t } = useTranslation();

  const activeShareId = space?.shareId || "";
  const [snapshotState, setSnapshotState] = useState(null); // { shareId, doc, error }
  const [showCuratorOverride, setShowCuratorOverride] = useState(null);
  const [includeNotesOverride, setIncludeNotesOverride] = useState(null);
  const [selectedArtifactIdsOverride, setSelectedArtifactIdsOverride] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [revoking, setRevoking] = useState(false);

  useEffect(() => {
    if (!activeShareId) return undefined;
    let cancelled = false;
    getSharedSpace(activeShareId)
      .then((docData) => {
        if (cancelled) return;
        setSnapshotState({ shareId: activeShareId, doc: docData, error: false });
      })
      .catch((err) => {
        console.error("Failed to fetch sharedSpace snapshot:", err);
        if (cancelled) return;
        setSnapshotState({ shareId: activeShareId, doc: null, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [activeShareId]);

  const isBusy = submitting || revoking;

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !isBusy) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isBusy, onClose]);

  const loadingSnapshot = Boolean(activeShareId) && snapshotState?.shareId !== activeShareId;
  const snapshotDoc =
    activeShareId && snapshotState?.shareId === activeShareId ? snapshotState.doc : null;

  const curatorName = profile?.curatorName || null;
  const showCurator =
    curatorName !== null &&
    (showCuratorOverride !== null
      ? showCuratorOverride
      : snapshotDoc
        ? Boolean(snapshotDoc.curatorName)
        : true);

  const includeNotes =
    includeNotesOverride !== null
      ? includeNotesOverride
      : snapshotDoc
        ? Boolean(snapshotDoc.includeNotes)
        : false;

  const defaultSelectedArtifactIds = useMemo(() => {
    if (preselectedArtifactId) {
      return savedArtifacts.some((a) => a.id === preselectedArtifactId)
        ? [preselectedArtifactId]
        : [];
    }
    if (snapshotDoc && Array.isArray(snapshotDoc.artifacts)) {
      const snapTitles = new Set(snapshotDoc.artifacts.map((a) => a?.title).filter(Boolean));
      return savedArtifacts
        .filter((a) => snapTitles.has(a.title))
        .slice(0, MAX_SHARED_ARTIFACTS)
        .map((a) => a.id);
    }
    return [];
  }, [preselectedArtifactId, snapshotDoc, savedArtifacts]);

  const selectedArtifactIds =
    selectedArtifactIdsOverride !== null ? selectedArtifactIdsOverride : defaultSelectedArtifactIds;

  const shareableScraps = useMemo(
    () => filterShareableScraps(spaceScraps),
    [spaceScraps]
  );

  const imageExcludedCount = useMemo(
    () => spaceScraps.filter((s) => s?.sourceType === "image").length,
    [spaceScraps]
  );

  const chosenArtifacts = useMemo(() => {
    const idSet = new Set(selectedArtifactIds);
    return savedArtifacts.filter((a) => idSet.has(a.id)).slice(0, MAX_SHARED_ARTIFACTS);
  }, [savedArtifacts, selectedArtifactIds]);

  const snapshotStaleInfo = useMemo(() => {
    if (!snapshotDoc || !activeShareId) return { hasChanges: false, changedCount: 0 };
    const snapshotMs = toMillis(snapshotDoc.updatedAt);
    const snapshotCount = Number(snapshotDoc.itemCount) || 0;
    const targetTop50 = shareableScraps.slice(0, MAX_SHARED_ITEMS);
    const updatedScrapsCount = targetTop50.filter(
      (s) => toMillis(s.updatedAt) > snapshotMs + 2000
    ).length;
    const countDiff = Math.abs(targetTop50.length - snapshotCount);
    const changedCount = Math.max(updatedScrapsCount, countDiff);
    const curatorWanted = showCurator ? curatorName : null;
    const spaceMetaChanged =
      (space?.name || "").replace(/\s+/g, " ").trim().slice(0, 80) !==
        (snapshotDoc.title || "") ||
      (space?.description || "").trim().slice(0, 300) !== (snapshotDoc.description || "") ||
      (space?.icon || "folder") !== (snapshotDoc.icon || "folder") ||
      (space?.color || "teal") !== (snapshotDoc.color || "teal");
    const snapArtTitles = (Array.isArray(snapshotDoc.artifacts) ? snapshotDoc.artifacts : [])
      .map((a) => a?.title || "")
      .filter(Boolean);
    const chosenArtTitles = chosenArtifacts
      .map((a) => (a?.title || "").replace(/\s+/g, " ").trim().slice(0, 200))
      .filter(Boolean);
    const artifactsChanged =
      snapArtTitles.length !== chosenArtTitles.length ||
      // 출처 연결 정보가 없던 시절의 공유는 최신화하면 출처를 누를 수 있게 됩니다.
      snapshotDoc.artifacts?.some((a) => !Array.isArray(a?.sourceRefs)) ||
      chosenArtTitles.some((title, idx) => snapArtTitles[idx] !== title);
    const optionsChanged =
      Boolean(snapshotDoc.includeNotes) !== Boolean(includeNotes) ||
      (snapshotDoc.curatorName || null) !== curatorWanted ||
      selectedArtifactIdsOverride !== null ||
      spaceMetaChanged ||
      artifactsChanged;

    return {
      hasChanges: changedCount > 0 || optionsChanged,
      changedCount,
    };
  }, [
    snapshotDoc,
    activeShareId,
    shareableScraps,
    showCurator,
    curatorName,
    includeNotes,
    selectedArtifactIdsOverride,
    space?.name,
    space?.description,
    space?.icon,
    space?.color,
    chosenArtifacts,
  ]);

  const shareUrl =
    activeShareId ? `${getPublicOrigin()}/s/${activeShareId}` : "";

  const handleToggleArtifact = (artifactId) => {
    const current = new Set(selectedArtifactIds);
    if (current.has(artifactId)) {
      current.delete(artifactId);
    } else {
      if (current.size >= MAX_SHARED_ARTIFACTS) {
        toast.info(t("share.artifactCapNotice", { max: MAX_SHARED_ARTIFACTS }));
        return;
      }
      current.add(artifactId);
    }
    setSelectedArtifactIdsOverride([...current]);
  };

  const handlePublish = async () => {
    if (isBusy || !space) return;
    setSubmitting(true);
    try {
      const res = await publishSpaceShare({
        space,
        scraps: spaceScraps,
        artifacts: chosenArtifacts,
        curatorName: showCurator ? curatorName : null,
        includeNotes,
      });
      setSnapshotState({
        shareId: res.shareId,
        doc: { ...res.snapshot, updatedAt: new Date() },
        error: false,
      });
      setSelectedArtifactIdsOverride(null);
      toast.success(t("share.publishedToast"));
    } catch (err) {
      console.error("Failed to publish share:", err);
      toast.error(t(getRequestErrorKey(err, "share.error")));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefresh = async () => {
    if (isBusy || !space?.shareId) return;
    setSubmitting(true);
    try {
      const res = await refreshSpaceShare({
        space,
        scraps: spaceScraps,
        artifacts: chosenArtifacts,
        curatorName: showCurator ? curatorName : null,
        includeNotes,
      });
      setSnapshotState({
        shareId: res.shareId,
        doc: { ...res.snapshot, updatedAt: new Date() },
        error: false,
      });
      setSelectedArtifactIdsOverride(null);
      toast.success(t("share.refreshedToast"));
    } catch (err) {
      console.error("Failed to refresh share:", err);
      toast.error(t(getRequestErrorKey(err, "share.error")));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    if (isBusy || !space?.shareId) return;
    const confirmed = await confirm({
      title: t("share.revokeTitle"),
      message: t("share.revokeConfirm"),
      confirmLabel: t("share.revokeBtn"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });
    if (!confirmed) return;

    setRevoking(true);
    try {
      await revokeSpaceShare(space);
      setSnapshotState(null);
      toast.success(t("share.revokedToast"));
    } catch (err) {
      console.error("Failed to revoke share:", err);
      toast.error(t("share.revokeError"));
    } finally {
      setRevoking(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!shareUrl) return;
    try {
      await writeClipboardText(shareUrl);
      toast.success(t("share.copiedToast"));
    } catch {
      toast.error(t("tools.clipboardDenied"));
    }
  };

  const theme = getSpaceColorTheme(space?.color);
  const includedCount = Math.min(shareableScraps.length, MAX_SHARED_ITEMS);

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
        className="dialog-box share-modal-box"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <span
              className="space-header-icon-box"
              style={{
                background: theme.bg,
                color: theme.fg,
                borderColor: theme.border,
              }}
            >
              <SpaceIcon iconKey={space?.icon} size={15} />
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0 }}>{t("share.modalTitle")}</h2>
              <p className="synthesize-subtitle">{space?.name}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="icon-circle-btn"
            aria-label={t("common.close")}
          >
            <X size={16} />
          </button>
        </div>

        <div className="share-modal-body">
          {activeShareId && (
            <div className="share-active-card">
              <div className="share-active-head">
                <span className="share-active-badge">
                  <Share2 size={12} aria-hidden="true" />
                  <span>{t("share.activeBadge")}</span>
                </span>
                {snapshotDoc?.updatedAt && (
                  <span className="share-updated-at">
                    {t("share.lastUpdated", { time: formatDateTime(snapshotDoc.updatedAt) })}
                  </span>
                )}
              </div>

              <div className="share-url-row">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="share-url-input"
                  onFocus={(e) => e.target.select()}
                  aria-label={t("share.linkLabel")}
                />
                <button
                  type="button"
                  className="share-icon-btn"
                  onClick={handleCopyUrl}
                  title={t("share.copyLinkBtn")}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>{t("share.copyLinkBtn")}</span>
                </button>
                <button
                  type="button"
                  className="share-icon-btn"
                  onClick={() => openSafeUrl(shareUrl)}
                  title={t("share.openLinkBtn")}
                  aria-label={t("share.openLinkBtn")}
                >
                  <ExternalLink size={14} aria-hidden="true" />
                </button>
              </div>

              {loadingSnapshot ? (
                <div className="share-sync-note">
                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  <span>{t("common.loading")}</span>
                </div>
              ) : snapshotStaleInfo.hasChanges ? (
                <div className="share-stale-bar">
                  <div className="share-stale-copy">
                    <AlertCircle size={14} aria-hidden="true" />
                    <span>
                      {snapshotStaleInfo.changedCount > 0
                        ? t("share.unsyncedCount", { count: snapshotStaleInfo.changedCount })
                        : t("share.unsyncedOptions")}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="share-refresh-btn"
                    onClick={handleRefresh}
                    disabled={isBusy}
                  >
                    {submitting ? (
                      <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw size={13} aria-hidden="true" />
                    )}
                    <span>{t("share.refreshBtn")}</span>
                  </button>
                </div>
              ) : (
                <div className="share-synced-row">
                  <div className="share-sync-note is-ok">
                    <Check size={13} aria-hidden="true" />
                    <span>{t("share.syncedNote")}</span>
                  </div>
                  <button
                    type="button"
                    className="share-refresh-subtle-btn"
                    onClick={handleRefresh}
                    disabled={isBusy}
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                    <span>{t("share.refreshBtn")}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="share-summary-box">
            <div className="share-summary-line">
              <span>{t("share.includedCount", { count: includedCount })}</span>
            </div>
            {shareableScraps.length > MAX_SHARED_ITEMS && (
              <p className="share-privacy-hint">
                {t("share.capNotice", { max: MAX_SHARED_ITEMS, total: shareableScraps.length })}
              </p>
            )}
            {imageExcludedCount > 0 && (
              <p className="share-privacy-hint">
                {t("share.imagesExcluded", { count: imageExcludedCount })}
              </p>
            )}
          </div>

          <div className="share-options-section">
            <label className="share-toggle-row">
              <div className="share-toggle-copy">
                <span className="share-toggle-title">
                  <User size={13} aria-hidden="true" />
                  <span>{t("share.curatorToggle")}</span>
                </span>
                <span className="share-toggle-desc">
                  {curatorName
                    ? t("share.curatorToggleDesc", { name: curatorName })
                    : t("share.curatorNoName")}
                </span>
              </div>
              <input
                type="checkbox"
                checked={showCurator}
                onChange={(e) => setShowCuratorOverride(e.target.checked)}
                disabled={isBusy || !curatorName}
              />
            </label>

            <label className="share-toggle-row">
              <div className="share-toggle-copy">
                <span className="share-toggle-title">
                  <Lock size={13} aria-hidden="true" />
                  <span>{t("share.includeNotesToggle")}</span>
                </span>
                <span className="share-toggle-desc">{t("share.includeNotesDesc")}</span>
              </div>
              <input
                type="checkbox"
                checked={includeNotes}
                onChange={(e) => setIncludeNotesOverride(e.target.checked)}
                disabled={isBusy}
              />
            </label>
          </div>

          {savedArtifacts.length > 0 && (
            <div className="share-artifacts-section">
              <div className="share-artifacts-header">
                <FileText size={13} aria-hidden="true" />
                <span>
                  {t("share.artifactsHeading", {
                    selected: selectedArtifactIds.length,
                    max: MAX_SHARED_ARTIFACTS,
                  })}
                </span>
              </div>
              <div className="share-artifacts-list">
                {savedArtifacts.map((art) => {
                  const checked = selectedArtifactIds.includes(art.id);
                  return (
                    <label
                      key={art.id}
                      className={`share-artifact-check ${checked ? "is-checked" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleArtifact(art.id)}
                        disabled={isBusy}
                      />
                      <span className="share-artifact-title">{art.title}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="share-modal-footer">
            {activeShareId ? (
              <>
                <button
                  type="button"
                  className="share-revoke-btn"
                  onClick={handleRevoke}
                  disabled={isBusy}
                >
                  {revoking ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 size={14} aria-hidden="true" />
                  )}
                  <span>{t("share.revokeBtn")}</span>
                </button>
                <button
                  type="button"
                  className="share-publish-btn"
                  onClick={handleRefresh}
                  disabled={isBusy}
                >
                  {submitting ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw size={14} aria-hidden="true" />
                  )}
                  <span>{t("share.refreshBtn")}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="share-publish-btn"
                onClick={handlePublish}
                disabled={isBusy}
              >
                {submitting ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Share2 size={15} aria-hidden="true" />
                )}
                <span>{t("share.publishBtn")}</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default ShareSpaceModal;
