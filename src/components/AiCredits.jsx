import React, { useCallback, useRef, useState } from "react";
import { Bell, Info, Loader2, PauseCircle, X } from "lucide-react";
import { formatResetTimeLocal, setProNotify } from "../services/gemini";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";
import CreditGuide from "./CreditGuide";

const PAUSED_DISMISSED_KEY = "oms_ai_paused_dismissed";

const useAiPausedText = () => {
  const { aiQuota } = useAuth();
  const { t, language } = useTranslation();
  return t("aiPaused.body", {
    time: formatResetTimeLocal(aiQuota?.creditsResetAt, language) || "22:00 UTC",
  });
};

/** Free 전체 예산이 소진돼 AI가 멈춘 이유와 재개 시각을 알리는 홈 화면 공지. 닫으면 그달에는 다시 뜨지 않습니다. */
export const AiPausedBanner = () => {
  const { aiQuota } = useAuth();
  const { t } = useTranslation();
  const text = useAiPausedText();
  const [dismissedFor, setDismissedFor] = useState(() => {
    try {
      return localStorage.getItem(PAUSED_DISMISSED_KEY);
    } catch {
      return null;
    }
  });
  if (!aiQuota?.aiPaused || dismissedFor === aiQuota.creditsResetAt) return null;

  const handleDismiss = () => {
    setDismissedFor(aiQuota.creditsResetAt);
    try {
      localStorage.setItem(PAUSED_DISMISSED_KEY, aiQuota.creditsResetAt);
    } catch {
      // 저장하지 못하면 다음 방문 때 다시 보여줍니다.
    }
  };

  return (
    <div className="ai-paused-banner" role="status">
      <PauseCircle size={18} aria-hidden="true" />
      <div className="ai-paused-text">
        <strong>{t("aiPaused.title")}</strong>
        <p>{text}</p>
      </div>
      <button
        type="button"
        className="rediscover-icon-btn"
        aria-label={t("common.close")}
        onClick={handleDismiss}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
};

/** 프로필 등 좁은 곳에 쓰는 중단 안내 */
export const AiPausedNote = () => {
  const { aiQuota } = useAuth();
  const text = useAiPausedText();
  return aiQuota?.aiPaused ? <p className="profile-quota-blocked-note">{text}</p> : null;
};

const isPlanBlocked = (aiQuota) => aiQuota.serviceMode === "paid_only" && aiQuota.plan !== "pro";

/**
 * 오늘 남은 AI 크레딧 배지. 누르면 이 작업의 차감 규칙을 안내합니다.
 * task: CreditNotice와 같은 값(`ask`·`summary`·`organize`·`insight`·`video`·`videoChat`)
 */
export const CreditPill = ({ task, savesLink = false, className = "" }) => {
  const { aiQuota } = useAuth();
  const { t } = useTranslation();
  const pausedText = useAiPausedText();
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef(null);
  const handleClose = useCallback(() => setIsOpen(false), []);
  if (!aiQuota?.creditCosts) return null;
  const { credits } = aiQuota.remaining;
  const blockedText = isPlanBlocked(aiQuota)
    ? t("quota.planRequired")
    : aiQuota.aiPaused
      ? pausedText
      : "";
  const label = aiQuota.aiPaused
    ? t("aiPaused.badge")
    : t("quota.remainingBadge", { remaining: credits, limit: aiQuota.limits.credits });
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`quota-pill ${className} ${credits === 0 ? "exhausted" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(true);
        }}
        title={t("credits.guideLabel")}
        aria-label={`${label}, ${t("credits.guideLabel")}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <span>{label}</span>
        <Info size={12} aria-hidden="true" />
      </button>
      {isOpen && (
        <CreditGuide
          anchorRef={buttonRef}
          task={task}
          savesLink={savesLink}
          blockedText={blockedText}
          onClose={handleClose}
        />
      )}
    </>
  );
};

/** 오늘·이번 달·영상 요약의 남은 양 표. 프로필과 관리자 화면이 같은 기준으로 보여주도록 함께 사용합니다. */
export const QuotaGrid = ({ quota }) => {
  const { t } = useTranslation();
  return (
    <div className="profile-quota-grid">
      {[
        ["quota.leftToday", "credits"],
        ["quota.leftMonth", "monthlyCredits"],
        ["quota.leftVideo", "videoMultimodal"],
      ].map(([labelKey, key]) => (
        <div key={key} className="profile-quota-item">
          <span className="profile-quota-label">{t(labelKey)}</span>
          <span className="profile-quota-value">
            {quota.remaining?.[key] ?? 0}/{quota.limits?.[key] ?? 0}
          </span>
        </div>
      ))}
    </div>
  );
};

/** Pro 출시 알림 신청·취소 버튼 */
export const ProNotifyButton = () => {
  const { aiQuota, updateAiQuota } = useAuth();
  const { toast } = useFeedback();
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  if (!aiQuota || aiQuota.plan === "pro") return null;
  const requested = Boolean(aiQuota.proNotify);

  const handleClick = async () => {
    setSaving(true);
    try {
      updateAiQuota(await setProNotify(!requested));
      toast.success(t(requested ? "credits.notifyCancelled" : "credits.notifyDone"));
    } catch {
      toast.error(t("credits.notifyError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pro-notify">
      <span>{t(requested ? "credits.notifyRequested" : "credits.notifyDesc")}</span>
      <button type="button" className="dup-btn" onClick={handleClick} disabled={saving}>
        {saving ? (
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        ) : (
          !requested && <Bell size={13} aria-hidden="true" />
        )}
        {t(requested ? "credits.notifyCancelBtn" : "credits.notifyBtn")}
      </button>
    </div>
  );
};

/**
 * 실행 전에 보여주는 한 줄 차감량 안내. 자세한 규칙은 CreditPill 안내 창에 있습니다. 크레딧이 부족하면 안내와 Pro 출시 알림 신청을 보여줍니다.
 * task: 작업 이름. 길이를 모르는 영상은 요약이면 `video`, 질문이면 `videoChat`. costKey: 기본 문구 대신 쓸 번역 키
 */
export const CreditNotice = ({ task, costKey, savesLink = false }) => {
  const { aiQuota } = useAuth();
  const { t, language } = useTranslation();
  const pausedText = useAiPausedText();
  const costs = aiQuota?.creditCosts;
  if (!costs) return null;

  const { credits, videoMultimodal: videoLeft } = aiQuota.remaining;
  // 영상을 볼 수 없으면 질문은 요약으로 답하고, 긴 영상 요약은 공식 설명을 쓰므로 그만큼도 없을 때만 부족으로 봅니다.
  const baseCost = { video: costs.summary, videoChat: costs.ask }[task] ?? costs[task];

  if (credits >= baseCost && !isPlanBlocked(aiQuota)) {
    let text;
    if (task === "videoChat" && (videoLeft < 1 || credits < costs.videoShort)) {
      // 답변 근거가 달라지므로 안내 창에 숨기지 않습니다.
      text = t("credits.costVideoChatSummary", { ask: costs.ask });
    } else if (task === "video" || task === "videoChat") {
      const range = [baseCost, costs.videoShort, costs.videoLong];
      text = t(task === "video" ? "credits.costVideo" : "credits.costVideoChat", {
        min: Math.min(...range),
        max: Math.max(...range),
      });
      if (savesLink && (videoLeft < 1 || credits < costs.videoLong)) {
        text = `${text} ${t("credits.noteSaveFallback")}`;
      }
    } else {
      text = t(costKey || (task === "ask" ? "credits.costAsk" : "credits.costSummary"), {
        count: baseCost,
      });
    }
    return <p className="ai-disclaimer-note">{text}</p>;
  }

  return (
    <div className="credit-empty" role="status">
      <p>
        {isPlanBlocked(aiQuota)
          ? t("quota.planRequired")
          : aiQuota.aiPaused
            ? pausedText
            : t(savesLink ? "credits.emptySave" : "credits.empty", {
              time: formatResetTimeLocal(aiQuota.creditsResetAt, language) || "22:00 UTC",
            })}
      </p>
      <ProNotifyButton />
    </div>
  );
};
