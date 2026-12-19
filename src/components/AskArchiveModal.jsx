import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Sparkles, Send, Loader2, ExternalLink } from "lucide-react";
import { format } from "date-fns";
import { useScraps } from "../context/ScrapContext";
import { useSpaces } from "../context/SpaceContext";
import { useAuth } from "../context/AuthContext";
import {
  askMyScraps,
  isAiQuotaError,
  formatAiQuotaErrorMessage,
} from "../services/gemini";
import { useTranslation } from "../i18n/useTranslation";
import { hasMarkdownTable } from "../utils/markdown";
import MarkdownContent from "./MarkdownContent";
import AiReportButton from "./AiReportButton";
import ScrapDetailOverlay from "./ScrapDetailOverlay";
import { getScrapThumbnailSrc } from "../utils/scrapThumbnail";

let askMsgSeq = 0;
const nextAskMsgId = (prefix) => {
  askMsgSeq += 1;
  return `${prefix}-${askMsgSeq}`;
};

const AskArchiveModal = ({ onClose, initialQuestion = "", initialSpaceId = "all" }) => {
  const { scraps } = useScraps();
  const { spaces, spaceMap } = useSpaces();
  const { preferredLanguage, aiQuota, refreshAiQuota, updateAiQuota, syncAiQuotaAfterError } = useAuth();
  const { t } = useTranslation();
  const [scopeId, setScopeId] = useState(() => {
    if (initialSpaceId === "inbox") return "inbox";
    if (initialSpaceId && initialSpaceId !== "all" && spaceMap?.has(initialSpaceId)) {
      return initialSpaceId;
    }
    return "all";
  });
  const [input, setInput] = useState(initialQuestion);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [previewState, setPreviewState] = useState(null);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    refreshAiQuota();
  }, [refreshAiQuota]);

  const effectiveScopeId = useMemo(() => {
    if (scopeId === "all" || scopeId === "inbox") return scopeId;
    return spaceMap?.has(scopeId) ? scopeId : "all";
  }, [scopeId, spaceMap]);

  const scopedScraps = useMemo(() => {
    if (effectiveScopeId === "inbox") {
      return scraps.filter((s) => !s.spaceId || !spaceMap?.has(s.spaceId));
    }
    if (effectiveScopeId !== "all") {
      return scraps.filter((s) => s.spaceId === effectiveScopeId);
    }
    return scraps;
  }, [scraps, effectiveScopeId, spaceMap]);

  const scrapMap = useMemo(() => {
    const map = new Map();
    for (const s of scraps) {
      map.set(s.id, s);
    }
    return map;
  }, [scraps]);

  const starterQuestions = useMemo(() => {
    const suggestions = [];
    const hasRecipe = scopedScraps.some(
      (s) => s.contentType === "recipe" || s.tags?.some((tag) => /recipe|레시피|食谱|菜谱|レシピ/i.test(tag))
    );
    if (hasRecipe) {
      suggestions.push(t("ask.starterRecipes"));
    }

    const tagCounts = new Map();
    for (const s of scopedScraps) {
      for (const rawTag of s.tags || []) {
        const cleanTag = rawTag?.trim();
        if (!cleanTag) continue;
        tagCounts.set(cleanTag, (tagCounts.get(cleanTag) || 0) + 1);
      }
    }
    const topTag = [...tagCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (topTag) {
      suggestions.push(t("ask.starterTopTag", { tag: topTag }));
    }

    suggestions.push(t("ask.starterThisWeek"));
    return suggestions.slice(0, 3);
  }, [scopedScraps, t]);

  const previewList = useMemo(
    () => (previewState?.listIds || []).map((id) => scrapMap.get(id)).filter(Boolean),
    [previewState, scrapMap]
  );

  const previewScrap = useMemo(
    () => (previewState?.scrapId ? scrapMap.get(previewState.scrapId) || null : null),
    [previewState, scrapMap]
  );

  const previewIndex = useMemo(
    () => (previewScrap ? previewList.findIndex((s) => s.id === previewScrap.id) : -1),
    [previewScrap, previewList]
  );

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (
        e.key === "Escape" &&
        !loading &&
        !previewScrap &&
        !document.querySelector(".scrap-detail-overlay")
      ) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [loading, onClose, previewScrap]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const submitQuestion = useCallback(
    async (questionText) => {
      const clean = questionText.trim();
      if (!clean || loading) return;

      const userMsg = { id: nextAskMsgId("u"), role: "user", text: clean };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setLoading(true);

      try {
        const selectedSpace =
          effectiveScopeId !== "all" && effectiveScopeId !== "inbox"
            ? spaceMap?.get(effectiveScopeId)
            : null;
        const res = await askMyScraps(clean, scraps, preferredLanguage, {
          spaceId: effectiveScopeId,
          spaceName: selectedSpace?.name || "",
        });
        if (res.quota) {
          updateAiQuota(res.quota);
        }
        const matchedScraps = res.matchedIds
          .map((id) => scrapMap.get(id))
          .filter(Boolean);

        setMessages((prev) => [
          ...prev,
          {
            id: nextAskMsgId("a"),
            role: "assistant",
            text: res.answer,
            matchedScraps,
            followUps: res.followUpSuggestions || [],
          },
        ]);
      } catch (err) {
        syncAiQuotaAfterError(err);
        const errorText = isAiQuotaError(err)
          ? formatAiQuotaErrorMessage(err, preferredLanguage)
          : err.message || t("ask.queryFailed");
        setMessages((prev) => [
          ...prev,
          {
            id: nextAskMsgId("e"),
            role: "assistant",
            error: errorText,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, scraps, preferredLanguage, scrapMap, effectiveScopeId, spaceMap, t, updateAiQuota, syncAiQuotaAfterError]
  );

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitQuestion(input);
  };

  const canSend = Boolean(input.trim() && !loading);

  return (
    <motion.div
      className="dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <motion.div
        className="dialog-box ask-modal-box"
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ type: "spring", damping: 26, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span className="ask-header-badge">
              <Sparkles size={15} />
            </span>
            <div>
              <h2>
                {t("ask.title")}
              </h2>
              <p style={{ fontSize: "12px", color: "var(--text-secondary)", margin: 0 }}>
                {t("ask.subtitle", { count: scopedScraps.length })}
              </p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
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
              onClick={onClose}
              disabled={loading}
              className="icon-circle-btn"
              aria-label={t("common.close")}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ask-scope-bar">
          <label htmlFor="ask-scope-select" className="ask-scope-label">
            {t("ask.scopeLabel")}
          </label>
          <select
            id="ask-scope-select"
            className="ask-scope-select"
            value={effectiveScopeId}
            onChange={(e) => setScopeId(e.target.value)}
            disabled={loading}
          >
            <option value="all">{t("ask.scopeAll")}</option>
            <option value="inbox">{t("ask.scopeInbox")}</option>
            {spaces.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name}
              </option>
            ))}
          </select>
          <span className="ask-scope-count">
            {t("ask.scopeCount", { count: scopedScraps.length })}
          </span>
        </div>

        <div className="ask-messages">
          {messages.length === 0 ? (
            <div className="ask-empty-state">
              <p style={{ fontSize: "14px", color: "var(--text-secondary)", marginBottom: "12px" }}>
                {t("ask.emptyPrompt")}
              </p>
              <div className="ask-starter-chips">
                {starterQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="ask-suggestion-chip"
                    onClick={() => submitQuestion(q)}
                    disabled={loading}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isAssistantMarkdown = msg.role === "assistant" && !msg.error;
              const msgHasTable = isAssistantMarkdown && hasMarkdownTable(msg.text);
              return (
                <div key={msg.id} className={`ask-bubble-row ${msg.role}`}>
                  <div
                    className={`ask-bubble ${msg.role} ${msg.error ? "error" : ""} ${
                      msgHasTable ? "has-table" : ""
                    }`}
                  >
                    {msg.error ? (
                      <span>{t("common.errorPrefix", { message: msg.error })}</span>
                    ) : isAssistantMarkdown ? (
                      <MarkdownContent content={msg.text} variant="chat" preserveLineBreaks />
                    ) : (
                      <p style={{ margin: 0, whiteSpace: "pre-wrap", color: "inherit", fontSize: "14px", lineHeight: 1.6 }}>
                        {msg.text}
                      </p>
                    )}

                    {msg.matchedScraps?.length > 0 && (
                      <div className="ask-sources-block">
                        <div className="ask-sources-label">{t("ask.sources")}</div>
                        <div className="ask-sources-grid">
                          {msg.matchedScraps.map((s) => {
                            const liveScrap = scrapMap.get(s.id) || s;
                            const d = liveScrap.createdAt?.toDate
                              ? format(liveScrap.createdAt.toDate(), "yy.MM.dd")
                              : "";
                            return (
                              <button
                                key={s.id}
                                type="button"
                                className="ask-source-card"
                                onClick={() => {
                                  const liveIds = msg.matchedScraps
                                    .map((item) => item.id)
                                    .filter((id) => scrapMap.has(id));
                                  setPreviewState({
                                    scrapId: liveScrap.id,
                                    listIds: liveIds.length > 0 ? liveIds : [liveScrap.id],
                                  });
                                }}
                              >
                                <img
                                  src={getScrapThumbnailSrc(liveScrap.thumbnail)}
                                  alt=""
                                  onError={(e) => {
                                    e.target.src = "/placeholder.svg";
                                  }}
                                />
                                <div className="ask-source-info">
                                  <span className="ask-source-title">
                                    {liveScrap.title || t("common.unanalyzedScrap")}
                                  </span>
                                  {d && <span className="ask-source-date">{d}</span>}
                                </div>
                                <ExternalLink size={12} style={{ flexShrink: 0, opacity: 0.5 }} />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {msg.followUps?.length > 0 && (
                      <div className="ask-followups">
                        {msg.followUps.map((f) => (
                          <button
                            key={f}
                            type="button"
                            className="ask-suggestion-chip small"
                            onClick={() => submitQuestion(f)}
                            disabled={loading}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    )}

                    {isAssistantMarkdown && <AiReportButton surface="ask" content={msg.text} />}
                  </div>
                </div>
              );
            })
          )}

          {loading && (
            <div className="ask-bubble-row assistant">
              <div className="ask-bubble assistant" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Loader2 className="animate-spin" size={16} color="var(--accent-color)" />
                <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                  {t("ask.searching")}
                </span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form className="dialog-url-row" onSubmit={handleFormSubmit}>
          <input
            type="text"
            placeholder={t("ask.inputPlaceholder")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
            style={{ flex: 1, margin: 0 }}
          />
          <button
            type="submit"
            disabled={!canSend}
            className={`ask-send-btn dialog-submit-btn ${canSend ? "ready" : ""}`}
            aria-label={t("ask.sendQuestion")}
          >
            {loading ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
          </button>
        </form>
        <p className="ai-disclaimer-note">{t("legal.aiDisclaimerAsk")}</p>
      </motion.div>

      <AnimatePresence>
        {previewScrap && (
          <ScrapDetailOverlay
            scrap={previewScrap}
            onClose={() => setPreviewState(null)}
            onTagClick={null}
            hasPrev={previewIndex > 0}
            hasNext={previewIndex >= 0 && previewIndex < previewList.length - 1}
            onPrev={() => {
              if (previewIndex > 0) {
                setPreviewState((prev) =>
                  prev ? { ...prev, scrapId: previewList[previewIndex - 1].id } : null
                );
              }
            }}
            onNext={() => {
              if (previewIndex >= 0 && previewIndex < previewList.length - 1) {
                setPreviewState((prev) =>
                  prev ? { ...prev, scrapId: previewList[previewIndex + 1].id } : null
                );
              }
            }}
            currentIndex={previewIndex}
            totalCount={previewList.length}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default AskArchiveModal;
