import React, { useState } from "react";
import { Bell, Loader2 } from "lucide-react";
import { formatResetTimeLocal, setProNotify } from "../services/gemini";
import { useAuth } from "../context/AuthContext";
import { useFeedback } from "../context/FeedbackContext";
import { useTranslation } from "../i18n/useTranslation";

/** 오늘 남은 AI 크레딧 배지 */
export const CreditPill = ({ className = "" }) => {
  const { aiQuota } = useAuth();
  const { t } = useTranslation();
  if (!aiQuota?.creditCosts) return null;
  const { credits } = aiQuota.remaining;
  return (
    <span
      className={`quota-pill ${className} ${credits === 0 ? "exhausted" : ""}`}
      title={t("quota.sectionTitle")}
    >
      {t("quota.remainingBadge", { remaining: credits, limit: aiQuota.limits.credits })}
    </span>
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
 * 실행 전에 차감량을 알려주고, 크레딧이 부족하면 다시 채워지는 시각과 Pro 출시 알림을 보여줍니다.
 * task: 서버 `creditCosts`의 작업 이름. 길이를 미리 알 수 없는 영상은 "video"입니다.
 */
export const CreditNotice = ({ task, costKey = "credits.cost", savesLink = false }) => {
  const { aiQuota } = useAuth();
  const { t, language } = useTranslation();
  const costs = aiQuota?.creditCosts;
  if (!costs) return null;

  const isVideo = task === "video";
  const isPlanBlocked = aiQuota.serviceMode === "paid_only" && aiQuota.plan !== "pro";
  // 긴 영상은 공식 설명으로 요약해 일반 요약만큼만 쓰므로, 그만큼도 없을 때만 부족으로 봅니다.
  const isShort = aiQuota.remaining.credits < costs[isVideo ? "summary" : task];

  if (!isShort && !isPlanBlocked) {
    return (
      <p className="ai-disclaimer-note">
        {isVideo
          ? t(savesLink ? "credits.costVideoSave" : "credits.costVideo", {
              short: costs.videoShort,
              long: costs.videoLong,
            })
          : t(costKey, { count: costs[task] })}
      </p>
    );
  }

  return (
    <div className="credit-empty" role="status">
      <p>
        {isPlanBlocked
          ? t("quota.planRequired")
          : t(savesLink ? "credits.emptySave" : "credits.empty", {
              time: formatResetTimeLocal(aiQuota.creditsResetAt, language) || "00:00 UTC",
            })}
      </p>
      <ProNotifyButton />
    </div>
  );
};
