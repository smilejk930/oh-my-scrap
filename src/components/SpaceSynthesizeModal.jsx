import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Wand2,
  Loader2,
  Sparkles,
  Table,
  ListChecks,
  FileText,
  PenLine,
  ArrowLeft,
  Trash2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { useScrollTopOnChange } from "../utils/useScrollTopOnChange";
import { useTranslation } from "../i18n/useTranslation";
import {
  synthesizeSpace,
  isAiQuotaError,
  formatAiQuotaErrorMessage,
} from "../services/gemini";
import {
  MAX_ARTIFACTS_PER_SPACE,
  saveSpaceArtifact,
  deleteSpaceArtifact,
} from "../services/spaceArtifacts";
import {
  SYNTHESIZE_PRESETS,
  getPresetMeta,
  recommendPresetForScraps,
} from "../utils/spaceSynthesizePresets";
import { trackEvent } from "../services/telemetry";
import { getSpaceColorTheme } from "../utils/spaceMeta";
import SpaceIcon from "./SpaceIcon";
import SpaceArtifactView from "./SpaceArtifactView";
import ScrapDetailOverlay from "./ScrapDetailOverlay";

const PresetCardIcon = ({ iconKey, size = 16 }) => {
  switch (iconKey) {
    case "table":
      return <Table size={size} aria-hidden="true" />;
    case "list-checks":
      return <ListChecks size={size} aria-hidden="true" />;
    case "file-text":
      return <FileText size={size} aria-hidden="true" />;
    case "pen-line":
      return <PenLine size={size} aria-hidden="true" />;
    default:
      return <Sparkles size={size} aria-hidden="true" />;
  }
};

const formatDateShort = (val) => {
  if (!val) return "";
  try {
    const d = typeof val.toDate === "function" ? val.toDate() : new Date(val);
    if (Number.isNaN(d.getTime())) return "";
    return d.toISOString().slice(0, 10);
  } catch {
    return "";
  }
};

const SpaceSynthesizeModal = ({
  space,
  readyScraps = [],
  savedArtifacts = [],
  scrapMap,
  initialTab = "create",
  onClose,
  onShareWithArtifact = null,
}) => {
  const { user, preferredLanguage, aiQuota, refreshAiQuota, updateAiQuota, syncAiQuotaAfterError } = useAuth();
  const { toast, confirm } = useFeedback();
  const { t } = useTranslation();

  const orderedSourceScraps = useMemo(() => {
    const pinned = readyScraps.filter((s) => s?.isPinned);
    const others = readyScraps.filter((s) => !s?.isPinned);
    return [...pinned, ...others].slice(0, 30);
  }, [readyScraps]);

  const recommendedPreset = useMemo(
    () => recommendPresetForScraps(orderedSourceScraps),
    [orderedSourceScraps]
  );

  const [activeTab, setActiveTab] = useState(
    initialTab === "saved" ? "saved" : "create"
  );
  const [presetType, setPresetType] = useState(() =>
    recommendPresetForScraps(readyScraps)
  );
  const [customInstruction, setCustomInstruction] = useState("");
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [draftResult, setDraftResult] = useState(null);
  const [selectedArtifactId, setSelectedArtifactId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [previewScrapId, setPreviewScrapId] = useState(null);
  const generateAbortRef = useRef(null);
  const bodyRef = useRef(null);
  useScrollTopOnChange(
    activeTab === "saved"
      ? `saved:${selectedArtifactId || "list"}`
      : `create:${generating ? "loading" : draftResult ? "result" : "config"}`,
    bodyRef
  );
  const isConfirmingCancelRef = useRef(false);

  const previewScrap = useMemo(
    () => (previewScrapId ? scrapMap?.get(previewScrapId) || null : null),
    [previewScrapId, scrapMap]
  );

  useEffect(() => {
    refreshAiQuota();
  }, [refreshAiQuota]);

  useEffect(
    () => () => {
      generateAbortRef.current?.abort();
      generateAbortRef.current = null;
    },
    []
  );

  const isMutating = saving || Boolean(deletingId);
  const isBusy = generating || isMutating;

  const confirmAndAbortGeneration = useCallback(
    async ({ closeAfter }) => {
      if (isConfirmingCancelRef.current) return;
      isConfirmingCancelRef.current = true;
      try {
        const ok = await confirm({
          title: t("synthesize.cancelConfirmTitle"),
          message: t("synthesize.cancelConfirmMessage"),
          confirmLabel: closeAfter
            ? t("synthesize.cancelCloseConfirmBtn")
            : t("synthesize.cancelConfirmBtn"),
          cancelLabel: t("space.cancelKeepWaiting"),
          tone: "danger",
        });
        if (!ok) return;

        if (generateAbortRef.current) {
          generateAbortRef.current.abort();
          generateAbortRef.current = null;
          void refreshAiQuota();
          if (closeAfter) {
            onClose();
          } else {
            setGenerating(false);
          }
        } else {
          toast.info(t("synthesize.alreadyFinished"));
        }
      } finally {
        isConfirmingCancelRef.current = false;
      }
    },
    [confirm, onClose, refreshAiQuota, t, toast]
  );

  const handleClose = useCallback(() => {
    if (isMutating) return;
    if (generating) {
      void confirmAndAbortGeneration({ closeAfter: true });
      return;
    }
    onClose();
  }, [isMutating, generating, confirmAndAbortGeneration, onClose]);

  const handleCancelGenerate = useCallback(() => {
    void confirmAndAbortGeneration({ closeAfter: false });
  }, [confirmAndAbortGeneration]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape" || isMutating) return;
      if (
        previewScrap ||
        document.querySelector(
          ".scrap-detail-overlay, .confirm-dialog-overlay, [role='alertdialog']"
        )
      ) {
        return;
      }
      handleClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMutating, previewScrap, handleClose]);

  const activeSavedArtifact = useMemo(() => {
    if (!selectedArtifactId) return null;
    return savedArtifacts.find((a) => a.id === selectedArtifactId) || null;
  }, [savedArtifacts, selectedArtifactId]);

  const linkedSavedDraft = useMemo(() => {
    if (!draftResult?.savedArtifactId) return null;
    return savedArtifacts.find((a) => a.id === draftResult.savedArtifactId) || null;
  }, [savedArtifacts, draftResult]);

  const theme = getSpaceColorTheme(space?.color);
  const sourceCount = orderedSourceScraps.length;

  const handleGenerate = async (overridePreset = null, overrideInstruction = null) => {
    if (generating || isMutating || !space) return;
    const targetPreset = overridePreset || presetType;
    const targetInstruction =
      typeof overrideInstruction === "string"
        ? overrideInstruction.trim()
        : customInstruction.trim();

    if (targetPreset === "custom_prompt" && !targetInstruction) {
      setErrorMsg(t("synthesize.customRequired"));
      return;
    }

    generateAbortRef.current?.abort();
    const controller = new AbortController();
    generateAbortRef.current = controller;
    setGenerating(true);
    setErrorMsg("");
    try {
      const res = await synthesizeSpace({
        space,
        presetType: targetPreset,
        customInstruction: targetPreset === "custom_prompt" ? targetInstruction : "",
        scraps: orderedSourceScraps,
        language: preferredLanguage,
        signal: controller.signal,
      });
      if (controller.signal.aborted || generateAbortRef.current !== controller) {
        return;
      }
      if (res.quota) {
        updateAiQuota(res.quota);
      }
      const orderedIds = orderedSourceScraps.map((s) => s.id).filter(Boolean);
      setDraftResult({
        title: res.title,
        content: res.content,
        citedScrapIds: res.citedScrapIds || [],
        sourceScrapIds: orderedIds,
        suggestedFollowUps: res.suggestedFollowUps || [],
        presetType: targetPreset,
        orderedSourceScraps,
        savedArtifactId: null,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      syncAiQuotaAfterError(err);
      const message = isAiQuotaError(err)
        ? formatAiQuotaErrorMessage(err, preferredLanguage)
        : err?.message || t("synthesize.failed");
      setErrorMsg(message);
    } finally {
      if (generateAbortRef.current === controller) {
        generateAbortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setGenerating(false);
      }
    }
  };

  const handleSaveDraft = async () => {
    if (!draftResult || saving || !user?.uid || !space?.id) return;
    if (savedArtifacts.length >= MAX_ARTIFACTS_PER_SPACE) {
      toast.error(t("synthesize.savedLimitReached", { max: MAX_ARTIFACTS_PER_SPACE }));
      return;
    }
    setSaving(true);
    try {
      const sourceIds =
        Array.isArray(draftResult.sourceScrapIds) && draftResult.sourceScrapIds.length > 0
          ? draftResult.sourceScrapIds
          : draftResult.orderedSourceScraps.map((s) => s.id);
      const saved = await saveSpaceArtifact({
        uid: user.uid,
        spaceId: space.id,
        presetType: draftResult.presetType,
        title: draftResult.title,
        content: draftResult.content,
        sourceScrapIds: sourceIds,
        language: preferredLanguage,
      });
      setDraftResult((prev) => (prev ? { ...prev, savedArtifactId: saved.id } : prev));
      toast.success(t("artifact.savedToast"));
    } catch (err) {
      console.error("Failed to save space artifact:", err);
      if (err?.code === "ARTIFACT_LIMIT_REACHED") {
        toast.error(t("synthesize.savedLimitReached", { max: MAX_ARTIFACTS_PER_SPACE }));
      } else {
        toast.error(err?.message || t("synthesize.failed"));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedArtifact = async (artifact) => {
    if (!artifact?.id || deletingId) return;
    setDeletingId(artifact.id);
    try {
      await deleteSpaceArtifact(artifact.id);
      toast.success(t("artifact.deletedToast"));
      if (selectedArtifactId === artifact.id) {
        setSelectedArtifactId(null);
      }
      if (draftResult?.savedArtifactId === artifact.id) {
        setDraftResult((prev) => (prev ? { ...prev, savedArtifactId: null } : prev));
      }
    } catch (err) {
      console.error("Failed to delete artifact:", err);
      toast.error(err?.message || t("synthesize.failed"));
    } finally {
      setDeletingId(null);
    }
  };

  const handleQuickDeleteFromList = async (e, artifact) => {
    e.stopPropagation();
    if (deletingId) return;
    const ok = await confirm({
      title: t("artifact.deleteBtn"),
      message: t("artifact.deleteConfirm"),
      confirmLabel: t("common.delete"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });
    if (!ok) return;
    await handleDeleteSavedArtifact(artifact);
  };

  const handleOpenSavedItem = (artifact) => {
    if (!artifact?.id) return;
    setSelectedArtifactId(artifact.id);
    trackEvent("artifact_reopened", { subKey: artifact.presetType || "executive_briefing" });
  };

  const handleSelectSourceScrap = (scrap) => {
    if (!scrap?.id) return;
    setPreviewScrapId(scrap.id);
  };

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isMutating) handleClose();
      }}
    >
      <motion.div
        className="dialog-box synthesize-modal-box"
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 28 }}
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
              <h2 style={{ display: "flex", alignItems: "center", gap: "6px", margin: 0 }}>
                <span>{t("synthesize.modalTitle")}</span>
              </h2>
              <p className="synthesize-subtitle">
                {t("synthesize.modalSubtitle", { name: space?.name || "", count: sourceCount })}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            {aiQuota && (
              <span
                className={`quota-pill ${(aiQuota.remaining?.ask ?? 0) === 0 ? "exhausted" : ""}`}
                title={t("quota.sectionTitle")}
              >
                {t("quota.askRemainingBadge", {
                  remaining: aiQuota.remaining?.ask ?? 0,
                  limit: aiQuota.limits?.ask ?? 0,
                })}
              </span>
            )}
            <button
              type="button"
              onClick={handleClose}
              disabled={isMutating}
              className="icon-circle-btn"
              aria-label={t("common.close")}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="synthesize-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "create"}
            className={`synthesize-tab-btn ${activeTab === "create" ? "is-active" : ""}`}
            onClick={() => setActiveTab("create")}
            disabled={isBusy}
          >
            <Wand2 size={14} aria-hidden="true" />
            <span>{t("synthesize.tabCreate")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "saved"}
            className={`synthesize-tab-btn ${activeTab === "saved" ? "is-active" : ""}`}
            onClick={() => setActiveTab("saved")}
            disabled={isBusy}
          >
            <FileText size={14} aria-hidden="true" />
            <span>{t("synthesize.tabSaved", { count: savedArtifacts.length })}</span>
          </button>
        </div>

        <div ref={bodyRef} className="synthesize-modal-body">
          {activeTab === "create" ? (
            generating ? (
              <div className="synthesize-loading-state">
                <Loader2 className="animate-spin" size={28} color="var(--accent-color)" />
                <p>{t("synthesize.generating")}</p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCancelGenerate}
                >
                  {t("common.cancel")}
                </button>
              </div>
            ) : draftResult ? (
              <div className="synthesize-result-wrap">
                <div className="synthesize-result-topbar">
                  <button
                    type="button"
                    className="synthesize-back-btn"
                    onClick={() => setDraftResult(null)}
                    disabled={saving}
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>{t("synthesize.changePreset")}</span>
                  </button>
                </div>

                <SpaceArtifactView
                  artifact={linkedSavedDraft || draftResult}
                  orderedSourceScraps={draftResult.orderedSourceScraps}
                  scrapMap={scrapMap}
                  isSaved={Boolean(linkedSavedDraft)}
                  saving={saving}
                  deleting={deletingId === draftResult.savedArtifactId}
                  onSave={handleSaveDraft}
                  onRegenerate={() => handleGenerate(draftResult.presetType)}
                  onDelete={linkedSavedDraft ? handleDeleteSavedArtifact : null}
                  onSelectScrap={handleSelectSourceScrap}
                  onShareWithArtifact={onShareWithArtifact}
                />
              </div>
            ) : (
              <div className="synthesize-config-wrap">
                <p className="synthesize-source-notice">
                  {readyScraps.length > 30
                    ? t("synthesize.sourceCapNotice", { total: readyScraps.length })
                    : t("synthesize.sourceCountNotice", { count: sourceCount })}
                </p>

                <div className="synthesize-preset-grid">
                  {SYNTHESIZE_PRESETS.map((preset) => {
                    const isSelected = presetType === preset.id;
                    const isRecommended = recommendedPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`synthesize-preset-card ${isSelected ? "is-selected" : ""}`}
                        onClick={() => {
                          setPresetType(preset.id);
                          setErrorMsg("");
                        }}
                      >
                        <div className="synthesize-preset-card-top">
                          <span className="synthesize-preset-icon">
                            <PresetCardIcon iconKey={preset.iconKey} size={16} />
                          </span>
                          {isRecommended && (
                            <span className="synthesize-recommended-badge">
                              {t("synthesize.recommendedBadge")}
                            </span>
                          )}
                        </div>
                        <div className="synthesize-preset-label">{t(preset.labelKey)}</div>
                        <div className="synthesize-preset-desc">{t(preset.descKey)}</div>
                      </button>
                    );
                  })}
                </div>

                {presetType === "custom_prompt" && (
                  <div className="synthesize-custom-box">
                    <textarea
                      value={customInstruction}
                      onChange={(e) => {
                        setCustomInstruction(e.target.value);
                        if (errorMsg) setErrorMsg("");
                      }}
                      maxLength={300}
                      rows={3}
                      placeholder={t("synthesize.customPlaceholder")}
                      className="synthesize-custom-textarea"
                    />
                    <div className="synthesize-char-counter">
                      {customInstruction.length} / 300
                    </div>
                  </div>
                )}

                {errorMsg && <div className="synthesize-error-banner">{errorMsg}</div>}

                <p className="ai-quota-deduct-note">{t("synthesize.quotaNotice")}</p>

                <div className="synthesize-footer-actions">
                  <button
                    type="button"
                    className="synthesize-generate-btn"
                    onClick={() => handleGenerate()}
                    disabled={
                      generating ||
                      (presetType === "custom_prompt" && !customInstruction.trim())
                    }
                  >
                    <Wand2 size={15} aria-hidden="true" />
                    <span>{t("synthesize.generateBtn")}</span>
                  </button>
                </div>
                <p className="ai-disclaimer-note">{t("legal.aiDisclaimerAsk")}</p>
              </div>
            )
          ) : activeSavedArtifact ? (
            <div className="synthesize-result-wrap">
              <div className="synthesize-result-topbar">
                <button
                  type="button"
                  className="synthesize-back-btn"
                  onClick={() => setSelectedArtifactId(null)}
                  disabled={Boolean(deletingId)}
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>{t("artifact.backToList")}</span>
                </button>
              </div>

              <SpaceArtifactView
                artifact={activeSavedArtifact}
                orderedSourceScraps={[]}
                scrapMap={scrapMap}
                isSaved
                deleting={deletingId === activeSavedArtifact.id}
                onDelete={handleDeleteSavedArtifact}
                onSelectScrap={handleSelectSourceScrap}
                onShareWithArtifact={onShareWithArtifact}
              />
            </div>
          ) : (
            <div className="synthesize-saved-wrap">
              <div className="synthesize-saved-meta">
                <span>
                  {t("artifact.countLimit", {
                    count: savedArtifacts.length,
                    max: MAX_ARTIFACTS_PER_SPACE,
                  })}
                </span>
              </div>

              {savedArtifacts.length === 0 ? (
                <div className="synthesize-empty-saved">
                  <FileText size={24} style={{ opacity: 0.45 }} aria-hidden="true" />
                  <p>{t("synthesize.emptySaved")}</p>
                </div>
              ) : (
                <div className="artifact-saved-list">
                  {savedArtifacts.map((item) => {
                    const pMeta = getPresetMeta(item.presetType);
                    const dateStr = formatDateShort(item.createdAt);
                    const srcCount = Array.isArray(item.sourceScrapIds)
                      ? item.sourceScrapIds.length
                      : 0;
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        className="artifact-saved-card"
                        onClick={() => handleOpenSavedItem(item)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleOpenSavedItem(item);
                          }
                        }}
                      >
                        <div className="artifact-saved-card-main">
                          <div className="artifact-saved-card-top">
                            <span className="artifact-preset-pill">
                              <PresetCardIcon iconKey={pMeta.iconKey} size={11} />
                              <span>{t(pMeta.labelKey)}</span>
                            </span>
                            {dateStr && <span className="artifact-meta-date">{dateStr}</span>}
                            {srcCount > 0 && (
                              <span className="artifact-meta-date">
                                · {t("space.itemCount", { count: srcCount })}
                              </span>
                            )}
                          </div>
                          <div className="artifact-saved-card-title">{item.title}</div>
                        </div>

                        <button
                          type="button"
                          className="artifact-saved-delete-btn"
                          onClick={(e) => handleQuickDeleteFromList(e, item)}
                          disabled={deletingId === item.id}
                          aria-label={t("artifact.deleteBtn")}
                          title={t("artifact.deleteBtn")}
                        >
                          {deletingId === item.id ? (
                            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 size={14} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>

      <AnimatePresence>
        {previewScrap && (
          <ScrapDetailOverlay
            key={previewScrap.id}
            scrap={previewScrap}
            onClose={() => setPreviewScrapId(null)}
            onTagClick={null}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default SpaceSynthesizeModal;
