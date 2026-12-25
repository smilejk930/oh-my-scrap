import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { X, Sparkles, Loader2, Check, FolderPlus, ArrowRight, AlertCircle } from "lucide-react";
import { CreditNotice, CreditPill } from "./AiCredits";
import { useAuth } from "../context/AuthContext";
import { useScraps } from "../context/ScrapContext";
import { useSpaces } from "../context/SpaceContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import {
  classifyUnassignedScraps,
  formatRequestErrorMessage,
} from "../services/gemini";
import SpaceIcon from "./SpaceIcon";
import { getRequestErrorKey } from "../utils/requestError";
import { MAX_SPACES, getSpaceColorTheme } from "../utils/spaceMeta";

const SpaceAutoOrganizeModal = ({ onClose }) => {
  const { preferredLanguage, refreshAiQuota, updateAiQuota, syncAiQuotaAfterError } = useAuth();
  const { scraps } = useScraps();
  const { spaces, spaceMap, createSpace, batchAssignSpaces } = useSpaces();
  const { toast, confirm } = useFeedback();
  const { t } = useTranslation();

  const [phase, setPhase] = useState("idle"); // idle | analyzing | preview | applying
  const [errorMsg, setErrorMsg] = useState("");
  const [assignments, setAssignments] = useState([]);
  const [newSpaceSuggestions, setNewSpaceSuggestions] = useState([]);
  const [selectedAssignIds, setSelectedAssignIds] = useState(() => new Set());
  const [selectedNewTempIds, setSelectedNewTempIds] = useState(() => new Set());
  // AI가 자리를 찾지 못해 사용자가 직접 고르는 스크랩
  const [leftoverIds, setLeftoverIds] = useState([]);
  const [manualSpaceIds, setManualSpaceIds] = useState(() => new Map());
  const [isRefunded, setIsRefunded] = useState(false);
  const createdTempSpacesRef = useRef(new Map());
  const analyzeAbortRef = useRef(null);
  const isConfirmingCancelRef = useRef(false);

  useEffect(() => {
    refreshAiQuota();
  }, [refreshAiQuota]);

  useEffect(
    () => () => {
      analyzeAbortRef.current?.abort();
      analyzeAbortRef.current = null;
    },
    []
  );

  const handleClose = useCallback(async () => {
    if (phase === "applying") return;
    if (phase !== "analyzing") {
      onClose();
      return;
    }
    if (isConfirmingCancelRef.current) return;
    isConfirmingCancelRef.current = true;
    try {
      const ok = await confirm({
        title: t("space.organizeCancelConfirmTitle"),
        message: t("space.organizeCancelConfirmMessage"),
        confirmLabel: t("space.organizeCancelConfirmBtn"),
        cancelLabel: t("space.cancelKeepWaiting"),
        tone: "danger",
      });
      if (!ok) return;

      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
        analyzeAbortRef.current = null;
        void refreshAiQuota();
        onClose();
      } else {
        toast.info(t("space.organizeAlreadyFinished"));
      }
    } finally {
      isConfirmingCancelRef.current = false;
    }
  }, [phase, onClose, confirm, t, refreshAiQuota, toast]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape" || phase === "applying") return;
      if (document.querySelector(".confirm-dialog-overlay, [role='alertdialog']")) return;
      void handleClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [phase, handleClose]);

  const unassignedScraps = useMemo(
    () => scraps.filter((s) => !s.spaceId && (s.status || "ready") === "ready").slice(0, 40),
    [scraps]
  );

  const scrapMap = useMemo(() => {
    const map = new Map();
    for (const sc of scraps) {
      map.set(sc.id, sc);
    }
    return map;
  }, [scraps]);

  const remainingSpaceSlots = Math.max(0, MAX_SPACES - spaces.length);

  const handleAnalyze = async () => {
    if (unassignedScraps.length === 0 || phase === "analyzing" || phase === "applying") return;
    analyzeAbortRef.current?.abort();
    const controller = new AbortController();
    analyzeAbortRef.current = controller;
    createdTempSpacesRef.current.clear();
    setPhase("analyzing");
    setErrorMsg("");

    try {
      const res = await classifyUnassignedScraps({
        spaces,
        scraps: unassignedScraps,
        language: preferredLanguage,
        signal: controller.signal,
      });

      if (controller.signal.aborted || analyzeAbortRef.current !== controller) {
        return;
      }

      if (res.quota) {
        updateAiQuota(res.quota);
      } else if (res.refunded) {
        void refreshAiQuota();
      }

      const validAssignments = res.assignments.filter(
        (a) => scrapMap.has(a.scrapId) && spaceMap.has(a.spaceId)
      );
      const validSuggestions = res.newSpaceSuggestions.slice(0, remainingSpaceSlots);

      setAssignments(validAssignments);
      setNewSpaceSuggestions(validSuggestions);
      setSelectedAssignIds(new Set(validAssignments.map((a) => a.scrapId)));
      // 1건짜리 공간은 목록이 늘어나기 쉬우므로 사용자가 직접 고르게 합니다.
      setSelectedNewTempIds(
        new Set(validSuggestions.filter((s) => s.scrapIds.length > 1).map((s) => s.tempId))
      );
      const placedIds = new Set([
        ...validAssignments.map((a) => a.scrapId),
        ...validSuggestions.flatMap((s) => s.scrapIds),
      ]);
      setLeftoverIds(unassignedScraps.map((s) => s.id).filter((id) => !placedIds.has(id)));
      setManualSpaceIds(new Map());
      setIsRefunded(res.refunded);
      setPhase("preview");
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      syncAiQuotaAfterError(error);
      const message = formatRequestErrorMessage(error, preferredLanguage, "space.organizeError");
      setErrorMsg(message);
      setPhase("idle");
    } finally {
      if (analyzeAbortRef.current === controller) {
        analyzeAbortRef.current = null;
      }
    }
  };

  const toggleAssignId = (scrapId) => {
    setSelectedAssignIds((prev) => {
      const next = new Set(prev);
      if (next.has(scrapId)) next.delete(scrapId);
      else next.add(scrapId);
      return next;
    });
  };

  const toggleNewSpaceTempId = (tempId) => {
    setSelectedNewTempIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) {
        next.delete(tempId);
      } else {
        if (next.size >= remainingSpaceSlots) {
          toast.info(t("space.limitReached", { max: MAX_SPACES }));
          return prev;
        }
        next.add(tempId);
      }
      return next;
    });
  };

  const setManualSpace = (scrapId, spaceId) => {
    setManualSpaceIds((prev) => {
      const next = new Map(prev);
      if (spaceId) next.set(scrapId, spaceId);
      else next.delete(scrapId);
      return next;
    });
  };

  const hasSuggestions = assignments.length > 0 || newSpaceSuggestions.length > 0;

  const selectedCount = useMemo(() => {
    let count = selectedAssignIds.size + manualSpaceIds.size;
    for (const sug of newSpaceSuggestions) {
      if (selectedNewTempIds.has(sug.tempId)) {
        count += sug.scrapIds.filter((id) => scrapMap.has(id)).length;
      }
    }
    return count;
  }, [selectedAssignIds, selectedNewTempIds, manualSpaceIds, newSpaceSuggestions, scrapMap]);

  const handleApply = async () => {
    if (selectedCount === 0 || phase === "applying") return;
    setPhase("applying");
    setErrorMsg("");

    try {
      const batchList = [];

      for (const assign of assignments) {
        if (selectedAssignIds.has(assign.scrapId)) {
          batchList.push({
            scrapId: assign.scrapId,
            spaceId: assign.spaceId,
            confidence: assign.confidence,
          });
        }
      }

      // 직접 고른 배정에는 AI 신뢰도를 남기지 않습니다.
      for (const [scrapId, spaceId] of manualSpaceIds) {
        if (scrapMap.has(scrapId) && spaceMap.has(spaceId)) batchList.push({ scrapId, spaceId });
      }

      let nextSortOrder =
        spaces.reduce((max, s) => Math.max(max, Number(s?.sortOrder) || 0), 0) + 1;

      for (const sug of newSpaceSuggestions) {
        if (!selectedNewTempIds.has(sug.tempId)) continue;
        let resolvedSpaceId = createdTempSpacesRef.current.get(sug.tempId) || "";
        if (!resolvedSpaceId || !spaceMap.has(resolvedSpaceId)) {
          const created = await createSpace({
            name: sug.name,
            description: sug.description,
            icon: sug.icon,
            color: sug.color,
            autoClassify: true,
            sortOrder: nextSortOrder,
          });
          if (created?.id) {
            nextSortOrder += 1;
            resolvedSpaceId = created.id;
            createdTempSpacesRef.current.set(sug.tempId, resolvedSpaceId);
          }
        }
        if (resolvedSpaceId) {
          for (const scrapId of sug.scrapIds) {
            if (scrapMap.has(scrapId)) {
              batchList.push({
                scrapId,
                spaceId: resolvedSpaceId,
                confidence: 0.9,
              });
            }
          }
        }
      }

      await batchAssignSpaces(batchList);
      toast.success(t("space.organizeAppliedToast", { count: batchList.length }));
      onClose();
    } catch (error) {
      console.error(error);
      setErrorMsg(t(getRequestErrorKey(error, "space.organizeApplyError")));
      setPhase("preview");
    }
  };


  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== "applying") {
          void handleClose();
        }
      }}
    >
      <motion.div
        className="dialog-box space-organize-modal-box"
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 32 }}
        transition={{ type: "spring", damping: 26, stiffness: 300 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header has-credit">
          <div className="dialog-header-main">
            <span className="ask-header-badge">
              <Sparkles size={15} />
            </span>
            <div>
              <h2>{t("space.organizeTitle")}</h2>
              <p style={{ fontSize: "var(--fs-12)", color: "var(--text-secondary)", margin: 0 }}>
                {t("space.organizeSubtitle", { count: unassignedScraps.length })}
              </p>
            </div>
          </div>
          <div className="dialog-header-actions">
            <CreditPill task="organize" />
            <button
              type="button"
              className="icon-circle-btn"
              onClick={() => void handleClose()}
              disabled={phase === "applying"}
              aria-label={t("common.close")}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="dialog-error-banner" role="alert">
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {phase === "idle" && (
          <div className="space-organize-intro">
            {unassignedScraps.length === 0 ? (
              <p className="space-organize-empty">{t("space.organizeNoInbox")}</p>
            ) : (
              <>
                <p className="space-organize-desc">{t("space.organizeIntro")}</p>
                <CreditNotice task="organize" costKey="space.organizeQuotaNotice" />
                <div className="space-organize-footer">
                  <button type="button" className="btn btn-secondary" onClick={onClose}>
                    {t("common.cancel")}
                  </button>
                  <button type="button" className="btn" onClick={() => void handleAnalyze()}>
                    <Sparkles size={14} />
                    <span>{t("space.organizeStartBtn")}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {phase === "analyzing" && (
          <div className="space-organize-loading">
            <Loader2 size={24} className="animate-spin" style={{ color: "var(--accent-color)" }} />
            <p>{t("space.organizeAnalyzing")}</p>
            <button type="button" className="btn btn-secondary" onClick={() => void handleClose()}>
              {t("common.cancel")}
            </button>
          </div>
        )}

        {(phase === "preview" || phase === "applying") && (
          <div className="space-organize-preview">
            {!hasSuggestions && (
              <p className="space-organize-empty" role="status">
                {t("space.organizeNoMatches")}
                {isRefunded && ` ${t("space.organizeRefunded")}`}
              </p>
            )}
            <div className="space-organize-scroll">
              {newSpaceSuggestions.length > 0 && (
                <div className="space-organize-group">
                  <h3 className="space-organize-group-title">
                    <FolderPlus size={13} aria-hidden="true" />
                    <span>{t("space.organizeNewSpacesHeading")}</span>
                  </h3>
                  <div className="space-organize-cards">
                    {newSpaceSuggestions.map((sug) => {
                      const checked = selectedNewTempIds.has(sug.tempId);
                      const theme = getSpaceColorTheme(sug.color);
                      return (
                        <label
                          key={sug.tempId}
                          className={`space-organize-card ${checked ? "is-checked" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleNewSpaceTempId(sug.tempId)}
                            disabled={phase === "applying"}
                          />
                          <div className="space-organize-card-body">
                            <div className="space-organize-card-head">
                              <span
                                className="space-badge"
                                style={{
                                  background: theme.bg,
                                  color: theme.fg,
                                  borderColor: theme.border,
                                }}
                              >
                                <SpaceIcon iconKey={sug.icon} size={12} />
                                <span>{sug.name}</span>
                              </span>
                              <span className="space-organize-count-pill">
                                {t("space.itemCount", { count: sug.scrapIds.length })}
                              </span>
                            </div>
                            {sug.description && (
                              <p className="space-organize-card-desc">{sug.description}</p>
                            )}
                            <ul className="space-organize-scrap-list">
                              {sug.scrapIds.map((sid) => {
                                const sc = scrapMap.get(sid);
                                if (!sc) return null;
                                return (
                                  <li key={sid}>{sc.title || t("common.unanalyzedScrap")}</li>
                                );
                              })}
                            </ul>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {assignments.length > 0 && (
                <div className="space-organize-group">
                  <h3 className="space-organize-group-title">
                    <span>{t("space.organizeAssignHeading")}</span>
                  </h3>
                  <div className="space-organize-cards">
                    {assignments.map((item) => {
                      const checked = selectedAssignIds.has(item.scrapId);
                      const sc = scrapMap.get(item.scrapId);
                      const sp = spaceMap.get(item.spaceId);
                      if (!sc || !sp) return null;
                      const theme = getSpaceColorTheme(sp.color);
                      return (
                        <label
                          key={item.scrapId}
                          className={`space-organize-card ${checked ? "is-checked" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAssignId(item.scrapId)}
                            disabled={phase === "applying"}
                          />
                          <div className="space-organize-card-body">
                            <div className="space-organize-assign-row">
                              <span className="space-organize-scrap-title">
                                {sc.title || t("common.unanalyzedScrap")}
                              </span>
                              <ArrowRight size={12} className="space-organize-arrow" />
                              <span
                                className="space-badge"
                                style={{
                                  background: theme.bg,
                                  color: theme.fg,
                                  borderColor: theme.border,
                                }}
                              >
                                <SpaceIcon iconKey={sp.icon} size={11} />
                                <span>{sp.name}</span>
                              </span>
                              <span className="space-organize-conf">
                                {Math.round((item.confidence || 0) * 100)}%
                              </span>
                            </div>
                            {item.reason && (
                              <p className="space-organize-card-desc">{item.reason}</p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {leftoverIds.length > 0 && (
                <div className="space-organize-group">
                  <h3 className="space-organize-group-title">
                    <span>{t("space.organizeManualHeading", { count: leftoverIds.length })}</span>
                  </h3>
                  <p className="space-organize-card-desc">
                    {t(
                      spaces.length > 0
                        ? "space.organizeManualHint"
                        : "space.organizeManualNoSpaces"
                    )}
                  </p>
                  <div className="space-organize-cards">
                    {leftoverIds.map((id) => {
                      const sc = scrapMap.get(id);
                      if (!sc) return null;
                      const title = sc.title || t("common.unanalyzedScrap");
                      return (
                        <div key={id} className="space-organize-manual-row">
                          <span className="space-organize-scrap-title">{title}</span>
                          {spaces.length > 0 && (
                            <select
                              className="dialog-space-select"
                              aria-label={title}
                              value={manualSpaceIds.get(id) || ""}
                              onChange={(e) => setManualSpace(id, e.target.value)}
                              disabled={phase === "applying"}
                            >
                              <option value="">{t("space.organizeManualKeep")}</option>
                              {spaces.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  {sp.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="space-organize-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={phase === "applying"}
              >
                {t(hasSuggestions ? "common.cancel" : "common.close")}
              </button>
              {(hasSuggestions || spaces.length > 0) && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => void handleApply()}
                  disabled={selectedCount === 0 || phase === "applying"}
                >
                  {phase === "applying" ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>{t("common.saving")}</span>
                    </>
                  ) : (
                    <>
                      <Check size={14} />
                      <span>{t("space.organizeApplyBtn", { count: selectedCount })}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
};

export default SpaceAutoOrganizeModal;
