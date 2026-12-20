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
import { trackEvent } from "../services/telemetry";
import { getScrapChatChips } from "../utils/scrapChatPrompts";
import {
  getScrapChatMessages,
  setScrapChatMessages,
  clearScrapChatSession,
} from "../utils/scrapChatSession";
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
let chatMessageSeq = 0;

const createChatMessage = (prefix, payload) => {
  chatMessageSeq += 1;
  return {
    id: `${prefix}-${Date.now()}-${chatMessageSeq}`,
    createdAt: Date.now(),
    ...payload,
  };
};

const ScrapChatPanel = ({ scrap, compact = false, onRequestEditNote, reveal = false, onRevealed }) => {
  const { aiQuota, preferredLanguage, updateAiQuota, syncAiQuotaAfterError } = useAuth();
  const { saveUserNote } = useScraps();
  const { toast } = useFeedback();
  const { t } = useTranslation();

  const [messages, setMessages] = useState(() => getScrapChatMessages(scrap?.id));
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

  const appendMessageForScrap = useCallback((targetScrapId, newMsg) => {
    if (!targetScrapId) return;
    const current = getScrapChatMessages(targetScrapId);
    const next = [...current, newMsg];
    setScrapChatMessages(targetScrapId, next);
    if (isMountedRef.current) {
      setMessages(next);
    }
  }, []);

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

      const userMsg = createChatMessage("u", {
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
          language: preferredLanguage,
        });

        if (res.quota) {
          updateAiQuota(res.quota);
        }

        const assistantMsg = createChatMessage("a", {
          role: "assistant",
          text: res.answer,
          noteSnippet: res.noteSnippet,
          basis: res.basis,
          basisReason: res.basisReason,
          followUps: Array.isArray(res.followUpSuggestions) ? res.followUpSuggestions : [],
          savedToNote: false,
        });

        appendMessageForScrap(targetScrapId, assistantMsg);
      } catch (error) {
        syncAiQuotaAfterError(error);
        const errorText = isAiQuotaError(error)
          ? formatAiQuotaErrorMessage(error, preferredLanguage)
          : error?.message || t("chat.sendError");

        const errorMsg = createChatMessage("e", {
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
      scrollToLatest,
      preferredLanguage,
      updateAiQuota,
      syncAiQuotaAfterError,
      t,
    ]
  );

  const handleSaveToNote = async (msg) => {
    if (!msg || msg.savedToNote || savingMessageId || !scrap?.id) return;
    const targetScrapId = scrap.id;
    const rawSnippet = typeof msg.noteSnippet === "string" ? msg.noteSnippet.trim() : "";
    const rawAnswer = typeof msg.text === "string" ? msg.text.trim() : "";
    const snippet =
      hasMarkdownTable(rawAnswer) && !hasMarkdownTable(rawSnippet)
        ? rawAnswer
        : rawSnippet || rawAnswer;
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
      const next = getScrapChatMessages(targetScrapId).map((m) =>
        m.id === msg.id ? { ...m, savedToNote: true } : m
      );
      setScrapChatMessages(targetScrapId, next);
      if (isMountedRef.current) {
        setMessages(next);
      }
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

  const handleClearSession = () => {
    clearScrapChatSession(scrap?.id);
    setMessages([]);
  };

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
              onClick={handleClearSession}
              disabled={isLoading}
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

              {(messages.length > 0 || isLoading) && (
                <div className="scrap-chat-messages">
                  {messages.map((msg) => {
                    const isAssistantMarkdown = msg.role === "assistant" && !msg.error;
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

                          {isAssistantMarkdown && msg.basis && (
                            <p className="scrap-chat-basis">
                              {t(CHAT_BASIS_REASON_KEYS[msg.basisReason] || CHAT_BASIS_KEYS[msg.basis])}
                            </p>
                          )}

                          {msg.role === "assistant" && !msg.error && (
                            <div className="scrap-chat-bubble-actions">
                              <button
                                type="button"
                                className={`scrap-chat-save-btn ${msg.savedToNote ? "is-saved" : ""}`}
                                onClick={() => void handleSaveToNote(msg)}
                                disabled={msg.savedToNote || savingMessageId === msg.id}
                              >
                                {savingMessageId === msg.id ? (
                                  <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                                ) : msg.savedToNote ? (
                                  <Check size={12} aria-hidden="true" />
                                ) : (
                                  <BookmarkPlus size={12} aria-hidden="true" />
                                )}
                                <span>
                                  {msg.savedToNote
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

              <p className="scrap-chat-disclaimer">{t(isVideoChat ? "chat.disclaimerVideo" : "chat.disclaimer")}</p>
            </>
          )}
        </>
      )}
    </section>
  );
};

export default ScrapChatPanel;
