import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MessageSquare,
  Sparkles,
  Send,
  Loader2,
  BookmarkPlus,
  Check,
  Copy,
  RotateCcw,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { CreditNotice, CreditPill } from "./AiCredits";
import { useAuth } from "../context/AuthContext";
import { useScraps } from "../context/ScrapContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import {
  chatWithScrap,
  isAiQuotaError,
  formatAiQuotaErrorMessage,
} from "../services/gemini";
import { extractYoutubeVideoId } from "../services/scraper";
import {
  clearScrapChatHistory,
  deleteScrapChatTurn,
  fetchScrapChatTurns,
} from "../services/chatHistory";
import { trackEvent } from "../services/telemetry";
import { getScrapChatChips } from "../utils/scrapChatPrompts";
import {
  clearScrapChatSession,
  getScrapChatSession,
  mergeLatestTurns,
  turnsToMessages,
  updateScrapChatSession,
} from "../utils/scrapChatSession";
import { TOUR_SCRAP_ID } from "../utils/appTour";
import { getScrapStatusFlags } from "../utils/scrapStatus";
import { hasMarkdownTable } from "../utils/markdown";
import MarkdownContent from "./MarkdownContent";
import AiReportButton from "./AiReportButton";
import { writeClipboardText } from "../utils/clipboard";

const MAX_USER_NOTE_LENGTH = 5000;
const CHAT_BASIS_KEYS = {
  source: "chat.basisSource",
  video: "chat.basisVideo",
  summary: "chat.basisSummary",
};
const CHAT_BASIS_REASON_KEYS = {
  video_unavailable: "chat.basisVideoUnavailable",
  video_limit: "chat.basisVideoLimit",
};
// 앱이 잠시 멈추거나 연결이 끊긴 동안 서버가 끝낸 답변을 찾아보는 간격
const RECOVERY_DELAYS_MS = [1500, 5000, 10000];

const createChatMessage = (suffix, payload) => ({
  id: `${payload.turnId}-${suffix}`,
  createdAt: Date.now(),
  ...payload,
});

const getNoteSnippet = (msg) => {
  const snippet = typeof msg?.noteSnippet === "string" ? msg.noteSnippet.trim() : "";
  const answer = typeof msg?.text === "string" ? msg.text.trim() : "";
  return hasMarkdownTable(answer) && !hasMarkdownTable(snippet) ? answer : snippet || answer;
};

/** 응답을 받지 못했지만 서버에는 저장됐을 수 있는 답변을 찾습니다. 없으면 null입니다. */
const recoverTurn = async (scrapId, turnId) => {
  for (const delay of RECOVERY_DELAYS_MS) {
    if (navigator.onLine === false) return null;
    await new Promise((resolve) => setTimeout(resolve, delay));
    const page = await fetchScrapChatTurns(scrapId).catch(() => null);
    const turn = page?.turns.find((item) => item.id === turnId);
    if (turn) return turn;
  }
  return null;
};

const ScrapChatPanel = ({ scrap, compact = false, onRequestEditNote, reveal = false, onRevealed }) => {
  const { aiQuota, preferredLanguage, updateAiQuota, syncAiQuotaAfterError } = useAuth();
  const { saveUserNote } = useScraps();
  const { toast, confirm } = useFeedback();
  const { t, language } = useTranslation();

  const scrapId = scrap?.id;
  const [{ messages, nextBefore }, setSession] = useState(() => getScrapChatSession(scrapId));
  // "latest" | "earlier" | null
  const [loadError, setLoadError] = useState(null);
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const messagesRef = useRef(null);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [savingMessageId, setSavingMessageId] = useState(null);
  const isMountedRef = useRef(true);
  const messagesEndRef = useRef(null);
  const panelRef = useRef(null);
  const inputRef = useRef(null);

  // 첫 저장 후 "질문해보기"로 열었을 때 질문란이 바로 보이게 합니다.
  useEffect(() => {
    if (!reveal) return undefined;
    const rafId = requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ block: "start" });
      // 휴대폰에서는 키보드가 추천 질문을 가리지 않도록 포커스하지 않습니다.
      if (window.matchMedia?.("(pointer: fine)").matches) {
        inputRef.current?.focus({ preventScroll: true });
      }
      onRevealed?.();
    });
    return () => cancelAnimationFrame(rafId);
  }, [reveal, onRevealed]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const { isProcessing } = getScrapStatusFlags(scrap);
  const hasReadableSource = Boolean(scrap?.url) && scrap.sourceType !== "image";
  const isVideoChat = hasReadableSource && Boolean(extractYoutubeVideoId(scrap.url));
  // 크레딧이나 하루 영상 한도가 모자라면 Worker가 요약으로 답합니다.
  const canWatchVideo =
    aiQuota?.remaining?.videoMultimodal >= 1 &&
    aiQuota.remaining.credits >= aiQuota.creditCosts?.videoShort;
  const hasChatContext = Boolean(scrap?.fullSummary?.trim()) || hasReadableSource;
  const isDisabled = isProcessing || !hasChatContext;

  const chips = useMemo(() => getScrapChatChips(scrap, t), [scrap, t]);
  const hasDynamicChips = Boolean(chips[0]?.isDynamic);

  /** change: 현재 대화 사본을 받아 바꿀 값을 반환합니다. 화면이 닫힌 뒤에도 사본은 갱신합니다. */
  const updateSession = useCallback((targetScrapId, change) => {
    const next = updateScrapChatSession(targetScrapId, change(getScrapChatSession(targetScrapId)));
    if (isMountedRef.current) setSession(next);
  }, []);

  const appendMessageForScrap = useCallback(
    (targetScrapId, newMsg) => {
      updateSession(targetScrapId, (session) => ({ messages: [...session.messages, newMsg] }));
    },
    [updateSession]
  );

  const loadLatest = useCallback(async () => {
    if (!scrapId || scrapId === TOUR_SCRAP_ID) return;
    const requestedAt = Date.now();
    try {
      const page = await fetchScrapChatTurns(scrapId);
      updateSession(scrapId, (session) => ({
        messages: mergeLatestTurns(session.messages, page.turns, requestedAt),
        nextBefore: page.nextBefore,
      }));
      if (!isMountedRef.current) return;
      setLoadError(null);
      // 페이지는 움직이지 않고 대화 상자 안에서만 최근 대화로 이동합니다.
      requestAnimationFrame(() => {
        if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
      });
    } catch {
      if (isMountedRef.current) setLoadError("latest");
    }
  }, [scrapId, updateSession]);

  useEffect(() => {
    void Promise.resolve().then(loadLatest);
  }, [loadLatest]);

  const loadEarlier = async () => {
    if (!nextBefore || isLoadingEarlier) return;
    setIsLoadingEarlier(true);
    const box = messagesRef.current;
    const distanceFromBottom = box ? box.scrollHeight - box.scrollTop : 0;
    try {
      const page = await fetchScrapChatTurns(scrapId, nextBefore);
      updateSession(scrapId, (session) => ({
        messages: [...turnsToMessages(page.turns), ...session.messages],
        nextBefore: page.nextBefore,
      }));
      setLoadError(null);
      // 보고 있던 대화가 밀려나지 않게 합니다.
      requestAnimationFrame(() => {
        if (box) box.scrollTop = box.scrollHeight - distanceFromBottom;
      });
    } catch {
      setLoadError("earlier");
    } finally {
      setIsLoadingEarlier(false);
    }
  };

  const scrollToLatest = useCallback(() => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, []);

  const handleSend = useCallback(
    async (rawText, actionChipId = null) => {
      const clean = typeof rawText === "string" ? rawText.trim().slice(0, 500) : "";
      if (!clean || isLoading || isDisabled || !scrap?.id) return;

      const targetScrapId = scrap.id;
      const turnId = crypto.randomUUID();
      const history = messages
        .filter(
          (m) =>
            (m.role === "user" || m.role === "assistant") &&
            typeof m.text === "string" &&
            m.text.trim() &&
            !m.error
        )
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      if (!actionChipId) {
        setInput("");
      }
      if (isCollapsed) {
        setIsCollapsed(false);
      }

      const userMsg = createChatMessage("q", {
        turnId,
        role: "user",
        text: clean,
      });

      appendMessageForScrap(targetScrapId, userMsg);
      setIsLoading(true);
      scrollToLatest();

      try {
        const res = await chatWithScrap({
          scrap,
          message: clean,
          actionChipId,
          history,
          watchVideo: isVideoChat,
          turnId,
          language: preferredLanguage,
        });

        if (res.quota) {
          updateAiQuota(res.quota);
        }

        const assistantMsg = createChatMessage("a", {
          turnId,
          saved: res.saved,
          role: "assistant",
          text: res.answer,
          noteSnippet: res.noteSnippet,
          basis: res.basis,
          basisReason: res.basisReason,
          followUps: Array.isArray(res.followUpSuggestions) ? res.followUpSuggestions : [],
        });

        updateSession(targetScrapId, (session) => ({
          messages: [
            ...session.messages.map((m) => (m.turnId === turnId ? { ...m, saved: res.saved } : m)),
            assistantMsg,
          ],
        }));
      } catch (error) {
        syncAiQuotaAfterError(error);
        const recovered = error?.status ? null : await recoverTurn(targetScrapId, turnId);
        if (recovered) {
          updateSession(targetScrapId, (session) => ({
            messages: [
              ...session.messages.filter((m) => m.turnId !== turnId),
              ...turnsToMessages([recovered]),
            ],
          }));
          return;
        }
        const errorText = isAiQuotaError(error)
          ? formatAiQuotaErrorMessage(error, preferredLanguage)
          : error?.message || t("chat.sendError");

        const errorMsg = createChatMessage("e", {
          turnId,
          role: "assistant",
          error: errorText,
        });
        appendMessageForScrap(targetScrapId, errorMsg);
      } finally {
        if (isMountedRef.current) {
          setIsLoading(false);
          scrollToLatest();
        }
      }
    },
    [
      isLoading,
      isDisabled,
      scrap,
      messages,
      isVideoChat,
      isCollapsed,
      appendMessageForScrap,
      updateSession,
      scrollToLatest,
      preferredLanguage,
      updateAiQuota,
      syncAiQuotaAfterError,
      t,
    ]
  );

  const handleSaveToNote = async (msg) => {
    if (!msg || savingMessageId || !scrap?.id) return;
    const targetScrapId = scrap.id;
    const snippet = getNoteSnippet(msg);
    if (!snippet) return;

    const existing = (scrap.userNote || "").trim();
    const merged = existing ? `${existing}\n\n---\n\n${snippet}` : snippet;

    if (merged.length > MAX_USER_NOTE_LENGTH) {
      toast.error(t("chat.noteLimitExceeded"));
      onRequestEditNote?.(merged);
      return;
    }

    setSavingMessageId(msg.id);
    try {
      await saveUserNote(targetScrapId, merged);
      toast.success(t("chat.savedToNoteToast"));
      trackEvent("chat_saved_to_note", { subKey: scrap.contentType || "general" });
    } catch (error) {
      console.error(error);
      toast.error(t("detail.saveNoteError"));
    } finally {
      if (isMountedRef.current) {
        setSavingMessageId(null);
      }
    }
  };

  const handleCopyAnswer = async (msg) => {
    if (!msg?.text) return;
    try {
      await writeClipboardText(msg.text);
      toast.success(t("common.copied"));
      trackEvent("chat_copied", { subKey: scrap?.contentType || "general" });
    } catch {
      toast.error(t("tools.clipboardDenied"));
    }
  };

  const runDelete = async (confirmKey, request, applyLocally) => {
    const ok = await confirm({
      title: t(confirmKey),
      message: t("chat.deleteWarning"),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!ok) return;
    setIsDeleting(true);
    try {
      await request();
      applyLocally();
    } catch {
      toast.error(t("chat.deleteError"));
    } finally {
      if (isMountedRef.current) setIsDeleting(false);
    }
  };

  const handleClearSession = () =>
    runDelete(
      "chat.clearConfirm",
      () => clearScrapChatHistory(scrapId),
      () => {
        clearScrapChatSession(scrapId);
        setSession(getScrapChatSession(scrapId));
      }
    );

  const handleDeleteTurn = (msg) =>
    runDelete(
      "chat.deleteTurnConfirm",
      () => deleteScrapChatTurn(scrapId, msg.turnId),
      () =>
        updateSession(scrapId, (session) => ({
          messages: session.messages.filter((m) => m.turnId !== msg.turnId),
        }))
    );

  const handleFormSubmit = (e) => {
    e.preventDefault();
    void handleSend(input, null);
  };

  const canSend = Boolean(input.trim() && !isLoading && !isDisabled);

  return (
    <section
      ref={panelRef}
      className={`scrap-chat-panel ${compact ? "compact" : ""}`}
      aria-label={t("chat.title")}
    >
      <div className="scrap-chat-header">
        <div className="scrap-chat-header-left">
          <MessageSquare size={14} className="scrap-chat-header-icon" aria-hidden="true" />
          <span className="scrap-chat-title">{t("chat.title")}</span>
          {hasDynamicChips && !isDisabled && (
            <span className="scrap-chat-ai-badge" title={t("chat.aiChipsTooltip")}>
              <Sparkles size={10} aria-hidden="true" />
              <span>{t("chat.aiChipsLabel")}</span>
            </span>
          )}
        </div>

        <div className="scrap-chat-header-right">
          <CreditPill className="scrap-chat-quota" />
          {messages.length > 0 && (
            <button
              type="button"
              className="scrap-chat-icon-btn"
              onClick={() => void handleClearSession()}
              disabled={isLoading || isDeleting}
              title={t("chat.clearHistory")}
              aria-label={t("chat.clearHistory")}
            >
              <RotateCcw size={13} />
            </button>
          )}
          {!compact && (
            <button
              type="button"
              className="scrap-chat-icon-btn"
              onClick={() => setIsCollapsed((prev) => !prev)}
              title={isCollapsed ? t("chat.expand") : t("chat.collapse")}
              aria-label={isCollapsed ? t("chat.expand") : t("chat.collapse")}
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
          )}
        </div>
      </div>

      {!isCollapsed && (
        <>
          {isDisabled ? (
            <p className="scrap-chat-disabled-hint">{t("chat.disabledHint")}</p>
          ) : (
            <>
              {/* 영상은 크레딧을 더 쓰므로 추천 질문을 누르기 전에 보이도록 위에 둡니다. */}
              {isVideoChat && (
                <CreditNotice
                  task="video"
                  videoCostKey={
                    canWatchVideo ? "credits.costVideoChat" : "credits.costVideoChatSummary"
                  }
                />
              )}
              <div className={`scrap-chat-chips-row ${compact ? "is-scroll" : ""}`}>
                {chips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className={`scrap-chat-chip ${chip.isDynamic ? "is-ai" : ""}`}
                    onClick={() => void handleSend(chip.prompt, chip.id)}
                    disabled={isLoading}
                  >
                    {chip.isDynamic && (
                      <Sparkles size={11} className="scrap-chat-chip-spark" aria-hidden="true" />
                    )}
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>

              {loadError === "latest" && (
                <div className="scrap-chat-load-row">
                  <span>{t("chat.loadError")}</span>
                  <button type="button" className="scrap-chat-copy-btn" onClick={() => void loadLatest()}>
                    {t("chat.loadRetry")}
                  </button>
                </div>
              )}

              {(messages.length > 0 || isLoading) && (
                <div className="scrap-chat-messages" ref={messagesRef}>
                  {nextBefore && (
                    <div className="scrap-chat-load-row">
                      {loadError === "earlier" && <span>{t("chat.loadError")}</span>}
                      <button
                        type="button"
                        className="scrap-chat-copy-btn"
                        onClick={() => void loadEarlier()}
                        disabled={isLoadingEarlier}
                      >
                        {isLoadingEarlier && (
                          <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                        )}
                        <span>{t("chat.loadEarlier")}</span>
                      </button>
                    </div>
                  )}
                  {messages.map((msg) => {
                    const isAssistantMarkdown = msg.role === "assistant" && !msg.error;
                    const isInNote =
                      isAssistantMarkdown && (scrap.userNote || "").includes(getNoteSnippet(msg));
                    const msgHasTable = isAssistantMarkdown && hasMarkdownTable(msg.text);
                    return (
                      <div key={msg.id} className={`scrap-chat-msg-row ${msg.role}`}>
                        <div
                          className={`scrap-chat-bubble ${msg.role} ${msg.error ? "is-error" : ""} ${
                            msgHasTable ? "has-table" : ""
                          }`}
                        >
                          {msg.error ? (
                            <p className="scrap-chat-bubble-text">
                              {t("common.errorPrefix", { message: msg.error })}
                            </p>
                          ) : isAssistantMarkdown ? (
                            <MarkdownContent
                              content={msg.text}
                              variant="chat"
                              preserveLineBreaks
                            />
                          ) : (
                            <p className="scrap-chat-bubble-text">{msg.text}</p>
                          )}

                          {isAssistantMarkdown && (
                            <p className="scrap-chat-basis">
                              {[
                                msg.basis &&
                                  t(
                                    CHAT_BASIS_REASON_KEYS[msg.basisReason] ||
                                      CHAT_BASIS_KEYS[msg.basis]
                                  ),
                                new Date(msg.createdAt).toLocaleDateString(language),
                                !msg.saved && t("chat.notSaved"),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}

                          {msg.role === "assistant" && !msg.error && (
                            <div className="scrap-chat-bubble-actions">
                              <button
                                type="button"
                                className={`scrap-chat-save-btn ${isInNote ? "is-saved" : ""}`}
                                onClick={() => void handleSaveToNote(msg)}
                                disabled={isInNote || savingMessageId === msg.id}
                              >
                                {savingMessageId === msg.id ? (
                                  <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                                ) : isInNote ? (
                                  <Check size={12} aria-hidden="true" />
                                ) : (
                                  <BookmarkPlus size={12} aria-hidden="true" />
                                )}
                                <span>
                                  {isInNote
                                    ? t("chat.savedToNoteBtn")
                                    : t("chat.saveToNoteBtn")}
                                </span>
                              </button>

                              <button
                                type="button"
                                className="scrap-chat-copy-btn"
                                onClick={() => void handleCopyAnswer(msg)}
                              >
                                <Copy size={11} aria-hidden="true" />
                                <span>{t("chat.copyBtn")}</span>
                              </button>

                              <AiReportButton
                                surface="chat"
                                content={msg.text}
                                className="scrap-chat-copy-btn"
                              />

                              <button
                                type="button"
                                className="scrap-chat-copy-btn"
                                onClick={() => void handleDeleteTurn(msg)}
                                disabled={isLoading || isDeleting}
                              >
                                <Trash2 size={11} aria-hidden="true" />
                                <span>{t("common.delete")}</span>
                              </button>
                            </div>
                          )}

                          {msg.role === "assistant" &&
                            !msg.error &&
                            Array.isArray(msg.followUps) &&
                            msg.followUps.length > 0 && (
                              <div className="scrap-chat-followups">
                                {msg.followUps.map((followUp, idx) => (
                                  <button
                                    key={`${msg.id}-fu-${idx}`}
                                    type="button"
                                    className="scrap-chat-followup-chip"
                                    onClick={() => void handleSend(followUp, null)}
                                    disabled={isLoading}
                                  >
                                    {followUp}
                                  </button>
                                ))}
                              </div>
                            )}
                        </div>
                      </div>
                    );
                  })}

                  {isLoading && (
                    <div className="scrap-chat-msg-row assistant">
                      <div className="scrap-chat-bubble assistant is-loading">
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        <span>{t(isVideoChat ? "chat.thinkingVideo" : "chat.thinking")}</span>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}

              <form className="scrap-chat-input-row" onSubmit={handleFormSubmit}>
                <input
                  ref={inputRef}
                  type="text"
                  className="scrap-chat-input"
                  placeholder={t("chat.inputPlaceholder")}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  maxLength={500}
                  disabled={isLoading}
                />
                <button
                  type="submit"
                  className={`scrap-chat-send-btn ${canSend ? "ready" : ""}`}
                  disabled={!canSend}
                  aria-label={t("chat.sendBtn")}
                  title={t("chat.sendBtn")}
                >
                  {isLoading ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Send size={15} />
                  )}
                </button>
              </form>
              {!isVideoChat && <CreditNotice task="ask" />}

              <p className="scrap-chat-disclaimer">{t(isVideoChat ? "chat.disclaimerVideo" : "chat.disclaimer")} {t("chat.savedHint")}</p>
            </>
          )}
        </>
      )}
    </section>
  );
};

export default ScrapChatPanel;
