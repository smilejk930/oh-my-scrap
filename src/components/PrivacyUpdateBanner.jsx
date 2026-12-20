import React, { useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "../i18n/useTranslation";
import { PRIVACY_UPDATE, shouldShowPrivacyUpdate } from "../services/consent";

const DISMISSED_KEY = "oms_privacy_update_dismissed";

/** 재동의가 필요 없는 개인정보처리방침 변경을 알리는 홈 화면 공지. 바뀌기 전에 동의한 사용자에게만 보입니다. */
const PrivacyUpdateBanner = ({ onOpenPrivacy }) => {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [dismissedId, setDismissedId] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED_KEY);
    } catch {
      return null;
    }
  });
  if (!shouldShowPrivacyUpdate({ settings: user?.settings, dismissedId })) return null;

  const handleDismiss = () => {
    setDismissedId(PRIVACY_UPDATE.id);
    try {
      localStorage.setItem(DISMISSED_KEY, PRIVACY_UPDATE.id);
    } catch {
      // 저장하지 못하면 다음 방문 때 다시 보여줍니다.
    }
  };

  return (
    <div className="ai-paused-banner privacy-update-banner" role="status">
      <ShieldCheck size={18} aria-hidden="true" />
      <div className="ai-paused-text">
        <strong>{t("privacyUpdate.title")}</strong>
        <p>{t("privacyUpdate.body")}</p>
        <button type="button" className="consent-link" onClick={onOpenPrivacy}>
          {t("privacyUpdate.view")}
        </button>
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

export default PrivacyUpdateBanner;
